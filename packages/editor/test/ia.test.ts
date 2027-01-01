import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { validarEstructura, type AppCargada } from "@velneo-builder/modelo";

vi.mock("server-only", () => ({}));
const { generar } = await import("../lib/ia/bucle");
const { ProveedorSimulado } = await import("../lib/ia/simulado");
const { ProveedorAnthropic } = await import("../lib/ia/anthropic");
const { esquema } = await import("../../modelo/test/apoyo");

const EJEMPLO = new URL("../../../ejemplos/articulos/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, EJEMPLO), "utf8"));
function app(): AppCargada {
  const r = validarEstructura(leer("app.json"), ["articulos.json", "ficha_articulo.json"].map((f) => ({ fichero: `paginas/${f}`, datos: leer(`paginas/${f}`) })));
  return r.cargada!;
}

async function todo(peticion: string, paginaAbierta?: string) {
  const eventos = [];
  for await (const e of generar({ proveedor: new ProveedorSimulado(), app: app(), esquema: esquema(), historial: [], peticion, ...(paginaAbierta ? { paginaAbierta } : {}) })) eventos.push(e);
  return eventos;
}

describe("coste y límites del generador", () => {
  it("suma el coste con el precio del modelo, avisa y para en el tope entregando lo hecho", async () => {
    const proveedor = new ProveedorSimulado();
    const orig = proveedor.conversar.bind(proveedor);
    // Cada llamada: 100.000 de entrada con Opus (0,40 $) → en la 2.ª pasa el aviso; con tope 0,60 € para en la 2.ª.
    proveedor.conversar = async (p) => ({ ...(await orig(p)), modelo: "claude-opus-5-5", uso: { entrada: 100_000, salida: 0, cache: 0 } });
    const uso = { entrada: 0, salida: 0, cache: 0 };
    const parada = { tope: false };
    const ev = [];
    for await (const e of generar({ proveedor, app: app(), esquema: esquema(), historial: [], peticion: "quiero una pantalla con los artículos y su precio", uso, parada, limites: { avisoEUR: 0.3, topeEUR: 0.6, diarioEUR: 10, personaEUR: 5, paralelo: 4, cambio: 1 } })) ev.push(e);
    expect(ev.some((e) => e.tipo === "estado" && /^Lleva 0,40 € en esta petición/.test(e.texto))).toBe(true);
    expect(parada.tope).toBe(true);
    expect((uso as { costeUSD?: number }).costeUSD).toBeCloseTo(0.8, 6);
    const f = ev.at(-1)!;
    expect(f.tipo === "error" ? f.mensaje : f.tipo === "propuesta" ? f.propuesta.notaIA : "").toMatch(/Parada por el tope de coste: lleva 0,80 €/);
  });

  it("un modelo sin precio no suma coste y queda marcado", async () => {
    const proveedor = new ProveedorSimulado();
    const orig = proveedor.conversar.bind(proveedor);
    proveedor.conversar = async (p) => ({ ...(await orig(p)), modelo: "modelo-local" });
    const uso: { entrada: number; salida: number; cache: number; costeUSD?: number; sinPrecio?: boolean } = { entrada: 0, salida: 0, cache: 0 };
    for await (const _ of generar({ proveedor, app: app(), esquema: esquema(), historial: [], peticion: "una lista de ART_M", uso })) void _;
    expect(uso.sinPrecio).toBe(true);
    expect(uso.costeUSD ?? 0).toBe(0);
  });
});

describe("bucle del generador", () => {
  it("un campo mal escrito lo arregla Velella sin otra vuelta de la IA", async () => {
    const ev = await todo("una pantalla de artículos con un campo mal escrito");
    expect(ev.some((e) => e.tipo === "estado" && e.texto === "Arreglados sin IA: ART_M.PVPP → PVP")).toBe(true);
    expect(ev.some((e) => e.tipo === "estado" && e.texto.startsWith("Corrigiendo"))).toBe(false);
    const f = ev.at(-1)!;
    expect(f.tipo === "propuesta" && f.propuesta.problemas.filter((p) => p.nivel === "error")).toEqual([]);
  });

  it("las tablas que nombra la petición van de entrada, sin consultarlas", async () => {
    const vistos: string[] = [];
    const proveedor = new ProveedorSimulado();
    const orig = proveedor.conversar.bind(proveedor);
    proveedor.conversar = async (p) => {
      vistos.push(p.mensajes[0]!.bloques.map((b) => (b.tipo === "texto" ? b.texto : "")).join("\n"));
      return orig(p);
    };
    for await (const _ of generar({ proveedor, app: app(), esquema: esquema(), historial: [], peticion: "una lista de ART_M" })) void _;
    expect(vistos[0]).toContain("TABLAS YA CONSULTADAS");
    expect(vistos[0]).toMatch(/ART_M «/);
  });

  it("consulta la tabla, propone y entrega una propuesta válida con su menú", async () => {
    const ev = await todo("quiero una pantalla con los artículos y su precio");
    expect(ev.filter((e) => e.tipo === "estado").map((e) => (e as { texto: string }).texto)).toEqual(expect.arrayContaining(["Mirando las tablas ART_M", "Comprobando la propuesta con el validador…"]));
    const f = ev.at(-1)!;
    expect(f.tipo).toBe("propuesta");
    if (f.tipo !== "propuesta") return;
    expect(f.propuesta.creadas).toEqual(["ia_articulos"]);
    expect(f.propuesta.problemas.filter((p) => p.nivel === "error")).toEqual([]);
    expect(f.propuesta.ops.map((o) => o.op)).toEqual(["crearPagina", "cambiarApp"]);
    // La app como un todo: la lista nueva no abría la ficha de artículo que ya existe; la IA la conecta.
    expect(ev.some((e) => e.tipo === "estado" && e.texto.startsWith("Revisando a qué más afecta"))).toBe(true);
    expect(f.propuesta.resumen).toMatch(/abre la ficha de artículo/);
    expect(f.propuesta.impactos).toEqual([]);
  });

  it("si la IA decide no tocar lo afectado, lo explica y el impacto queda a la vista", async () => {
    const f = (await todo("una lista sola de artículos")).at(-1)!;
    expect(f).toMatchObject({ tipo: "propuesta", propuesta: { notaIA: "No la enlazo con la ficha: es una consulta rápida." } });
    expect(f.tipo === "propuesta" && f.propuesta.impactos.map((i) => i.clave)).toEqual(["enlazar:ia_articulos->ficha_articulo"]);
  });

  it("plan de la app: mira el dominio, el formato malo vuelve a la IA y el bueno llega con sus avisos", async () => {
    const ev = await todo("proponer_plan mal");
    expect(ev.some((e) => e.tipo === "estado" && e.texto.startsWith("Mirando el área de FAM_M"))).toBe(true);
    const f = ev.at(-1)!;
    expect(f.tipo).toBe("plan");
    if (f.tipo !== "plan") return;
    expect(f.plan.modulos[0]!.paginas.map((p) => p.id)).toEqual(["familias_plan", "resumen_catalogo"]);
    expect(f.avisos.join(" ")).toContain("FAM_M no está en el esquema"); // el esquema de esta prueba no la tiene: aviso, no error
  });

  it("si el validador rechaza, la IA recibe los problemas y corrige", async () => {
    const ev = await todo("una pantalla mal hecha");
    expect(ev.some((e) => e.tipo === "estado" && e.texto.startsWith("Corrigiendo 1 problema"))).toBe(true);
    // La IA corrige solo lo que falla, sin reescribir el esbozo.
    expect(ev.some((e) => e.tipo === "estado" && e.texto === "Aplicando las correcciones…")).toBe(true);
    const f = ev.at(-1)!;
    expect(f.tipo === "propuesta" && f.propuesta.problemas.filter((p) => p.nivel === "error")).toEqual([]);
  });

  it("preguntas cuando falta información; retoque de la página abierta; procesos que faltan en Velneo", async () => {
    expect((await todo("hazme una pregunta")).at(-1)).toMatchObject({ tipo: "preguntas", preguntas: [{ pregunta: "¿De qué tabla salen los datos?", opciones: [], varias: false }, { pregunta: "¿Quién la usa?", opciones: [], varias: false }] });
    const r = (await todo("añade un botón", "articulos")).at(-1)!;
    expect(r).toMatchObject({ tipo: "propuesta", propuesta: { tocadas: ["articulos"], creadas: [] } });
    const p = (await todo("con un proceso de recálculo")).at(-1)!;
    expect(p.tipo === "propuesta" && p.propuesta.tareasVelneo.map((t) => t.titulo)).toEqual(["Crear el proceso ART_RECALCULAR_IA", "Dar permisos al rol «Administración» en vAdmin", "Actualizar el esquema en Velella"]);
    expect(p.tipo === "propuesta" && p.propuesta.declarado.procesos[0]!.id).toBe("ART_RECALCULAR_IA");
  });
});

describe("proveedor Claude (API de mensajes)", () => {
  it("manda sistema cacheado, herramientas y mensajes; traduce la respuesta; un reintento si está saturado", async () => {
    const llamadas: { url: string; cuerpo: any; cabeceras: Record<string, string> }[] = [];
    let n = 0;
    const f = (async (url: string, init: RequestInit) => {
      llamadas.push({ url, cuerpo: JSON.parse(String(init.body)), cabeceras: init.headers as Record<string, string> });
      if (n++ === 0) return new Response(JSON.stringify({ error: { message: "overloaded" } }), { status: 529, headers: { "retry-after": "0.01" } });
      return Response.json({ content: [{ type: "text", text: "Miro" }, { type: "tool_use", id: "tu1", name: "ver_tablas", input: { tablas: ["ART_M"] } }], stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 900 } });
    }) as unknown as typeof fetch;
    const p = new ProveedorAnthropic({ clave: "k", modelo: "claude-sonnet-5-5", url: "https://api.anthropic.com/", fetch: f });
    const r = await p.conversar({
      sistema: [{ texto: "catálogo", cachear: true }, { texto: "app" }],
      mensajes: [{ rol: "usuario", bloques: [{ tipo: "texto", texto: "hola" }] }, { rol: "asistente", bloques: [{ tipo: "herramienta", id: "a", nombre: "ver_pagina", entrada: { id: "x" } }] }, { rol: "usuario", bloques: [{ tipo: "resultado", id: "a", contenido: "no", error: true }] }],
      herramientas: [{ nombre: "ver_tablas", descripcion: "d", entrada: { type: "object" } }],
      maxTokens: 100,
    });
    expect(llamadas).toHaveLength(2);
    const c = llamadas[1]!;
    expect(c.url).toBe("https://api.anthropic.com/v1/messages");
    expect(c.cabeceras["x-api-key"]).toBe("k");
    expect(c.cuerpo.system[0]).toEqual({ type: "text", text: "catálogo", cache_control: { type: "ephemeral" } });
    expect(c.cuerpo.system[1]).toEqual({ type: "text", text: "app" });
    expect(c.cuerpo.tools[0]).toEqual({ name: "ver_tablas", description: "d", input_schema: { type: "object" } });
    expect(c.cuerpo.messages[2].content[0]).toEqual({ type: "tool_result", tool_use_id: "a", content: "no", is_error: true, cache_control: { type: "ephemeral" } });
    expect(r).toEqual({
      modelo: "claude-sonnet-5-5",
      bloques: [{ tipo: "texto", texto: "Miro" }, { tipo: "herramienta", id: "tu1", nombre: "ver_tablas", entrada: { tablas: ["ART_M"] } }],
      parada: "herramienta",
      uso: { entrada: 10, salida: 5, cache: 900, cacheEscrita: 0 },
    });
  });

  it("clave mala: mensaje claro, sin reintentar", async () => {
    let n = 0;
    const f = (async () => {
      n++;
      return new Response(JSON.stringify({ error: { message: "invalid x-api-key" } }), { status: 401 });
    }) as unknown as typeof fetch;
    const p = new ProveedorAnthropic({ clave: "k", modelo: "m", url: "https://x", fetch: f });
    await expect(p.conversar({ sistema: [], mensajes: [], herramientas: [], maxTokens: 1 })).rejects.toThrow("ANTHROPIC_API_KEY");
    expect(n).toBe(1);
  });
});

describe("documentación de Velneo (la biblia)", async () => {
  const { leerIndice, buscarEnIndice, urlDocValida, buscarDocVelneo, leerDocVelneo, vaciarCacheDocVelneo } = await import("../lib/ia/doc-velneo");
  const LLMS = `# Velneo

## 38

- [vDevelop](https://doc.velneo.com/velneo-vdevelop.md)
  - [Proceso](https://doc.velneo.com/velneo-vdevelop/proceso.md)
    - [Listas](https://doc.velneo.com/velneo-vdevelop/proceso/base-de-datos/listas.md): comandos de listas
    - [Ejecución](https://doc.velneo.com/velneo-vdevelop/proceso/basicos/ejecucion.md)
- [vAdmin](https://doc.velneo.com/velneo-vadmin.md)
  - [Perfiles de seguridad](https://doc.velneo.com/velneo-vadmin/perfiles.md)
`;

  it("lee el índice anidado y busca sin tildes, con el título por delante", () => {
    const e = leerIndice(LLMS);
    expect(e).toHaveLength(6);
    expect(e[2]).toEqual({ titulo: "Listas", url: "https://doc.velneo.com/velneo-vdevelop/proceso/base-de-datos/listas.md", ruta: "38 › vDevelop › Proceso", descripcion: "comandos de listas" });
    expect(buscarEnIndice(e, "ejecución de procesos")[0]!.titulo).toBe("Ejecución");
    expect(buscarEnIndice(e, "perfil seguridad vadmin")[0]!.titulo).toBe("Perfiles de seguridad");
  });

  it("solo doc.velneo.com, siempre en Markdown; sin el pie para agentes; con caché", async () => {
    expect(urlDocValida("https://doc.velneo.com/velneo-vadmin/perfiles")).toBe("https://doc.velneo.com/velneo-vadmin/perfiles.md");
    expect(urlDocValida("https://evil.example/x.md")).toBeNull();
    expect(urlDocValida("https://doc.velneo.com/x.md?ask=algo")).toBeNull();
    vaciarCacheDocVelneo();
    const pedidas: string[] = [];
    const f = (async (u: string) => {
      pedidas.push(u);
      return new Response(u.endsWith("llms.txt") ? LLMS : "# Perfiles\nTexto del perfil.\n\n---\n\n# Agent Instructions: Querying\nGET ...", { status: 200 });
    }) as unknown as typeof fetch;
    expect(await buscarDocVelneo("perfiles", f)).toMatch(/^Perfiles de seguridad — 38 › vAdmin — https:\/\/doc\.velneo\.com\/velneo-vadmin\/perfiles\.md/);
    const t = await leerDocVelneo("https://doc.velneo.com/velneo-vadmin/perfiles", f);
    expect(t).toBe("Fuente: https://doc.velneo.com/velneo-vadmin/perfiles.md\n\n# Perfiles\nTexto del perfil.");
    await leerDocVelneo("https://doc.velneo.com/velneo-vadmin/perfiles.md", f);
    await buscarDocVelneo("listas", f);
    expect(pedidas).toEqual(["https://doc.velneo.com/llms.txt", "https://doc.velneo.com/velneo-vadmin/perfiles.md"]);
    expect(await leerDocVelneo("https://otra.com/a", f)).toMatch(/Solo se pueden leer páginas de doc\.velneo\.com/);
  });
});

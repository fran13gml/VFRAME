/** Correos de las apps: plantillas ({{ fórmula | formato }}), composición segura, direcciones, validador, comando. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  componerCorreo,
  datosDePlantilla,
  direcciones,
  ErrorCorreo,
  PIEZAS_VELNEO,
  PlantillaCorreo,
  scriptCorreo,
  TABLA_FWK_CORREO_COLA,
  CAMPOS_COLA_CORREO,
  trozosPlantilla,
  validarApp,
  validarCorreos,
  validarEstructura,
  buscarComando,
} from "../src/index.js";

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));

const pedido = PlantillaCorreo.parse({
  nombre: "Pedido nuevo",
  tabla: "ART_M",
  asunto: "Artículo {{ #ID }}: {{ #NAME }}",
  cuerpo: "Hola {{ datos.cliente }},\n\nTu artículo **{{ #NAME }}** cuesta {{ #PVP | moneda }}.\n\n- Familia: {{ #FAM.NAME }}\n- Alta: {{ #ALT_TIM | fecha }}\n\n## Gracias",
  adjunto: { informe: "articulos", parametros: { minimo: "#PVP" }, nombre: "Ficha {{ #ID }}" },
});
const registro = { ID: 7, NAME: "Tornillo <b>", PVP: 1234.5, "FAM.NAME": "General", ALT_TIM: "2026-12-06T21:44:24.000" };

describe("plantillas", () => {
  it("trozos: texto, fórmulas y formato al final", () => {
    expect(trozosPlantilla("A {{ #X | numero:2 }} b {{datos.y}}")).toEqual([
      { tipo: "texto", texto: "A " },
      { tipo: "formula", formula: "#X", formato: { tipo: "numero", decimales: 2 } },
      { tipo: "texto", texto: " b " },
      { tipo: "formula", formula: "datos.y" },
    ]);
    expect(() => trozosPlantilla("Hola {{ #X")).toThrow(ErrorCorreo);
    expect(() => trozosPlantilla("{{  }}")).toThrow(/vacío/);
    // «||» de la fórmula no es un formato.
    expect(trozosPlantilla("{{ #A || #B }}")[0]).toEqual({ tipo: "formula", formula: "#A || #B" });
  });

  it("compone asunto, texto y HTML escapado; el adjunto con sus parámetros", () => {
    const c = componerCorreo(pedido, { registro, datos: { cliente: "Ana" } }, { remitente: "Pedidos ACME" });
    expect(c.asunto).toBe("Artículo 7: Tornillo <b>");
    expect(c.texto).toContain("Tu artículo Tornillo <b> cuesta 1.234,50 €.");
    expect(c.texto).toContain("- Familia: General\n- Alta: 06/12/2026");
    expect(c.texto).toContain("GRACIAS");
    expect(c.html).toContain("<strong>Tornillo &lt;b&gt;</strong>");
    expect(c.html).not.toContain("<b>");
    expect(c.html).toContain("Pedidos ACME");
    expect(c.adjunto).toEqual({ informe: "articulos", nombre: "Ficha 7.pdf", parametros: { minimo: 1234.5 }, siFalla: "error" });
  });

  it("un dato no cambia la estructura ni mete cabeceras", () => {
    const c = componerCorreo(PlantillaCorreo.parse({ nombre: "x", asunto: "Hola {{ datos.a }}", cuerpo: "{{ datos.a }}" }), { datos: { a: "uno\r\nBcc: todos@x.es\n\n## Título falso" } });
    expect(c.asunto).toBe("Hola uno Bcc: todos@x.es ## Título falso");
    expect(c.html).not.toContain("<h2");
  });

  it("fórmula rota o asunto vacío: error permanente", () => {
    const mala = PlantillaCorreo.parse({ nombre: "x", asunto: "{{ #A + }}", cuerpo: "y" });
    expect(() => componerCorreo(mala, {})).toThrow(expect.objectContaining({ permanente: true }));
    expect(() => componerCorreo(PlantillaCorreo.parse({ nombre: "x", asunto: "{{ datos.nada }}", cuerpo: "y" }), {})).toThrow(/asunto sale vacío/);
  });

  it("direcciones: comas y puntos y coma, sin repetir, y las malas son error permanente", () => {
    expect(direcciones("a@x.es; B@y.com, a@X.es\n")).toEqual(["a@x.es", "B@y.com"]);
    expect(() => direcciones("a@x.es, no-es-correo")).toThrow(/no es una dirección/);
    expect(() => direcciones("\"x\"<a@x.es>")).toThrow(ErrorCorreo);
    expect(() => direcciones(Array.from({ length: 11 }, (_, i) => `u${i}@x.es`).join(","), "PARA", 10)).toThrow(/más de 10/);
  });

  it("datos que usa una plantilla", () => {
    expect(datosDePlantilla(pedido)).toEqual(["cliente"]);
  });
});

describe("validador", () => {
  const esquema = leer("esquema.lock.json");
  const informes = leer("app.json").informes;
  const val = (c: unknown, e = esquema) => validarCorreos(c, e, ["admin", "otro"], informes).map((p) => `${p.nivel}: ${p.donde.replace("app.json › correos › ", "")}: ${p.mensaje}`);
  it("plantilla correcta: solo avisa de la bandeja si falta", () => {
    const r = val({ plantillas: { pedido } });
    expect(r.filter((x) => x.startsWith("error"))).toEqual([]);
  });
  it("campos que no existen, $sesión, raíces desconocidas, informe y parámetros", () => {
    const r = val({
      rol: "nadie",
      plantillas: {
        mal: { nombre: "Mal", tabla: "ART_M", asunto: "{{ #NOEXISTE }} {{ $EMPRESA }}", cuerpo: "{{ usuario.nombre }} {{ #FAM.NADA | fecha }}", adjunto: { informe: "fantasma" } },
        sinTabla: { nombre: "Sin tabla", asunto: "{{ #ID }}", cuerpo: "x", adjunto: { informe: "articulos", parametros: { raro: "1" } } },
      },
    });
    expect(r).toEqual(
      expect.arrayContaining([
        "error: rol: El rol nadie no existe",
        "error: plantillas › mal › asunto: ART_M.NOEXISTE no existe",
        expect.stringMatching(/^error: plantillas › mal › asunto: \$EMPRESA: el correo no tiene sesión/),
        expect.stringMatching(/^error: plantillas › mal › cuerpo: «usuario.nombre» no se conoce en un correo/),
        "error: plantillas › mal › adjunto: El informe fantasma no existe",
        "error: plantillas › sinTabla › asunto: #ID: la plantilla no dice de qué tabla es el registro (tabla)",
        "error: plantillas › sinTabla › adjunto: El informe no tiene el parámetro raro",
      ]),
    );
  });
  it("la bandeja de salida: si falta en el esquema, aviso; si le faltan campos, error", () => {
    const sinCola = { ...esquema, tablas: esquema.tablas.filter((t: { id: string }) => t.id !== "FWK_CORREO_COLA") };
    expect(val({}, sinCola)).toContainEqual(expect.stringMatching(/^aviso: tabla: La bandeja de salida FWK_CORREO_COLA no está en el esquema/));
    expect(val({})).toEqual([]);
    const conCola = { ...sinCola, tablas: [...sinCola.tablas, { id: "FWK_CORREO_COLA", campos: [{ id: "ID" }, { id: "APP" }] }] };
    expect(val({}, conCola)).toContainEqual(expect.stringMatching(/^error: tabla: A FWK_CORREO_COLA le faltan campos: PLANTILLA, PARA/));
  });
});

describe("comando «Enviar correo» y piezas de Velneo", () => {
  it("el comando está en el catálogo, corre en el servidor y escribe su texto", () => {
    const d = buscarComando("enviarCorreo")!;
    expect(d.corre).toBe("servidor");
    expect(d.texto({ cmd: "enviarCorreo", plantilla: "pedido", para: "#EMAIL", clave: "#ID" }, { f: (v) => String(v) })).toBe("Enviar correo ( pedido, para: #EMAIL, registro: #ID )");
  });

  it("el validador comprueba la plantilla y los datos del comando", () => {
    const paginas = ["paginas", "formularios"].flatMap((c) => readdirSync(new URL(c, DIR)).map((f) => ({ fichero: `${c}/${f}`, datos: leer(`${c}/${f}`) })));
    const app = leer("app.json");
    app.correos = { plantillas: { pedido } };
    const pg = paginas.find((p) => p.datos.id === "articulos")!.datos as { manejadores: Record<string, { instrucciones: unknown[] }> };
    pg.manejadores.NUEVO_AL_PULSAR = { instrucciones: [{ cmd: "enviarCorreo", plantilla: "pedido", para: "'a@x.es'", datos: { otro: "1" } }, { cmd: "enviarCorreo", plantilla: "fantasma", para: "'a@x.es'" }] };
    const r = validarEstructura(app, paginas);
    const ps = validarApp(r.cargada!, leer("esquema.lock.json")).map((p) => p.mensaje);
    expect(ps).toContain("La plantilla de correo fantasma no existe (app.json › correos)");
    expect(ps).toContain("La plantilla pedido no usa datos.otro");
    expect(ps).toContain("La plantilla usa datos.cliente y no se le da: saldrá vacío");
    expect(ps).toContain("La plantilla es de ART_M: sin registro, sus #CAMPO saldrán vacíos");
  });

  it("FWK_CORREO.js con el idRef de la bandeja; la tabla tiene los campos que pide el validador", () => {
    expect(PIEZAS_VELNEO["FWK_CORREO.js"]).toContain('reg.setField("ESTADO", "PENDIENTE")');
    expect(scriptCorreo("art_dat/FWK_CORREO_COLA").contenido).toContain('var TABLA_COLA = "art_dat/FWK_CORREO_COLA";');
    expect(scriptCorreo(null).contenido).toContain("← alias de TU proyecto de datos");
    expect(TABLA_FWK_CORREO_COLA.campos.map((c) => c.id)).toEqual([...CAMPOS_COLA_CORREO]);
  });
});

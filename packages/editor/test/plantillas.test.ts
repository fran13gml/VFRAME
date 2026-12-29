import { readFileSync } from "node:fs";
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { encajarRuta, validarApp, validarEstructura, type AppCargada } from "@velneo-builder/modelo";
import { describe, expect, it } from "vitest";
import { camposFicha, columnasPrincipales, idDeTitulo, paginasDePlantilla, plantilla, propuestaPagina, rutasChocan } from "../lib/plantillas";

const campo = (id: string, tipo = "texto", calculado = false) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud: 0, decimales: 0 }, calculado, punteroCompuesto: null, enlace: null });
const CLI: TablaEsquema = {
  id: "CLT_M",
  nombre: "Clientes",
  indiceLista: "ID",
  tieneIndiceId: true,
  indices: [],
  campos: [campo("ID", "numero"), campo("EMP"), campo("NAME"), campo("FOTO", "objeto"), campo("NIF"), campo("TLF"), campo("SALDO", "numero", true), campo("EMAIL"), campo("CIUDAD"), campo("ALT_USR"), campo("MOD_USR"), campo("ALT_TIM", "fechaHora"), campo("EMP_DIV"), campo("IMG_CHG_TIM", "fechaHora")],
} as unknown as TablaEsquema;
const esquema = { tablas: [CLI], procesos: [], busquedas: [], tablasEstaticas: [], roles: {} } as unknown as EsquemaLock;

const EJ = new URL("../../../ejemplos/articulos/", import.meta.url);
const appBase = JSON.parse(readFileSync(new URL("app.json", EJ), "utf8"));

function appCon(paginas: unknown[], listas?: Record<string, unknown>): { cargada: AppCargada | null; errores: string[] } {
  const inicio = (paginas[0] as { id: string }).id;
  const r = validarEstructura({ ...appBase, inicio, navegacion: undefined, ...(listas ? { listas } : {}) }, paginas.map((p) => ({ fichero: `paginas/${(p as { id: string }).id}.json`, datos: p })));
  const errores = r.problemas.filter((p) => p.nivel === "error").map((p) => `${p.donde}: ${p.mensaje}`);
  if (r.cargada) errores.push(...validarApp(r.cargada, esquema).filter((p) => p.nivel === "error").map((p) => `${p.donde}: ${p.mensaje}`));
  return { cargada: r.cargada, errores };
}

describe("plantillas de «Nueva página»", () => {
  it("identificador y ruta salen del título, sin acentos y sin repetir", () => {
    expect(idDeTitulo("Clientes activos")).toBe("clientes_activos");
    expect(idDeTitulo("Órdenes de 2027")).toBe("ordenes_de_2027");
    expect(idDeTitulo("2027 ventas")).toBe("ventas");
    expect(propuestaPagina("Clientes", ["clientes"], "lista")).toEqual({ id: "clientes_2", ruta: "/clientes-2" });
    expect(propuestaPagina("Cliente", [], "ficha").ruta).toBe("/cliente/:clave?");
  });

  it("columnas principales: clave, NAME y los siguientes visibles (sin objetos, calculados, empresa ni alta/modificación)", () => {
    expect(columnasPrincipales(CLI)).toEqual(["ID", "NAME", "NIF", "TLF", "EMAIL", "CIUDAD"]);
    expect(camposFicha(CLI)).toEqual(["ID", "NAME", "NIF", "TLF", "EMAIL", "CIUDAD"]);
  });

  it("en blanco: una sección con el título, en su carpeta", () => {
    const [p] = paginasDePlantilla({ tipo: "blanco", titulo: "Inicio", id: "inicio", ruta: "/inicio", carpeta: "General" }, []);
    expect(p).toMatchObject({ id: "inicio", carpeta: "General", raiz: { tipo: "seccion", props: { titulo: "Inicio" } } });
    expect(appCon([p]).errores).toEqual([]);
  });

  it("lista + ficha: dos páginas enlazadas que validan sin errores contra el esquema", () => {
    const hecho = plantilla({ tipo: "listaFicha", titulo: "Clientes", id: "clientes", ruta: "/clientes", carpeta: "Ventas", tabla: CLI }, []);
    const ps = hecho.paginas;
    expect(ps.map((p) => [p.id, p.ruta, p.carpeta])).toEqual([
      ["clientes", "/clientes", "Ventas"],
      ["ficha_clientes", "/ficha-clientes/:clave?", "Ventas"],
    ]);
    // La ruta de la lista no encaja con la de la ficha (por eso la ficha no es /clientes/:clave?).
    expect(encajarRuta("/ficha-clientes/:clave?", "/clientes")).toBeNull();
    const [lista, ficha] = ps;
    // La lista usa una lista reutilizable que abre la ficha con la clave de la fila.
    expect(JSON.stringify(lista)).toContain('"tipo":"lista"');
    const [l] = Object.values(hecho.listas);
    expect(l?.fila.abrir).toBe("ficha_clientes");
    expect(JSON.stringify(ficha)).toContain('"valoresAlta":{"ALT_USR":"usuario.id","MOD_USR":"usuario.id"}');
    const { errores } = appCon(ps, hecho.listas);
    expect(errores).toEqual([]);
  });

  it("ficha sola: sin botón de volver; tras guardar se queda en el registro guardado", () => {
    const [p] = paginasDePlantilla({ tipo: "ficha", titulo: "Cliente", id: "cliente", ruta: "/cliente/:clave?", tabla: CLI }, []);
    expect(JSON.stringify(p)).not.toContain('"volver"');
    expect(JSON.stringify(p)).toContain('{"cmd":"navegar","pagina":"cliente","parametros":{"clave":"#ID"},"reemplazar":true}');
    expect(appCon([p]).errores).toEqual([]);
  });

  it("rutas que chocan: la misma dirección encajaría en las dos", () => {
    expect(rutasChocan("/clientes", "/clientes/:clave?")).toBe(true);
    expect(rutasChocan("/clientes/:id", "/clientes/:clave")).toBe(true);
    expect(rutasChocan("/clientes", "/ficha-clientes/:clave?")).toBe(false);
    expect(rutasChocan("/clientes/:id", "/clientes")).toBe(false);
  });
});

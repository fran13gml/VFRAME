import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { columnasQueOcupa, fuentesDiferidas, generarContenido, pestanasActivas, planInicial, proponerCampos, proponerReparto, validarApp, validarEstructura, type Nodo, type Pagina, type PlanAsistente } from "../src/index.js";
import { esquema } from "./apoyo.js";

const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));

/** Esquema con un puntero a una estática y otro a un maestro (como los dará el inspector). */
function conEnlaces(): EsquemaLock {
  const e = esquema();
  const t = e.tablas[0]!;
  t.campos = t.campos.map((c) => (c.id === "REG_IVA_VTA" ? { ...c, enlace: { tipo: "estatica", tabla: "TIP_IVA" } } : c.id === "PRV" ? { ...c, enlace: { tipo: "maestro", tabla: "ART_M" } } : c));
  e.tablasEstaticas = [{ id: "TIP_IVA", nombre: "Tipos de IVA", items: [{ id: "G", nombre: "General" }, { id: "R", nombre: "Reducido" }, { id: "S", nombre: "Superreducido" }] }];
  e.roles.diseno!.tablasEstaticas = ["TIP_IVA"];
  e.roles.admin!.tablasEstaticas = ["TIP_IVA"];
  return e;
}

const paginaCon = (nodos: Nodo[]) => ({
  id: "articulos",
  ruta: "/p/:clave?",
  fuentes: { registro: { tipo: "registro", tabla: "ART_M", clave: "param.clave", campoClave: "ID" } },
  conexiones: [],
  manejadores: {},
  raiz: { id: "principal", tipo: "seccion", hijos: [{ id: "ficha", tipo: "formulario", props: { fuente: "registro" }, hijos: nodos }] },
});
const errores = (nodos: Nodo[], e: EsquemaLock) => {
  const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: paginaCon(nodos) }]);
  return [...r.problemas, ...(r.cargada ? validarApp(r.cargada, e) : [])].filter((x) => x.nivel === "error").map((x) => `${x.donde}: ${x.mensaje}`);
};

describe("asistente: propuesta de campos", () => {
  const e = conEnlaces();
  const t = e.tablas[0]!;
  it("marca los normales y deja fuera clave, técnicos, calculados y objetos que no son imagen", () => {
    const p = proponerCampos(t, e);
    const de = (id: string) => p.find((x) => x.campo === id)!;
    expect(de("NAME").incluido).toBe(true);
    expect(de("ID").incluido).toBe(false);
    expect(de("ID").motivo).toMatch(/Clave/);
    expect(de("ALT_USR").incluido).toBe(false);
    expect(de("EMP").incluido).toBe(false);
    expect(de("EXS_DIS").control).toBe("dato");
    expect(de("EXS_DIS").incluido).toBe(false);
    expect(de("IMG").control).toBe("imagen");
    expect(de("DSC").controles).toEqual(["dato"]);
    expect(p.filter((x) => x.incluido).length).toBeLessThanOrEqual(16);
  });
  it("propone el control por tipo y por enlace (estática con pocas → opciones; maestro → buscador)", () => {
    const p = proponerCampos(t, e);
    const de = (id: string) => p.find((x) => x.campo === id)!;
    expect(de("BAJ_MIN").control).toBe("interruptor");
    expect(de("REG_IVA_VTA").control).toBe("opciones");
    expect(de("PRV").control).toBe("buscadorMaestro");
    expect(de("NAME").ancho).toBe("largo");
    expect(de("UND").ancho).toBe("corto");
    expect(proponerCampos(t, e, "consulta").find((x) => x.campo === "NAME")!.control).toBe("dato");
  });
  it("anchos: columnas que ocupa según el bloque", () => {
    expect([1, 2, 3, 4].map((n) => columnasQueOcupa("fila", n))).toEqual([1, 2, 3, 4]);
    expect(columnasQueOcupa("medio", 4)).toBe(2);
    expect(columnasQueOcupa("corto", 3)).toBe(1);
    expect(columnasQueOcupa("largo", 2)).toBe(2);
  });
});

describe("asistente: reparto", () => {
  const e = conEnlaces();
  const t = e.tablas[0]!;
  const campos = ["NAME", "REF", "PVP", "PVP_TPV", "INV_VAL_FCH", "PRV", "REG_IVA_VTA", "BAJ_MIN"].map((campo) => ({ campo, control: proponerCampos(t, e).find((x) => x.campo === campo)!.control, ancho: "medio" as const }));
  it("por tipo: generales, importes, relaciones; los de un campo van a generales", () => {
    const b = proponerReparto(campos, t, "tipo", "pasos");
    expect(b.map((x) => x.titulo)).toEqual(["Datos generales", "Importes y cantidades", "Relaciones"]);
    expect(b[0]!.campos).toContain("INV_VAL_FCH"); // la única fecha
    expect(b[1]!.campos).toEqual(["PVP", "PVP_TPV"]);
  });
  it("por prefijo: PVP_* juntos con título conocido", () => {
    const b = proponerReparto(campos, t, "prefijo", "grupos");
    expect(b.find((x) => x.titulo === "Precios")!.campos).toEqual(["PVP", "PVP_TPV"]);
    expect(b[0]!.titulo).toBe("Datos generales");
  });
  it("ficha o sin propuesta: un bloque con todo", () => {
    expect(proponerReparto(campos, t, "tipo", "ficha")).toHaveLength(1);
    expect(proponerReparto(campos, t, "ninguno", "pasos")[0]!.campos).toHaveLength(campos.length);
  });
});

describe("asistente: generación (definición normal y válida)", () => {
  const e = conEnlaces();
  const t = e.tablas[0]!;
  for (const forma of ["ficha", "grupos", "pestanas", "acordeon", "pasos"] as const) {
    it(`${forma}: sin errores de validación`, () => {
      const plan = planInicial(t, e, forma, "tipo");
      plan.campos.push({ campo: "PRV", control: "buscadorMaestro", ancho: "medio" }, { campo: "REG_IVA_VTA", control: "opciones", ancho: "medio", obligatorio: true });
      plan.bloques[plan.bloques.length - 1]!.campos.push("PRV", "REG_IVA_VTA");
      const r = generarContenido(plan, t, e, ["principal", "ficha"]);
      expect(r.avisos).toEqual([]);
      expect(errores(r.nodos, e)).toEqual([]);
    });
  }
  it("pasos: un paso por bloque y el resumen al final; anchos y obligatorios", () => {
    const plan: PlanAsistente = {
      tabla: "ART_M",
      uso: "alta",
      campos: [
        { campo: "NAME", control: "campo", ancho: "fila", obligatorio: true, etiqueta: "Nombre" },
        { campo: "REF", control: "campo", ancho: "corto" },
        { campo: "PVP", control: "campo", ancho: "corto" },
      ],
      forma: "pasos",
      bloques: [
        { id: "datos", titulo: "Datos", campos: ["NAME", "REF"], columnas: 2 },
        { id: "precios", titulo: "Precios", campos: ["PVP"], columnas: 1, etiquetas: "izquierda" },
      ],
      resumen: true,
      pasos: { indicador: "barra", validarAlAvanzar: true, permitirSaltar: false, textoFinalizar: "Dar de alta" },
    };
    const [pasos] = generarContenido(plan, t, e).nodos;
    expect(pasos!.tipo).toBe("pasos");
    expect(pasos!.props).toEqual({ indicador: "barra", permitirSaltar: false, textoFinalizar: "Dar de alta" });
    expect(pasos!.hijos!.map((h) => h.props?.titulo)).toEqual(["Datos", "Precios", "Resumen y confirmar"]);
    expect(pasos!.hijos![2]!.props?.resumen).toBe(true);
    const nombre = pasos!.hijos![0]!.hijos![0]!.hijos![0]!;
    expect(nombre).toMatchObject({ tipo: "campo", props: { campo: "NAME", etiqueta: "Nombre" }, obligatorioSi: "true", tamano: { columnas: 2 } });
    expect(pasos!.hijos![1]!.hijos![0]!.props).toEqual({ tipo: "vertical", etiquetas: "izquierda" });
  });
  it("no repite ids ocupados; sin tabla destino conocida, el combo va como campo con aviso", () => {
    const plan = planInicial(t, esquema(), "ficha");
    plan.campos.push({ campo: "FAM", control: "combo", ancho: "medio" });
    plan.bloques[0]!.campos.push("FAM");
    const r = generarContenido(plan, t, esquema(), ["campo_name"]);
    const ids: string[] = [];
    const ver = (n: Nodo) => (ids.push(n.id), (n.hijos ?? []).forEach(ver));
    r.nodos.forEach(ver);
    expect(ids).toContain("campo_name_2");
    expect(r.avisos.join()).toMatch(/FAM/);
  });
});

describe("asistente: formulario reutilizable con imagen", () => {
  it("una imagen de un campo dentro de un formulario con tabla es válida (su contenido es el de una ficha)", () => {
    const e = conEnlaces();
    const plan = planInicial(e.tablas[0]!, e, "pasos", "tipo");
    expect(plan.campos.some((c) => c.control === "imagen")).toBe(true);
    const f = { id: "altaArt", tabla: "ART_M", raiz: { id: "altaArtRaiz", tipo: "layout", props: { tipo: "vertical" }, hijos: generarContenido(plan, e.tablas[0]!, e, ["altaArtRaiz"]).nodos } };
    const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: { ...paginaCon([]), raiz: { id: "principal", tipo: "seccion" } } }, { fichero: "formularios/altaArt.json", datos: f }]);
    const errs = [...r.problemas, ...validarApp(r.cargada!, e)].filter((x) => x.nivel === "error").map((x) => `${x.donde}: ${x.mensaje}`);
    expect(errs).toEqual([]);
  });
});

describe("pasos: paso activo y datos", () => {
  const pg = {
    id: "x",
    ruta: "/x",
    fuentes: { a: { tipo: "lista", tabla: "ART_M" } },
    variables: {},
    manejadores: {},
    conexiones: [],
    raiz: { id: "r", tipo: "seccion", hijos: [{ id: "ps", tipo: "pasos", hijos: [{ id: "p1", tipo: "paso", props: { titulo: "1" } }, { id: "p2", tipo: "paso", props: { titulo: "2" }, hijos: [{ id: "ra", tipo: "rejilla", props: { fuente: "a" } }] }] }] },
  } as unknown as Pagina;
  it("el primero, o el de la URL; nunca difiere datos (todos los pasos están pintados)", () => {
    expect(pestanasActivas(pg, {}, null).get("ps")).toBe("p1");
    expect(pestanasActivas(pg, { "ps.t": "p2" }, null).get("ps")).toBe("p2");
    expect(pestanasActivas(pg, { "ps.t": "zz" }, null).get("ps")).toBe("p1");
    expect([...fuentesDiferidas(pg, {}, null).omitir]).toEqual([]);
  });
});

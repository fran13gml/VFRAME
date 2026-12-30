import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  camposLeeProcesar,
  compilarFormula,
  ejecutarManejador,
  ErrorManejador,
  peticionProcesar,
  validarApp as validar,
  validarEstructura,
  type Anfitrion,
  type ApiRejilla,
  type Instruccion,
} from "../src/index.js";
import { esquema } from "./apoyo.js";

/** Interfaz: Procesar de Velneo («Interfaz: Procesar» + «Modificar campo»). */

type Ficha = { clave: number; registro: Record<string, unknown> };

function entorno(o: { fichas: Ficha[]; seleccion?: number[]; enCurso?: number | null; total?: number; fallarGrabar?: boolean }) {
  const log: string[] = [];
  const grabados: unknown[] = [];
  const lecturas: unknown[] = [];
  const rj: ApiRejilla = {
    fuente: "arts",
    fila: () => (o.enCurso == null ? null : { registro: { ID: o.enCurso }, posicion: 0, clave: o.enCurso }),
    irA: () => false,
    seleccion: () => o.seleccion ?? [],
    ponerSeleccion: () => {},
    seleccionarPagina: () => {},
  };
  const a = {
    mensaje: async (t: string) => void log.push(`mensaje: ${t}`),
    notificar: () => {},
    preguntar: async () => true,
    cargando: async (_t: string, f: () => Promise<unknown>) => f(),
    control: () => {},
    soloLectura: () => {},
    refrescar: async (f: string[]) => void log.push(`refrescar ${f.join(",")}`),
    navegar: () => {},
    volver: () => {},
    abrirUrl: () => {},
    copiar: async () => {},
    esperar: async () => {},
    ejecutarProceso: async () => ({ valor: null, variables: {} }),
    setSesion: async () => {},
    cerrarSesion: async () => {},
    rejilla: (c: string) => (c === "rj" ? rj : null),
    procesarRejilla: async (_p: unknown, q: { fase: string; claves?: unknown[]; offset?: number; cambios?: unknown[] }) => {
      if (q.fase === "leer") {
        lecturas.push(q.claves ?? q.offset);
        if (q.claves) return { fichas: o.fichas.filter((f) => q.claves!.includes(f.clave)).map((f) => ({ clave: f.clave, registro: { ...f.registro } })) };
        const desde = q.offset ?? 0;
        return { fichas: o.fichas.slice(desde, desde + 500).map((f) => ({ clave: f.clave, registro: { ...f.registro } })), hayMas: desde + 500 < (o.total ?? o.fichas.length), total: o.total ?? o.fichas.length };
      }
      if (o.fallarGrabar) throw new ErrorManejador("No se pudieron modificar 1 de 2 (2: bloqueado)");
      grabados.push(...(q.cambios ?? []));
      return { hechas: q.cambios?.length ?? 0 };
    },
  } as unknown as Anfitrion;
  const correr = (instrucciones: Instruccion[], variables: Record<string, { tipo: string }> = {}) =>
    ejecutarManejador("M", null, { manejadores: { M: { lenguaje: "velneo", variables: variables as never, instrucciones } }, variablesPagina: {}, valores: { usuario: { rol: "admin" } }, anfitrion: a });
  return { log, grabados, lecturas, correr };
}

const arts = (n: number): Ficha[] => Array.from({ length: n }, (_, k) => ({ clave: k + 1, registro: { ID: k + 1, NAME: `A${k + 1}`, PVP: 10 * (k + 1), FAM: k % 2 ? "VTA" : "SUM" } }));

describe("Procesar rejilla en el intérprete", () => {
  it("seleccionadas: #CAMPO de cada ficha, Modificar campo con su propio valor, #CAMPO ya da el nuevo, todo se graba al final", async () => {
    const x = entorno({ fichas: arts(3), seleccion: [1, 3] });
    const r = await x.correr([
      {
        cmd: "procesarRejilla",
        control: "rj",
        fichas: "seleccionadas",
        cuerpo: [
          { cmd: "modificarCampo", valores: { PVP: "#PVP * 1.5", NAME: "#NAME + '*'" } },
          { cmd: "mensaje", texto: "#NAME + ' ' + #PVP" },
        ],
        siOk: [{ cmd: "mensaje", texto: "'hecho'" }],
      },
    ]);
    expect(r.error).toBeNull();
    expect(x.log).toEqual(["mensaje: A1* 15", "mensaje: A3* 45", "refrescar arts", "mensaje: hecho"]);
    expect(x.grabados).toEqual([
      { clave: 1, valores: { PVP: 15, NAME: "A1*" } },
      { clave: 3, valores: { PVP: 45, NAME: "A3*" } },
    ]);
  });
  it("todas: lee de 500 en 500 lo que ve el usuario; con condición solo graba las que cambian; Siguiente vuelta y Salir", async () => {
    const x = entorno({ fichas: arts(1200) });
    await x.correr([
      {
        cmd: "procesarRejilla",
        control: "rj",
        fichas: "todas",
        cuerpo: [
          { cmd: "si", condicion: "#ID > 1100", cuerpo: [{ cmd: "salirBucle" }] },
          { cmd: "si", condicion: "#FAM = 'VTA'", cuerpo: [{ cmd: "siguienteVuelta" }] },
          { cmd: "modificarCampo", valores: { FAM: "'REV'" } },
        ],
      },
    ]);
    expect(x.lecturas).toEqual([0, 500, 1000]);
    expect(x.grabados).toHaveLength(550); // las impares hasta la 1100
    expect(x.grabados[0]).toEqual({ clave: 1, valores: { FAM: "REV" } });
  });
  it("más de 10.000: no recorre nada y va por «Si falla»", async () => {
    const x = entorno({ fichas: arts(10), total: 12_000 });
    await x.correr([{ cmd: "procesarRejilla", control: "rj", fichas: "todas", cuerpo: [{ cmd: "modificarCampo", valores: { PVP: "0" } }], siError: [{ cmd: "mensaje", texto: "error.mensaje" }] }]);
    expect(x.log[0]).toMatch(/12000 fichas; «Procesar» llega a 10000/);
    expect(x.grabados).toEqual([]);
  });
  it("Cancelar dentro: no se graba nada; sin selección: «sinFilas»", async () => {
    const x = entorno({ fichas: arts(3), seleccion: [1, 2, 3] });
    const r = await x.correr([{ cmd: "procesarRejilla", control: "rj", cuerpo: [{ cmd: "modificarCampo", valores: { PVP: "0" } }, { cmd: "si", condicion: "#ID = 2", cuerpo: [{ cmd: "cancelar" }] }] }]);
    expect(r.cancelado).toBe(true);
    expect(x.grabados).toEqual([]);
    const y = entorno({ fichas: arts(3) });
    expect((await y.correr([{ cmd: "procesarRejilla", control: "rj", cuerpo: [] }])).error?.codigo).toBe("sinFilas");
  });
  it("en curso; fallo al grabar: refresca y va por «Si falla»; Modificar campo fuera de un Procesar es un error", async () => {
    const x = entorno({ fichas: arts(3), enCurso: 2, fallarGrabar: true });
    await x.correr([{ cmd: "procesarRejilla", control: "rj", fichas: "enCurso", cuerpo: [{ cmd: "modificarCampo", valores: { PVP: "1" } }], siError: [{ cmd: "mensaje", texto: "error.mensaje" }] }]);
    expect(x.lecturas).toEqual([[2]]);
    expect(x.log).toEqual(["refrescar arts", "mensaje: No se pudieron modificar 1 de 2 (2: bloqueado)"]);
    const r = await x.correr([{ cmd: "modificarCampo", valores: { PVP: "1" } }]);
    expect(r.error?.mensaje).toMatch(/va dentro de «Interfaz: Procesar» o en un evento de una ficha/);
  });
});

describe("Eliminar ficha dentro de Procesar", () => {
  it("borra al terminar; una ficha borrada no se modifica; el servidor solo lo acepta si la subrama lo tiene", async () => {
    const x = entorno({ fichas: arts(3), seleccion: [1, 2, 3] });
    const grabaciones: unknown[] = [];
    await x.correr([
      {
        cmd: "procesarRejilla",
        control: "rj",
        cuerpo: [{ cmd: "modificarCampo", valores: { PVP: "0" } }, { cmd: "si", condicion: "#ID = 2", cuerpo: [{ cmd: "eliminarFicha" }] }],
      },
    ]);
    void grabaciones;
    expect(x.grabados).toEqual([
      { clave: 1, valores: { PVP: 0 } },
      { clave: 3, valores: { PVP: 0 } },
    ]);
    const pagina = { raiz: { id: "r", tipo: "seccion", hijos: [{ id: "rj", tipo: "rejilla", props: { fuente: "arts" } }] }, fuentes: { arts: { tabla: "ART_M" } } } as never;
    const sin: Instruccion = { cmd: "procesarRejilla", control: "rj", cuerpo: [{ cmd: "modificarCampo", valores: { PVP: "0" } }] };
    const con: Instruccion = { cmd: "procesarRejilla", control: "rj", cuerpo: [{ cmd: "eliminarFicha" }] };
    expect(peticionProcesar(pagina, sin, { fase: "grabar", fuente: "arts", cambios: [], eliminar: [2] })).toMatchObject({ ok: false });
    expect(peticionProcesar(pagina, con, { fase: "grabar", fuente: "arts", cambios: [], eliminar: [2, "2", { x: 1 }] })).toEqual({ ok: true, peticion: { fase: "grabar", tabla: "ART_M", fuente: "arts", cambios: [], eliminar: [2] } });
  });
});

describe("peticionProcesar: rejilla, tabla y campos de la definición", () => {
  const pagina = {
    raiz: { id: "r", tipo: "seccion", hijos: [{ id: "rj", tipo: "rejilla", props: { fuente: "arts" } }, { id: "t", tipo: "texto" }] },
    fuentes: { arts: { tabla: "ART_M" }, ajena: { tabla: "SECRETA" } },
  } as never;
  const sel: Instruccion = { cmd: "procesarRejilla", control: "rj", fichas: "seleccionadas", cuerpo: [{ cmd: "si", condicion: "#FAM.NAME = 'x'", cuerpo: [{ cmd: "modificarCampo", valores: { PVP: "#PVP * 2" } }] }] };
  it("leer por claves o por bloques; grabar solo los campos de sus «Modificar campo»", () => {
    expect(peticionProcesar(pagina, sel, { fase: "leer", fuente: "arts", claves: [1, "1", 2, { x: 1 }] })).toEqual({ ok: true, peticion: { fase: "leer", tabla: "ART_M", fuente: "arts", claves: [1, 2] } });
    expect(peticionProcesar(pagina, sel, { fase: "leer", fuente: "arts" })).toMatchObject({ ok: false });
    expect(peticionProcesar(pagina, { ...sel, fichas: "todas" }, { fase: "leer", fuente: "arts", offset: 500 })).toEqual({ ok: true, peticion: { fase: "leer", tabla: "ART_M", fuente: "arts", claves: null, offset: 500 } });
    expect(peticionProcesar(pagina, { ...sel, fichas: "todas" }, { fase: "leer", fuente: "arts", offset: 10_000 })).toMatchObject({ ok: false });
    expect(peticionProcesar(pagina, { ...sel, fichas: "todas" }, { fase: "leer", fuente: "arts", offset: 7 })).toMatchObject({ ok: false });
    expect(peticionProcesar(pagina, sel, { fase: "leer", fuente: "ajena", claves: [1] })).toMatchObject({ ok: false });
    expect(peticionProcesar(pagina, sel, { fase: "grabar", fuente: "arts", cambios: [{ clave: 1, valores: { PVP: 3 } }, { clave: 1, valores: { PVP: 4 } }] })).toEqual({
      ok: true,
      peticion: { fase: "grabar", tabla: "ART_M", fuente: "arts", cambios: [{ clave: 1, valores: { PVP: 3 } }], eliminar: [] },
    });
    expect(peticionProcesar(pagina, sel, { fase: "grabar", fuente: "arts", cambios: [{ clave: 1, valores: { COSTE: 0 } }] })).toMatchObject({ ok: false, motivo: expect.stringMatching(/COSTE no se modifica/) });
    expect(peticionProcesar(pagina, sel, { fase: "grabar", fuente: "arts", cambios: Array.from({ length: 501 }, (_, k) => ({ clave: k + 1, valores: { PVP: 1 } })) })).toMatchObject({ ok: false });
  });
  it("campos que lee: los #CAMPO de la subrama (sin navegar) y los que graba", () => {
    const deFormula = (t: string) => {
      const c = compilarFormula(t);
      return c.ok ? c.dependencias.campos : [];
    };
    expect([...camposLeeProcesar(sel, deFormula)].sort()).toEqual(["FAM", "PVP"]);
  });
});

describe("validador de Procesar y Modificar campo", () => {
  const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
  const errores = (instrucciones: Instruccion[], seleccion = "varias") => {
    const pagina = {
      id: "articulos",
      ruta: "/",
      fuentes: { arts: { tipo: "lista", tabla: "ART_M" } },
      conexiones: [{ control: "b", senal: "alPulsar", manejador: "M" }],
      manejadores: { M: { lenguaje: "velneo", variables: {}, instrucciones } },
      raiz: { id: "r", tipo: "seccion", hijos: [{ id: "rj", tipo: "rejilla", props: { fuente: "arts", columnas: ["NAME"], seleccion } }, { id: "b", tipo: "boton", props: { texto: "B" } }] },
    };
    const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: pagina }]);
    return [...r.problemas, ...(r.cargada ? validar(r.cargada, esquema()) : [])].filter((x) => x.nivel === "error").map((x) => x.mensaje);
  };
  it("dentro del Procesar: #CAMPO de la tabla de la rejilla y campos que existen; fuera, error", () => {
    expect(errores([{ cmd: "procesarRejilla", control: "rj", fichas: "todas", cuerpo: [{ cmd: "si", condicion: "#PVP > 0", cuerpo: [{ cmd: "modificarCampo", valores: { PVP: "#PVP * 2" } }] }, { cmd: "salirBucle" }] }])).toEqual([]);
    expect(errores([{ cmd: "procesarRejilla", control: "rj", fichas: "todas", cuerpo: [{ cmd: "modificarCampo", valores: { NO_EXISTE: "1" } }] }]).join()).toMatch(/ART_M no tiene el campo NO_EXISTE/);
    expect(errores([{ cmd: "modificarCampo", valores: { PVP: "1" } }]).join()).toMatch(/va dentro de «Por cada ficha»/);
    expect(errores([{ cmd: "eliminarFicha" }]).join()).toMatch(/solo vale dentro/);
    expect(errores([{ cmd: "procesarRejilla", control: "rj", fichas: "seleccionadas", cuerpo: [] }], "ninguna").join()).toMatch(/no tiene selección/);
    expect(errores([{ cmd: "procesarRejilla", control: "rj", fichas: "todas", cuerpo: [], siOk: [{ cmd: "salirBucle" }] }]).join()).toMatch(/solo tiene sentido dentro de un bucle/);
  });
});

describe("subramas en el editor: tipo (color), ayuda, vacías y guías", () => {
  it("cada camino con su tipo, en todos los comandos; las líneas saben en qué subramas están", async () => {
    const { lineasVelneo, tipoSubrama } = await import("../src/index.js");
    expect([tipoSubrama("procesarRejilla", "cuerpo"), tipoSubrama("procesarRejilla", "siOk"), tipoSubrama("procesarRejilla", "siError")]).toEqual(["repite", "bien", "mal"]);
    expect([tipoSubrama("leerRegistro", "siNo"), tipoSubrama("pregunta", "no"), tipoSubrama("sino", "cuerpo"), tipoSubrama("abrirObjeto", "alRecibir")]).toEqual(["mal", "otro", "otro", "otro"]);
    const l = lineasVelneo([{ cmd: "procesarRejilla", control: "rj", cuerpo: [{ cmd: "si", condicion: "1", cuerpo: [{ cmd: "rem", texto: "x" }] }], siOk: [] }]);
    const cab = l.filter((x) => x.cabecera);
    expect(cab.map((x) => [x.texto, x.tipo, !!x.vacia])).toEqual([
      ["Por cada ficha:", "repite", false],
      ["Al terminar:", "bien", true],
      ["Si falla:", "mal", true],
    ]);
    expect(cab[0]!.ayuda).toMatch(/#CAMPO = esa ficha/);
    const rem = l.find((x) => x.texto.startsWith("Rem") || x.texto.startsWith("//"))!;
    expect(rem.guias).toEqual([{ nivel: 1, tipo: "repite" }, { nivel: 3, tipo: "bien" }]);
  });
});

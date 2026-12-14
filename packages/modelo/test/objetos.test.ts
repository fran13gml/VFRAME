import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  aplicarOperaciones,
  ejecutarManejador,
  ErrorManejador,
  interfazObjeto,
  operacionesRenombrarVariable,
  renombrarEnFormula,
  subramasDe,
  usosDeObjeto,
  validarApp,
  validarEstructura,
  type Anfitrion,
  type ControlVentana,
  type EntornoEjecucion,
  type EspecVentana,
  type Instruccion,
  type Manejador,
} from "../src/index.js";
import { esquema } from "./apoyo.js";

/** Anfitrión con ventanas simuladas: cada página abierta responde según `guion`. */
function anfitrion(guion: (spec: EspecVentana, emitir: (s: Record<string, unknown>) => Promise<void>) => Promise<{ aceptado: boolean; salidas: Record<string, unknown> }>, servidor?: Anfitrion["objetoServidor"]) {
  const log: string[] = [];
  const nada = async () => {};
  const a: Anfitrion = {
    mensaje: async (t) => void log.push(`mensaje ${t}`),
    notificar: (t, tipo) => void log.push(`notificar ${tipo}: ${t}`),
    preguntar: async () => true,
    cargando: async (_t, f) => f(),
    control: nada as never,
    soloLectura: nada as never,
    refrescar: nada,
    navegar: nada as never,
    volver: nada as never,
    abrirUrl: nada as never,
    copiar: nada,
    esperar: nada,
    ejecutarProceso: async () => ({ valor: null, variables: {} }),
    setSesion: nada,
    cerrarSesion: nada,
    abrirPagina: (spec, alRecibir): ControlVentana => {
      log.push(`abrir ${spec.pagina} ${spec.modo} ${JSON.stringify(spec.entradas)}`);
      return { fin: guion(spec, alRecibir), set: (k, v) => void log.push(`set ${k}=${String(v)}`), cerrar: () => void log.push("cerrar") };
    },
    ...(servidor ? { objetoServidor: servidor } : {}),
  };
  return { a, log };
}
async function correr(instrucciones: Instruccion[], a: Anfitrion, locales: Manejador["variables"] = {}) {
  const e: EntornoEjecucion = { manejadores: { M: { lenguaje: "velneo", variables: locales, instrucciones } }, variablesPagina: {}, valores: { usuario: { rol: "admin" } }, anfitrion: a };
  const r = await ejecutarManejador("M", null, e);
  return r;
}
const txt = { tipo: "texto" } as const;

describe("objetos: Abrir objeto (página)", () => {
  it("acepta: salidas a variables locales y «Si acepta»", async () => {
    const { a, log } = anfitrion(async () => ({ aceptado: true, salidas: { ELEGIDO: "A7", OTRA: 1 } }));
    await correr(
      [
        { cmd: "abrirObjeto", pagina: "elegir", modo: "ventana", entradas: { FAMILIA: "'F1'", clave: "3" }, salidas: { ELEGIDO: "ART" }, siAcepta: [{ cmd: "mensaje", texto: "'ok ' + ART" }], siCancela: [{ cmd: "mensaje", texto: "'no'" }] },
      ],
      a,
      { ART: txt },
    );
    expect(log).toEqual(['abrir elegir ventana {"FAMILIA":"F1","clave":3}', "mensaje ok A7"]);
  });
  it("cancela: «Si cancela»; emitir: «Al recibir» cada vez sin cerrar", async () => {
    const { a, log } = anfitrion(async (_s, emitir) => {
      await emitir({ ELEGIDO: "uno" });
      await emitir({ ELEGIDO: "dos" });
      return { aceptado: false, salidas: {} };
    });
    await correr([{ cmd: "abrirObjeto", pagina: "elegir", modo: "panel", salidas: { ELEGIDO: "X" }, alRecibir: [{ cmd: "mensaje", texto: "'llega ' + X" }], siCancela: [{ cmd: "mensaje", texto: "'cerrado'" }] }], a, { X: txt });
    expect(log.slice(1)).toEqual(["mensaje llega uno", "mensaje llega dos", "mensaje cerrado"]);
  });
  it("vista: no espera (el manejador sigue) y su rama llega al cerrarse", async () => {
    let cerrar!: (r: { aceptado: boolean; salidas: Record<string, unknown> }) => void;
    const { a, log } = anfitrion(() => new Promise((r) => (cerrar = r)));
    await correr([{ cmd: "abrirObjeto", pagina: "ver", modo: "vista", siAcepta: [{ cmd: "mensaje", texto: "'cerrada'" }] }, { cmd: "mensaje", texto: "'sigo'" }], a);
    expect(log).toEqual(["abrir ver vista {}", "mensaje sigo"]);
    cerrar({ aceptado: true, salidas: {} });
    await new Promise((r) => setTimeout(r, 0));
    expect(log.at(-1)).toBe("mensaje cerrada");
  });
});

describe("objetos: nivel Velneo (manejador de objeto)", () => {
  it("Crear + Set + Añadir ficha + Disparar + Get, con variable de OK", async () => {
    const { a, log } = anfitrion(async (s) => ({ aceptado: true, salidas: { TOTAL_SEL: Object.keys(s.entradas).length } }));
    await correr(
      [
        { cmd: "crearManejadorObjeto", manejador: "SEL", pagina: "elegir", modo: "ventana" },
        { cmd: "setVariableObjeto", manejador: "SEL", variable: "FAMILIA", valor: "'F2'" },
        { cmd: "anadirFichaObjeto", manejador: "SEL", valor: "'{}'" },
        { cmd: "dispararObjeto", manejador: "SEL", ok: "OK" },
        { cmd: "getVariableObjeto", manejador: "SEL", variable: "TOTAL_SEL", destino: "N" },
        { cmd: "mensaje", texto: "'' + OK + '/' + N" },
      ],
      a,
      { OK: { tipo: "numero" }, N: { tipo: "numero" } },
    );
    expect(log).toEqual(['abrir elegir ventana {"FAMILIA":"F2","$ficha":"{}"}', "mensaje 1/2"]);
  });
  it("sin crear el manejador: error claro", async () => {
    const { a, log } = anfitrion(async () => ({ aceptado: true, salidas: {} }));
    const r = await correr([{ cmd: "dispararObjeto", manejador: "NO" }], a);
    expect(r.error?.mensaje).toMatch(/No hay ningún manejador de objeto «NO»/);
    expect(log[0]).toMatch(/notificar error/);
  });
});

describe("objetos: procesos y búsquedas", () => {
  it("proceso: entradas → variables; salidas y RETORNO; fallo → «Si cancela» con error", async () => {
    let peticiones = 0;
    const { a, log } = anfitrion(
      async () => ({ aceptado: true, salidas: {} }),
      async (_p, entradas) => {
        if (++peticiones === 2) throw new ErrorManejador("Velneo dice que no", 400);
        return { valor: "ok", variables: { RES: Number(entradas.CANT) * 2 } };
      },
    );
    await correr(
      [
        { cmd: "abrirObjeto", tipoObjeto: "proceso", proceso: "DOBLE", entradas: { CANT: "21" }, salidas: { RES: "R", RETORNO: "T" }, siAcepta: [{ cmd: "mensaje", texto: "T + ' ' + R" }] },
        { cmd: "abrirObjeto", tipoObjeto: "proceso", proceso: "DOBLE", siCancela: [{ cmd: "mensaje", texto: "'falló: ' + error.mensaje" }] },
      ],
      a,
      { R: { tipo: "numero" }, T: txt },
    );
    expect(log).toEqual(["mensaje ok 42", "mensaje falló: Velneo dice que no"]);
  });
  it("búsqueda: REGISTROS y TOTAL", async () => {
    const { a, log } = anfitrion(async () => ({ aceptado: true, salidas: {} }), async () => ({ valor: null, variables: {}, registros: [{ ID: 1 }, { ID: 2 }], total: 37 }));
    await correr([{ cmd: "abrirObjeto", tipoObjeto: "busqueda", busqueda: "EXS_ALT", salidas: { TOTAL: "N" }, siAcepta: [{ cmd: "mensaje", texto: "'' + N" }] }], a, { N: { tipo: "numero" } });
    expect(log).toEqual(["mensaje 37"]);
  });
});

describe("objetos: dentro de la página abierta", () => {
  it("Aceptar devuelve las salidas y termina el manejador; fuera de una ventana, error", async () => {
    const enviados: unknown[] = [];
    const { a } = anfitrion(async () => ({ aceptado: true, salidas: {} }));
    a.ventana = { aceptar: (s) => void enviados.push(["aceptar", s]), cancelar: () => void enviados.push("cancelar"), emitir: (s) => void enviados.push(["emitir", s]) };
    const e: EntornoEjecucion = {
      manejadores: { M: { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "set", variable: "ELEGIDO", valor: "'A1'" }, { cmd: "emitir" }, { cmd: "aceptarVentana" }, { cmd: "mensaje", texto: "'no llega'" }] } },
      variablesPagina: { ELEGIDO: "", INTERNA: 5 },
      declaracionesPagina: { ELEGIDO: { tipo: "texto", salida: true } as never, INTERNA: { tipo: "numero" } as never },
      valores: { usuario: { rol: "admin" } },
      anfitrion: a,
    };
    await ejecutarManejador("M", null, e);
    expect(enviados).toEqual([["emitir", { ELEGIDO: "A1" }], ["aceptar", { ELEGIDO: "A1" }]]);
    a.ventana = null;
    const r = await ejecutarManejador("M", null, { ...e, anfitrion: a });
    expect(r.error?.mensaje).toMatch(/no está abierta como objeto/);
  });
});

// ---------------------------------------------------------------- validador, usos y renombrar

const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
const elegir = {
  id: "elegir",
  ruta: "/elegir/:fam?",
  fuentes: {},
  variables: { FAMILIA: { tipo: "texto", entrada: true, obligatoria: true }, ELEGIDO: { tipo: "texto", salida: true }, INTERNA: { tipo: "numero" } },
  conexiones: [{ control: "ok", senal: "alPulsar", manejador: "ACEPTAR" }],
  manejadores: { ACEPTAR: { lenguaje: "velneo", instrucciones: [{ cmd: "set", variable: "ELEGIDO", valor: "FAMILIA + '-1'" }, { cmd: "aceptarVentana" }] } },
  raiz: { id: "r", tipo: "seccion", hijos: [{ id: "ok", tipo: "boton", props: { texto: "Elegir" }, visibleSi: "FAMILIA != ''" }] },
};
const llamadora = (instrucciones: Instruccion[], variables: Record<string, unknown> = { ART: { tipo: "texto" } }) => ({
  id: "articulos",
  ruta: "/articulos",
  fuentes: {},
  variables,
  conexiones: [{ control: "b", senal: "alPulsar", manejador: "ABRIR" }],
  manejadores: { ABRIR: { lenguaje: "velneo", instrucciones } },
  raiz: { id: "r", tipo: "seccion", hijos: [{ id: "b", tipo: "boton", props: { texto: "Abrir" } }] },
});
const cargar = (inst: Instruccion[], vars?: Record<string, unknown>) => {
  const r = validarEstructura(base, [
    { fichero: "paginas/articulos.json", datos: llamadora(inst, vars) },
    { fichero: "paginas/elegir.json", datos: elegir },
  ]);
  expect(r.problemas.filter((x) => x.nivel === "error").map((x) => x.mensaje)).toEqual([]);
  return r.cargada!;
};
const errores = (inst: Instruccion[], vars?: Record<string, unknown>) =>
  validarApp(cargar(inst, vars), esquema())
    .filter((x) => x.nivel === "error")
    .map((x) => x.mensaje);

describe("objetos: interfaz y validador", () => {
  it("interfaz de una página: parámetros de la ruta y variables de entrada y salida", () => {
    const i = interfazObjeto("pagina", "elegir", [elegir as never], null)!;
    expect(i.entradas.map((x) => `${x.nombre}${x.obligatoria ? "*" : ""}`)).toEqual(["fam", "FAMILIA*"]);
    expect(i.salidas.map((x) => x.nombre)).toEqual(["ELEGIDO"]);
  });
  it("entradas y salidas que no existen, obligatorias que faltan y destinos sin declarar", () => {
    const e = errores([{ cmd: "abrirObjeto", pagina: "elegir", entradas: { NOEXISTE: "1" }, salidas: { INTERNA: "ART", ELEGIDO: "SIN_DECLARAR" } }]);
    expect(e).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/«NOEXISTE» no es una entrada de la página elegir/),
        "elegir necesita la entrada «FAMILIA»",
        expect.stringMatching(/«INTERNA» no es una salida de la página elegir/),
        expect.stringMatching(/SIN_DECLARAR no está declarada/),
      ]),
    );
    expect(errores([{ cmd: "abrirObjeto", pagina: "elegir", entradas: { FAMILIA: "'F'" }, salidas: { ELEGIDO: "ART" } }])).toEqual([]);
  });
  it("nivel Velneo: manejador inexistente y variables que no son entrada o salida", () => {
    const e = errores([
      { cmd: "crearManejadorObjeto", manejador: "SEL", pagina: "elegir" },
      { cmd: "setVariableObjeto", manejador: "SEL", variable: "INTERNA", valor: "1" },
      { cmd: "dispararObjeto", manejador: "SEL" },
      { cmd: "getVariableObjeto", manejador: "SEL", variable: "FAMILIA", destino: "ART" },
      { cmd: "dispararObjeto", manejador: "OTRO" },
    ]);
    expect(e).toEqual(
      expect.arrayContaining([
        "«INTERNA» no es una entrada de la página elegir",
        "«FAMILIA» no es una salida de la página elegir",
        "No hay ningún «Crear manejador de objeto» OTRO en este manejador",
      ]),
    );
  });
  it("proceso como objeto: variables del esquema; una página con tipo proceso no pide la página", () => {
    expect(errores([{ cmd: "abrirObjeto", tipoObjeto: "proceso", proceso: "FWK_PRUEBA", salidas: { RETORNO: "ART" } }])).toEqual([]);
    expect(errores([{ cmd: "abrirObjeto", tipoObjeto: "proceso", proceso: "FWK_PRUEBA", entradas: { NOVAR: "1" } }]).some((m) => /no tiene la variable NOVAR/.test(m))).toBe(true);
  });
});

describe("objetos: ¿quién usa este objeto? y renombrar", () => {
  const inst: Instruccion[] = [
    { cmd: "abrirObjeto", pagina: "elegir", entradas: { FAMILIA: "'F'" }, salidas: { ELEGIDO: "ART" } },
    { cmd: "crearManejadorObjeto", manejador: "SEL", pagina: "elegir" },
    { cmd: "setVariableObjeto", manejador: "SEL", variable: "FAMILIA", valor: "'G'" },
    { cmd: "getVariableObjeto", manejador: "SEL", variable: "ELEGIDO", destino: "ART" },
  ];
  it("usos con sus entradas y salidas", () => {
    const app = cargar(inst);
    const u = usosDeObjeto(app.paginas, "pagina", "elegir", (i) => subramasDe(i).map((x) => x.lista));
    expect(u.map((x) => `${x.pagina}/${x.manejador} ${x.cmd} [${x.entradas}] [${x.salidas}]`)).toEqual(["articulos/ABRIR abrirObjeto [FAMILIA] [ELEGIDO]", "articulos/ABRIR crearManejadorObjeto [FAMILIA] [ELEGIDO]"]);
  });
  it("renombrar una entrada: declaración, fórmulas y condiciones de la página y quien la abre", () => {
    expect(renombrarEnFormula("FAMILIA + 'FAMILIA' + #FAMILIA", "FAMILIA", "FAM")).toBe("FAM + 'FAMILIA' + #FAMILIA");
    const app = cargar(inst);
    const r = aplicarOperaciones(app, operacionesRenombrarVariable(app, "elegir", "FAMILIA", "FAM")).app;
    const el = r.paginas.find((p) => p.id === "elegir")!;
    expect(Object.keys(el.variables)).toEqual(["FAM", "ELEGIDO", "INTERNA"]);
    expect(el.manejadores.ACEPTAR!.instrucciones[0]!.valor).toBe("FAM + '-1'");
    expect(el.raiz.hijos![0]!.visibleSi).toBe("FAM != ''");
    const ar = r.paginas.find((p) => p.id === "articulos")!.manejadores.ABRIR!.instrucciones;
    expect(ar[0]!.entradas).toEqual({ FAM: "'F'" });
    expect(ar[2]!.variable).toBe("FAM");
    expect(validarApp(r, esquema()).filter((x) => x.nivel === "error")).toEqual([]);
  });
});

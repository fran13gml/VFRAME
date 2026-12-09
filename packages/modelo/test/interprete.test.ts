import { describe, expect, it } from "vitest";
import {
  autorizarComando,
  ejecutarManejador,
  ErrorManejador,
  manejadoresParaRol,
  Pagina,
  type Anfitrion,
  type EntornoEjecucion,
  type Instruccion,
  type Manejador,
} from "../src/index.js";

/** Anfitrión de prueba: apunta todo lo que se le pide. */
function anfitrion(procesos: Record<string, (args: Record<string, unknown>) => Record<string, unknown>> = {}, respuestas: boolean[] = []) {
  const log: string[] = [];
  const a: Anfitrion = {
    mensaje: async (t, tipo) => void log.push(`mensaje ${tipo}: ${t}`),
    notificar: (t, tipo) => void log.push(`notificar ${tipo}: ${t}`),
    preguntar: async (t) => {
      log.push(`pregunta: ${t}`);
      return respuestas.shift() ?? true;
    },
    cargando: async (t, f) => {
      log.push(`cargando: ${t}`);
      return f();
    },
    control: (acc, c) => void log.push(`${acc} ${c}`),
    soloLectura: (c, v) => void log.push(`soloLectura ${c} ${v}`),
    refrescar: async (f) => void log.push(`refrescar ${f.join(",")}`),
    navegar: (p, ps) => void log.push(`navegar ${p} ${JSON.stringify(ps)}`),
    volver: () => void log.push("volver"),
    abrirUrl: (u) => void log.push(`abrir ${u}`),
    copiar: async (t) => void log.push(`copiar ${t}`),
    esperar: async (ms) => void log.push(`esperar ${ms}`),
    ejecutarProceso: async (p, args) => {
      log.push(`proceso ${p.cadena.join(">")} @${p.ruta.join(".")} ${JSON.stringify(args)}`);
      const f = procesos[p.cadena.join(">") + "@" + p.ruta.join(".")] ?? procesos["*"];
      if (!f) throw new ErrorManejador("Velneo dice que no", 400);
      return { valor: null, variables: f(args) };
    },
    setSesion: async (_p, v) => void log.push(`setSesion ${v}`),
    cerrarSesion: async () => void log.push("cerrarSesion"),
    traza: (t) => {
      if (t.tipo === "debug") log.push(`debug: ${t.texto}`);
    },
  };
  return { a, log };
}

async function correr(instrucciones: Instruccion[], o: { registro?: Record<string, unknown>; otros?: Record<string, Manejador>; vars?: Record<string, unknown>; a?: Anfitrion; log?: string[] } = {}) {
  const h = o.a ? { a: o.a, log: o.log! } : anfitrion();
  const e: EntornoEjecucion = {
    manejadores: { M: { lenguaje: "velneo", instrucciones }, ...o.otros },
    variablesPagina: o.vars ?? {},
    valores: { param: { id: "7" }, usuario: { rol: "admin" } },
    anfitrion: h.a,
  };
  const r = await ejecutarManejador("M", o.registro ?? null, e);
  return { ...r, log: h.log, vars: e.variablesPagina };
}

describe("intérprete de manejadores", () => {
  it("variables, Si / Si no si / Si no y bucles con salir y siguiente", async () => {
    const r = await correr([
      { cmd: "set", variable: "TOTAL", valor: "0" },
      {
        cmd: "para",
        variable: "I",
        desde: "1",
        hasta: "10",
        cuerpo: [
          { cmd: "si", condicion: "I = 2", cuerpo: [{ cmd: "siguienteVuelta" }] },
          { cmd: "sinoSi", condicion: "I > 4", cuerpo: [{ cmd: "salirBucle" }] },
          { cmd: "sino", cuerpo: [{ cmd: "set", variable: "TOTAL", valor: "TOTAL + I" }] },
        ],
      },
      { cmd: "notificar", texto: "'Total: ' + TOTAL" },
      { cmd: "set", variable: "N", valor: "0" },
      { cmd: "mientras", condicion: "N < 3", cuerpo: [{ cmd: "set", variable: "N", valor: "N + 1" }] },
      { cmd: "debugMensaje", texto: "'N=' + N", desactivada: false },
      { cmd: "notificar", texto: "'nunca'", desactivada: true },
    ]);
    expect(r.log).toEqual(["notificar exito: Total: 8", "debug: N=3"]); // 1 + 3 + 4
  });

  it("variables de página: se comparten y se conservan", async () => {
    const r = await correr([{ cmd: "set", variable: "CONTADOR", valor: "CONTADOR + 1" }], { vars: { CONTADOR: 4 } });
    expect(r.vars).toEqual({ CONTADOR: 5 });
  });

  it("proceso: argumentos con el registro, resultado y «Si va bien»", async () => {
    const { a, log } = anfitrion({ "*": (args) => ({ TXT: `RECIBIDO${args.TXT}` }) });
    await correr(
      [
        {
          cmd: "ejecutarProceso",
          proceso: "FWK_PRUEBA",
          argumentos: { TXT: "#NAME", NUM: "#PVP * 2" },
          resultado: "prueba",
          siOk: [{ cmd: "notificar", texto: "resultado.prueba.variables.TXT" }],
        },
        { cmd: "navegar", pagina: "ficha", parametros: { clave: "#ID" } },
      ],
      { registro: { ID: 3, NAME: "POLLO", PVP: 10 }, a, log },
    );
    expect(log).toEqual(['proceso M @0 {"TXT":"POLLO","NUM":20}', "notificar exito: RECIBIDOPOLLO", 'navegar ficha {"clave":"3"}']);
  });

  it("proceso que falla: «Si falla» con error.mensaje y fin del manejador; sin «Si falla», se avisa y termina", async () => {
    let r = await correr([
      { cmd: "ejecutarProceso", proceso: "P", siError: [{ cmd: "mensaje", texto: "'Ups: ' + error.mensaje + ' (' + error.codigo + ')'", tipo: "error" }] },
      { cmd: "notificar", texto: "'no llega'" },
    ]);
    expect(r.log).toEqual(["proceso M @0 {}", "mensaje error: Ups: Velneo dice que no (400)"]);
    expect(r.error).toBeNull();

    r = await correr([{ cmd: "ejecutarProceso", proceso: "P" }, { cmd: "notificar", texto: "'no llega'" }]);
    expect(r.log).toEqual(["proceso M @0 {}", "notificar error: Velneo dice que no"]);
    expect(r.error).toEqual({ mensaje: "Velneo dice que no", codigo: 400 });
  });

  it("Intentar / Si falla / Al final y Lanzar error", async () => {
    const r = await correr([
      { cmd: "intentar", cuerpo: [{ cmd: "lanzarError", mensaje: "'stock insuficiente'" }, { cmd: "notificar", texto: "'no llega'" }] },
      { cmd: "siFalla", cuerpo: [{ cmd: "notificar", texto: "'Capturado: ' + error.mensaje", tipo: "aviso" }] },
      { cmd: "alFinal", cuerpo: [{ cmd: "notificar", texto: "'siempre'" }] },
      { cmd: "notificar", texto: "'sigue'" },
    ]);
    expect(r.log).toEqual(["notificar aviso: Capturado: stock insuficiente", "notificar exito: siempre", "notificar exito: sigue"]);
  });

  it("Pregunta, Cancelar y Finalizar", async () => {
    const { a, log } = anfitrion({}, [false]);
    const r = await correr(
      [
        { cmd: "pregunta", texto: "'¿Seguro?'", si: [{ cmd: "notificar", texto: "'sí'" }], no: [{ cmd: "cancelar" }] },
        { cmd: "notificar", texto: "'no llega'" },
      ],
      { a, log },
    );
    expect(r.cancelado).toBe(true);
    expect(log).toEqual(["pregunta: ¿Seguro?"]);
    const f = await correr([{ cmd: "finalizar" }, { cmd: "notificar", texto: "'no llega'" }]);
    expect(f.log).toEqual([]);
    expect(f.cancelado).toBe(false);
  });

  it("Ejecutar manejador: mismo registro, sus propias locales; la cadena viaja al servidor", async () => {
    const { a, log } = anfitrion({ "*": () => ({}) });
    await correr(
      [
        { cmd: "set", variable: "X", valor: "1" },
        { cmd: "ejecutarManejador", manejador: "OTRO" },
        { cmd: "notificar", texto: "'X sigue = ' + X" },
      ],
      {
        registro: { NAME: "A" },
        otros: { OTRO: { lenguaje: "velneo", instrucciones: [{ cmd: "set", variable: "X", valor: "2" }, { cmd: "ejecutarProceso", proceso: "P", argumentos: { T: "#NAME" } }, { cmd: "finalizar" }] } },
        a,
        log,
      },
    );
    expect(log).toEqual(['proceso M>OTRO @1 {"T":"A"}', "notificar exito: X sigue = 1"]);
  });

  it("bucles sin fin y manejadores que se llaman sin fin se cortan", async () => {
    let r = await correr([{ cmd: "mientras", condicion: "1", cuerpo: [{ cmd: "rem", texto: "" }] }]);
    expect(r.error?.mensaje).toContain("cortado tras 10000 vueltas");
    r = await correr([{ cmd: "ejecutarManejador", manejador: "M" }]);
    expect(r.error?.mensaje).toBe("Demasiados manejadores llamándose unos a otros");
  });
});

describe("lista blanca del servidor", () => {
  const pagina = Pagina.parse({
    id: "p",
    ruta: "/p",
    raiz: {
      id: "principal",
      tipo: "seccion",
      hijos: [
        { id: "b", tipo: "boton", props: { texto: "B" } },
        { id: "secreto", tipo: "boton", roles: ["jefe"], props: { texto: "S" } },
        { id: "r", tipo: "rejilla", props: { fuente: "f", columnas: ["ID"], accionesFila: [{ id: "a", texto: "A" }, { id: "solojefe", texto: "J", roles: ["jefe"] }] } },
      ],
    },
    manejadores: {
      B: { instrucciones: [{ cmd: "ejecutarManejador", manejador: "COMUN" }, { cmd: "ejecutarProceso", proceso: "P1", desactivada: true }] },
      COMUN: { instrucciones: [{ cmd: "si", condicion: "1", cuerpo: [{ cmd: "ejecutarProceso", proceso: "P2" }] }] },
      S: { instrucciones: [{ cmd: "ejecutarProceso", proceso: "SECRETO" }] },
      J: { instrucciones: [{ cmd: "ejecutarProceso", proceso: "J" }] },
      HUERFANO: { instrucciones: [{ cmd: "ejecutarProceso", proceso: "H" }] },
    },
    conexiones: [
      { control: "b", senal: "alPulsar", manejador: "B" },
      { control: "secreto", senal: "alPulsar", manejador: "S" },
      { control: "r", subcontrol: "solojefe", senal: "alPulsar", manejador: "J" },
    ],
  });
  const ok = (r: ReturnType<typeof autorizarComando>) => (r.ok ? r.instruccion.proceso : r.motivo);
  const pedir = (control: string, cadena: string[], ruta: (number | string)[], subcontrol?: string) =>
    autorizarComando(pagina, "admin", { conexion: { control, senal: "alPulsar", ...(subcontrol ? { subcontrol } : {}) }, cadena, ruta }, ["ejecutarProceso"]);

  it("solo instrucciones que existen, activas, del comando pedido y en manejadores alcanzables", () => {
    expect(ok(pedir("b", ["B", "COMUN"], [0, "cuerpo", 0]))).toBe("P2");
    expect(ok(pedir("b", ["B"], [1]))).toBe("La acción no existe en la página"); // desactivada
    expect(ok(pedir("b", ["B"], [0]))).toBe("La acción no existe en la página"); // no es un proceso
    expect(ok(pedir("b", ["HUERFANO"], [0]))).toBe("La acción no existe en la página"); // no conectado a b
    expect(ok(pedir("b", ["B", "HUERFANO"], [0]))).toBe("La acción no existe en la página"); // B no lo llama
    expect(ok(pedir("b", ["B", "COMUN"], [0, "otra", 0]))).toBe("La acción no existe en la página");
  });

  it("respeta los roles del control y de la acción de fila", () => {
    expect(ok(pedir("secreto", ["S"], [0]))).toBe("No tienes permiso para esta acción");
    expect(ok(pedir("r", ["J"], [0], "solojefe"))).toBe("No tienes permiso para esta acción");
  });

  it("al navegador solo van los manejadores que el rol puede disparar", () => {
    const m = manejadoresParaRol(pagina, "admin");
    expect(Object.keys(m.manejadores).sort()).toEqual(["B", "COMUN"]);
    expect(m.conexiones.map((c) => c.manejador)).toEqual(["B"]);
    expect(Object.keys(manejadoresParaRol(pagina, "jefe").manejadores).sort()).toEqual(["B", "COMUN", "J", "S"]);
  });
});

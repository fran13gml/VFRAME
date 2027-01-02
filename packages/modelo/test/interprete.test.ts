import { describe, expect, it } from "vitest";
import {
  migrarApp,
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

async function correr(instrucciones: Instruccion[], o: { locales?: Manejador["variables"]; registro?: Record<string, unknown>; otros?: Record<string, Manejador>; vars?: Record<string, unknown>; a?: Anfitrion; log?: string[] } = {}) {
  const h = o.a ? { a: o.a, log: o.log! } : anfitrion();
  const e: EntornoEjecucion = {
    manejadores: { M: { lenguaje: "velneo", variables: o.locales ?? {}, instrucciones }, ...o.otros },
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
        condicion: "I <= 10",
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

  it("proceso que falla: «Si falla» con error.mensaje y SIGUE (como Velneo; Finalizar para parar); sin «Si falla», se avisa y termina", async () => {
    let r = await correr([
      { cmd: "ejecutarProceso", proceso: "P", siError: [{ cmd: "mensaje", texto: "'Ups: ' + error.mensaje + ' (' + error.codigo + ')'", tipo: "error" }] },
      { cmd: "notificar", texto: "'sigue'" },
    ]);
    expect(r.log).toEqual(["proceso M @0 {}", "mensaje error: Ups: Velneo dice que no (400)", "notificar exito: sigue"]);
    expect(r.error).toBeNull();
    r = await correr([
      { cmd: "ejecutarProceso", proceso: "P", siError: [{ cmd: "mensaje", texto: "'Ups'" }, { cmd: "finalizar" }] },
      { cmd: "notificar", texto: "'no llega'" },
    ]);
    expect(r.log).toEqual(["proceso M @0 {}", "mensaje info: Ups"]);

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
        otros: { OTRO: { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "set", variable: "X", valor: "2" }, { cmd: "ejecutarProceso", proceso: "P", argumentos: { T: "#NAME" } }, { cmd: "finalizar" }] } },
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

describe("variables con tipo, listas y JSON", () => {
  it("las locales nacen vacías de su tipo y al asignar se convierten (como Velneo)", async () => {
    const r = await correr(
      [
        { cmd: "notificar", texto: "'[' + TXT + '] ' + N + ' ' + listCount(L) + ' ' + jsonStringify(O)" },
        { cmd: "set", variable: "TXT", valor: "5 * 2" },
        { cmd: "set", variable: "N", valor: "'7'" },
        { cmd: "notificar", texto: "TXT + N" },
      ],
      { locales: { TXT: { tipo: "texto" }, N: { tipo: "numero" }, L: { tipo: "lista" }, O: { tipo: "objeto" } } },
    );
    expect(r.log).toEqual(["notificar exito: [] 0 0 {}", "notificar exito: 107"]);
  });

  it("comandos de listas y JSON, y funciones para leer dentro", async () => {
    const r = await correr(
      [
        { cmd: "set", variable: "LINEAS", valor: "jsonParse('[{\"COD\":\"B\",\"CANT\":2},{\"COD\":\"A\",\"CANT\":0}]')" },
        { cmd: "anadirALista", variable: "LINEAS", valor: "objNew('COD', 'C', 'CANT', 5)" },
        { cmd: "filtrarLista", variable: "LINEAS", elemento: "LIN", condicion: "jsonGet(LIN, 'CANT') > 0" },
        { cmd: "ordenarLista", variable: "LINEAS", ruta: "'CANT'", descendente: true },
        { cmd: "notificar", texto: "listJoin(listField(LINEAS, 'COD'), '-') + ' suman ' + listSum(LINEAS, 'CANT')" },
        { cmd: "ponerPropiedad", variable: "PED", ruta: "'cliente.nombre'", valor: "'ANA'" },
        { cmd: "ponerPropiedad", variable: "PED", ruta: "'lineas'", valor: "LINEAS" },
        { cmd: "quitarDeLista", variable: "LINEAS", posicion: "-1" },
        { cmd: "notificar", texto: "jsonGet(PED, 'cliente.nombre') + ' ' + jsonGet(PED, 'lineas[1].COD') + ' ' + listCount(LINEAS)" },
        { cmd: "paraCada", variable: "LIN", lista: "LINEAS", cuerpo: [{ cmd: "debugMensaje", texto: "jsonStringify(LIN)" }] },
      ],
      { locales: { LINEAS: { tipo: "lista", elemento: "objeto" }, LIN: { tipo: "objeto" }, PED: { tipo: "objeto" } } },
    );
    expect(r.log).toEqual(['notificar exito: C-B suman 7', "notificar exito: ANA B 1", 'debug: {"COD":"C","CANT":5}']);
  });

  it("listas y objetos viajan a los procesos como JSON", async () => {
    const { a, log } = anfitrion({ "*": () => ({}) });
    await correr([{ cmd: "ejecutarProceso", proceso: "P", argumentos: { JSON: "L" } }], { locales: { L: { tipo: "lista" } }, a, log });
    expect(log).toEqual(['proceso M @0 {"JSON":"[]"}']);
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

  it("For como el de Velneo: valor inicial, condición e incremento (negativo, por defecto 1; el cuerpo puede cambiar la variable)", async () => {
    const vuelta = (desde: string, condicion: string, paso?: string, extra: Instruccion[] = []) =>
      correr([{ cmd: "para", variable: "I", desde, condicion, ...(paso === undefined ? {} : { paso }), cuerpo: [{ cmd: "debugMensaje", texto: "I" }, ...extra] }], { locales: { I: { tipo: "numero" } } });
    expect((await vuelta("0", "I < 3")).log).toEqual(["debug: 0", "debug: 1", "debug: 2"]);
    expect((await vuelta("5", "I >= 1", "-2")).log).toEqual(["debug: 5", "debug: 3", "debug: 1"]);
    // El cuerpo cambia la variable: cuenta (como en Velneo).
    expect((await vuelta("1", "I <= 10", "1", [{ cmd: "set", variable: "I", valor: "I * 3" }])).log).toEqual(["debug: 1", "debug: 4"]);
    // Condición que no se cumple de entrada: ninguna vuelta.
    expect((await vuelta("9", "I < 3")).log).toEqual([]);
    expect((await vuelta("0", "I < 3", "0")).error?.mensaje).toContain("incremento de 0");
  });
});

describe("migración 0.4 → 0.5: For con condición", () => {
  it("«hasta» pasa a condición; con paso negativo, >=; con paso calculado, aviso", () => {
    const pagina = {
      id: "p",
      manejadores: {
        M: {
          lenguaje: "velneo",
          variables: {},
          instrucciones: [
            { cmd: "para", variable: "I", desde: "1", hasta: "#N", cuerpo: [{ cmd: "para", variable: "J", desde: "9", hasta: "0", paso: "-1", cuerpo: [] }] },
            { cmd: "para", variable: "K", desde: "1", hasta: "5", paso: "$P", cuerpo: [] },
          ],
        },
      },
    };
    const r = migrarApp({ app: { modelo: "0.4", id: "x" }, paginas: [{ fichero: "paginas/p.json", datos: pagina }] });
    expect(r.error).toBeNull();
    expect(r.aplicadas).toEqual(["0.4 → 0.5"]);
    const ins = (r.app.paginas[0]!.datos as typeof pagina).manejadores.M.instrucciones as Record<string, unknown>[];
    expect(ins[0]).toMatchObject({ condicion: "I <= (#N)" });
    expect(ins[0]).not.toHaveProperty("hasta");
    expect((ins[0]!.cuerpo as Record<string, unknown>[])[0]).toMatchObject({ condicion: "J >= (0)", paso: "-1" });
    expect(ins[1]).toMatchObject({ condicion: "K <= (5)" });
    expect(r.avisos.join(" ")).toContain("3 bucles");
    expect(r.avisos.join(" ")).toContain("Revisa la condición de este For (K)");
  });

  it("«Informe de la app» abre /vf-informe/<id> con sus parámetros (y _imprimir=1 para imprimir)", async () => {
    const r = await correr([
      { cmd: "informeApp", informe: "albaran", parametros: { pedido: "param.id", nota: "'a b'" }, destino: "ver" },
      { cmd: "informeApp", informe: "albaran", parametros: {}, destino: "imprimir" },
    ]);
    expect(r.log).toContain("abrir /vf-informe/albaran?pedido=7&nota=a+b");
    expect(r.log).toContain("abrir /vf-informe/albaran?_imprimir=1");
    const lote = await correr([{ cmd: "informeApp", informe: "albaran", parametros: { pedido: "listNew(1, 2, 3)" }, destino: "pdf" }]);
    expect(lote.log).toContain("abrir /api/vf-informe/albaran?pedido=1&pedido=2&pedido=3&formato=pdf&descargar=1");
  });
});

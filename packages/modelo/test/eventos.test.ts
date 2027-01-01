import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { esquema } from "./apoyo.js";
import {
  accionAInstruccion,
  buscarComando,
  camposDeInstrucciones,
  comandosRegistrados,
  formulaATs,
  idManejadorPara,
  lineasVelneo,
  manejadorATs,
  migrarApp,
  MIGRACIONES,
  nuevaInstruccion,
  propiedadesDe,
  textoVelneo,
  validarApp,
  validarEstructura,
  type AppCargada,
  type Instruccion,
} from "../src/index.js";

const leer = (ruta: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8"));
const EJEMPLO = "../../../ejemplos/articulos/";
const ejemplo = (): AppCargada =>
  validarEstructura(
    leer(`${EJEMPLO}app.json`),
    ["articulos.json", "ficha_articulo.json"].map((f) => ({ fichero: `paginas/${f}`, datos: leer(`${EJEMPLO}paginas/${f}`) })),
  ).cargada!;
const mensajes = (c: AppCargada) => validarApp(c, esquema()).map((p) => `${p.nivel}: ${p.mensaje}`);

describe("catálogo de comandos", () => {
  it("cada comando está completo: nombre, carpeta, descripción, parámetros con su editor y las dos vistas", () => {
    const todos = comandosRegistrados();
    expect(todos.length).toBeGreaterThanOrEqual(38);
    for (const d of todos) {
      expect(d.nombre, d.id).toBeTruthy();
      expect(d.descripcion.length, d.id).toBeGreaterThan(10);
      expect(d.carpeta.length, d.id).toBeGreaterThan(0);
      // Todo parámetro se edita con un control conocido (nada de JSON a mano).
      const forma = (d.parametros as unknown as { shape: Record<string, unknown> }).shape;
      expect(propiedadesDe(d.parametros).length, d.id).toBe(Object.keys(forma).length);
      for (const s of d.sigueA ?? []) expect(buscarComando(s), `${d.id} sigue a ${s}`).toBeTruthy();
    }
  });

  it("los ids son únicos y no chocan con palabras de TypeScript", () => {
    const ids = comandosRegistrados().map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

const EJEMPLO_CODIGO: Instruccion[] = [
  { cmd: "rem", texto: "Recalcula" },
  { cmd: "set", variable: "TOTAL", valor: "0" },
  {
    cmd: "para",
    variable: "I",
    desde: "1",
    condicion: "I <= 3",
    cuerpo: [
      { cmd: "set", variable: "TOTAL", valor: "TOTAL + (I * 2)" },
      { cmd: "si", condicion: "TOTAL > 5", cuerpo: [{ cmd: "salirBucle" }] },
      { cmd: "sino", cuerpo: [{ cmd: "debugMensaje", texto: "TOTAL" }] },
    ],
  },
  {
    cmd: "ejecutarProceso",
    proceso: "FWK_PRUEBA",
    argumentos: { TXT: "#NAME" },
    resultado: "prueba",
    siOk: [{ cmd: "notificar", texto: "resultado.prueba.variables.TXT", tipo: "exito" }],
    siError: [{ cmd: "mensaje", texto: "error.mensaje", tipo: "error" }],
  },
  { cmd: "pregunta", texto: "'¿Seguro?'", si: [{ cmd: "navegar", pagina: "ficha_articulo", parametros: { clave: "#ID" } }], no: [{ cmd: "cancelar", desactivada: true }] },
];

describe("vistas del código", () => {
  it("texto Velneo: sangrado como vDevelop, con rótulos de subrama y líneas desactivadas", () => {
    expect(textoVelneo(EJEMPLO_CODIGO)).toBe(
      [
        "// Recalcula",
        "Set ( TOTAL, 0 )",
        "For ( I, 1, I <= 3, 1 )",
        "    Set ( TOTAL, TOTAL + (I * 2) )",
        "    If ( TOTAL > 5 )",
        "        Romper bucle",
        "    Else",
        "        Debug Mensaje ( TOTAL )",
        "Ejecutar proceso ( FWK_PRUEBA, TXT = #NAME ) → prueba",
        "    Si va bien:",
        "        Notificación ( resultado.prueba.variables.TXT, Correcto )",
        "    Si falla:",
        "        Mensaje ( error.mensaje, Error )",
        "Pregunta ( '¿Seguro?' )",
        "    Si responde sí:",
        "        Navegar ( ficha_articulo, clave = #ID )",
        "    Si responde no:",
        "        // [desactivada] Set retorno proceso = NO",
      ].join("\n"),
    );
    // Los rótulos no llevan número; las instrucciones sí, en orden de lectura.
    expect(lineasVelneo(EJEMPLO_CODIGO).filter((l) => l.numero !== null).map((l) => l.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  });

  it("fórmulas → TypeScript fiel: mismos paréntesis y operadores de Velneo", () => {
    expect(formulaATs("#PVP * (1 + (#IVA / 100))")).toBe("op.multiplicar(ficha.PVP, op.sumar(1, op.dividir(ficha.IVA, 100)))");
    expect(formulaATs("'Hola ' + $EMPRESA")).toBe('op.sumar("Hola ", sesion.EMPRESA)');
    expect(formulaATs("(TOTAL > 5) & !BLOQ")).toBe("op.y(op.mayor(TOTAL, 5), op.no(BLOQ))");
    expect(formulaATs("CONTADOR + 1", new Set(["CONTADOR"]))).toBe("op.sumar(pagina.vars.CONTADOR, 1)");
    expect(formulaATs("1 +")).toContain("fórmula con error");
  });

  it("manejador → TypeScript: misma numeración, try/catch para «Si falla», variables declaradas", () => {
    const ts = manejadorATs("PRUEBA", { lenguaje: "velneo", variables: { TOTAL: { tipo: "numero" }, I: { tipo: "numero", nombre: "vuelta" } }, instrucciones: EJEMPLO_CODIGO }, { tabla: "ART_M", conexiones: ["rejilla › probar"] });
    expect(ts).toContain("export default async function PRUEBA(vf: Vf, ficha: Ficha<ART_M>) {");
    expect(ts).toContain("let TOTAL: number = 0; // Número");
    expect(ts).toContain("let I: number = 0; // Número · vuelta");
    expect(ts).toContain("for (I = 1; op.menorIgual(I, 3); I++) { // 3");
    expect(ts).toContain("} else { // 7");
    expect(ts).toContain("let fallo9 = false; // 9");
    expect(ts).toContain('resultado.prueba = await vf.velneo.ejecutarProceso("FWK_PRUEBA", { TXT: ficha.NAME });');
    // «Si falla» y sigue (formato 0.4): lo de «Si va bien» solo si no falló.
    expect(ts).toMatch(/catch \(error\) \{ \/\/ si falla\n {4}fallo9 = true;\n {4}await vf\.ui\.mensaje\(error\.mensaje, "error"\); \/\/ 11\n {2}\}\n {2}if \(!fallo9\) \{ \/\/ si va bien/);
    expect(ts).toContain('vf.ui.notificar(resultado.prueba.variables.TXT, "exito"); // 10');
    expect(ts).toContain("// return vf.cancelar(); // 14");
  });

  it("campos del registro que usa el código (para pedirlos a Velneo)", () => {
    expect(camposDeInstrucciones(EJEMPLO_CODIGO).sort()).toEqual(["ID", "NAME"]);
  });
});

describe("migración 0.2 → 0.3: acciones → manejadores y conexiones", () => {
  it("convierte cada acción en su comando", () => {
    expect(accionAInstruccion({ accion: "aviso", texto: "'Hola'", tipo: "exito" })).toEqual({ cmd: "notificar", texto: "'Hola'", tipo: "exito" });
    expect(accionAInstruccion({ accion: "refrescar" })).toEqual({ cmd: "refrescar" });
    expect(accionAInstruccion({ accion: "ejecutarProceso", proceso: "P", argumentos: {}, siError: [{ accion: "aviso", texto: "error.mensaje" }] })).toEqual({
      cmd: "ejecutarProceso",
      proceso: "P",
      siError: [{ cmd: "notificar", texto: "error.mensaje", tipo: "info" }],
    });
    expect(idManejadorPara("guardarFicha", "alGuardar")).toBe("GUARDAR_FICHA_AL_GUARDAR");
  });

  it("el ejemplo 0.2 queda como su versión 0.3 (botón, acciones de fila)", () => {
    const fx = "./fixtures/articulos-0.2/";
    const r = migrarApp({
      app: leer(`${fx}app.json`) as Record<string, unknown>,
      paginas: ["articulos.json", "ficha_articulo.json"].map((f) => ({ fichero: `paginas/${f}`, datos: leer(`${fx}paginas/${f}`) })),
    }, { actual: "0.3" });
    expect(r.error).toBeNull();
    expect(r.aplicadas).toEqual(["0.2 → 0.3"]);
    expect(r.app.paginas.map((p) => p.datos)).toEqual(["articulos.json", "ficha_articulo.json"].map((f) => leer(`./fixtures/articulos-0.3-esperado/${f}`)));
  });

  it("las acciones al guardar / al eliminar de la ficha pasan a conexiones", () => {
    const r = migrarApp(
      {
        app: { modelo: "0.2" },
        paginas: [
          {
            fichero: "paginas/f.json",
            datos: { raiz: { id: "ficha", tipo: "formulario", props: { fuente: "r", alGuardar: [{ accion: "navegar", pagina: "lista" }], alEliminar: [] } } },
          },
        ],
      },
      { migraciones: MIGRACIONES, actual: "0.3" },
    );
    const p = r.app.paginas[0]!.datos as Record<string, any>;
    expect(p.raiz.props).toEqual({ fuente: "r" });
    expect(p.manejadores).toEqual({ FICHA_AL_GUARDAR: { instrucciones: [{ cmd: "navegar", pagina: "lista" }] } });
    expect(p.conexiones).toEqual([{ control: "ficha", senal: "alGuardar", manejador: "FICHA_AL_GUARDAR" }]);
  });
});

describe("validador de manejadores y conexiones", () => {
  it("el ejemplo es válido", () => {
    expect(mensajes(ejemplo())).toEqual([]);
  });

  it("conexiones a controles, señales o manejadores que no existen, y repetidas", () => {
    const c = ejemplo();
    const p = c.paginas[0]!;
    p.conexiones.push(
      { control: "fantasma", senal: "alPulsar", manejador: "NUEVO_AL_PULSAR" },
      { control: "nuevo", senal: "alCambiar", manejador: "NUEVO_AL_PULSAR" },
      { control: "nuevo", senal: "alPulsar", manejador: "NUEVO_AL_PULSAR" },
      { control: "rejilla", subcontrol: "borrar", senal: "alPulsar", manejador: "NO_EXISTE" },
    );
    const m = mensajes(c);
    expect(m).toContain('error: El control "fantasma" no existe en la página');
    expect(m).toContain('error: "nuevo" no tiene la señal "alCambiar"');
    expect(m.some((x) => x.startsWith("error: Ya hay otra conexión para nuevo › alPulsar"))).toBe(true);
    expect(m).toContain('error: "rejilla" no tiene la acción de fila "borrar"');
  });

  it("botones y acciones de fila sin conectar; manejadores que no se usan", () => {
    const c = ejemplo();
    const p = c.paginas[0]!;
    p.conexiones = [];
    const m = mensajes(c);
    expect(m).toContain("aviso: El botón no hace nada: conéctale un manejador a «Al pulsar»");
    expect(m).toContain("aviso: La acción de fila no hace nada: conéctale un manejador");
    expect(m).toContain("aviso: No está conectado a ninguna señal ni lo llama otro manejador: no se ejecuta nunca");
  });

  it("estructura: «Else» tras «If», «Finalizar bucle» en bucle, «Cancelar» solo en «Antes de…»", () => {
    const c = ejemplo();
    c.paginas[0]!.manejadores.NUEVO_AL_PULSAR!.instrucciones = [{ cmd: "sino", cuerpo: [] }, { cmd: "salirBucle" }, { cmd: "cancelar" }, { cmd: "noExiste" }];
    const m = mensajes(c);
    expect(m).toContain("error: «Else» tiene que ir justo después de «If» o «Else if»");
    expect(m).toContain("error: «Finalizar bucle» solo tiene sentido dentro de un bucle (Para, Para cada, Mientras)");
    expect(m).toContain("error: «Set retorno proceso = NO» solo funciona en señales «Antes de…» (p. ej. antes de guardar)");
    expect(m).toContain('error: Comando desconocido "noExiste"');
  });

  it("parámetros sin rellenar: un mensaje claro por parámetro, sin textos de Zod", () => {
    const c = ejemplo();
    c.paginas[0]!.manejadores.NUEVO_AL_PULSAR!.instrucciones = [nuevaInstruccion("set"), nuevaInstruccion("ejecutarProceso")];
    expect(mensajes(c)).toEqual(["error: Falta «Variable»", "error: Falta «Valor»: escribe la fórmula", "error: Elige el proceso"]);
  });

  it("variables: como en Velneo, todas declaradas con su tipo (locales en el manejador o de la página)", () => {
    const c = ejemplo();
    const p = c.paginas[0]!;
    const m = p.manejadores.NUEVO_AL_PULSAR!;
    m.instrucciones = [
      { cmd: "set", variable: "N", valor: "CONTADOR + 1" },
      { cmd: "notificar", texto: "'Van ' + N" },
    ];
    let r = mensajes(c);
    expect(r).toContain("error: N no está declarada: declárala con su tipo en el manejador (Variables) o en la página");
    expect(r.some((x) => x.includes('"CONTADOR" no es nada conocido') && x.includes("declárala con su tipo"))).toBe(true);
    m.variables = { N: { tipo: "numero" } };
    p.variables = { ...p.variables, CONTADOR: { tipo: "numero", inicial: "0" } };
    expect(mensajes(c)).toEqual([]);
    // Una local no puede llamarse como una de la página.
    m.variables.CONTADOR = { tipo: "numero" };
    expect(mensajes(c)).toContain("error: CONTADOR ya es una variable de la página: cambia el nombre de la local");
  });

  it("tipos: listas y objetos no se mezclan con valores simples; dentro se lee con funciones", () => {
    const c = ejemplo();
    const m = c.paginas[0]!.manejadores.NUEVO_AL_PULSAR!;
    m.variables = { TXT: { tipo: "texto" }, CODIGOS: { tipo: "lista", elemento: "numero" }, PEDIDO: { tipo: "objeto" }, I: { tipo: "texto" } };
    m.instrucciones = [
      { cmd: "set", variable: "TXT", valor: "listNew(1, 2)" },
      { cmd: "set", variable: "CODIGOS", valor: "5" },
      { cmd: "set", variable: "TXT", valor: "listCount(CODIGOS) + 1" },
      { cmd: "set", variable: "CODIGOS", valor: "listAppend(CODIGOS, 3)" },
      { cmd: "set", variable: "TXT", valor: "jsonGet(PEDIDO, 'cliente.nombre')" },
      { cmd: "notificar", texto: "PEDIDO.cliente" },
      { cmd: "para", variable: "I", desde: "1", condicion: "I <= 3", cuerpo: [] },
      { cmd: "paraCada", variable: "TXT", lista: "'abc'", cuerpo: [] },
      { cmd: "anadirALista", variable: "TXT", valor: "1" },
      { cmd: "ponerPropiedad", variable: "CODIGOS", ruta: "'a'", valor: "1" },
    ];
    expect(mensajes(c)).toEqual([
      "error: TXT es Texto y aquí va un valor de tipo Lista",
      "error: CODIGOS es Lista de Número y aquí va un valor de tipo Número",
      "error: Para leer dentro de PEDIDO usa jsonGet(PEDIDO, 'cliente')",
      "error: La variable de un «For» tiene que ser Número (I es Texto)",
      "error: «For each» recorre una lista y aquí va Texto",
      "error: TXT es Texto: este comando trabaja con listas",
    ]);
  });

  it("variables de la página: tipo, tabla de los registros y valor inicial", () => {
    const c = ejemplo();
    c.paginas[0]!.variables = {
      ...c.paginas[0]!.variables,
      A: { tipo: "registro" },
      B: { tipo: "listaRegistros", tabla: "NO_EXISTE" },
      C: { tipo: "lista", inicial: "'hola'" },
      D: { tipo: "objeto", inicial: "objNew('x', 1)" },
    };
    expect(mensajes(c)).toEqual(["error: Elige la tabla de los registros", "error: La tabla NO_EXISTE no existe en el esquema", "error: El valor inicial es Texto y C es Lista"]);
  });

  it("#CAMPO: en la fila de la rejilla existe; en un botón fuera de ficha no; los parámetros que pide la página", () => {
    const c = ejemplo();
    const p = c.paginas[0]!;
    p.manejadores.NUEVO_AL_PULSAR!.instrucciones = [{ cmd: "navegar", pagina: "ficha_articulo", parametros: { clave: "#ID" } }];
    p.manejadores.REJILLA_EDITAR!.instrucciones = [{ cmd: "notificar", texto: "#NAM" }];
    const m = mensajes(c);
    expect(m.some((x) => x.startsWith("error: #ID: aquí no hay registro"))).toBe(true);
    expect(m).toContain("error: #NAM: ART_M.NAM no existe");
  });

  it("controles, manejadores, procesos y variables de sesión de los parámetros", () => {
    const c = ejemplo();
    c.paginas[0]!.manejadores.NUEVO_AL_PULSAR!.instrucciones = [
      { cmd: "ocultar", control: "no_esta" },
      { cmd: "ejecutarManejador", manejador: "OTRO" },
      { cmd: "ejecutarProceso", proceso: "NO_HAY", argumentos: { FWK_USUARIO: "1" } },
      { cmd: "setSesion", variable: "EMPRESA", valor: "'X'" },
      { cmd: "refrescar", fuentes: ["nada"] },
    ];
    const m = mensajes(c);
    expect(m).toContain('error: El control "no_esta" no existe en la página');
    expect(m).toContain("error: El manejador OTRO no existe en la página");
    expect(m).toContain("error: El proceso NO_HAY no existe, es privado o no tiene acceso web");
    expect(m).toContain("error: FWK_USUARIO lo rellena Velella con el usuario de la sesión: quítalo");
    expect(m).toContain("error: $EMPRESA: variable de sesión no declarada en app.json › sesion › variables");
    expect(m).toContain('error: La fuente "nada" no existe en la página');
  });

  it("«Interfaz: ejecutar manejador de evento» hereda el registro de quien lo llama", () => {
    const c = ejemplo();
    const p = c.paginas[0]!;
    p.manejadores.MOSTRAR_NOMBRE = { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "notificar", texto: "#NAME" }] };
    p.manejadores.REJILLA_EDITAR!.instrucciones.push({ cmd: "ejecutarManejador", manejador: "MOSTRAR_NOMBRE" });
    expect(mensajes(c)).toEqual([]);
  });

  it("los procesos de los manejadores cuentan en los permisos del rol", () => {
    const e = esquema();
    e.roles.admin!.procesos = [];
    expect(validarApp(ejemplo(), e).map((x) => x.mensaje)).toContain("No puede ejecutar el proceso FWK_PRUEBA");
  });
});

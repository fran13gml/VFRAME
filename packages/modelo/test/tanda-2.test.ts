import { coincide, peticionFilas, type ApiRejilla } from "../src/index.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  aCsv,
  autorizarComando,
  calcularSobreLista,
  manejadorATs,
  ejecutarManejador,
  ErrorManejador,
  Pagina,
  peticionDatos,
  validarApp as validar,
  validarEstructura,
  type Anfitrion,
  type EntornoEjecucion,
  type Instruccion,
  type Manejador,
  type RespuestaDatos,
  type ValoresDatos,
} from "../src/index.js";
import { esquema } from "./apoyo.js";

// ---------------------------------------------------------------- anfitrión de prueba

function anfitrion(o: { datos?: (cmd: string, v: ValoresDatos) => RespuestaDatos | Promise<RespuestaDatos>; pedir?: Record<string, unknown> | null; palabra?: boolean } = {}) {
  const log: string[] = [];
  const prefs = new Map<string, unknown>();
  const a: Anfitrion = {
    mensaje: async (t) => void log.push(`mensaje: ${t}`),
    notificar: (t) => void log.push(`notificar: ${t}`),
    preguntar: async () => true,
    cargando: async (_t, f) => f(),
    control: () => {},
    soloLectura: () => {},
    refrescar: async () => {},
    navegar: () => {},
    volver: () => {},
    abrirUrl: () => {},
    copiar: async () => {},
    esperar: async (ms) => void log.push(`esperar ${ms}`),
    ejecutarProceso: async () => ({ valor: null, variables: {} }),
    setSesion: async () => {},
    cerrarSesion: async () => {},
    traza: (t) => {
      if (t.tipo === "debug") log.push(`debug: ${t.texto}`);
    },
    datos: async (p, v) => {
      log.push(`datos @${p.ruta.join(".")} ${JSON.stringify(v)}`);
      if (!o.datos) throw new ErrorManejador("sin datos");
      return o.datos(p.ruta.join("."), v);
    },
    auditar: async (_p, t) => void log.push(`auditar ${t}`),
    pedirDatos: async (spec) => {
      log.push(`pedir ${spec.campos.map((c) => `${c.variable}=${JSON.stringify(c.valor)}`).join(",")}`);
      return o.pedir === undefined ? null : o.pedir;
    },
    confirmarEscribiendo: async (_t, palabra) => {
      log.push(`escribir ${palabra}`);
      return o.palabra ?? false;
    },
    descargarTexto: (n, c) => void log.push(`descargar ${n} ${c.length}`),
    cambiarParametros: (ps, r) => void log.push(`params ${JSON.stringify(ps)} ${r}`),
    preferencias: { leer: (k) => prefs.get(k), guardar: (k, v) => void prefs.set(k, v) },
  };
  return { a, log };
}

async function correr(instrucciones: Instruccion[], variables: Manejador["variables"], h = anfitrion()) {
  const e: EntornoEjecucion = {
    manejadores: { M: { lenguaje: "velneo", variables, instrucciones } },
    variablesPagina: {},
    valores: { usuario: { rol: "admin" } },
    anfitrion: h.a,
  };
  const r = await ejecutarManejador("M", null, e);
  return { ...r, log: h.log };
}

// ---------------------------------------------------------------- petición de datos (lo que el servidor ejecuta)

describe("peticionDatos: estructura de la definición, valores del navegador", () => {
  const lista: Instruccion = {
    cmd: "cargarLista",
    tabla: "ART_M",
    filtros: [
      { campo: "FAM", op: "eq", valor: "FAM" },
      { campo: "PVP", op: "between", valor: "DESDE", hasta: "HASTA" },
      { campo: "NAME", op: "notEmpty" },
    ],
    orden: [{ campo: "NAME" }, { campo: "PVP", descendente: true }],
    campos: ["NAME"],
    variable: "L",
  };
  it("filtros vacíos se omiten; un entre con un lado vacío pasa a mayor o menor", () => {
    const r = peticionDatos(lista, { filtros: ["", [10, ""], null] });
    expect(r).toEqual({ ok: true, peticion: { op: "lista", tabla: "ART_M", filtros: [{ campo: "PVP", op: "gte", valor: 10 }, { campo: "NAME", op: "notEmpty", valor: null }], orden: ["NAME", "-PVP"], campos: ["NAME"], limite: 500 } });
  });
  it("el navegador no puede añadir filtros, campos ni variables que no estén en la definición", () => {
    const r = peticionDatos({ ...lista, limite: 999_999 }, { filtros: ["A", [1, 2], null, "EXTRA"], variables: { X: 1 }, valores: { PVP: 0 } } as ValoresDatos);
    expect(r.ok && r.peticion.op === "lista" && r.peticion.filtros.length).toBe(3);
    expect(r.ok && r.peticion.op === "lista" && r.peticion.limite).toBe(5000);
    const b = peticionDatos({ cmd: "cargarLista", origen: "busqueda", busqueda: "EXS_ALT", variables: { ALM: "A", ART: "B" }, variable: "L" }, { variables: { ALM: "01", ART: "", OTRA: "x" } });
    expect(b).toEqual({ ok: true, peticion: { op: "busqueda", busqueda: "EXS_ALT", tabla: null, variables: { ALM: "01" }, limite: 500 } });
    const m = peticionDatos({ cmd: "modificarRegistro", tabla: "ART_M", clave: "ID", valores: { PVP: "P" } }, { clave: 7, valores: { PVP: 3, NAME: "colado" } });
    expect(m).toEqual({ ok: true, peticion: { op: "modificar", tabla: "ART_M", clave: 7, valores: { PVP: 3 } } });
  });
  it("sin clave no se lee, modifica ni elimina", () => {
    expect(peticionDatos({ cmd: "eliminarRegistro", tabla: "ART_M", clave: "ID" }, { clave: "" }).ok).toBe(false);
  });
});

// ---------------------------------------------------------------- intérprete

describe("comandos de datos en el intérprete", () => {
  it("Cargar lista: valores calculados, lista y total, y «Con la lista» después", async () => {
    const h = anfitrion({ datos: () => ({ registros: [{ ID: 1 }, { ID: 2 }], total: 40 }) });
    const r = await correr(
      [
        { cmd: "set", variable: "FAM", valor: "'01'" },
        {
          cmd: "cargarLista",
          tabla: "ART_M",
          filtros: [{ campo: "FAM", op: "eq", valor: "FAM" }, { campo: "PVP", op: "between", valor: "1", hasta: "2" }, { campo: "NAME", op: "empty" }],
          variable: "L",
          total: "N",
          siOk: [{ cmd: "mensaje", texto: "'n=' + N" }],
        },
      ],
      { FAM: { tipo: "texto" }, L: { tipo: "lista" }, N: { tipo: "numero" } },
      h,
    );
    expect(r.log).toContain('datos @1 {"filtros":["01",[1,2],null]}');
    expect(r.log).toContain("mensaje: n=40");
  });
  it("Leer registro: «Si no existe»; un fallo con «Si falla» termina el manejador", async () => {
    const h = anfitrion({ datos: () => ({ registro: null }) });
    const r = await correr([{ cmd: "leerRegistro", tabla: "ART_M", clave: "7", variable: "R", siNo: [{ cmd: "mensaje", texto: "'no está'" }] }], { R: { tipo: "registro", tabla: "ART_M" } }, h);
    expect(r.log).toContain("mensaje: no está");
    const h2 = anfitrion();
    const r2 = await correr(
      [
        { cmd: "eliminarRegistro", tabla: "ART_M", clave: "7", siError: [{ cmd: "mensaje", texto: "'falló: ' + error.mensaje" }] },
        { cmd: "mensaje", texto: "'no se llega'" },
      ],
      {},
      h2,
    );
    expect(r2.log).toContain("mensaje: falló: sin datos");
    expect(r2.log).not.toContain("mensaje: no se llega");
  });
  it("¿Ya existe? y Alta con registro creado", async () => {
    const h = anfitrion({ datos: (ruta) => (ruta === "0" ? { existe: true } : { registro: { ID: 9 } }) });
    const r = await correr(
      [
        { cmd: "existeRegistro", tabla: "ART_M", filtros: [{ campo: "NAME", op: "eq", valor: "'x'" }], variable: "E" },
        { cmd: "crearRegistro", tabla: "ART_M", valores: { NAME: "'x'" }, variable: "R", siOk: [{ cmd: "si", condicion: "E", cuerpo: [{ cmd: "mensaje", texto: "'existe y alta ' + R.ID" }] }] },
      ],
      { E: { tipo: "booleano" }, R: { tipo: "objeto" } },
      h,
    );
    expect(r.log).toContain('datos @1 {"valores":{"NAME":"x"}}');
    expect(r.log.at(-1)).toBe("mensaje: existe y alta 9");
  });
});

describe("tanda 2: listas, JSON, flujo, diálogos", () => {
  it("cortar, invertir, partir y calcular", async () => {
    const r = await correr(
      [
        { cmd: "set", variable: "L", valor: "jsonParse('[1, 2, 3, 4, 5]')" },
        { cmd: "cortarLista", variable: "L", desde: "1", cuantos: "3" },
        { cmd: "invertirLista", variable: "L" },
        { cmd: "partirLista", variable: "L", tamano: "2", destino: "T" },
        { cmd: "calcularLista", variable: "L", operacion: "suma", destino: "S" },
        { cmd: "generarJson", valor: "L", variable: "J1" },
        { cmd: "generarJson", valor: "T", variable: "J2" },
        { cmd: "mensaje", texto: "J1 + ' ' + J2 + ' ' + S" },
      ],
      { L: { tipo: "lista" }, T: { tipo: "lista" }, S: { tipo: "numero" }, J1: { tipo: "texto" }, J2: { tipo: "texto" } },
    );
    expect(r.log.at(-1)).toBe("mensaje: [4,3,2] [[4,3],[2]] 9");
  });
  it("calcular sobre propiedades y CSV seguro", () => {
    const l = [{ IMP: 10 }, { IMP: "2,5" }, { IMP: null }, { IMP: 7 }];
    expect(calcularSobreLista(l, "suma", "IMP")).toBe(19.5);
    expect(calcularSobreLista(l, "cuenta", "IMP")).toBe(3);
    expect(calcularSobreLista(l, "maximo", "IMP")).toBe(10);
    expect(calcularSobreLista([], "media", "IMP")).toBeNull();
    const csv = aCsv([{ A: "=HYPERLINK()", B: 'di "hola"; ya' }], []);
    expect(csv).toBe('﻿A;B\r\n\'=HYPERLINK();"di ""hola""; ya"');
  });
  it("Leer JSON inválido falla con su código", async () => {
    expect((await correr([{ cmd: "leerJson", texto: "'{no'", variable: "O" }], { O: { tipo: "objeto" } })).error).toMatchObject({ mensaje: expect.stringMatching(/no es JSON válido/), codigo: "json" });
  });
  it("Repetir si falla: reintenta con espera; En paralelo; Con tiempo límite", async () => {
    let n = 0;
    const h = anfitrion({
      datos: () => {
        if (++n < 3) throw new ErrorManejador("caído");
        return { registros: [] };
      },
    });
    const r = await correr([{ cmd: "repetirSiFalla", veces: 3, espera: 50, cuerpo: [{ cmd: "cargarLista", tabla: "ART_M", variable: "L" }] }], { L: { tipo: "lista" } }, h);
    expect(n).toBe(3);
    expect(r.log.filter((x) => x === "esperar 50")).toHaveLength(2);

    const orden: string[] = [];
    const h2 = anfitrion({
      datos: async (ruta) => {
        await new Promise((ok) => setTimeout(ok, ruta.endsWith(".0") ? 30 : 1));
        orden.push(ruta);
        return { registros: [{ ruta }] };
      },
    });
    await correr(
      [
        {
          cmd: "enParalelo",
          cuerpo: [
            { cmd: "cargarLista", tabla: "ART_M", variable: "A" },
            { cmd: "cargarLista", tabla: "ART_M", variable: "B", desactivada: true },
            { cmd: "cargarLista", tabla: "ART_M", variable: "C" },
          ],
        },
      ],
      { A: { tipo: "lista" }, B: { tipo: "lista" }, C: { tipo: "lista" } },
      h2,
    );
    // A la vez: la rápida (línea 2) acaba antes que la lenta (línea 0), y cada una conserva su ruta.
    expect(orden).toEqual(["0.cuerpo.2", "0.cuerpo.0"]);

    const lento = anfitrion({ datos: () => new Promise((ok) => setTimeout(() => ok({ registros: [] }), 400)) });
    expect((await correr([{ cmd: "conTiempoLimite", milisegundos: 100, cuerpo: [{ cmd: "cargarLista", tabla: "ART_M", variable: "L" }] }], { L: { tipo: "lista" } }, lento)).error?.mensaje).toMatch(/Se ha pasado el tiempo/);
  });
  it("Pedir datos: valores iniciales y asignación; Confirmar escribiendo", async () => {
    const h = anfitrion({ pedir: { NOMBRE: "Ana", CANT: 3 } });
    const r = await correr(
      [
        { cmd: "set", variable: "NOMBRE", valor: "'x'" },
        { cmd: "pedirDatos", campos: [{ variable: "NOMBRE", etiqueta: "Nombre", tipo: "texto" }, { variable: "CANT", etiqueta: "Cantidad", tipo: "numero" }], siAcepta: [{ cmd: "mensaje", texto: "NOMBRE + CANT" }] },
        { cmd: "confirmarEscribiendo", texto: "'¿Seguro?'", palabra: "'BORRAR'", siCancela: [{ cmd: "mensaje", texto: "'cancelado'" }] },
      ],
      { NOMBRE: { tipo: "texto" }, CANT: { tipo: "numero" } },
      h,
    );
    expect(r.log).toContain('pedir NOMBRE="x",CANT=0');
    expect(r.log).toContain("mensaje: Ana3");
    expect(r.log).toContain("escribir BORRAR");
    expect(r.log.at(-1)).toBe("mensaje: cancelado");
  });
  it("preferencias, parámetros, exportar y auditoría", async () => {
    const r = await correr(
      [
        { cmd: "guardarPreferencia", clave: "alm", valor: "'02'" },
        { cmd: "leerPreferencia", clave: "alm", variable: "A" },
        { cmd: "leerPreferencia", clave: "otra", variable: "B", defecto: "'def'" },
        { cmd: "cambiarParametros", parametros: [{ nombre: "alm", valor: "A" }, { nombre: "q" }] },
        { cmd: "exportarLista", lista: "listNew(objNew('a', 1))", fichero: "'mis/datos'" },
        { cmd: "registrarAuditoria", texto: "'Imprimió ' + B" },
      ],
      { A: { tipo: "texto" }, B: { tipo: "texto" } },
    );
    expect(r.log).toContain('params {"alm":"02","q":null} true');
    expect(r.log).toContain("descargar mis-datos.csv 5");
    expect(r.log).toContain("auditar Imprimió def");
  });
});

// ---------------------------------------------------------------- validador y servidor

describe("tanda 2: validador, código y autorización", () => {
  const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
  const pagina = (instrucciones: Instruccion[], variables: Manejador["variables"] = {}) => ({
    id: "articulos",
    ruta: "/",
    fuentes: {},
    conexiones: [{ control: "b", senal: "alPulsar", manejador: "M" }],
    manejadores: { M: { lenguaje: "velneo", variables, instrucciones } },
    raiz: { id: "r", tipo: "seccion", hijos: [{ id: "b", tipo: "boton", props: { texto: "B" } }] },
  });
  const errores = (instrucciones: Instruccion[], variables: Manejador["variables"] = {}, app = base) => {
    const r = validarEstructura(app, [{ fichero: "paginas/articulos.json", datos: pagina(instrucciones, variables) }]);
    return [...r.problemas, ...(r.cargada ? validar(r.cargada, esquema()) : [])].filter((x) => x.nivel === "error").map((x) => x.mensaje);
  };
  it("tabla, campos, operadores y tipos de destino", () => {
    expect(errores([{ cmd: "cargarLista", tabla: "ART_M", filtros: [{ campo: "NAME", op: "contains", valor: "'a'" }], orden: [{ campo: "NAME" }], variable: "L" }], { L: { tipo: "listaRegistros", tabla: "ART_M" } })).toEqual([]);
    expect(errores([{ cmd: "cargarLista", tabla: "ART_M", filtros: [{ campo: "NOPE", op: "eq" }], variable: "L" }], { L: { tipo: "texto" } })).toEqual(
      expect.arrayContaining([expect.stringMatching(/no tiene el campo NOPE/), expect.stringMatching(/Falta el valor/), expect.stringMatching(/L es .* y aquí va una lista/)]),
    );
    expect(errores([{ cmd: "cargarLista", tabla: "OTRA", variable: "L" }], { L: { tipo: "lista" } })).toEqual(expect.arrayContaining([expect.stringMatching(/OTRA no existe/)]));
    expect(errores([{ cmd: "existeRegistro", tabla: "ART_M", filtros: [], variable: "E" }], { E: { tipo: "numero" } })[0]).toMatch(/Sí\/No/);
    expect(errores([{ cmd: "crearRegistro", tabla: "ART_M", valores: {} }])[0]).toMatch(/al menos un campo/);
  });
  it("desde búsqueda: la tabla de la tabla no cuenta, la búsqueda sí", () => {
    const e = errores([{ cmd: "cargarLista", origen: "busqueda", tabla: "NOPE", busqueda: "NOEXISTE", variable: "L" }], { L: { tipo: "lista" } });
    expect(e.join("|")).toMatch(/búsqueda NOEXISTE no existe/);
    expect(e.join("|")).not.toMatch(/NOPE/);
  });
  it("permisos por rol: escrituras de manejador", () => {
    const sinBorrar = structuredClone(base);
    const lock = esquema();
    lock.roles.admin!.tablas.ART_M = ["GET", "POST"];
    const r = validarEstructura(sinBorrar, [{ fichero: "paginas/articulos.json", datos: pagina([{ cmd: "eliminarRegistro", tabla: "ART_M", clave: "'1'" }]) }]);
    const msgs = validar(r.cargada!, lock).filter((x) => x.nivel === "error").map((x) => x.mensaje);
    expect(msgs.some((m) => /No puede eliminar en ART_M \(manejador M\)/.test(m))).toBe(true);
    expect(msgs.some((m) => /modificar/.test(m))).toBe(false);
  });
  it("código: try/catch y «Si no existe»", () => {
    const ts = manejadorATs("M", { lenguaje: "velneo", variables: { R: { tipo: "registro", tabla: "ART_M" } }, instrucciones: [{ cmd: "leerRegistro", tabla: "ART_M", clave: "'1'", variable: "R", siNo: [{ cmd: "mensaje", texto: "'no'" }], siOk: [{ cmd: "mensaje", texto: "'sí'" }] }] });
    expect(ts).toMatch(/R = await vf\.datos\.leer\("ART_M", "1"\);/);
    expect(ts).toMatch(/if \(!R\) \{ \/\/ si no existe/);
  });
  it("el servidor solo acepta comandos de datos que existen en la definición", () => {
    const p = Pagina.parse(pagina([{ cmd: "cargarLista", tabla: "ART_M", variable: "L" }], { L: { tipo: "lista" } }));
    const conexion = { control: "b", senal: "alPulsar" };
    expect(autorizarComando(p, "admin", { conexion, cadena: ["M"], ruta: [0] }, ["cargarLista"]).ok).toBe(true);
    expect(autorizarComando(p, "admin", { conexion, cadena: ["M"], ruta: [0] }, ["ejecutarProceso"]).ok).toBe(false);
    expect(autorizarComando(p, "admin", { conexion, cadena: ["M"], ruta: [1] }, ["cargarLista"]).ok).toBe(false);
  });
});

// ---------------------------------------------------------------- segunda parte: rejillas, Según y listas


function rejillaFalsa(filas: Record<string, unknown>[]) {
  let foco: number | null = null;
  let sel: (string | number)[] = [];
  const api: ApiRejilla = {
    fuente: "arts",
    fila: () => (foco === null ? null : { registro: filas[foco]!, posicion: foco, clave: filas[foco]!.ID as number }),
    irA: (n) => {
      const k = n < 0 ? filas.length + n : n;
      if (k < 0 || k >= filas.length) return false;
      foco = k;
      return true;
    },
    seleccion: () => sel,
    ponerSeleccion: (c) => void (sel = c),
    seleccionarPagina: () => void (sel = [...new Set([...sel, ...filas.map((f) => f.ID as number)])]),
  };
  return api;
}

describe("tanda 2 (segunda parte) en el intérprete", () => {
  it("Según: el primer caso que coincide ('7' = 7, listas); si no, Otro caso", async () => {
    const prueba = async (v: string) =>
      (
        await correr(
          [
            { cmd: "segun", valor: v },
            { cmd: "caso", valores: "listNew('A')", cuerpo: [{ cmd: "mensaje", texto: "'es A'" }] },
            { cmd: "caso", valores: "7", cuerpo: [{ cmd: "mensaje", texto: "'siete'" }] },
            { cmd: "caso", valores: "7", cuerpo: [{ cmd: "mensaje", texto: "'no llega'" }] },
            { cmd: "otroCaso", cuerpo: [{ cmd: "mensaje", texto: "'otro'" }] },
          ],
          {},
        )
      ).log;
    expect(await prueba("'7'")).toEqual(["mensaje: siete"]);
    expect(await prueba("'A'")).toEqual(["mensaje: es A"]);
    expect(await prueba("'a'")).toEqual(["mensaje: otro"]);
    expect(coincide(null, null)).toBe(true);
    expect(coincide("", 0)).toBe(false);
  });
  it("Poner en lista, lista desde texto y lista a texto", async () => {
    const r = await correr(
      [
        { cmd: "listaDesdeTexto", texto: "'a, b,,c '", variable: "L" },
        { cmd: "ponerEnLista", variable: "L", posicion: "-1", valor: "'z'" },
        { cmd: "listaATexto", lista: "L", separador: "|", variable: "T" },
        { cmd: "mensaje", texto: "T" },
        { cmd: "ponerEnLista", variable: "L", posicion: "9", valor: "1" },
      ],
      { L: { tipo: "lista" }, T: { tipo: "texto" } },
    );
    expect(r.log[0]).toBe("mensaje: a|b|z");
    expect(r.error?.codigo).toBe("posicion");
  });
  it("fila en curso, posición y selección", async () => {
    const filas = [{ ID: 1, NAME: "uno" }, { ID: 2, NAME: "dos" }];
    const rj = rejillaFalsa(filas);
    const h = anfitrion();
    h.a.rejilla = (c) => (c === "rj" ? rj : null);
    const r = await correr(
      [
        { cmd: "leerFilaRejilla", control: "rj", variable: "R", siNo: [{ cmd: "mensaje", texto: "'ninguna'" }] },
        { cmd: "seleccionarFila", control: "rj", posicion: "-1" },
        { cmd: "leerFilaRejilla", control: "rj", variable: "R", posicion: "N", siOk: [{ cmd: "mensaje", texto: "jsonGet(R, 'NAME') + ' ' + N" }] },
        { cmd: "seleccionRejilla", control: "rj", operacion: "anadir", claves: "listNew(5)" },
        { cmd: "seleccionRejilla", control: "rj", operacion: "pagina" },
        { cmd: "seleccionRejilla", control: "rj", operacion: "quitar", claves: "1" },
        { cmd: "seleccionRejilla", control: "rj", operacion: "leer", variable: "S" },
        { cmd: "listaATexto", lista: "S", separador: ",", variable: "T" },
        { cmd: "mensaje", texto: "T" },
        { cmd: "seleccionarFila", control: "otra", posicion: "0" },
      ],
      { R: { tipo: "objeto" }, N: { tipo: "numero" }, S: { tipo: "lista" }, T: { tipo: "texto" } },
      h,
    );
    expect(r.log).toEqual(["mensaje: ninguna", "mensaje: dos 1", "mensaje: 5,2", expect.stringMatching(/otra no está en pantalla/)]);
  });
  it("modificar y eliminar filas: claves de la selección, valores calculados, refresco y selección sin las borradas", async () => {
    const rj = rejillaFalsa([{ ID: 1 }, { ID: 2 }]);
    rj.ponerSeleccion([1, 2]);
    const h = anfitrion();
    const llamadas: unknown[] = [];
    h.a.rejilla = () => rj;
    h.a.refrescar = async (f) => void h.log.push(`refrescar ${f.join(",")}`);
    h.a.filasRejilla = async (_p, v) => {
      llamadas.push(v);
      return { hechas: v.claves.length };
    };
    await correr(
      [
        { cmd: "modificarFilasRejilla", control: "rj", filas: "seleccionadas", valores: { PVP: "2 * 3" } },
        { cmd: "seleccionarFila", control: "rj", posicion: "0" },
        { cmd: "eliminarFilasRejilla", control: "rj", filas: "enCurso", siOk: [{ cmd: "mensaje", texto: "'borrada'" }] },
      ],
      {},
      h,
    );
    expect(llamadas).toEqual([
      { fuente: "arts", claves: [1, 2], valores: { PVP: 6 } },
      { fuente: "arts", claves: [1] },
    ]);
    expect(rj.seleccion()).toEqual([2]);
    expect(h.log).toEqual(["refrescar arts", "refrescar arts", "mensaje: borrada"]);
    // Sin fila en curso: falla con su código.
    const vacia = rejillaFalsa([]);
    const h2 = anfitrion();
    h2.a.rejilla = () => vacia;
    h2.a.filasRejilla = async () => ({ hechas: 0 });
    expect((await correr([{ cmd: "eliminarFilasRejilla", control: "rj" }], {}, h2)).error?.codigo).toBe("sinFilas");
  });
});

describe("peticionFilas: la tabla sale de la rejilla de la definición", () => {
  const pagina = {
    raiz: { id: "r", tipo: "seccion", hijos: [{ id: "rj", tipo: "rejilla", props: { fuente: "arts", vistas: [{ id: "v", texto: "V", fuente: "otras" }] } }, { id: "t", tipo: "texto" }] },
    fuentes: { arts: { tabla: "ART_M" }, otras: { tabla: "FAM_M" }, ajena: { tabla: "SECRETA" } },
  } as never;
  const mod: Instruccion = { cmd: "modificarFilasRejilla", control: "rj", filas: "seleccionadas", valores: { PVP: "1" } };
  it("solo fuentes de la rejilla, claves simples y sin repetir, solo campos declarados", () => {
    expect(peticionFilas(pagina, mod, { fuente: "otras", claves: [1, "1", 2, { x: 1 }, ""], valores: { PVP: 3, NAME: "colado" } })).toEqual({ ok: true, peticion: { tabla: "FAM_M", claves: [1, 2], valores: { PVP: 3 } } });
    expect(peticionFilas(pagina, mod, { fuente: "ajena", claves: [1] })).toMatchObject({ ok: false });
    expect(peticionFilas(pagina, { ...mod, control: "t" }, { fuente: "arts", claves: [1] })).toMatchObject({ ok: false });
    expect(peticionFilas(pagina, { cmd: "eliminarFilasRejilla", control: "rj" }, { fuente: "arts", claves: Array.from({ length: 501 }, (_, k) => k + 1) })).toMatchObject({ ok: false, motivo: expect.stringMatching(/máximo 500/) });
    expect(peticionFilas(pagina, { cmd: "eliminarFilasRejilla", control: "rj" }, { fuente: "arts", claves: [7] })).toEqual({ ok: true, peticion: { tabla: "ART_M", claves: [7], valores: null } });
  });
});

describe("validador de los comandos de rejilla", () => {
  const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
  const errores = (instrucciones: Instruccion[], seleccion = "varias", lock = esquema()) => {
    const pagina = {
      id: "articulos",
      ruta: "/",
      fuentes: { arts: { tipo: "lista", tabla: "ART_M" } },
      conexiones: [{ control: "b", senal: "alPulsar", manejador: "M" }],
      manejadores: { M: { lenguaje: "velneo", variables: { R: { tipo: "objeto" } }, instrucciones } },
      raiz: { id: "r", tipo: "seccion", hijos: [{ id: "rj", tipo: "rejilla", props: { fuente: "arts", columnas: ["NAME"], seleccion } }, { id: "b", tipo: "boton", props: { texto: "B" } }] },
    };
    const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: pagina }]);
    return [...r.problemas, ...(r.cargada ? validar(r.cargada, lock) : [])].filter((x) => x.nivel === "error").map((x) => x.mensaje);
  };
  it("rejilla, selección, campos y permisos", () => {
    expect(errores([{ cmd: "leerFilaRejilla", control: "rj", variable: "R" }, { cmd: "modificarFilasRejilla", control: "rj", filas: "seleccionadas", valores: { PVP: "1" } }])).toEqual([]);
    expect(errores([{ cmd: "leerFilaRejilla", control: "b", variable: "R" }])[0]).toMatch(/b no es una rejilla/);
    expect(errores([{ cmd: "seleccionRejilla", control: "rj", operacion: "limpiar" }], "ninguna")[0]).toMatch(/no tiene selección/);
    expect(errores([{ cmd: "modificarFilasRejilla", control: "rj", valores: { NOPE: "1" } }])[0]).toMatch(/no tiene el campo NOPE/);
    const lock = esquema();
    lock.roles.admin!.tablas.ART_M = ["GET", "PATCH"];
    expect(errores([{ cmd: "eliminarFilasRejilla", control: "rj" }], "varias", lock).join("|")).toMatch(/No puede eliminar en ART_M \(manejador M\)/);
    expect(errores([{ cmd: "segun", valor: "1" }, { cmd: "otroCaso", cuerpo: [] }])[0]).toMatch(/justo después de «Caso»/);
  });
});

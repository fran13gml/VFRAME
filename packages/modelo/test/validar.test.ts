import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { traducirTabla, type EsquemaLock, type EsquemaTablaVelneo } from "@velneo-builder/conector";
import { describe, expect, it } from "vitest";
import { evaluarValor, validarApp, validarEstructura, type AppCargada } from "../src/index.js";

const leer = (ruta: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8"));

const EJEMPLO = "../../../ejemplos/articulos/";
const schemaArt = leer("../../conector/test/fixtures/schema-art-m.json") as EsquemaTablaVelneo;

/** Esquema con la ART_M REAL (sondeo 1) y el proceso de prueba. */
function esquema(): EsquemaLock {
  return {
    formato: "1.0",
    generado: "2026-12-06T22:00:00.000Z",
    huella: "sha256:x",
    origen: { url: "https://77.216.204.2/fwk_api/", titulo: null, version: "38.0" },
    tablas: [traducirTabla(schemaArt, "Artículos")],
    tablasEstaticas: [],
    procesos: [{ id: "FWK_PRUEBA", variables: [{ id: "NUM", tipo: "integer" }, { id: "TXT", tipo: "string" }] }],
    busquedas: [],
    roles: {
      diseno: { etag: null, tablas: { ART_M: ["GET", "HEAD"] }, procesos: ["FWK_PRUEBA"], busquedas: [], tablasEstaticas: [] },
      admin: { etag: null, tablas: { ART_M: ["GET", "HEAD"] }, procesos: ["FWK_PRUEBA"], busquedas: [], tablasEstaticas: [] },
    },
    avisos: [],
  };
}

function ejemplo(): AppCargada {
  const r = validarEstructura(leer(`${EJEMPLO}app.json`), [{ fichero: "paginas/articulos.json", datos: leer(`${EJEMPLO}paginas/articulos.json`) }]);
  expect(r.problemas).toEqual([]);
  return r.cargada!;
}

const clonar = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe("ejemplo de artículos", () => {
  it("es válido contra la ART_M real", () => {
    expect(validarApp(ejemplo(), esquema())).toEqual([]);
  });

  it("aplica valores por defecto", () => {
    const c = ejemplo();
    const f = c.paginas[0]!.fuentes.articulos!;
    expect(f).toMatchObject({ tipo: "lista", campos: "auto", filtros: [], pagina: 20 });
  });
});

describe("errores que detecta el validador", () => {
  it("campo de columna mal escrito", () => {
    const c = ejemplo();
    const rejilla = c.paginas[0]!.raiz.hijos![1]!;
    (rejilla.props!.columnas as unknown[]).push("NAM");
    expect(validarApp(c, esquema())).toEqual([
      { nivel: "error", donde: "paginas/articulos.json › principal › rejilla › columnas", mensaje: "ART_M.NAM no existe" },
    ]);
  });

  it("proceso inexistente, variable desconocida y campo mal escrito", () => {
    const c = ejemplo();
    const accion = (c.paginas[0]!.raiz.hijos![1]!.props!.accionesFila as { alPulsar: Record<string, unknown>[] }[])[0]!.alPulsar[0]!;
    accion.argumentos = { TXT: "#NOMBRE", OTRA: 1 };
    const e = esquema();
    e.procesos = [];
    const m = validarApp(c, e).map((p) => p.mensaje);
    expect(m).toContain("El proceso FWK_PRUEBA no existe, es privado o no tiene acceso web");
    expect(m).toContain("#NOMBRE: ART_M.NOMBRE no existe");
    expect(m).toHaveLength(2); // sin el proceso en el esquema no se puede comprobar la variable OTRA
  });

  it("resultado sin proceso anterior", () => {
    const c = ejemplo();
    const rejilla = c.paginas[0]!.raiz.hijos![1]!;
    (rejilla.props!.accionesFila as { alPulsar: unknown[] }[])[0]!.alPulsar = [{ accion: "aviso", texto: "'X = ' + resultado.otro.variables.X" }];
    expect(validarApp(c, esquema())[0]!.mensaje).toBe('No hay ningún proceso anterior con resultado "otro"');
  });

  it("tabla sin permiso para el rol", () => {
    const e = esquema();
    e.roles.admin!.tablas = {};
    expect(validarApp(ejemplo(), e)).toContainEqual({
      nivel: "error",
      donde: "app.json › roles › admin",
      mensaje: "No puede leer la tabla ART_M (perfil de seguridad de la ruta)",
    });
  });

  it("componente desconocido y estructura incorrecta", () => {
    const pag = clonar(leer(`${EJEMPLO}paginas/articulos.json`)) as { raiz: { hijos: { tipo: string }[] }; ruta: string };
    pag.raiz.hijos[0]!.tipo = "carrusel";
    const r = validarEstructura(leer(`${EJEMPLO}app.json`), [{ fichero: "paginas/articulos.json", datos: pag }]);
    expect(validarApp(r.cargada!, esquema())[0]!.mensaje).toBe('Componente desconocido: "carrusel"');

    pag.ruta = "articulos";
    const r2 = validarEstructura(leer(`${EJEMPLO}app.json`), [{ fichero: "paginas/articulos.json", datos: pag }]);
    expect(r2.cargada).toBeNull();
    expect(r2.problemas[0]!.donde).toBe("paginas/articulos.json › ruta");
  });

  it("sin esquema: solo un aviso", () => {
    expect(validarApp(ejemplo(), null)).toEqual([
      { nivel: "aviso", donde: "esquema.lock.json", mensaje: "Sin esquema: no se comprueban tablas, campos ni procesos (genera uno con velneo-esquema)" },
    ]);
  });
});

describe("fórmulas en la definición", () => {
  const ctx = { fila: { NAME: "POLLO1", PVP: 100 }, resultado: { prueba: { valor: null, variables: { TXT: "RECIBIDOPOLLO1", NUM: 200 } } } };
  it("evalúa campos, resultados y constantes", () => {
    expect(evaluarValor("#NAME", ctx)).toBe("POLLO1");
    expect(evaluarValor("#PVP * 2", ctx)).toBe(200);
    expect(evaluarValor("'TXT = ' + resultado.prueba.variables.TXT", ctx)).toBe("TXT = RECIBIDOPOLLO1");
    expect(evaluarValor(3, ctx)).toBe(3);
    expect(evaluarValor("#NO_HAY", ctx)).toBe(null);
    expect(evaluarValor("1 +", ctx)).toBe(null); // rota: no tumba la página
  });

  it("señala fórmulas mal escritas, olvidos de # y $ sin declarar", () => {
    const c = ejemplo();
    const accion = (c.paginas[0]!.raiz.hijos![1]!.props!.accionesFila as { alPulsar: Record<string, unknown>[] }[])[0]!.alPulsar[0]!;
    accion.argumentos = { TXT: "NAME", NUM: "#PVP + 1 * 2", OTRA: "$EMPRESA" };
    const m = validarApp(c, esquema()).map((p) => p.mensaje);
    expect(m).toContain('"NAME" no es nada conocido: usa #CAMPO, $VARIABLE, param.x, resultado.x o error.x. ¿Querías decir #NAME?');
    expect(m.some((x) => x.includes("Velneo la calcularía como: (#PVP + 1) * 2"))).toBe(true);
    expect(m).toContain("$EMPRESA: variable de sesión no declarada en app.json › sesion › variables");
  });
});

describe("propiedades comunes en el validador", () => {
  it("roles inexistentes, condiciones mal escritas y propiedades sin efecto", () => {
    const c = ejemplo();
    const raiz = c.paginas[0]!.raiz;
    const rejilla = raiz.hijos![1]!;
    raiz.roles = ["admin", "comercial"];
    rejilla.visibleSi = "#PVP > 0"; // fuera de la fila no hay #CAMPO
    rejilla.activoSi = "usuario.rol = 'admin'";
    rejilla.estiloSi = [{ condicion: "1 + 2 * 3", variante: "aviso" }];
    rejilla.obligatorioSi = "true";
    const af = (rejilla.props!.accionesFila as Record<string, unknown>[])[0]!;
    af.activoSi = "#PVPP > 0";
    af.roles = ["almacen"];
    const r = validarApp(c, esquema());
    const m = r.map((p) => `${p.nivel}: ${p.mensaje}`);
    expect(m).toContain('error: El rol "comercial" no existe en app.json');
    expect(m).toContain('error: El rol "almacen" no existe en app.json');
    expect(m).toContain("error: #PVP: los campos solo existen dentro de una rejilla con fuente de tabla");
    expect(m).toContain("aviso: La condición solo depende del rol: si es por seguridad, usa la propiedad roles (se aplica en el servidor)");
    expect(m.some((x) => x.includes("Velneo la calcularía como: (1 + 2) * 3"))).toBe(true);
    expect(m).toContain('aviso: "rejilla" no edita datos: obligatorioSi no tiene efecto');
    expect(m).toContain("error: #PVPP: ART_M.PVPP no existe");
  });

  it("dentro de la fila, las condiciones de las acciones ven los campos", () => {
    const c = ejemplo();
    const af = (c.paginas[0]!.raiz.hijos![1]!.props!.accionesFila as Record<string, unknown>[])[0]!;
    af.visibleSi = "!isEmpty(#NAME)";
    af.activoSi = "#PVP > 0";
    expect(validarApp(c, esquema())).toEqual([]);
  });
});

describe("login y sesión en el validador", () => {
  it("variables de sesión declaradas, FWK_USUARIO automático y rutas reservadas", () => {
    const c = ejemplo();
    c.app.login = { apiKeyEnv: "VELNEO_KEY_LOGIN", validarCadaMinutos: 5, caducidadHoras: 8 };
    c.app.sesion = { variables: { EMPRESA: { tipo: "texto", opcional: false } }, inicio: "FWK_SESION_INICIO" };
    const accion = (c.paginas[0]!.raiz.hijos![1]!.props!.accionesFila as { alPulsar: Record<string, unknown>[] }[])[0]!.alPulsar[0]!;
    accion.argumentos = { TXT: "$EMPRESA + ' ' + usuario.nombre", FWK_USUARIO: "'yo'" };
    c.paginas[0]!.ruta = "/entrar";
    const e = esquema();
    e.procesos.push({ id: "FWK_SESION_INICIO", variables: [{ id: "ID_USUARIO", tipo: "string" }, { id: "EMPRESA", tipo: "string" }] });
    const m = validarApp(c, e).map((p) => `${p.nivel}: ${p.mensaje}`);
    expect(m.some((x) => x.includes("$EMPRESA"))).toBe(false);
    expect(m).toContain("error: FWK_USUARIO lo rellena VFRAME con el usuario de la sesión: quítalo de los argumentos");
    expect(m.some((x) => x.startsWith("error: La ruta /entrar la usa VFRAME"))).toBe(true);
    expect(m).toContain("aviso: El proceso FWK_LOGIN no está en el esquema (créalo en Velneo con acceso web y vuelve a generar el esquema)");
  });

  it("la variable de sesión debe existir en el proceso de inicio", () => {
    const c = ejemplo();
    c.app.login = { apiKeyEnv: "VELNEO_KEY_LOGIN", validarCadaMinutos: 5, caducidadHoras: 8 };
    c.app.sesion = { variables: { EJERCICIO: { tipo: "numero", opcional: false } }, inicio: "FWK_SESION_INICIO" };
    const e = esquema();
    e.procesos.push({ id: "FWK_SESION_INICIO", variables: [{ id: "EMPRESA", tipo: "string" }] });
    expect(validarApp(c, e).map((p) => p.mensaje)).toContain("FWK_SESION_INICIO no tiene la variable EJERCICIO");
  });
});

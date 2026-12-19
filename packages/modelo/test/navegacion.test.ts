import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  accionesDeRol,
  aplicarOperaciones,
  buscadorDeRol,
  inicioDe,
  leerEmpresas,
  menuDeRol,
  navegacionPropuesta,
  ponerEnMenu,
  puntuar,
  quitarDelMenu,
  validarApp,
  validarEstructura,
  type AppCargada,
} from "../src/index.js";
import { esquema } from "./apoyo.js";

const EJEMPLO = new URL("../../../ejemplos/articulos/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, EJEMPLO), "utf8"));

function app(cambio: (a: Record<string, any>) => void = () => {}): AppCargada {
  const a = leer("app.json");
  a.roles.push({ id: "almacen", nombre: "Almacén", apiKeyEnv: "VELNEO_KEY_ALM" });
  cambio(a);
  const paginas = ["articulos.json", "ficha_articulo.json"].map((f) => ({ fichero: `paginas/${f}`, datos: leer(`paginas/${f}`) }));
  paginas[1]!.datos.roles = ["admin"];
  const r = validarEstructura(a, paginas);
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas));
  return r.cargada;
}
const mensajes = (c: AppCargada) => validarApp(c, esquema()).map((p) => p.mensaje).filter((m) => !m.startsWith("Sin permisos importados"));

describe("navegación por rol", () => {
  it("menú en árbol de grupos, filtrado por los roles del elemento y de la página", () => {
    const c = app((a) => {
      a.navegacion.menu = [
        { id: "m1", texto: "Artículos", pagina: "articulos", grupo: "Almacén/Maestros" },
        { id: "m2", texto: "Nuevo artículo", pagina: "ficha_articulo", grupo: "Almacén" },
        { id: "m3", texto: "Solo admin", pagina: "articulos", roles: ["admin"] },
      ];
    });
    const admin = menuDeRol(c.app, "admin", c.paginas);
    expect(admin.elementos.map((e) => e.id)).toEqual(["m3"]);
    expect(admin.grupos[0]!.nombre).toBe("Almacén");
    expect(admin.grupos[0]!.elementos.map((e) => e.id)).toEqual(["m2"]);
    expect(admin.grupos[0]!.grupos[0]).toMatchObject({ nombre: "Maestros", ruta: "Almacén/Maestros" });
    // almacen no ve la ficha (roles de la página) ni m3 (roles del elemento).
    const alm = menuDeRol(c.app, "almacen", c.paginas);
    expect(alm.elementos).toEqual([]);
    expect(alm.grupos[0]!.elementos).toEqual([]);
    expect(alm.grupos[0]!.grupos[0]!.elementos.map((e) => e.id)).toEqual(["m1"]);
  });

  it("inicio por rol: el suyo si puede abrirlo; si no, el de la app", () => {
    const c = app((a) => (a.navegacion.inicioPorRol = { almacen: "ficha_articulo", admin: "ficha_articulo" }));
    expect(inicioDe(c.app, "admin", c.paginas)).toBe("ficha_articulo");
    expect(inicioDe(c.app, "almacen", c.paginas)).toBe("articulos");
    expect(mensajes(c)).toContain("El rol almacen no puede abrir la página ficha_articulo");
  });

  it("acciones rápidas y buscador: solo las del rol", () => {
    const c = app((a) => {
      a.navegacion.acciones = [{ id: "nuevo", texto: "Nuevo artículo", pagina: "ficha_articulo", parametros: { clave: "nuevo" } }];
      a.navegacion.buscador = [{ id: "art", texto: "Artículos", tabla: "ART_M", campo: "NAME", columnas: ["NAME", "REF"], pagina: "ficha_articulo", parametro: "clave" }];
    });
    expect(accionesDeRol(c.app, "admin", c.paginas).map((x) => x.id)).toEqual(["nuevo"]);
    expect(accionesDeRol(c.app, "almacen", c.paginas)).toEqual([]);
    expect(buscadorDeRol(c.app, "admin", c.paginas)[0]!.minimo).toBe(2);
    expect(buscadorDeRol(c.app, "almacen", c.paginas)).toEqual([]);
    expect(mensajes(c)).toEqual([]);
  });

  it("puntuar: empieza por > palabra > contiene; sin tildes ni mayúsculas", () => {
    expect(puntuar("art", "Artículos")).toBe(3);
    expect(puntuar("nuevo", "Crear nuevo artículo")).toBe(2);
    expect(puntuar("ticu", "Artículos")).toBe(1);
    expect(puntuar("xyz", "Artículos", "alta")).toBe(0);
    expect(puntuar("ALTA", undefined, "Alta rápida")).toBe(3);
  });
});

describe("empresas", () => {
  it("JSON con id/nombre (o mayúsculas), lista de ids y texto «id|nombre»; sin repetidos ni vacíos", () => {
    expect(leerEmpresas('[{"id":"01","nombre":"Norte"},{"ID":"02","NOMBRE":"Sur"},{"id":"01"},{"id":""}]')).toEqual([
      { id: "01", nombre: "Norte" },
      { id: "02", nombre: "Sur" },
    ]);
    expect(leerEmpresas(["A", "B", "A"])).toEqual([
      { id: "A", nombre: "A" },
      { id: "B", nombre: "B" },
    ]);
    expect(leerEmpresas("01|Granja Norte\n02|Granja | Sur")).toEqual([
      { id: "01", nombre: "Granja Norte" },
      { id: "02", nombre: "Granja | Sur" },
    ]);
    expect(leerEmpresas("")).toEqual([]);
    expect(leerEmpresas(null)).toEqual([]);
    expect(leerEmpresas('{"id":"01"}')).toEqual([]);
  });

  it("validador: la variable de empresa tiene que estar declarada", () => {
    const c = app((a) => {
      a.login = {};
      a.sesion = { variables: { EJERCICIO: { tipo: "numero" } }, inicio: "FWK_PRUEBA", empresas: {} };
    });
    expect(mensajes(c)).toContain("La variable de sesión EMPRESA no está declarada (sesion › variables)");
  });
});

describe("validador de navegación", () => {
  it("páginas, parámetros, campos, tablas, roles e ids repetidos", () => {
    const c = app((a) => {
      a.navegacion.menu.push({ id: "m2", texto: "X", pagina: "articulos", parametros: { clave: "1" } });
      a.navegacion.acciones = [
        { id: "a", texto: "A", pagina: "no_existe" },
        { id: "a", texto: "B", pagina: "articulos", roles: ["otro"] },
      ];
      a.navegacion.buscador = [
        { id: "b", texto: "B", tabla: "ART_M", campo: "NAME", busqueda: "X", columnas: ["NOPE"], pagina: "articulos", parametro: "clave" },
        { id: "c", texto: "C", tabla: "NADA_M", campo: "NAME", columnas: ["NAME"], pagina: "ficha_articulo", parametro: "clave" },
      ];
    });
    const m = mensajes(c);
    expect(m).toEqual(
      expect.arrayContaining([
        "La ruta de articulos (/articulos) no tiene el parámetro clave",
        'La página "no_existe" no existe',
        "id de acción repetido: a",
        'El rol "otro" no existe en app.json',
        "La ruta de articulos (/articulos) no tiene el parámetro clave para la clave",
        "Indica dónde buscar: un campo o una búsqueda de Velneo (una de las dos)",
        "ART_M no tiene el campo NOPE",
        "La tabla NADA_M no existe en el esquema",
      ]),
    );
  });
});

describe("operaciones de navegación (editor, asistente, conceptos, IA)", () => {
  it("poner en el menú, cambiar la entrada y quitar: operaciones normales con inversa", () => {
    const c = app();
    let r = aplicarOperaciones(c, [ponerEnMenu(c.app, { texto: "Fichas", pagina: "ficha_articulo", grupo: "Almacén" })]);
    expect(r.app.app.navegacion!.menu.map((m) => m.id)).toEqual(["m_articulos", "ficha_articulo"]);
    r = aplicarOperaciones(r.app, [ponerEnMenu(r.app.app, { texto: "Lista", pagina: "articulos" })]);
    expect(r.app.app.navegacion!.menu[0]).toMatchObject({ id: "m_articulos", texto: "Lista" });
    r = aplicarOperaciones(r.app, [quitarDelMenu(r.app.app, "articulos")]);
    expect(r.app.app.navegacion!.menu.map((m) => m.pagina)).toEqual(["ficha_articulo"]);
  });

  it("propuesta para una página generada: menú, «Nuevo …» y buscador, válidas para el validador", () => {
    const c = app((a) => (a.navegacion.menu = []));
    const lista = c.paginas.find((p) => p.id === "articulos")!;
    const ficha = c.paginas.find((p) => p.id === "ficha_articulo")!;
    let ops = navegacionPropuesta(c.app, { pagina: lista, esLista: true, plural: "Artículos", icono: "package", carpeta: "Almacén" });
    let r = aplicarOperaciones(c, ops);
    ops = navegacionPropuesta(r.app.app, {
      pagina: ficha,
      tabla: "ART_M",
      singular: "artículo",
      plural: "Artículos",
      alta: {},
      buscador: { campo: "NAME", columnas: ["NAME", "REF", "ID", "X"], parametro: "clave" },
    });
    r = aplicarOperaciones(r.app, ops);
    const nav = r.app.app.navegacion!;
    expect(nav.menu).toEqual([{ id: "articulos", texto: "Artículos", pagina: "articulos", icono: "package", grupo: "Almacén" }]);
    expect(nav.acciones).toEqual([{ id: "nuevo_articulo", texto: "Nuevo artículo", icono: "plus", palabras: ["alta", "crear", "nuevo"], pagina: "ficha_articulo" }]);
    expect(nav.buscador![0]).toMatchObject({ tabla: "ART_M", campo: "NAME", columnas: ["NAME", "REF", "ID"], pagina: "ficha_articulo", parametro: "clave", minimo: 2 });
    expect(mensajes(r.app)).toEqual([]);
    // Volver a proponer no duplica.
    const otra = aplicarOperaciones(r.app, navegacionPropuesta(r.app.app, { pagina: ficha, tabla: "ART_M", alta: {}, buscador: { campo: "NAME", columnas: ["NAME"], parametro: "clave" } }));
    expect(otra.app.app.navegacion!.acciones).toHaveLength(1);
    expect(otra.app.app.navegacion!.buscador).toHaveLength(1);
  });
});

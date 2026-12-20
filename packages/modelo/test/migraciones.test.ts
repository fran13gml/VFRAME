import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { expresionAFormula, MIGRACIONES, migrarApp, prepararApp, VERSION_MODELO, type AppCruda, type Migracion } from "../src/index.js";

const leer = (ruta: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8"));
const EJEMPLO = "../../../ejemplos/articulos/";

function ejemplo(carpeta = EJEMPLO): AppCruda {
  return {
    app: leer(`${carpeta}app.json`) as Record<string, unknown>,
    paginas: [{ fichero: "paginas/articulos.json", datos: leer(`${carpeta}paginas/articulos.json`) }],
  };
}
/** Solo la migración 0.1 → 0.2 (para probarla aislada). */
const hasta02 = { migraciones: MIGRACIONES.filter((m) => m.desde === "0.1"), actual: "0.2" };
/** El ejemplo tal como era en el formato 0.1. */
const ejemplo01 = () => ejemplo("./fixtures/articulos-0.1/");

/** Migraciones de prueba: 0.1 → 0.2 renombra "titulo" de las páginas; 0.2 → 0.3 solo avisa. */
const deMentira: Migracion[] = [
  {
    desde: "0.1",
    hasta: "0.2",
    descripcion: "titulo → encabezado",
    migrar: (a) => {
      for (const p of a.paginas) {
        const d = p.datos as Record<string, unknown>;
        if ("titulo" in d) {
          d.encabezado = d.titulo;
          delete d.titulo;
        }
      }
      return { app: a, avisos: [] };
    },
  },
  { desde: "0.2", hasta: "0.3", descripcion: "sin cambios", migrar: (a) => ({ app: a, avisos: ["revisa los colores"] }) },
];

describe("versión del formato", () => {
  it("la versión actual es 0.x mientras no haya usuarios externos", () => {
    expect(VERSION_MODELO).toBe("0.4");
  });

  it("el ejemplo ya está al día: no se migra nada", () => {
    const r = migrarApp(ejemplo());
    expect(r.error).toBeNull();
    expect(r.aplicadas).toEqual([]);
    expect(prepararApp(ejemplo()).problemas).toEqual([]);
  });
});

describe("mecanismo de migraciones", () => {
  it("encadena migraciones hasta la versión actual sin tocar el original", () => {
    const original = ejemplo01();
    const r = migrarApp(original, { migraciones: deMentira, actual: "0.3" });
    expect(r.error).toBeNull();
    expect(r.aplicadas).toEqual(["0.1 → 0.2", "0.2 → 0.3"]);
    expect(r.avisos).toEqual(["[0.2 → 0.3] revisa los colores"]);
    expect(r.app.app.modelo).toBe("0.3");
    expect((r.app.paginas[0]!.datos as Record<string, unknown>).encabezado).toBe("Artículos");
    // El original (p. ej. una versión publicada) no se modifica.
    expect(original.app.modelo).toBe("0.1");
    expect((original.paginas[0]!.datos as Record<string, unknown>).titulo).toBe("Artículos");
  });

  it("rechaza un formato más nuevo que el que entiende", () => {
    const a = ejemplo();
    a.app.modelo = "0.9";
    expect(migrarApp(a).error).toContain("más nuevo");
    expect(prepararApp(a).problemas[0]).toMatchObject({ nivel: "error", donde: "app.json › modelo" });
  });

  it("rechaza una versión sin camino de migración", () => {
    const a = ejemplo();
    a.app.modelo = "0.0";
    expect(migrarApp(a).error).toContain("No hay migración desde el formato 0.0");
  });

  it("exige que app.json indique la versión", () => {
    const a = ejemplo();
    delete a.app.modelo;
    expect(migrarApp(a).error).toContain("no indica la versión");
  });
});

describe("migración 0.1 → 0.2: expresiones v0 → fórmulas", () => {
  it("convierte referencias, literales y plantillas", () => {
    const f = (v: string) => expresionAFormula(v).formula;
    expect(f("$fila.NAME")).toBe("#NAME");
    expect(f("$param.id")).toBe("param.id");
    expect(f("$resultado.p.variables.TXT")).toBe("resultado.p.variables.TXT");
    expect(f("$error.mensaje")).toBe("error.mensaje");
    expect(f("'hola'")).toBe("'hola'");
    expect(f("Guardado")).toBe("'Guardado'");
    expect(f("l'ego")).toBe("'l\\'ego'");
    expect(f("")).toBe("''");
    expect(f("TXT = {{$fila.NAME}} €")).toBe("'TXT = ' + #NAME + ' €'");
    expect(f("{{$error.mensaje}}")).toBe("error.mensaje");
    // Empieza por texto para que + concatene (como en Velneo) aunque el primer dato sea un número.
    expect(f("{{$fila.PVP}} €")).toBe("'' + #PVP + ' €'");
    expect(expresionAFormula("$otra.cosa").aviso).toContain("no era una expresión válida");
  });

  it("el ejemplo 0.1 queda exactamente como el ejemplo 0.2", () => {
    const r = migrarApp(ejemplo01(), hasta02);
    expect(r.error).toBeNull();
    expect(r.aplicadas).toEqual(["0.1 → 0.2"]);
    expect(r.avisos).toEqual([]);
    expect(r.app).toEqual(ejemplo("./fixtures/articulos-0.2-migrado/"));
  });

  it("el runtime puede cargar una app 0.1: se migra en memoria con aviso", () => {
    const r = prepararApp(ejemplo01());
    expect(r.cargada).not.toBeNull();
    expect(r.problemas.every((p) => p.nivel === "aviso")).toBe(true);
    expect(r.problemas[0]!.mensaje).toContain("Formato 0.1 migrado en memoria");
  });

  it("migra filtros, clave de registro, variables de búsqueda y navegar", () => {
    const a = ejemplo01();
    const pag = a.paginas[0]!.datos as Record<string, any>;
    pag.fuentes.uno = { tipo: "registro", tabla: "ART_M", clave: "$param.id" };
    pag.fuentes.bus = { tipo: "busqueda", busqueda: "B", variables: { X: "$param.q", N: 3 } };
    pag.fuentes.articulos.filtros = [{ campo: "PVP", op: "between", valor: ["$param.desde", 100] }];
    pag.raiz.eventos = { alCargar: [{ accion: "navegar", pagina: "otra", parametros: { id: "$fila.ID" } }] };
    const p = migrarApp(a, hasta02).app.paginas[0]!.datos as Record<string, any>;
    expect(p.fuentes.uno.clave).toBe("param.id");
    expect(p.fuentes.bus.variables).toEqual({ X: "param.q", N: 3 });
    expect(p.fuentes.articulos.filtros[0].valor).toEqual(["param.desde", 100]);
    expect(p.raiz.eventos.alCargar[0].parametros.id).toBe("#ID");
  });
});

describe("migración 0.3 → 0.4: «Si falla» sigue con la línea siguiente", () => {
  it("añade «Finalizar» a cada «Si falla» con contenido (a cualquier profundidad) para que todo haga lo mismo", () => {
    const ins = (x: unknown) => ({ instrucciones: x });
    const r = migrarApp({
      app: { modelo: "0.3", id: "x" },
      paginas: [
        {
          fichero: "paginas/p.json",
          datos: {
            manejadores: {
              A: ins([
                { cmd: "ejecutarProceso", proceso: "P", siError: [{ cmd: "mensaje", texto: "'x'" }], siOk: [{ cmd: "leerRegistro", siError: [{ cmd: "notificar" }] }] },
                { cmd: "eliminarRegistro", siError: [{ cmd: "mensaje" }, { cmd: "finalizar" }] },
                { cmd: "crearRegistro", siError: [] },
                { cmd: "modificarRegistro", siError: [{ cmd: "lanzarError" }] },
              ]),
            },
          },
        },
      ],
    });
    expect(r.error).toBeNull();
    const l = (r.app.paginas[0]!.datos as { manejadores: { A: { instrucciones: { siError: { cmd: string }[]; siOk?: { siError: { cmd: string }[] }[] }[] } } }).manejadores.A.instrucciones;
    expect(l[0]!.siError.map((x) => x.cmd)).toEqual(["mensaje", "finalizar"]);
    expect(l[0]!.siOk![0]!.siError.map((x) => x.cmd)).toEqual(["notificar", "finalizar"]);
    expect(l[1]!.siError.map((x) => x.cmd)).toEqual(["mensaje", "finalizar"]);
    expect(l[2]!.siError).toEqual([]);
    expect(l[3]!.siError.map((x) => x.cmd)).toEqual(["lanzarError"]);
    expect(r.avisos.join()).toMatch(/en 2 sitios/);
  });
});

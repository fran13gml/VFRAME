import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import {
  compilarEsbozo,
  datosParaHtml,
  diasVista,
  documentoHtml,
  expandirPropios,
  fechasMovidas,
  leerEstados,
  moverPeriodo,
  rangoFiltro,
  revisarApp,
  tramosEvento,
  validarApp,
  validarEstructura,
  type AppCargada,
  type ComponentePropio,
} from "../src/index.js";

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
const esquema = leer("esquema.lock.json") as EsquemaLock;
function cargar(mod?: (app: Record<string, unknown>, paginas: Record<string, unknown>[]) => void): AppCargada {
  const app = leer("app.json");
  const paginas = ["paginas", "formularios"].flatMap((c) => readdirSync(new URL(c, DIR)).map((f) => ({ fichero: `${c}/${f}`, datos: leer(`${c}/${f}`) })));
  mod?.(app, paginas.map((x) => x.datos));
  const r = validarEstructura(app, paginas);
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas.slice(0, 5)));
  return r.cargada;
}

describe("calendario (cuentas sin zona horaria)", () => {
  it("vistas: mes de 6 semanas desde el lunes, semana, día y agenda; sin fin de semana", () => {
    const mes = diasVista("mes", "2026-12-06");
    expect(mes.length).toBe(42);
    expect(mes[0]).toBe("2026-11-30");
    expect(diasVista("semana", "2026-12-06")).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(diasVista("semana", "2026-12-06", false).length).toBe(5);
    expect(diasVista("agenda", "2026-12-06").length).toBe(31);
    expect(moverPeriodo("mes", "2026-12-31", 1)).toBe("2027-01-01");
    expect(rangoFiltro(["2026-12-01", "2026-12-07"], true)).toEqual(["2026-12-01T00:00:00", "2026-12-07T23:59:59.999"]);
  });

  it("tramos de un evento de varios días y al moverlo se conserva la duración", () => {
    const dias = diasVista("semana", "2026-12-06");
    expect(tramosEvento("2026-12-04T09:30:00", "2026-12-05T11:00:00", dias)).toEqual([
      { dia: "2026-12-04", desde: 570, hasta: 1440 },
      { dia: "2026-12-05", desde: 0, hasta: 660 },
    ]);
    expect(tramosEvento("2026-12-01", null, dias)).toEqual([{ dia: "2026-12-01", desde: null, hasta: null }]);
    expect(fechasMovidas("2026-12-04T09:30:00", "2026-12-04T11:00:00", "2026-12-10", "08:00")).toEqual({ inicio: "2026-12-10T08:00:00", fin: "2026-12-10T09:30:00" });
    expect(fechasMovidas("2026-12-04", "2026-12-06", "2026-12-10")).toEqual({ inicio: "2026-12-10", fin: "2026-12-12" });
  });

  it("estados escritos o de la tabla estática", () => {
    expect(leerEstados("B:Borrador, C:Confirmado,S")).toEqual([
      { valor: "B", texto: "Borrador" },
      { valor: "C", texto: "Confirmado" },
      { valor: "S", texto: "S" },
    ]);
    expect(leerEstados("", [{ id: "1", nombre: "Uno" }])).toEqual([{ valor: "1", texto: "Uno" }]);
  });
});

describe("componentes y comandos propios", () => {
  it("el compuesto se expande con sus huecos, conserva el id en la raíz y lleva su señal al botón de dentro", () => {
    const c = cargar();
    const p = c.paginas.find((x) => x.id === "propios_prueba")!;
    const { pagina, problemas } = expandirPropios(p, c.app);
    expect(problemas).toEqual([]);
    const aviso = pagina.raiz.hijos!.find((n) => n.id === "aviso")!;
    expect(aviso.tipo).toBe("grupo");
    expect(aviso.props?.titulo).toBe("Inventario");
    expect(aviso.hijos!.map((n) => [n.id, n.props?.texto])).toEqual([
      ["aviso_texto", "Revisa Inventario antes de seguir"],
      ["aviso_boton", "Confirmar"],
    ]);
    expect(pagina.conexiones.find((x) => x.manejador === "CONFIRMAR")).toMatchObject({ control: "aviso_boton", senal: "alPulsar" });
    expect(pagina.manejadores.CMD_SALUDAR).toMatchObject({ salida: "SALIDA" });
    // El HTML no se expande: el runtime lo pinta en su marco, y sabe qué campos pide.
    expect(pagina.raiz.hijos!.find((n) => n.id === "cuenta")!.props?.camposFuentes).toEqual({ arts: ["NAME"] });
  });

  it("la app de pruebas valida con los propios; los errores de definición se ven", () => {
    expect(validarApp(cargar(), esquema).filter((x) => x.nivel === "error")).toEqual([]);
    const mal = cargar((app) => {
      const comps = app.componentes as Record<string, ComponentePropio>;
      (comps.tarjetaAviso as { senales: unknown[] }).senales = [{ id: "alX", nombre: "X", desde: { nodo: "noEsta", senal: "alPulsar" } }];
      comps.rejilla = { ...comps.contador! };
    });
    const e = validarApp(mal, esquema).filter((x) => x.nivel === "error").map((x) => x.mensaje);
    expect(e).toContain('"noEsta" no está dentro del compuesto');
    expect(e).toContain('"rejilla" se llama igual que un componente de serie: usa otro nombre');
  });

  it("documento del marco: CSP sin red, nonce de la página y </script> neutralizado", () => {
    const def = { tipo: "html", nombre: "x", descripcion: "", propiedades: {}, senales: [], html: "<p>hola</p>", css: "", js: "var a='</script><b>';", alto: 100 } as Extract<ComponentePropio, { tipo: "html" }>;
    const d = documentoHtml(def, "c1", "abc123==");
    expect(d).toContain("default-src 'none'");
    expect(d).toContain('nonce="abc123=="');
    expect(d).not.toContain("'</script><b>'");
    expect(datosParaHtml([{ _dir: 1, ID: 2, NAME: "a", IMG: { x: 1 } }])).toEqual([{ ID: 2, NAME: "a" }]);
  });

  it("la IA crea un componente propio con su porqué (queda marcado como suyo)", () => {
    const c = cargar();
    const r = compilarEsbozo(c, esquema, {
      resumen: "x",
      componentesNuevos: { mapaPlanta: { porQue: "Ningún componente dibuja la planta", definicion: { tipo: "html", nombre: "Mapa de planta", html: "<div></div>" } } },
      comandosNuevos: { mal_id: { porQue: "x", definicion: { nombre: "x" } } },
    });
    expect(r.ops.some((o) => o.op === "cambiarApp" && o.ruta.join(".") === "componentes.mapaPlanta")).toBe(true);
    expect((r.app.app.componentes?.mapaPlanta as { origen?: unknown }).origen).toEqual({ tipo: "ia", peticion: "Ningún componente dibuja la planta" });
    expect(r.problemas.some((p) => p.donde.includes("comandosNuevos › mal_id"))).toBe(true);
  });
});

describe("revisión del conjunto", () => {
  it("buenas prácticas con la petición para la IA, y lo pendiente de Velneo de toda la app", () => {
    const c = cargar((app, paginas) => {
      app.pendientesVelneo = { procesos: [{ id: "ART_RECALCULAR", objetivo: "Recalcular", entradas: [], salidas: [], pasos: [], js: "var X = 1;" }], cambios: [] };
      const p = paginas.find((x) => (x as { id: string }).id === "negocio_prueba") as { manejadores: Record<string, { instrucciones: unknown[] }>; conexiones: unknown[] };
      p.manejadores.BORRAR = { instrucciones: [{ cmd: "eliminarRegistro", tabla: "ART_M", clave: "#ID" }] };
    });
    const r = revisarApp(c, esquema);
    const claves = r.hallazgos.map((x) => x.clave);
    expect(claves).toContain("confirmar:negocio_prueba:BORRAR:eliminarRegistro");
    const borrar = r.hallazgos.find((x) => x.clave.startsWith("confirmar:negocio_prueba"))!;
    expect(borrar.peticionIA).toContain("pide confirmación");
    expect(r.tareas.some((t) => t.objeto === "ART_RECALCULAR" && t.fichero?.contenido.includes("var X = 1;"))).toBe(true);
    expect(r.resumen.tareasPendientes).toBeGreaterThan(0);
    // Ordenados: errores, mejoras, información.
    const niveles = r.hallazgos.map((x) => x.nivel);
    expect([...niveles].sort((a, b) => ["error", "mejora", "info"].indexOf(a) - ["error", "mejora", "info"].indexOf(b))).toEqual(niveles);
  });
});

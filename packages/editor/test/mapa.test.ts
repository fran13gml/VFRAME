import type { TablaEsquema } from "@velneo-builder/conector";
import { validarEstructura, type AppCargada } from "@velneo-builder/modelo";
import { describe, expect, it } from "vitest";
import { calcularMapa } from "../lib/mapa";
import { plantilla } from "../lib/plantillas";

const ART = {
  id: "ART_M",
  nombre: "Artículos",
  indiceLista: "ID",
  tieneIndiceId: true,
  indices: [],
  campos: ["ID", "NAME", "PVP"].map((id) => ({ id, nombre: id, tipo: "texto", velneo: { tipo: 0, longitud: 0, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null })),
} as unknown as TablaEsquema;

const boton = (id: string, texto: string) => ({ id, tipo: "boton", props: { texto } });
/** Botón que navega: su manejador y su conexión (formato 0.3). */
const navega = (control: string, pagina: string) => ({
  manejador: [control.toUpperCase(), { instrucciones: [{ cmd: "navegar", pagina }] }] as const,
  conexion: { control, senal: "alPulsar", manejador: control.toUpperCase() },
});

function construir(opciones: { menu?: boolean } = {}): AppCargada {
  const hecho = plantilla({ tipo: "listaFicha", titulo: "Artículos", id: "articulos", ruta: "/articulos", tabla: ART }, ["inicio"]);
  const [lista, ficha] = hecho.paginas;
  const inicio = {
    id: "inicio",
    ruta: "/inicio",
    titulo: "Inicio",
    raiz: {
      id: "principal",
      tipo: "seccion",
      hijos: [
        boton("ver", "Ver artículos"),
        // Lleva a la ficha sin la clave: la ficha la tiene opcional, así que no falta nada.
        boton("alta", "Nuevo artículo"),
        boton("roto", "Informes"),
        { ...boton("admin", "Detalle"), roles: ["admin", "comercial"] },
      ],
    },
    ...(() => {
      const n = [navega("ver", "articulos"), navega("alta", "ficha_articulos"), navega("roto", "informes"), navega("admin", "detalle")];
      return { manejadores: Object.fromEntries(n.map((x) => x.manejador)), conexiones: n.map((x) => x.conexion) };
    })(),
  };
  const detalle = { id: "detalle", ruta: "/detalle/:id", titulo: "Detalle", roles: ["admin"], raiz: { id: "principal", tipo: "seccion" } };
  const huerfana = { id: "proveedores", ruta: "/proveedores", titulo: "Proveedores", raiz: { id: "principal", tipo: "seccion" } };
  const app = {
    modelo: "0.4",
    id: "x",
    nombre: "X",
    version: "0.1.0",
    inicio: "inicio",
    roles: [
      { id: "admin", nombre: "Admin", apiKeyEnv: "K" },
      { id: "comercial", nombre: "Comercial", apiKeyEnv: "K2" },
    ],
    listas: hecho.listas,
    ...(opciones.menu ? { navegacion: { menu: [{ id: "m1", texto: "Proveedores", pagina: "proveedores" }] } } : {}),
  };
  const r = validarEstructura(app, [inicio, lista, ficha, detalle, huerfana].map((p) => ({ fichero: `paginas/${(p as { id: string }).id}.json`, datos: p })));
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas));
  return r.cargada;
}

describe("mapa de la app", () => {
  it("flechas de botones, acciones de fila, al guardar y al eliminar, con su etiqueta", () => {
    const m = calcularMapa(construir());
    const de = (desde: string) => m.flechas.filter((f) => f.desde === desde).map((f) => `${f.etiqueta} → ${f.hasta}`);
    expect(de("inicio")).toEqual(["Botón Ver artículos → articulos", "Botón Nuevo artículo → ficha_articulos", "Botón Informes → informes", "Botón Detalle → detalle"]);
    expect(de("articulos")).toEqual(["Botón + Nuevo → ficha_articulos", "Fila: Abrir → ficha_articulos", "Rejilla · aldobleclic → ficha_articulos"]);
    expect(de("ficha_articulos")).toEqual(expect.arrayContaining(["Botón ‹ Volver a la lista → articulos", "Ficha · al guardar → ficha_articulos", "Ficha · al eliminar → articulos"]));
  });

  it("análisis: huérfana, flecha rota, parámetro que falta y roles que ven el botón pero no entran", () => {
    const m = calcularMapa(construir());
    const textos = m.avisos.map((a) => `${a.tipo}: ${a.texto}`);
    expect(textos).toEqual(
      expect.arrayContaining([
        "huerfana: Nadie llega a «Proveedores»: ni un botón ni el menú",
        "rota: Botón Informes («Inicio») lleva a «informes», que no existe",
        "parametros: Botón Detalle («Inicio») no pasa id, que pide «Detalle»",
        "roles: Botón Detalle («Inicio»): comercial lo ve pero no puede entrar en «Detalle»",
      ]),
    );
    // La ficha recibe flechas: no es huérfana; Inicio nunca lo es.
    expect(m.tarjetas.filter((t) => t.huerfana).map((t) => t.pagina.id)).toEqual(["proveedores"]);
  });

  it("el menú cuenta como entrada: con él, Proveedores ya no es huérfana", () => {
    const m = calcularMapa(construir({ menu: true }));
    expect(m.conMenu).toBe(true);
    expect(m.flechas.some((f) => f.desde === "menu" && f.hasta === "proveedores")).toBe(true);
    expect(m.tarjetas.find((t) => t.pagina.id === "proveedores")?.huerfana).toBe(false);
  });

  it("colocación: Inicio en la columna 0, lo que sale de ella en la 1, lo inalcanzable al final", () => {
    const m = calcularMapa(construir());
    const col = (id: string) => m.tarjetas.find((t) => t.pagina.id === id)!.columna;
    expect(col("inicio")).toBe(0);
    expect(col("articulos")).toBe(1);
    expect(col("ficha_articulos")).toBe(1);
    expect(col("proveedores")).toBe(2);
    // Esquema de la tarjeta: lo que hay en la página, en orden.
    expect(m.tarjetas.find((t) => t.pagina.id === "articulos")!.esquema.map((e) => e.tipo)).toEqual(["boton", "lista"]);
    expect(m.tarjetas.find((t) => t.pagina.id === "articulos")!.tablas).toEqual(["ART_M"]);
  });
});

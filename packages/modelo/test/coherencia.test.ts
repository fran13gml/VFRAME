import { describe, expect, it } from "vitest";
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { aplicarOperaciones, coherenciaApp, plantilla, validarApp, validarEstructura, valoresInicialesDeLogica, type ReglaLogica } from "../src/index.js";

const campo = (id: string, tipo = "texto", extra: object = {}) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud: 40, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null, ...extra });
const ART = { id: "ART_M", nombre: "Artículos", singular: "Artículo", indiceLista: "ID", tieneIndiceId: true, campos: [campo("ID", "numero"), campo("NAME"), campo("PVP", "numero"), campo("ES_EPI", "booleano"), campo("FCH_REV", "fecha")], indices: [{ id: "ID", tipo: "clave_unica", partes: ["ID"] }] } as unknown as TablaEsquema;
const E = { tablas: [ART], tablasEstaticas: [], procesos: [{ id: "ART_REVISAR", variables: [{ id: "ID", tipo: "numero" }] }], busquedas: [], roles: { admin: { etag: "", tablas: { ART_M: ["GET", "POST", "PATCH", "DELETE"] }, procesos: ["ART_REVISAR"], busquedas: [] } } } as unknown as EsquemaLock;
const EPI = { nombre: "Artículos de EPI", tabla: "ART_M", filtros: [{ campo: "ES_EPI", op: "eq", valor: true }], alta: {}, campos: { importan: [], sobran: [], motivos: {} }, revisar: [] };

function app(paginas: object[], extra: object = {}) {
  return validarEstructura({ modelo: "0.5", id: "x", version: "1.0.0", nombre: "x", inicio: "epis", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "K" }], ...extra }, paginas.map((p) => ({ fichero: `paginas/${(p as { id: string }).id}.json`, datos: p })));
}

describe("director de orquesta: coherencia de la app", () => {
  const h = plantilla({ tipo: "listaFicha", titulo: "EPIS", id: "epis", ruta: "/epis", tabla: ART, esquema: E, contexto: { id: "epi", def: EPI as never } }, []);

  it("el contexto viaja: si la ficha lo pierde es un error con arreglo; tras arreglarlo, 100 %", () => {
    const [lista, ficha] = h.paginas;
    const sinCtx = { ...ficha!, contextos: undefined };
    const r = app([lista!, sinCtx], { listas: h.listas, contextos: { epi: EPI } });
    const c = coherenciaApp(r.cargada!, E);
    expect(c.problemas).toHaveLength(1);
    expect(c.problemas[0]).toMatchObject({ tipo: "contextoPerdido", nivel: "error", pagina: "ficha_epis" });
    expect(c.nota).toBe(90);
    expect(validarApp(r.cargada!, E).some((p) => p.nivel === "error" && /no tiene ese contexto/.test(p.mensaje))).toBe(true);
    const tras = aplicarOperaciones(r.cargada!, c.problemas[0]!.arreglo!.operaciones).app;
    expect(coherenciaApp(tras, E)).toEqual({ nota: 100, problemas: [] });
  });

  it("si la ficha mira la tabla con OTRO contexto, choca (sin arreglo automático)", () => {
    const [lista, ficha] = h.paginas;
    const otro = { ...EPI, nombre: "Artículos caros", filtros: [{ campo: "PVP", op: "gte", valor: 50 }] };
    const r = app([lista!, { ...ficha!, contextos: ["caros"] }], { listas: h.listas, contextos: { epi: EPI, caros: otro } });
    const c = coherenciaApp(r.cargada!, E);
    expect(c.problemas[0]).toMatchObject({ tipo: "contextoChoca", nivel: "error" });
    expect(c.problemas[0]!.arreglo).toBeUndefined();
  });

  it("una regla de la tabla se comprueba también en sus listas reutilizables", () => {
    const logica: ReglaLogica[] = [{ id: "sin_pvp", texto: "Un EPI no tiene precio", ambito: { tabla: "ART_M" }, activa: true, efecto: { tipo: "camposSobran", campos: ["PVP"] } }];
    const listas = { ...h.listas, otra: { nombre: "Con precio", tabla: "ART_M", columnas: ["ID", "NAME", "PVP"], carga: { modo: "todo", orden: [] }, buscar: [], filtros: [], vistas: [], fila: {}, entradas: {}, pagina: 50 } };
    const r = app(h.paginas, { listas, contextos: { epi: EPI }, logica });
    const c = coherenciaApp(r.cargada!, E);
    expect(c.problemas.some((x) => x.tipo === "reglaIncumplida" && /La lista «Con precio» enseña PVP/.test(x.mensaje))).toBe(true);
  });

  it("lógica sin IA: valor inicial en las fichas nuevas y botón de la acción principal en la ficha", () => {
    const logica: ReglaLogica[] = [
      { id: "rev", texto: "La revisión es hoy", ambito: { tabla: "ART_M" }, activa: true, efecto: { tipo: "valorInicial", campo: "FCH_REV", valor: "'2026-12-30'" } },
      { id: "epi", texto: "Un EPI nace como EPI", ambito: { contexto: "epi" }, activa: true, efecto: { tipo: "valorInicial", campo: "ES_EPI", valor: true } },
      { id: "accion", texto: "Lo principal es revisarlo", ambito: { tabla: "ART_M" }, activa: true, efecto: { tipo: "accionPrincipal", texto: "Revisar", proceso: "ART_REVISAR" } },
    ];
    const ev = (f: string) => (f === "'2026-12-30'" ? "2026-12-30" : f);
    expect(valoresInicialesDeLogica({ logica, contextos: { epi: EPI as never } }, "ART_M", [], ev)).toEqual({ FCH_REV: "2026-12-30" });
    expect(valoresInicialesDeLogica({ logica, contextos: { epi: EPI as never } }, "ART_M", ["epi"], ev)).toEqual({ FCH_REV: "2026-12-30", ES_EPI: true });
    const f = plantilla({ tipo: "ficha", titulo: "Artículo", id: "art", ruta: "/art/:clave?", tabla: ART, esquema: E, logica }, []).paginas[0]!;
    expect(JSON.stringify(f.raiz)).toContain('"id":"accion_principal"');
    expect(f.manejadores.ACCION_PRINCIPAL!.instrucciones[0]).toMatchObject({ cmd: "ejecutarProceso", proceso: "ART_REVISAR" });
    const r = app([f], { logica, inicio: "art", contextos: { epi: EPI } });
    expect(validarApp(r.cargada!, E).filter((p) => p.nivel === "error").map((p) => `${p.donde}: ${p.mensaje}`)).toEqual([]);
  });
});

/**
 * Historial de documentos (EQUIPO-Y-NEGOCIO.md, paso E2): en cada guardado, cómo estaba y cómo queda cada documento
 * tocado (`app.json` o una página). Con eso se puede ver la app como estaba en un momento (máquina del tiempo),
 * deshacer una sesión pasada y volver a un punto. Solo la definición (estructura), nunca datos de negocio. Puro.
 */
import type { AppCargada } from "./validar.js";
import type { Operacion } from "./operaciones.js";

type Crudo = Record<string, unknown>;
export interface AppJson {
  app: Crudo;
  paginas: Crudo[];
}

/** Un documento: «app» o «pagina:<id>». `null` = no existía (antes) o se borró (después). */
export interface CambioDocumento {
  doc: string;
  antes: Crudo | null;
  despues: Crudo | null;
}

/** Un guardado en el historial. */
export interface GuardadoHistorial {
  v: 1;
  cuando: string;
  autor: string;
  docs: CambioDocumento[];
}

/** Igualdad por contenido: no importa el orden de las claves (lo guardado y lo validado pueden ordenarlas distinto). */
const estable = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(estable) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().filter((k) => (v as Crudo)[k] !== undefined).map((k) => [k, estable((v as Crudo)[k])])) : v;
export const igualContenido = (a: unknown, b: unknown) => JSON.stringify(estable(a)) === JSON.stringify(estable(b));
const igual = igualContenido;
const docPagina = (id: string) => `pagina:${id}`;

/** Los documentos que cambian entre dos versiones de la app. */
export function documentosCambiados(antes: AppJson, despues: AppJson): CambioDocumento[] {
  const out: CambioDocumento[] = [];
  if (!igual(antes.app, despues.app)) out.push({ doc: "app", antes: antes.app, despues: despues.app });
  const pa = new Map(antes.paginas.map((p) => [String(p.id), p]));
  const pd = new Map(despues.paginas.map((p) => [String(p.id), p]));
  for (const [id, p] of pd) if (!igual(pa.get(id), p)) out.push({ doc: docPagina(id), antes: pa.get(id) ?? null, despues: p });
  for (const [id, p] of pa) if (!pd.has(id)) out.push({ doc: docPagina(id), antes: p, despues: null });
  return out;
}

/** El documento tal como está en la app (null si no existe). */
export function leerDoc(a: AppJson, doc: string): Crudo | null {
  if (doc === "app") return a.app;
  const id = doc.slice("pagina:".length);
  return a.paginas.find((p) => String(p.id) === id) ?? null;
}
/** La app con un documento puesto a un valor (o quitado), conservando el orden de las páginas. */
export function ponerDoc(a: AppJson, doc: string, valor: Crudo | null): AppJson {
  if (doc === "app") return valor ? { ...a, app: valor } : a;
  const id = doc.slice("pagina:".length);
  const i = a.paginas.findIndex((p) => String(p.id) === id);
  const paginas = [...a.paginas];
  if (valor === null) {
    if (i >= 0) paginas.splice(i, 1);
  } else if (i >= 0) paginas[i] = valor;
  else paginas.push(valor);
  return { ...a, paginas };
}

/**
 * La app como estaba en `cuando`: se parte de la actual y se deshacen, del más reciente al más antiguo, los
 * guardados posteriores. Si el historial tiene huecos (alguien guardó sin historial), el resultado es aproximado.
 */
export function reconstruirEn(actual: AppJson, guardados: readonly GuardadoHistorial[], cuando: string): AppJson {
  let a = actual;
  for (const g of [...guardados].filter((x) => x.cuando > cuando).sort((x, y) => y.cuando.localeCompare(x.cuando))) for (const d of g.docs) a = ponerDoc(a, d.doc, d.antes);
  return a;
}

/**
 * Deshacer una sesión: cada documento que tocó vuelve a como estaba antes de ella, salvo que alguien lo haya cambiado
 * después (entonces se deja y se dice). `guardados` son los de la sesión.
 */
export function deshacerGuardados(actual: AppJson, guardados: readonly GuardadoHistorial[]): { app: AppJson; revertidos: string[]; conflictos: string[] } {
  const orden = [...guardados].sort((x, y) => x.cuando.localeCompare(y.cuando));
  const primero = new Map<string, Crudo | null>();
  const ultimo = new Map<string, Crudo | null>();
  for (const g of orden)
    for (const d of g.docs) {
      if (!primero.has(d.doc)) primero.set(d.doc, d.antes);
      ultimo.set(d.doc, d.despues);
    }
  let a = actual;
  const revertidos: string[] = [];
  const conflictos: string[] = [];
  for (const [doc, antes] of primero) {
    if (!igual(leerDoc(a, doc), ultimo.get(doc) ?? null)) {
      conflictos.push(doc);
      continue;
    }
    a = ponerDoc(a, doc, antes);
    revertidos.push(doc);
  }
  return { app: a, revertidos, conflictos };
}

/**
 * Operaciones que llevan la app del editor a otra (ya validada): páginas nuevas, quitadas o sustituidas y cada clave
 * de la app que cambia. Así volver a un punto o deshacer una sesión es un paso normal de deshacer.
 */
export function operacionesHacia(actual: AppCargada, objetivo: AppCargada): Operacion[] {
  const ops: Operacion[] = [];
  const a = actual.app as unknown as Crudo;
  const o = objetivo.app as unknown as Crudo;
  for (const k of new Set([...Object.keys(a), ...Object.keys(o)])) if (!igual(a[k], o[k])) ops.push({ op: "cambiarApp", ruta: [k], valor: o[k] });
  const ids = new Set(objetivo.paginas.map((p) => p.id));
  for (const p of actual.paginas) if (!ids.has(p.id)) ops.push({ op: "borrarPagina", pagina: p.id });
  objetivo.paginas.forEach((p, i) => {
    const x = actual.paginas.find((q) => q.id === p.id);
    if (!x) ops.push({ op: "crearPagina", pagina: p, posicion: i });
    else if (!igual(x, p)) {
      // Sustituir la página entera: borrarla y crearla en su sitio (las dos se deshacen juntas).
      const pos = actual.paginas.indexOf(x);
      ops.push({ op: "borrarPagina", pagina: p.id }, { op: "crearPagina", pagina: p, posicion: pos });
    }
  });
  return ops;
}

/** «Página Entregas» / «Ajustes de la app», para enseñar un documento. */
export const nombreDocumento = (doc: string, titulo?: (id: string) => string) => (doc === "app" ? "Ajustes de la app" : `Página ${titulo ? titulo(doc.slice(7)) : doc.slice(7)}`);

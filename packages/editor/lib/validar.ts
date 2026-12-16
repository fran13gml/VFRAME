/**
 * El validador del editor (el mismo que el runtime): estructura (Zod) y, si la estructura es válida, contra el
 * esquema de Velneo. Sin React ni DOM: corre igual en el hilo de la pantalla y en el Web Worker.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { ficheroDe, validarApp, validarEstructura, type AppCargada, type Pagina, type Problema } from "@velneo-builder/modelo";

export function validar(app: AppCargada, esquema: EsquemaLock | null): Problema[] {
  const r = validarEstructura(app.app, app.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p })));
  if (!r.cargada) return r.problemas;
  return [...r.problemas, ...validarApp(r.cargada, esquema)];
}

/**
 * Mensajes entre la pantalla y el validador en segundo plano. Solo viaja lo que ha cambiado desde el último envío:
 * el esquema (una vez), la definición de la app si cambia, las páginas cambiadas y el orden de las páginas.
 */
export interface PeticionValidar {
  version: number;
  esquema?: EsquemaLock | null;
  app?: AppCargada["app"];
  paginas?: Pagina[];
  orden: string[];
}
export interface RespuestaValidar {
  version: number;
  problemas: Problema[];
  ms: number;
}

/** Estado del lado del validador: copia de la app, rehecha con cada petición. */
export function crearValidador() {
  let esquema: EsquemaLock | null = null;
  let app: AppCargada["app"] | null = null;
  const paginas = new Map<string, Pagina>();
  return (m: PeticionValidar): RespuestaValidar => {
    const t0 = performance.now();
    if (m.esquema !== undefined) esquema = m.esquema;
    if (m.app) app = m.app;
    for (const p of m.paginas ?? []) paginas.set(p.id, p);
    const vivas = new Set(m.orden);
    for (const id of [...paginas.keys()]) if (!vivas.has(id)) paginas.delete(id);
    const lista = m.orden.map((id) => paginas.get(id)).filter((p): p is Pagina => !!p);
    const problemas = app ? validar({ app, paginas: lista }, esquema) : [];
    return { version: m.version, problemas, ms: Math.round(performance.now() - t0) };
  };
}

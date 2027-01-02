/**
 * «Estilo de la casa» de los informes (INFORMES-DISENO.md §4.5, entrega I5b): estilos con nombre, cabecera y pie de
 * página y márgenes. Vive en el sistema de diseño (del espacio: lo comparten todas las apps que lo usan) y la app
 * puede retocarlo. Se aplica AL DISEÑAR (asistentes y «Aplicar el estilo de la casa»): el informe queda con su
 * definición normal y editable; imprimir nunca cambia por sorpresa.
 */
import { z } from "zod";
import { BandaInforme, EstiloInforme, type Informe } from "./esquema.js";

const mm = z.number().min(0).max(100);
export const EstiloCasaInformes = z
  .object({
    estilos: z.record(z.string().regex(/^[a-z][a-zA-Z0-9_]*$/), EstiloInforme).optional(),
    cabeceraPagina: BandaInforme.optional(),
    piePagina: BandaInforme.optional(),
    margenes: z.tuple([mm, mm, mm, mm]).optional(),
  })
  .strict();
export type EstiloCasaInformes = z.infer<typeof EstiloCasaInformes>;

/** ¿Tiene algo? */
export const hayEstiloCasa = (c: EstiloCasaInformes | undefined | null): c is EstiloCasaInformes => !!c && (!!Object.keys(c.estilos ?? {}).length || !!c.cabeceraPagina || !!c.piePagina || !!c.margenes);

/**
 * El informe con el estilo de la casa: sus estilos con nombre (los de la casa mandan sobre los del mismo nombre),
 * su cabecera y su pie de página (si la casa los tiene) y sus márgenes. En una hoja de etiquetas no se tocan
 * márgenes ni cabecera ni pie: son los de la hoja.
 */
export function aplicarEstiloCasa<T extends Pick<Informe, "estilos" | "bandas" | "pagina">>(inf: T, casa: EstiloCasaInformes): T {
  const etiquetas = !!inf.pagina.etiquetas;
  return {
    ...inf,
    estilos: { ...inf.estilos, ...(casa.estilos ?? {}) },
    bandas: {
      ...inf.bandas,
      ...(casa.cabeceraPagina && !etiquetas ? { cabeceraPagina: structuredClone(casa.cabeceraPagina) } : {}),
      ...(casa.piePagina && !etiquetas ? { piePagina: structuredClone(casa.piePagina) } : {}),
    },
    pagina: { ...inf.pagina, ...(casa.margenes && !etiquetas ? { margenes: casa.margenes } : {}) },
  };
}

/** El estilo de la casa que sale de un informe (para «Guardar este como estilo de la casa»). */
export function estiloCasaDe(inf: Pick<Informe, "estilos" | "bandas" | "pagina">): EstiloCasaInformes {
  return {
    ...(Object.keys(inf.estilos).length ? { estilos: structuredClone(inf.estilos) } : {}),
    ...(inf.bandas.cabeceraPagina ? { cabeceraPagina: structuredClone(inf.bandas.cabeceraPagina) } : {}),
    ...(inf.bandas.piePagina ? { piePagina: structuredClone(inf.bandas.piePagina) } : {}),
    margenes: inf.pagina.margenes,
  };
}

/** El estilo de la casa de un tema resuelto, comprobado (null si no hay o no vale). */
export function estiloCasaDeTema(t: { informes?: unknown } | null | undefined): EstiloCasaInformes | null {
  if (!t?.informes) return null;
  const r = EstiloCasaInformes.safeParse(t.informes);
  return r.success && hayEstiloCasa(r.data) ? r.data : null;
}

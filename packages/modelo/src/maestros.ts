/**
 * Campos de maestros: «FAM.NAME» = el campo NAME de la ficha de FAM_M a la que apunta el puntero FAM (como en Velneo).
 *
 * La API de instancia no navega punteros (HALLAZGOS-API-V38.md §12): el runtime los resuelve leyendo los maestros
 * por clave, agrupando por valor y con caché por petición. La tabla destino de cada puntero la da el inspector de
 * esquema (HALLAZGOS-INSPECTOR-V38.md); sin él no se puede saber.
 *
 * Tablas estáticas: «REG_IVA.NAME» es el nombre del ítem (sale del esquema, sin llamar a Velneo).
 */
import type { CampoEsquema, EsquemaLock, TablaEsquema } from "@velneo-builder/conector";

/** Niveles de maestro encadenados como máximo: «LIN.ART.FAM.NAME» ya es una pista de que falta una búsqueda. */
export const MAX_NIVELES_MAESTRO = 3;

export type PasoMaestro =
  | { tipo: "maestro"; puntero: string; desde: string; tabla: string }
  | { tipo: "estatica"; puntero: string; desde: string; estatica: string };

export type RutaMaestro =
  | { ok: true; pasos: PasoMaestro[]; campo: Pick<CampoEsquema, "id" | "nombre" | "tipo">; tablaFinal: string | null }
  | { ok: false; error: string };

/** Campos de un ítem de tabla estática que se pueden leer. */
const CAMPOS_ESTATICA: Record<string, Pick<CampoEsquema, "id" | "nombre" | "tipo">> = {
  ID: { id: "ID", nombre: "Código", tipo: "texto" },
  NAME: { id: "NAME", nombre: "Nombre", tipo: "texto" },
};

/** Tabla destino de un campo puntero, o null si no enlaza (o no se sabe). */
export function destinoPuntero(campo: CampoEsquema | undefined): { tipo: "maestro" | "estatica"; tabla: string } | null {
  if (!campo?.enlace?.tabla) return null;
  if (campo.enlace.tipo === "maestro") return { tipo: "maestro", tabla: campo.enlace.tabla };
  if (campo.enlace.tipo === "estatica") return { tipo: "estatica", tabla: campo.enlace.tabla };
  return null;
}

/** Resuelve «FAM.NAME» desde la tabla `tabla` con el esquema: pasos y campo final, o un error explicado. */
export function rutaMaestro(esquema: EsquemaLock, tabla: string, ruta: string): RutaMaestro {
  const partes = ruta.split(".");
  if (partes.length < 2) return { ok: false, error: `${ruta} no es un campo de maestro (PUNTERO.CAMPO)` };
  if (partes.length - 1 > MAX_NIVELES_MAESTRO) {
    return { ok: false, error: `#${ruta}: más de ${MAX_NIVELES_MAESTRO} maestros encadenados; usa un campo fórmula en Velneo o una búsqueda` };
  }
  const pasos: PasoMaestro[] = [];
  let actual: TablaEsquema | undefined = esquema.tablas.find((t) => t.id === tabla);
  if (!actual) return { ok: false, error: `La tabla ${tabla} no está en el esquema` };
  for (let i = 0; i < partes.length - 1; i++) {
    const id = partes[i]!;
    const campo = actual.campos.find((c) => c.id === id);
    if (!campo) return { ok: false, error: `#${ruta}: ${actual.id}.${id} no existe` };
    const destino = destinoPuntero(campo);
    if (!destino) {
      if (!esquema.inspector) {
        return { ok: false, error: `#${ruta}: no se sabe a qué tabla apunta ${actual.id}.${id}. Instala el inspector de esquema (FWK_INSPECTOR) en Velneo y actualiza el esquema` };
      }
      return { ok: false, error: `#${ruta}: ${actual.id}.${id} no es un puntero a un maestro${campo.enlace ? ` (es un enlace ${campo.enlace.tipo.replace(/_/g, " ")})` : ""}` };
    }
    if (destino.tipo === "estatica") {
      if (i !== partes.length - 2) return { ok: false, error: `#${ruta}: ${id} enlaza con una tabla estática; de ella solo se leen ID y NAME` };
      const final = CAMPOS_ESTATICA[partes[i + 1]!];
      if (!final) return { ok: false, error: `#${ruta}: de la tabla estática ${destino.tabla} solo se leen ID y NAME` };
      if (!esquema.tablasEstaticas.some((e) => e.id === destino.tabla)) return { ok: false, error: `#${ruta}: la tabla estática ${destino.tabla} no está publicada en la API` };
      pasos.push({ tipo: "estatica", puntero: id, desde: actual.id, estatica: destino.tabla });
      return { ok: true, pasos, campo: final, tablaFinal: null };
    }
    const siguiente = esquema.tablas.find((t) => t.id === destino.tabla);
    if (!siguiente) return { ok: false, error: `#${ruta}: ${id} apunta a ${destino.tabla}, que este perfil no publica en la API` };
    pasos.push({ tipo: "maestro", puntero: id, desde: actual.id, tabla: siguiente.id });
    actual = siguiente;
  }
  const ultimo = partes[partes.length - 1]!;
  const campo = actual.campos.find((c) => c.id === ultimo);
  if (!campo) return { ok: false, error: `#${ruta}: ${actual.id}.${ultimo} no existe` };
  return { ok: true, pasos, campo, tablaFinal: actual.id };
}

/** Punteros a maestro (o a tabla estática) de una tabla, para ofrecerlos en el editor («Familia › Nombre»). */
export function punterosDe(esquema: EsquemaLock, tabla: string): { campo: CampoEsquema; destino: { tipo: "maestro" | "estatica"; tabla: string } }[] {
  const t = esquema.tablas.find((x) => x.id === tabla);
  if (!t) return [];
  return t.campos.flatMap((campo) => {
    const destino = destinoPuntero(campo);
    if (!destino) return [];
    const publicado = destino.tipo === "maestro" ? esquema.tablas.some((x) => x.id === destino.tabla) : esquema.tablasEstaticas.some((x) => x.id === destino.tabla);
    return publicado ? [{ campo, destino }] : [];
  });
}

/** Campo que se enseña de un maestro por defecto: NAME si existe; si no, el primer texto que no sea la clave. */
export function campoNombre(t: TablaEsquema): string | null {
  if (t.campos.some((c) => c.id === "NAME")) return "NAME";
  return t.campos.find((c) => c.tipo === "texto" && c.id !== "ID")?.id ?? null;
}

/**
 * Columnas de maestro que el editor ofrece para una tabla: por cada puntero publicado, el «nombre» del maestro
 * («FAM.NAME» → «Familia › Nombre»); de una tabla estática, su nombre. Otros campos del maestro se escriben a mano.
 */
export function columnasMaestro(esquema: EsquemaLock, tabla: string): Pick<CampoEsquema, "id" | "nombre" | "tipo">[] {
  return punterosDe(esquema, tabla).flatMap(({ campo, destino }) => {
    if (destino.tipo === "estatica") return [{ id: `${campo.id}.NAME`, nombre: `${campo.nombre || campo.id} › Nombre`, tipo: "texto" as const }];
    const t = esquema.tablas.find((x) => x.id === destino.tabla)!;
    const n = campoNombre(t);
    const def = n ? t.campos.find((c) => c.id === n) : undefined;
    return def ? [{ id: `${campo.id}.${def.id}`, nombre: `${campo.nombre || campo.id} › ${def.nombre || def.id}`, tipo: def.tipo }] : [];
  });
}

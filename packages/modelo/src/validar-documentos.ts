/**
 * Validación de los ficheros de la app (app.json › documentos) y de quien los usa (componentes y comandos de disco).
 * DISCO-VIRTUAL.md §8. Lo que no se puede comprobar sin la instancia (la senda física de cada carpeta) lo cuenta el
 * esquema: FWK_DISCO «carpetas» al actualizarlo (lista blanca del script, si existen, si son de instancias).
 */
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { TODOS_LOS_ROLES, type DestinoFicheros, type Documentos } from "./documentos.js";
import type { App } from "./esquemas.js";

export interface ProblemaFicheros {
  nivel: "error" | "aviso";
  donde: string;
  mensaje: string;
}

/** Variables que tiene que tener FWK_DISCO (local, no privada) para que Velella pueda llamarlo. */
export const VARIABLES_FWK_DISCO = ["OPERACION", "RUTA", "DESTINO", "TOKEN", "RESULTADO", "ERROR", "MAXIMO"] as const;
/** Campos de la tabla temporal. */
export const CAMPOS_TABLA_TEMPORAL = ["TOKEN", "NAME", "FICHERO"] as const;

/** Lo que pide a Velneo la app por declarar ficheros: procesos, tabla temporal (alta, lectura y baja). */
export function usosDocumentos(doc: Documentos | undefined): { procesos: string[]; tablaTemporal: string | null } {
  if (!doc) return { procesos: [], tablaTemporal: null };
  const procesos = new Set<string>();
  for (const d of Object.values(doc.destinos)) {
    if (d.tipo === "disco") procesos.add(d.proceso);
    else for (const p of [d.subir, d.bajar, d.borrar]) if (p) procesos.add(p);
  }
  return { procesos: [...procesos], tablaTemporal: doc.tablaTemporal };
}

export function validarDocumentosApp(app: App, esquema: EsquemaLock | null): ProblemaFicheros[] {
  const doc = app.documentos;
  if (!doc) return [];
  const out: ProblemaFicheros[] = [];
  const err = (donde: string, mensaje: string) => out.push({ nivel: "error", donde, mensaje });
  const aviso = (donde: string, mensaje: string) => out.push({ nivel: "aviso", donde, mensaje });
  const base = "app.json › documentos";
  const roles = new Set(app.roles.map((r) => r.id));
  const comprobarRoles = (lista: readonly string[], donde: string) => {
    for (const r of lista) if (r !== TODOS_LOS_ROLES && !roles.has(r)) err(donde, `El rol "${r}" no existe en app.json`);
  };

  if (!Object.keys(doc.destinos).length) err(`${base} › destinos`, "Declara al menos un destino (p. ej. el disco del servidor)");
  if (!doc.destinos[doc.porDefecto]) err(`${base} › porDefecto`, `El destino "${doc.porDefecto}" no existe en destinos`);

  const procesos = new Map((esquema?.procesos ?? []).map((p) => [p.id, p]));
  const comprobarProceso = (id: string, variables: readonly string[], donde: string, tarea: string) => {
    if (!esquema) return;
    const p = procesos.get(id);
    if (!p) return err(donde, `El proceso ${id} no está en el esquema (${tarea})`);
    const faltan = variables.filter((v) => !p.variables.some((x) => x.id === v));
    if (faltan.length) err(donde, `El proceso ${id} no tiene las variables ${faltan.join(", ")} (locales y no privadas)`);
  };

  for (const [id, d] of Object.entries(doc.destinos)) {
    const dd = `${base} › destinos › ${id}`;
    if (d.tipo === "disco") {
      const carpetas = Object.entries(d.carpetas);
      if (!carpetas.length) err(`${dd} › carpetas`, "Declara al menos una carpeta compartida");
      comprobarProceso(d.proceso, VARIABLES_FWK_DISCO, `${dd} › proceso`, "pega velneo/FWK_DISCO.js en un proceso JavaScript con acceso web");
      const enLock = esquema?.disco && esquema.disco.proceso === d.proceso ? new Map(esquema.disco.carpetas.map((c) => [c.nombre, c])) : null;
      for (const [nombre, c] of carpetas) {
        const dc = `${dd} › carpetas › ${nombre}`;
        comprobarRoles([...c.leer, ...c.escribir, ...c.borrar], dc);
        if (!c.leer.length && !c.escribir.length) aviso(dc, "Nadie puede leer ni escribir en esta carpeta");
        for (const r of c.borrar) if (!c.escribir.includes(r) && !c.escribir.includes(TODOS_LOS_ROLES) && r !== TODOS_LOS_ROLES) aviso(dc, `El rol ${r} puede borrar pero no escribir`);
        if (/^(database|tentacloud)$/i.test(nombre)) aviso(dc, "Parece la carpeta de las instancias: los documentos van en una carpeta propia (DISCO-VIRTUAL.md §8.3)");
        if (!enLock) continue;
        const l = enLock.get(nombre);
        if (!l) err(dc, `La carpeta ${nombre} no está en CARPETAS de FWK_DISCO.js: añádela al script con su senda y actualiza el esquema`);
        else if (l.instancias) err(dc, `La carpeta ${nombre} tiene los ficheros de las instancias de Velneo: nunca se usa para documentos (DISCO-VIRTUAL.md §8.3)`);
        else if (!l.existe) err(dc, `La senda de la carpeta ${nombre} no existe en el servidor (revisa CARPETAS en FWK_DISCO.js)`);
      }
      if (esquema && !enLock && procesos.has(d.proceso)) aviso(`${dd} › carpetas`, "El esquema no sabe qué carpetas tiene FWK_DISCO.js: actualiza el esquema para comprobarlas");
    } else {
      comprobarRoles([...d.permisos.leer, ...d.permisos.escribir, ...d.permisos.borrar], `${dd} › permisos`);
      comprobarProceso(d.subir, ["TOKEN", "RUTA", "RUTA_FINAL", "ERROR"], `${dd} › subir`, "créalo con acceso web");
      comprobarProceso(d.bajar, ["TOKEN", "RUTA", "ERROR"], `${dd} › bajar`, "créalo con acceso web");
      if (d.borrar) comprobarProceso(d.borrar, ["RUTA", "ERROR"], `${dd} › borrar`, "créalo con acceso web");
    }
  }

  // Tabla temporal: TOKEN (índice único), NAME y FICHERO (objeto binario).
  if (esquema) {
    const t = esquema.tablas.find((x) => x.id === doc.tablaTemporal);
    const dt = `${base} › tablaTemporal`;
    if (!t) err(dt, `La tabla ${doc.tablaTemporal} no existe en el esquema (créala en el proyecto de datos, no en memoria)`);
    else {
      for (const c of CAMPOS_TABLA_TEMPORAL) if (!t.campos.some((x) => x.id === c)) err(dt, `${t.id} no tiene el campo ${c}`);
      const f = t.campos.find((x) => x.id === "FICHERO");
      if (f && !["objeto", "binario"].includes(f.tipo)) err(dt, `${t.id}.FICHERO tiene que ser un campo objeto binario (es ${f.tipo})`);
      if (!t.indices.some((i) => i.id === "TOKEN" || (i.partes?.length === 1 && i.partes[0] === "TOKEN"))) aviso(dt, `${t.id} no tiene el índice TOKEN: sin él, FWK_DISCO no encuentra los ficheros (crea el índice TOKEN, clave única, campo TOKEN)`);
    }
  }
  return out;
}

export type UsoFicheros = { destino: { id: string; destino: DestinoFicheros } | null; carpeta: string | null };

/**
 * Comprueba quién usa ficheros (componente o comando): que haya documentos, que el destino exista y encaje (las
 * operaciones de carpetas solo con el disco) y que la carpeta esté declarada. Devuelve el destino resuelto.
 */
export function validarUsoFicheros(
  app: App,
  uso: { destino?: unknown; carpeta?: unknown; soloDisco?: boolean; que: string },
  donde: string,
  err: (donde: string, mensaje: string) => void,
): UsoFicheros {
  const doc = app.documentos;
  const nada: UsoFicheros = { destino: null, carpeta: null };
  if (!doc) {
    err(donde, `${uso.que} necesita app.json › documentos (dónde van los ficheros y qué roles pueden usarlos)`);
    return nada;
  }
  const idDestino = typeof uso.destino === "string" && uso.destino ? uso.destino : doc.porDefecto;
  const destino = doc.destinos[idDestino];
  if (!destino) {
    err(`${donde} › destino`, `El destino "${idDestino}" no existe en app.json › documentos`);
    return nada;
  }
  const carpeta = typeof uso.carpeta === "string" && uso.carpeta ? uso.carpeta : null;
  if (destino.tipo === "proceso") {
    if (uso.soloDisco) err(`${donde} › destino`, `${uso.que} solo funciona con carpetas del disco del servidor; "${idDestino}" es el gestor documental`);
    if (carpeta) err(`${donde} › carpeta`, `Con el gestor documental ("${idDestino}") no hay carpeta: déjala vacía`);
    return { destino: { id: idDestino, destino }, carpeta: null };
  }
  if (!carpeta) err(`${donde} › carpeta`, "Elige la carpeta del disco");
  else if (!Object.prototype.hasOwnProperty.call(destino.carpetas, carpeta)) err(`${donde} › carpeta`, `La carpeta ${carpeta} no está declarada en app.json › documentos › destinos › ${idDestino}`);
  return { destino: { id: idDestino, destino }, carpeta };
}

/** Valor que guarda Velneo en el campo «tabla» de un documento (TAB): proyecto/ID si se conoce, si no el ID. */
export function valorTablaDocumento(t: TablaEsquema | undefined, id: string): string {
  return t?.idRef || id;
}

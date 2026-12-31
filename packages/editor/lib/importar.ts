/**
 * Pasar una app de un almacén a otro (NUBE-MINIMA.md N1.4): de la carpeta de trabajo a un espacio de la nube, con
 * todo lo suyo: definición, esquema, conexión de desarrollo, destinos, versiones publicadas, imágenes, diario,
 * historial, registro de la IA, propuestas y ajustes del equipo. No toca el origen.
 */
import "server-only";
import { ficheroDe } from "@velneo-builder/modelo";
import type { Almacenes } from "./almacenes";

export interface ResumenImportacion {
  app: string;
  paginas: number;
  versiones: number;
  recursos: number;
  diario: number;
  historial: number;
  ia: number;
  propuestas: number;
}

/** Copia la app `id` de `origen` a `destino` (que no debe tenerla). Si falla a medias, se dice qué faltó. */
export async function importarApp(origen: Almacenes, destino: Almacenes, id: string): Promise<ResumenImportacion> {
  if (await destino.apps.existe(id)) throw new Error(`El destino ya tiene una app «${id}»`);
  const o = origen.app(id);
  const d = await o.definicion.cargar();
  await destino.apps.crear(id, {
    app: d.app,
    paginas: d.paginas.map((datos) => ({ fichero: ficheroDe(datos), datos })),
    esquema: d.esquema,
    secretos: (await o.secretos.leer()) ?? {},
  });
  const x = destino.app(id);
  await x.destinos.guardar(await o.destinos.leer());
  const versiones = await o.versiones.listar();
  for (const v of versiones) await x.versiones.guardar(v);
  const recursos = await o.recursos.listar();
  for (const r of recursos) {
    const datos = await o.recursos.leer(r.ruta);
    if (datos) await x.recursos.guardar(r.ruta, datos);
  }
  // Todo el diario, el historial y la IA (sin límite de fechas).
  const diario = await o.diario.leer(1200);
  for (const e of diario) await x.diario.anotar(e);
  const historial = await o.historial.leer("");
  for (const g of historial) await x.historial.anotar(g);
  const ia = await o.ia.leer(36_500);
  for (const e of ia) await x.ia.anotar(e);
  const propuestas = await o.propuestas.listar();
  for (const p of propuestas) await x.propuestas.guardar(p);
  await x.equipo.guardar(await o.equipo.leer());
  return { app: id, paginas: d.paginas.length, versiones: versiones.length, recursos: recursos.length, diario: diario.length, historial: historial.length, ia: ia.length, propuestas: propuestas.length };
}

/** Los sistemas de diseño propios del espacio (una vez por espacio, no por app). */
export async function importarTemas(origen: Almacenes, destino: Almacenes): Promise<number> {
  const lista = await origen.temas.listar();
  for (const t of lista) await destino.temas.guardar(t);
  return lista.length;
}

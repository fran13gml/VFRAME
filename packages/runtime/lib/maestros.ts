/**
 * Campos de maestros en el servidor (modelo › maestros.ts, PLAN-VERSION-INTERNA.md §2).
 *
 * La API de instancia no navega punteros: «FAM.NAME» se resuelve leyendo FAM_M por clave. Se agrupa por valor
 * distinto (50 artículos de 3 familias = 3 lecturas), se leen en paralelo con un tope y se guardan en una caché
 * por petición. El resultado se deja PLANO en la fila (`fila["FAM.NAME"]`), que es como lo leen las fórmulas.
 * Los maestros se leen con la misma credencial del rol: lo que el rol no puede leer queda vacío.
 */
import "server-only";
import { rutaMaestro, type PasoMaestro } from "@velneo-builder/modelo";
import { VelneoError, type ClienteVelneo, type Registro } from "@velneo-builder/conector";
import type { AppEnEjecucion } from "./app";
import { campoClave, tablaEsquema } from "./velneo";

/** Lecturas de maestros en paralelo como máximo. */
const PARALELO = 8;
/** Maestros distintos por llamada como máximo (una página de 500 filas con 500 familias distintas). */
const MAX_DISTINTOS = 500;

/** Caché de una petición: «FAM_M|VTA|NAME,ID» → registro (o null si no existe o no se puede leer). */
export type CacheMaestros = Map<string, Promise<Registro | null>>;

export function nuevaCacheMaestros(): CacheMaestros {
  return new Map();
}

async function enParalelo<T>(tareas: (() => Promise<T>)[], max: number): Promise<T[]> {
  const res: T[] = new Array(tareas.length);
  let i = 0;
  const trabajador = async () => {
    while (i < tareas.length) {
      const n = i++;
      res[n] = await tareas[n]!();
    }
  };
  await Promise.all(Array.from({ length: Math.min(max, tareas.length) }, trabajador));
  return res;
}

const vacio = (v: unknown) => v === undefined || v === null || v === "";

/**
 * Rellena en `filas` (de la tabla `tabla`) los campos de maestro de `rutas` («FAM.NAME», «FAM.GRUPO.NAME»).
 * Modifica las filas en el sitio. Las rutas que no se pueden resolver (sin inspector, sin permiso) quedan a null.
 */
export async function resolverMaestros(
  velneo: ClienteVelneo,
  app: AppEnEjecucion,
  tabla: string,
  filas: Record<string, unknown>[],
  rutas: Iterable<string> | undefined,
  cache: CacheMaestros = nuevaCacheMaestros(),
): Promise<void> {
  const lista = [...(rutas ?? [])].filter((r) => r.includes("."));
  if (!lista.length || !filas.length || !app.esquema) return;

  // Agrupar por el primer puntero: FAM → ["NAME", "GRUPO.NAME"].
  const grupos = new Map<string, { paso: PasoMaestro; resto: Set<string> }>();
  for (const ruta of lista) {
    const r = rutaMaestro(app.esquema, tabla, ruta);
    if (!r.ok) {
      for (const f of filas) f[ruta] = null;
      continue;
    }
    const paso = r.pasos[0]!;
    const g = grupos.get(paso.puntero) ?? { paso, resto: new Set<string>() };
    g.resto.add(ruta.slice(paso.puntero.length + 1));
    grupos.set(paso.puntero, g);
  }

  await Promise.all(
    [...grupos.values()].map(async ({ paso, resto }) => {
      const puntero = paso.puntero;
      // Tabla estática: el nombre del ítem está en el esquema; no se llama a Velneo.
      if (paso.tipo === "estatica") {
        const items = app.esquema!.tablasEstaticas.find((e) => e.id === paso.estatica)?.items ?? [];
        for (const f of filas) {
          const item = items.find((it) => String(it.id) === String(f[puntero] ?? ""));
          for (const s of resto) f[`${puntero}.${s}`] = item ? (s === "ID" ? item.id : item.nombre) : null;
        }
        return;
      }

      const destino = tablaEsquema(app, paso.tabla);
      const clave = campoClave(destino);
      if (!clave) {
        for (const f of filas) for (const s of resto) f[`${puntero}.${s}`] = null;
        return;
      }
      // Campos que hacen falta del maestro: los directos y los punteros de los siguientes niveles.
      const campos = new Set<string>([clave]);
      for (const s of resto) campos.add(s.split(".")[0]!);
      const camposTxt = [...campos].sort().join(",");

      const distintos = [...new Set(filas.map((f) => f[puntero]).filter((v) => !vacio(v)).map(String))].slice(0, MAX_DISTINTOS);
      const leidos = await enParalelo(
        distintos.map((v) => () => {
          const k = `${paso.tabla}|${v}|${camposTxt}`;
          let p = cache.get(k);
          if (!p) {
            p = velneo.tablas.leer(paso.tabla, { partes: { [clave]: v } }, { campos: [...campos] }).catch((e: unknown) => {
              // No existe (puntero huérfano) o el rol no puede leerlo: vacío, como Velneo con un maestro inexistente.
              if (!(e instanceof VelneoError && (e.status === 404 || e.status === 403))) console.error(`[vframe] maestro ${paso.tabla} ${v}:`, e);
              return null;
            });
            cache.set(k, p);
          }
          return p;
        }),
        PARALELO,
      );
      const porValor = new Map<string, Record<string, unknown> | null>();
      distintos.forEach((v, i) => porValor.set(v, leidos[i] ? { ...leidos[i]! } : null));

      // Niveles siguientes (FAM.GRUPO.NAME): se resuelven sobre los maestros leídos.
      const siguientes = [...resto].filter((s) => s.includes("."));
      const maestros = [...porValor.values()].filter((m): m is Record<string, unknown> => !!m);
      if (siguientes.length) await resolverMaestros(velneo, app, paso.tabla, maestros, siguientes, cache);

      for (const f of filas) {
        const m = vacio(f[puntero]) ? null : (porValor.get(String(f[puntero])) ?? null);
        for (const s of resto) f[`${puntero}.${s}`] = m ? (m[s] ?? null) : null;
      }
    }),
  );
}

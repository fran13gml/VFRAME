/**
 * Disco del servidor al importar el esquema (DISCO-VIRTUAL.md): pregunta a FWK_DISCO qué carpetas tiene en su lista
 * blanca, si existen y si son de instancias. Así el validador puede avisar ANTES de publicar de una carpeta de
 * app.json que el script no conoce, o que apunta a los datos de las instancias.
 */
import type { ClienteVelneo } from "../index.js";
import type { EsquemaLock } from "./tipos.js";

export type DiscoLock = NonNullable<EsquemaLock["disco"]>;

/** null si el proceso devuelve algo que no se entiende (versión antigua del script). Lanza si falla la llamada. */
export async function leerDisco(cliente: ClienteVelneo, proceso = "FWK_DISCO"): Promise<DiscoLock | null> {
  const r = await cliente.procesos.ejecutar(proceso, { OPERACION: "carpetas" }, { timeoutMs: 30_000 });
  const v = r.variables ?? {};
  if (typeof v.ERROR === "string" && v.ERROR) throw new Error(`${proceso}: ${v.ERROR}`);
  let lista: unknown;
  try {
    lista = JSON.parse(String(v.RESULTADO ?? ""));
  } catch {
    return null;
  }
  if (!Array.isArray(lista)) return null;
  const carpetas = lista
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof (x as { nombre?: unknown }).nombre === "string")
    .map((x) => ({ nombre: String(x.nombre), existe: x.existe === true, instancias: x.instancias === true }));
  return { proceso, carpetas };
}

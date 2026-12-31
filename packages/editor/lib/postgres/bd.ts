/**
 * Conexión a PostgreSQL (NUBE-MINIMA.md §7). El editor trabaja con un usuario que es miembro de `vframe_app`:
 * sin permisos para saltarse la seguridad por fila. Cada operación va en una transacción que fija el espacio.
 *
 *   VFRAME_BD_URL        postgres://usuario:clave@servidor/base   (usuario del editor, miembro de vframe_app)
 */
import "server-only";
import pg from "pg";

let pool: pg.Pool | null = null;

export function poolBd(): pg.Pool {
  if (pool) return pool;
  const url = process.env.VFRAME_BD_URL;
  if (!url) throw new Error("Falta VFRAME_BD_URL (la conexión a PostgreSQL)");
  pool = new pg.Pool({ connectionString: url, max: Number(process.env.VFRAME_BD_CONEXIONES ?? 10), idleTimeoutMillis: 30_000 });
  return pool;
}

/** Para las pruebas: cierra el pool. */
export async function cerrarBd() {
  const p = pool;
  pool = null;
  await p?.end();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Una transacción dentro de un espacio: todas las consultas de `fn` solo ven y tocan filas de ese espacio (lo
 * garantiza la base de datos, no este código). Si `fn` falla, no queda nada a medias.
 */
export async function enEspacio<T>(espacio: string, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  if (!UUID.test(espacio)) throw new Error(`Espacio no válido: «${espacio}»`);
  const c = await poolBd().connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('vframe.espacio', $1, true)", [espacio]);
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

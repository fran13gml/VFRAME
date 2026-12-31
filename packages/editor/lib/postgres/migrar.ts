/**
 * Migraciones de la base de datos (NUBE-MINIMA.md §7.5): `migraciones/NNN_*.sql` en orden, una vez cada una,
 * anotadas en `vframe_migraciones`. Las aplica el papel dueño (VFRAME_BD_URL_DUENO), nunca el del editor.
 * Tras cada una, `vframe_app` recibe permisos sobre las tablas nuevas.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

export const CARPETA_MIGRACIONES = fileURLToPath(new URL("./migraciones/", import.meta.url));

export async function migrar(urlDueno: string, carpeta = CARPETA_MIGRACIONES): Promise<string[]> {
  const c = new pg.Client({ connectionString: urlDueno });
  await c.connect();
  const aplicadas: string[] = [];
  try {
    await c.query("CREATE TABLE IF NOT EXISTS vframe_migraciones (nombre text PRIMARY KEY, aplicada timestamptz NOT NULL DEFAULT now())");
    // Una migración a la vez aunque arranquen dos editores.
    await c.query("SELECT pg_advisory_lock(727274)");
    const hechas = new Set((await c.query<{ nombre: string }>("SELECT nombre FROM vframe_migraciones")).rows.map((r) => r.nombre));
    for (const f of readdirSync(carpeta).filter((x) => /^\d{3}_[a-z0-9_]+\.sql$/.test(x)).sort()) {
      if (hechas.has(f)) continue;
      await c.query("BEGIN");
      try {
        await c.query(readFileSync(join(carpeta, f), "utf8"));
        await c.query("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO vframe_app");
        await c.query("GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO vframe_app");
        await c.query("REVOKE ALL ON vframe_migraciones FROM vframe_app");
        await c.query("INSERT INTO vframe_migraciones (nombre) VALUES ($1)", [f]);
        await c.query("COMMIT");
        aplicadas.push(f);
      } catch (e) {
        await c.query("ROLLBACK");
        throw new Error(`La migración ${f} ha fallado: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } finally {
    await c.query("SELECT pg_advisory_unlock(727274)").catch(() => undefined);
    await c.end();
  }
  return aplicadas;
}

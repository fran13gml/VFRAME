/**
 * PostgreSQL de pruebas: con VFRAME_PRUEBAS_PG (URL del dueño, p. ej. postgres://postgres@localhost:5432/postgres)
 * crea una base nueva, aplica las migraciones y deja VFRAME_BD_URL con un usuario que SOLO es miembro de vframe_app
 * (como en producción: sin saltarse la seguridad por fila). Sin la variable, las pruebas de PostgreSQL se saltan.
 */
import { randomBytes } from "node:crypto";
import pg from "pg";
import { migrar } from "../lib/postgres/migrar";

export const URL_DUENO = process.env.VFRAME_PRUEBAS_PG ?? "";
export const hayPg = !!URL_DUENO;

const conBase = (url: string, base: string) => {
  const u = new URL(url);
  u.pathname = `/${base}`;
  return u.toString();
};

export async function prepararPg(): Promise<{ urlDueno: string; borrar: () => Promise<void> }> {
  const base = `vframe_pruebas_${randomBytes(4).toString("hex")}`;
  const usuario = `vframe_editor_${randomBytes(3).toString("hex")}`;
  const clave = randomBytes(12).toString("hex");
  const admin = new pg.Client({ connectionString: URL_DUENO });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${base}`);
  await admin.end();
  const urlDueno = conBase(URL_DUENO, base);
  await migrar(urlDueno);
  const d = new pg.Client({ connectionString: urlDueno });
  await d.connect();
  await d.query(`CREATE ROLE ${usuario} LOGIN PASSWORD '${clave}' NOSUPERUSER NOBYPASSRLS IN ROLE vframe_app`);
  await d.end();
  const u = new URL(urlDueno);
  u.username = usuario;
  u.password = clave;
  process.env.VFRAME_BD_URL = u.toString();
  process.env.VFRAME_CLAVE_MAESTRA ??= randomBytes(32).toString("base64");
  return {
    urlDueno,
    borrar: async () => {
      const { cerrarBd } = await import("../lib/postgres/bd");
      await cerrarBd();
      const a = new pg.Client({ connectionString: URL_DUENO });
      await a.connect();
      await a.query(`DROP DATABASE IF EXISTS ${base} WITH (FORCE)`);
      await a.query(`DROP ROLE IF EXISTS ${usuario}`);
      await a.end();
    },
  };
}

/**
 * Prepara la nube de pruebas desde cero: base de datos nueva, migraciones, usuario del editor (solo vframe_app),
 * dos espacios con su propietario (Granja Navarro y Otra Empresa) y la app de pruebas importada en el primero.
 * Deja en datos.json los enlaces para poner las contraseñas.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { BASE_DATOS, CARPETA, CARPETA_AGENTE, CLAVE_MAESTRA, CLAVE_SIMULADOR, CLAVE_USUARIO, DATOS, URL_BD_DUENO, URL_BD_EDITOR, URL_DUENO, URL_EDITOR, URL_SIMULADOR, USUARIO } from "./rutas.mjs";

if (!URL_DUENO) throw new Error("Falta VFRAME_PRUEBAS_PG (URL del dueño de un PostgreSQL de pruebas)");
const raiz = fileURLToPath(new URL("../../", import.meta.url));
const admin = new pg.Client({ connectionString: URL_DUENO });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS ${BASE_DATOS} WITH (FORCE)`);
await admin.query(`CREATE DATABASE ${BASE_DATOS}`);
await admin.end();

const env = { ...process.env, VFRAME_BD_URL_DUENO: URL_BD_DUENO, VFRAME_BD_URL: URL_BD_EDITOR, VFRAME_CLAVE_MAESTRA: CLAVE_MAESTRA, VFRAME_URL_PUBLICA: URL_EDITOR, VFRAME_SCRYPT_LOGN: "12" };
const nube = (...args) => execFileSync("npm", ["run", "nube", "--silent", "-w", "@velneo-builder/editor", "--", ...args], { cwd: raiz, env, encoding: "utf8" }).trim();
nube("migrar");
const d = new pg.Client({ connectionString: URL_BD_DUENO });
await d.connect();
await d.query(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${USUARIO}') THEN EXECUTE 'DROP OWNED BY ${USUARIO}'; ELSE CREATE ROLE ${USUARIO} LOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$`);
await d.query(`ALTER ROLE ${USUARIO} WITH LOGIN PASSWORD '${CLAVE_USUARIO}'`);
await d.query(`GRANT vframe_app TO ${USUARIO}`);
await d.end();

const navarro = nube("espacio", "Granja Navarro");
const otra = nube("espacio", "Otra Empresa");
rmSync(CARPETA, { recursive: true, force: true });
mkdirSync(join(CARPETA, "apps"), { recursive: true });
cpSync(join(raiz, "pruebas/app-e2e"), join(CARPETA, "apps", "art"), { recursive: true });
// Como en producción: login contra los usuarios de Velneo (el simulador tiene a PEPE). Sin login sería modo desarrollo.
{
  const f = join(CARPETA, "apps", "art", "app.json");
  writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), login: {} }, null, 2));
}
// Conexión de desarrollo: el simulador (se guarda cifrada en la base de datos al importar).
writeFileSync(join(CARPETA, "apps", "art", ".env"), `VELNEO_URL=${URL_SIMULADOR}/fwk_api/\nVELNEO_KEY=${CLAVE_SIMULADOR}\n`);
execFileSync("npm", ["run", "nube", "--silent", "-w", "@velneo-builder/editor", "--", "importar", navarro, "art"], { cwd: raiz, env: { ...env, VFRAME_APPS: join(CARPETA, "apps") }, encoding: "utf8" });
// Runtime de producción: su conexión con «Velneo» (el simulador) y la clave pública del espacio, como en el VPS.
mkdirSync(join(CARPETA, "produccion"), { recursive: true });
writeFileSync(join(CARPETA, "produccion", ".env"), `VELNEO_URL=${URL_SIMULADOR}/fwk_api/\nVELNEO_KEY=${CLAVE_SIMULADOR}\n`);
writeFileSync(join(CARPETA, "clave-publica.txt"), nube("clave-publica", navarro));
// Agente: la conexión de PRODUCCIÓN de la app, en su servidor (la escribe su administrador; nunca pasa por la nube).
mkdirSync(join(CARPETA_AGENTE, "apps", "art"), { recursive: true });
writeFileSync(join(CARPETA_AGENTE, "apps", "art", ".env"), `VELNEO_URL=${URL_SIMULADOR}/fwk_api/\nVELNEO_KEY=${CLAVE_SIMULADOR}\n`);
const enlace = (salida) => salida.split("\n").pop().trim();
writeFileSync(
  DATOS,
  JSON.stringify({
    navarro,
    otra,
    enlaceFrankie: enlace(nube("propietario", "frankie@vframe.es", "Frankie", navarro)),
    enlaceBea: enlace(nube("propietario", "bea@otra.es", "Bea", otra)),
  }),
);
console.log("Nube de pruebas lista");

#!/usr/bin/env node
/**
 * Órdenes del agente de Velella (NUBE-MINIMA.md §13), dentro de su contenedor:
 *   emparejar <CÓDIGO> [nombre]   canjea el código de «Agentes» (nube) y guarda agente.json (0600)
 *   estado                        qué apps sirve, en qué subdominio y qué versión tiene cada una
 * Variables: VFRAME_AGENTE (carpeta del agente, /srv/vframe) y VFRAME_NUBE (https://editor.dominio).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join, resolve } from "node:path";

const base = process.env.VFRAME_AGENTE ? resolve(process.env.VFRAME_AGENTE) : null;
const salir = (m, c = 1) => {
  console.error(m);
  process.exit(c);
};
if (!base) salir("Falta VFRAME_AGENTE (la carpeta del agente)");
const [orden, ...args] = process.argv.slice(2);

function leer(f) {
  try {
    return JSON.parse(readFileSync(join(base, f), "utf8"));
  } catch {
    return null;
  }
}

if (orden === "emparejar") {
  const codigo = args[0];
  const nube = (process.env.VFRAME_NUBE ?? "").replace(/\/$/, "");
  if (!codigo) salir("Uso: emparejar <CÓDIGO>   (el código lo da la nube en «Agentes» → «Añadir un agente»)");
  if (!/^https?:\/\//.test(nube)) salir("Falta VFRAME_NUBE (la dirección del editor en la nube, p. ej. https://editor.tentacode.es)");
  if (leer("agente.json") && !args.includes("--otra-vez")) salir("Este agente ya está emparejado. Para emparejarlo de nuevo (otro código): emparejar <CÓDIGO> --otra-vez");
  let r;
  try {
    r = await fetch(`${nube}/api/agente`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: "emparejar", codigo, runtime: process.env.npm_package_version ?? "" }),
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    salir(`No se puede hablar con ${nube}: ${e.message}`);
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.credencial) salir(d.error ?? `La nube responde ${r.status}`);
  mkdirSync(base, { recursive: true });
  const conf = { agente: d.agente, credencial: d.credencial, espacio: d.espacio, clavePublica: d.clavePublica, nube, nombre: d.nombre || args.filter((a) => !a.startsWith("--")).slice(1).join(" ") || hostname() };
  const tmp = join(base, `agente.json.tmp-${process.pid}`);
  writeFileSync(tmp, JSON.stringify(conf, null, 2), { mode: 0o600 });
  renameSync(tmp, join(base, "agente.json"));
  console.log(`Emparejado: «${conf.nombre}» en el espacio «${d.espacioNombre}». Arranca el agente (docker compose up -d) y elige este agente al publicar.`);
} else if (orden === "estado") {
  const conf = leer("agente.json");
  if (!conf) salir("Sin emparejar: emparejar <CÓDIGO>");
  console.log(`Agente «${conf.nombre}» · nube ${conf.nube}`);
  const hosts = leer("hosts.json") ?? {};
  const apps = existsSync(join(base, "apps")) ? readdirSync(join(base, "apps")) : [];
  for (const app of apps) {
    const h = Object.entries(hosts).filter(([, a]) => a === app).map(([x]) => x);
    const actual = existsSync(join(base, "apps", app, "ACTUAL")) ? readFileSync(join(base, "apps", app, "ACTUAL"), "utf8").trim() : "—";
    const env = existsSync(join(base, "apps", app, ".env")) ? "" : "  ⚠ falta apps/" + app + "/.env (claves de Velneo de producción)";
    console.log(`  ${app}: versión ${actual} en ${h.join(", ") || "(ningún subdominio)"}${env}`);
  }
  if (!apps.length) console.log("  Todavía no sirve ninguna app: elígelo al publicar desde el editor.");
} else {
  salir("Órdenes: emparejar <CÓDIGO> · estado");
}

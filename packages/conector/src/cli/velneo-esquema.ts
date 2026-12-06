#!/usr/bin/env node
/**
 * velneo-esquema — genera o actualiza esquema.lock.json desde una instancia Velneo 38.
 *
 *   $env:VELNEO_URL = "https://servidor/fwk_api"
 *   $env:VELNEO_KEY = "clave del perfil de diseño (acceso completo)"
 *   npx velneo-esquema --salida esquema.lock.json [--rol comercial=VELNEO_KEY_COMERCIAL ...]
 *
 * Las claves se leen de variables de entorno (nunca como argumento: quedarían en el historial).
 * Si el fichero de salida ya existe, se usa como lock anterior y se muestran los cambios.
 */
import { accessSync, constants, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { compararEsquemas, crearCliente, importarEsquema, VelneoError, type ClienteVelneo, type EsquemaLock } from "../index.js";

const AYUDA = `Uso: velneo-esquema [opciones]
  --url <url>            Ruta "Apirest instancia" (o variable VELNEO_URL)
  --clave-env <VAR>      Variable con la clave de diseño (por defecto VELNEO_KEY)
  --rol <rol>=<VAR>      Rol de la app y variable con su clave (repetible)
  --salida <fichero>     Por defecto esquema.lock.json
  --ayuda`;

function salir(mensaje: string, codigo = 1): never {
  console.error(mensaje);
  process.exit(codigo);
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      url: { type: "string" },
      "clave-env": { type: "string", default: "VELNEO_KEY" },
      rol: { type: "string", multiple: true, default: [] },
      salida: { type: "string", default: "esquema.lock.json" },
      ayuda: { type: "boolean", default: false },
    },
  });
  if (values.ayuda) salir(AYUDA, 0);

  const url = values.url ?? process.env.VELNEO_URL;
  if (!url) salir("Falta --url o la variable VELNEO_URL\n\n" + AYUDA);
  const leerClave = (variable: string) => process.env[variable] || salir(`La variable de entorno ${variable} está vacía`);

  const nuevo = (credencial: string) => crearCliente({ url, credencial, timeoutMs: 60_000 });
  const diseno = nuevo(leerClave(values["clave-env"]));
  const roles: Record<string, ClienteVelneo> = {};
  for (const r of values.rol) {
    const [nombre, variable] = r.split("=");
    if (!nombre || !variable) salir(`--rol mal escrito: "${r}" (formato rol=VARIABLE)`);
    roles[nombre] = nuevo(leerClave(variable));
  }

  const salida = resolve(values.salida);
  // Comprobar ANTES de leer la instancia que se podrá escribir el resultado (crea la carpeta si falta).
  try {
    mkdirSync(dirname(salida), { recursive: true });
    accessSync(dirname(salida), constants.W_OK);
    if (existsSync(salida)) accessSync(salida, constants.W_OK);
  } catch (e) {
    salir(`No se puede escribir en ${salida}: ${e instanceof Error ? e.message : String(e)}`);
  }
  let anterior: EsquemaLock | undefined;
  if (existsSync(salida)) {
    try {
      anterior = JSON.parse(readFileSync(salida, "utf8")) as EsquemaLock;
    } catch {
      salir(`${salida} existe pero no es un esquema válido`);
    }
  }

  const t0 = Date.now();
  const esquema = await importarEsquema({ diseno, roles, anterior, alProgreso: (m) => console.log(m) });
  writeFileSync(salida, JSON.stringify(esquema, null, 2) + "\n", "utf8");

  const campos = esquema.tablas.reduce((n, t) => n + t.campos.length, 0);
  console.log(`\n✔ ${salida} en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(`  ${esquema.tablas.length} tablas, ${campos} campos, ${esquema.tablasEstaticas.length} estáticas, ${esquema.procesos.length} procesos, ${esquema.busquedas.length} búsquedas`);
  console.log(`  Roles: ${Object.keys(esquema.roles).join(", ")}`);
  console.log(`  Huella: ${esquema.huella}`);
  if (esquema.avisos.length) {
    console.log(`  ⚠ ${esquema.avisos.length} avisos:`);
    for (const a of esquema.avisos.slice(0, 20)) console.log(`    ${a.codigo} ${a.objeto}: ${a.mensaje}`);
  }

  if (anterior) {
    const cambios = compararEsquemas(anterior, esquema);
    if (cambios.length === 0) console.log("\nSin cambios respecto al esquema anterior.");
    else {
      console.log(`\nCambios respecto al esquema anterior (${cambios.length}):`);
      const icono = { rompe: "✖", aviso: "⚠", info: "+" } as const;
      for (const c of cambios.slice(0, 100)) console.log(`  ${icono[c.gravedad]} ${c.ruta}: ${c.mensaje}`);
    }
  }
}

main().catch((e: unknown) => {
  if (e instanceof VelneoError) salir(`Error de Velneo ${e.status}: ${e.mensaje}`);
  salir(e instanceof Error ? e.message : String(e));
});

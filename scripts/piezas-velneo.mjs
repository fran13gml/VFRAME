#!/usr/bin/env node
/**
 * Copia los scripts de Velneo (velneo/*.js) al paquete modelo como texto, para que el editor y la IA puedan entregar
 * al desarrollador el fichero exacto que tiene que pegar en vDevelop (y con su configuración rellena).
 * Uso: node scripts/piezas-velneo.mjs   (un test comprueba que la copia está al día)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const aqui = (r) => fileURLToPath(new URL(r, import.meta.url));
const PIEZAS = ["FWK_DISCO.js", "FWK_INSPECTOR.js", "FWK_LOGIN_INICIO.js", "FWK_LOGIN.js", "FWK_SESION_VALIDA.js", "FWK_SESION_INICIO.js", "FWK_CORREO.js"];
const lineas = [
  "// Generado por scripts/piezas-velneo.mjs a partir de velneo/*.js: no editar a mano.",
  "/* eslint-disable */",
  "export const PIEZAS_VELNEO: Record<string, string> = {",
  ...PIEZAS.map((n) => `  ${JSON.stringify(n)}: ${JSON.stringify(readFileSync(aqui(`../velneo/${n}`), "utf8"))},`),
  "};",
  "",
];
writeFileSync(aqui("../packages/modelo/src/velneo/piezas.generado.ts"), lineas.join("\n"));
console.log(`piezas de Velneo: ${PIEZAS.join(", ")}`);

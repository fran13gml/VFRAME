#!/usr/bin/env node
/**
 * npm run editor: arranca a la vez el editor (:3100) y el runtime de la vista previa (:3000).
 * Las apps viven en la carpeta de trabajo VFRAME_APPS (por defecto C:\VFRAME-apps en Windows, ~/VFRAME-apps en el
 * resto). El editor anota qué app está abierta y la vista previa la sigue.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const apps = resolve(process.env.VFRAME_APPS ?? (process.platform === "win32" ? "C:\\VFRAME-apps" : join(homedir(), "VFRAME-apps")));
mkdirSync(apps, { recursive: true });
if (process.env.VFRAME_APP) {
  console.log("Aviso: VFRAME_APP ya no hace falta para el editor y se ignora aquí. Para traer esa app usa «Añadir una app existente».");
}
// Sin VFRAME_APP: si quedara puesta, la vista previa serviría siempre esa app en vez de la abierta en el editor.
const { VFRAME_APP: _ignorada, ...resto } = process.env;
// VFRAME_EDITOR_ORIGIN: la vista previa envía la traza de los manejadores (consola del editor) solo a este origen.
const env = { ...resto, VFRAME_APPS: apps, VFRAME_RUNTIME_URL: process.env.VFRAME_RUNTIME_URL ?? "http://localhost:3000", VFRAME_EDITOR_ORIGIN: process.env.VFRAME_EDITOR_ORIGIN ?? "http://127.0.0.1:3100" };
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const procesos = [
  spawn(npm, ["run", "dev", "-w", "@velneo-builder/runtime"], { env, stdio: "inherit", shell: process.platform === "win32" }),
  spawn(npm, ["run", "dev", "-w", "@velneo-builder/editor"], { env, stdio: "inherit", shell: process.platform === "win32" }),
];
setTimeout(() => console.log(`\n  Velella · editor:  http://127.0.0.1:3100   (vista previa: http://localhost:3000)\n  Apps en: ${apps}\n`), 4000);
const parar = () => procesos.forEach((p) => p.kill());
process.on("SIGINT", parar);
process.on("SIGTERM", parar);
for (const p of procesos) p.on("exit", (c) => { if (c) { parar(); process.exit(c); } });

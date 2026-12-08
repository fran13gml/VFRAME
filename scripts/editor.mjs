#!/usr/bin/env node
/**
 * npm run editor: arranca a la vez el runtime (vista previa, :3000) y el editor (:3100) sobre la misma app.
 * Uso: VFRAME_APP=ruta/a/la/app npm run editor
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const app = process.env.VFRAME_APP;
if (!app || !existsSync(resolve(app, "app.json"))) {
  console.error("Define VFRAME_APP con la carpeta de la app (la que contiene app.json).");
  console.error('  PowerShell:  $env:VFRAME_APP = "$PWD\\ejemplos\\articulos"; npm run editor');
  process.exit(1);
}
const env = { ...process.env, VFRAME_APP: resolve(app), VFRAME_RUNTIME_URL: process.env.VFRAME_RUNTIME_URL ?? "http://localhost:3000" };
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const procesos = [
  spawn(npm, ["run", "dev", "-w", "@velneo-builder/runtime"], { env, stdio: "inherit", shell: process.platform === "win32" }),
  spawn(npm, ["run", "dev", "-w", "@velneo-builder/editor"], { env, stdio: "inherit", shell: process.platform === "win32" }),
];
setTimeout(() => console.log("\n  VFRAME · editor:  http://127.0.0.1:3100   (vista previa: http://localhost:3000)\n"), 4000);
const parar = () => procesos.forEach((p) => p.kill());
process.on("SIGINT", parar);
process.on("SIGTERM", parar);
for (const p of procesos) p.on("exit", (c) => { if (c) { parar(); process.exit(c); } });

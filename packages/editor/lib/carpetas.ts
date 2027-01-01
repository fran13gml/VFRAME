/**
 * Carpeta de trabajo del modo ficheros: dónde viven las apps (una carpeta por app, separada del código de Velella).
 * Solo la usa la implementación en ficheros del almacén (`ficheros.ts`) y las piezas que son de ficheros por
 * naturaleza (la vista previa local).
 *
 *   VFRAME_APPS/               (por defecto C:\VFRAME-apps en Windows, ~/VFRAME-apps en el resto)
 *   ├─ .vframe-activa          app abierta en el editor: la vista previa (runtime) la sigue
 *   ├─ articulos/              app.json · paginas/ · esquema.lock.json · .env · .gitignore
 *   └─ gesgallus-web/
 */
import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { idAppValido } from "./id-app";

/** Otra carpeta de trabajo solo para lo que corre dentro (importar un .zip en la nube: se lee como una carpeta). */
const otraRaiz = new AsyncLocalStorage<string>();
export const conCarpetaApps = <T>(dir: string, fn: () => T): T => otraRaiz.run(resolve(dir), fn);

export function carpetaApps(): string {
  const otra = otraRaiz.getStore();
  if (otra) return otra;
  if (process.env.VFRAME_APPS) return resolve(process.env.VFRAME_APPS);
  return process.platform === "win32" ? "C:\\VFRAME-apps" : join(homedir(), "VFRAME-apps");
}

/** Carpeta de una app por su identificador (nunca una ruta que salga de la carpeta de trabajo). */
export function carpetaDe(id: string): string {
  return join(carpetaApps(), idAppValido(id));
}

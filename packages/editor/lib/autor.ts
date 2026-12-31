import "server-only";
import { userInfo } from "node:os";
import { contextoActual } from "./sesion";

/**
 * Quién trabaja en este editor (EQUIPO-Y-NEGOCIO.md §5). En la nube, el nombre de la cuenta con la que se entró
 * (NUBE-MINIMA.md §8.5). En modo ficheros, `VFRAME_AUTOR` o el usuario del sistema.
 */
export function autorEditor(): string {
  const cuenta = contextoActual()?.cuenta;
  if (cuenta) return cuenta.nombre.trim().slice(0, 100);
  let u = "";
  try {
    u = userInfo().username;
  } catch {
    /* sin usuario del sistema */
  }
  return (process.env.VFRAME_AUTOR || u || "editor").trim().slice(0, 100);
}

/** El autor como nombre de fichero: cada persona escribe solo en el suyo (así dos personas no chocan en git). */
export const ficheroDeAutor = (autor: string) =>
  autor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "editor";

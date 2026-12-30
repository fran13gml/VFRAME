import "server-only";
import { userInfo } from "node:os";

/**
 * Quién trabaja en este editor (EQUIPO-Y-NEGOCIO.md §5). Hoy: `VFRAME_AUTOR` o el usuario del sistema. Con
 * cuentas en la nube será la cuenta con la que se entró.
 */
export function autorEditor(): string {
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

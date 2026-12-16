/**
 * Cómo se cuenta un error al usuario (AUDITORIA-PROPUESTAS §2). Un solo sitio para todo el runtime.
 *
 * · Errores del DATO (Velneo dice «clave duplicada», un trigger rechaza, el registro no existe): el mensaje de
 *   Velneo tal cual, que es claro y está en español; lo puede arreglar el propio usuario.
 * · Errores de la CONEXIÓN (red, plazo, certificado, clave, ruta, servidor caído): el usuario no puede hacer
 *   nada, así que en producción se le dice qué pasa en una frase y que avise al administrador. El diagnóstico
 *   completo (qué revisar) va al registro del servidor, y se enseña en desarrollo o con VFRAME_DETALLE_ERRORES=1.
 */
import { VelneoError } from "@velneo-builder/conector";

const detalle = () => process.env.NODE_ENV !== "production" || process.env.VFRAME_DETALLE_ERRORES === "1";

/** Avisos de conexión ya escritos en el registro (no repetir el mismo cada vez que se pinta). */
const avisados = new Map<string, number>();
function registrar(e: VelneoError) {
  const clave = `${e.tipo}|${e.mensaje}`;
  const t = Date.now();
  if ((avisados.get(clave) ?? 0) > t - 60_000) return;
  avisados.set(clave, t);
  if (avisados.size > 500) avisados.clear();
  console.error(`[vframe] velneo ${e.metodo} ${e.ruta.split("?")[0]} → ${e.status || e.tipo}: ${e.mensaje}`);
}

/** Texto para el usuario. `defecto`: si no se sabe nada mejor. */
export function mensajeError(e: unknown, defecto: string): string {
  if (e instanceof VelneoError) {
    if (!e.deConexion) return e.mensaje;
    registrar(e);
    if (e.tipo === "plazo") return "Velneo tarda demasiado: estos datos no han llegado a tiempo. Vuelve a intentarlo en un momento";
    if (detalle()) return `Velneo: ${e.mensaje}`;
    if (e.tipo === "velneo-caido") return "Velneo no responde. Se vuelve a probar solo en unos segundos";
    return "No se puede conectar con Velneo ahora mismo. Si sigue pasando, avisa al administrador";
  }
  if (e instanceof Error && e.message) return e.message;
  return defecto;
}

/** Código del error (para que la pantalla distinga «no existe» de lo demás sin mirar el texto). */
export function codigoError(e: unknown): number | undefined {
  return e instanceof VelneoError ? e.status : undefined;
}

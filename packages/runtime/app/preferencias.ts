"use server";
/**
 * Guarda (o borra = «Restablecer») las preferencias de un usuario para una rejilla. El servidor comprueba que la
 * rejilla existe, que el rol la ve y puede personalizarla, y LIMPIA las preferencias contra lo que el rol puede ver.
 */
import { caminoA, clavePreferencias, limpiarPreferencias, PreferenciasRejilla, rolesDelCamino, rolPermitido } from "@velneo-builder/modelo";
import { cargarApp } from "@/lib/app";
import { contextoPersonalizacion } from "@/lib/personalizacion";
import { almacenPreferencias } from "@/lib/preferencias";
import { sesionActual } from "@/lib/sesion";

export async function guardarPreferenciasRejilla(entrada: { pagina: string; nodo: string; preferencias: unknown | null; query?: Record<string, string> }): Promise<{ ok: boolean; mensaje?: string }> {
  const carga = cargarApp();
  if (!carga.ok) return { ok: false, mensaje: "La app tiene errores de definición" };
  const app = carga.app;
  const pagina = app.paginas.find((p) => p.id === entrada.pagina);
  if (!pagina) return { ok: false, mensaje: "Página desconocida" };
  const sesion = await sesionActual(app);
  if (!sesion) return { ok: false, mensaje: "Tu sesión ha caducado" };
  const rol = sesion.usuario.rol;
  const camino = caminoA(pagina.raiz, String(entrada.nodo));
  const nodo = camino?.at(-1);
  if (!camino || !nodo || nodo.tipo !== "rejilla" || !rolPermitido(rolesDelCamino(pagina, camino), rol)) return { ok: false, mensaje: "Rejilla desconocida" };
  const cx = contextoPersonalizacion(app, pagina, nodo, rol, entrada.query ?? {});
  if (cx.nivel === "ninguna") return { ok: false, mensaje: "No puedes personalizar esta rejilla" };
  const clave = clavePreferencias(pagina.id, nodo.id);
  if (entrada.preferencias === null) {
    almacenPreferencias().guardar(app.dir, sesion.usuario.id, clave, null);
    return { ok: true };
  }
  const p = PreferenciasRejilla.safeParse(entrada.preferencias);
  if (!p.success) return { ok: false, mensaje: "Preferencias no válidas" };
  const limpias = limpiarPreferencias(p.data, cx.declaradas.map((c) => c.campo), cx.nivel === "campos" ? cx.anadibles : []);
  almacenPreferencias().guardar(app.dir, sesion.usuario.id, clave, limpias);
  return { ok: true };
}

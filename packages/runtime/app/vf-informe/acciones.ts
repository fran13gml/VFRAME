"use server";
/**
 * Guardar, restablecer y compartir la versión personalizada de un informe (I5a). El servidor comprueba la sesión,
 * que el rol puede imprimirlo y que es personalizable, y LIMPIA las preferencias contra lo que el informe permite.
 * Compartir exige un rol de `personalizable.compartir` y solo con roles de la app (o «*», todos).
 */
import { clavePreferenciasInforme, esPersonalizable, informesDeApp, limpiarPreferenciasInforme, PersonalizacionCompartida, puedeCompartirInforme, rolPermitido } from "@velneo-builder/modelo";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { USUARIO_COMPARTIDAS } from "@/lib/personalizacion";
import { almacenPreferencias } from "@/lib/preferencias";
import { sesionActual } from "@/lib/sesion";

type Resultado = { ok: true } | { ok: false; mensaje: string };

async function contexto(id: string) {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return { error: "La app tiene errores de definición" } as const;
  const app = carga.app;
  const sesion = await sesionActual(app);
  if (!sesion) return { error: "Tu sesión ha caducado" } as const;
  const informe = informesDeApp(app.app)[id];
  if (!informe || !rolPermitido(informe.roles, sesion.usuario.rol)) return { error: "Informe desconocido" } as const;
  if (!esPersonalizable(informe)) return { error: "Este informe no se puede personalizar" } as const;
  return { app, sesion, informe } as const;
}

/** Guarda la versión del usuario (null: «Restablecer», vuelve a la compartida o a la del desarrollador). */
export async function guardarPersonalizacionInforme(id: string, preferencias: unknown | null): Promise<Resultado> {
  const c = await contexto(String(id));
  if ("error" in c) return { ok: false, mensaje: c.error! };
  const clave = clavePreferenciasInforme(id);
  if (preferencias === null) {
    almacenPreferencias().guardar(c.app.dir, c.sesion.usuario.id, clave, null);
    return { ok: true };
  }
  const limpias = limpiarPreferenciasInforme(c.informe, preferencias);
  almacenPreferencias().guardar(c.app.dir, c.sesion.usuario.id, clave, limpias);
  return { ok: true };
}

/** Publica la versión del usuario para unos roles (sustituye la que ese usuario hubiera compartido). `roles: []` deja de compartir. */
export async function compartirPersonalizacionInforme(id: string, roles: string[]): Promise<Resultado> {
  const c = await contexto(String(id));
  if ("error" in c) return { ok: false, mensaje: c.error! };
  if (!puedeCompartirInforme(c.informe, c.sesion.usuario.rol)) return { ok: false, mensaje: "Tu rol no puede compartir la personalización de este informe" };
  const validos = new Set(c.app.app.roles.map((r) => r.id));
  const para = [...new Set(roles.map(String))].filter((r) => r === "*" || validos.has(r));
  const almacen = almacenPreferencias();
  const clave = clavePreferenciasInforme(id);
  const autor = c.sesion.usuario.nombre || c.sesion.usuario.id;
  const previas = almacen.leerTodas(c.app.dir, USUARIO_COMPARTIDAS)[clave];
  const otras = (Array.isArray(previas) ? previas : []).filter((x) => {
    const r = PersonalizacionCompartida.safeParse(x);
    return r.success && r.data.autor !== autor;
  });
  if (!para.length) {
    almacen.guardar(c.app.dir, USUARIO_COMPARTIDAS, clave, otras.length ? otras : null);
    return { ok: true };
  }
  const mias = limpiarPreferenciasInforme(c.informe, almacen.leerTodas(c.app.dir, c.sesion.usuario.id)[clave]);
  if (!mias) return { ok: false, mensaje: "Primero guarda tu versión: es la que se comparte" };
  const nueva: PersonalizacionCompartida = { autor, roles: para, preferencias: mias, fecha: new Date().toISOString() };
  almacen.guardar(c.app.dir, USUARIO_COMPARTIDAS, clave, [...otras, nueva]);
  return { ok: true };
}

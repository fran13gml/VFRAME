"use server";
/**
 * Guarda (o borra = «Restablecer») las preferencias de un usuario para una rejilla. El servidor comprueba que la
 * rejilla existe, que el rol la ve y puede personalizarla, y LIMPIA las preferencias contra lo que el rol puede ver.
 */
import { randomBytes } from "node:crypto";
import { caminoA, clavePreferencias, columnasDe, consultaDeRejilla, limpiarColumnas, limpiarPreferencias, paramVistaUsuario, PreferenciasRejilla, puedeCompartir, rolesDelCamino, rolPermitido, sinPresentacion, VistaCompartida, type ConfigPersonalizacion } from "@velneo-builder/modelo";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { contextoPersonalizacion, fuentesDeRejilla, USUARIO_COMPARTIDAS } from "@/lib/personalizacion";
import { almacenPreferencias } from "@/lib/preferencias";
import { sesionActual } from "@/lib/sesion";

export async function guardarPreferenciasRejilla(entrada: { pagina: string; nodo: string; preferencias: unknown | null; query?: Record<string, string> }): Promise<{ ok: boolean; mensaje?: string }> {
  const carga = await appDeLaPeticion();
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
    // «Restablecer» quita las columnas propias; las vistas guardadas se quedan.
    const previas = PreferenciasRejilla.safeParse(almacenPreferencias().leerTodas(app.dir, sesion.usuario.id)[clave] ?? {});
    const quedan = previas.success ? { version: 1 as const, ...(previas.data.misVistas ? { misVistas: previas.data.misVistas } : {}), ...(previas.data.vistaPorDefecto ? { vistaPorDefecto: previas.data.vistaPorDefecto } : {}) } : null;
    almacenPreferencias().guardar(app.dir, sesion.usuario.id, clave, quedan && (quedan.misVistas || quedan.vistaPorDefecto) ? quedan : null);
    return { ok: true };
  }
  const p = PreferenciasRejilla.safeParse(entrada.preferencias);
  if (!p.success) return { ok: false, mensaje: "Preferencias no válidas" };
  // Las columnas vienen del navegador; las vistas guardadas y la de por defecto, del almacén (no se pisan).
  const previas = PreferenciasRejilla.safeParse(almacenPreferencias().leerTodas(app.dir, sesion.usuario.id)[clave] ?? {});
  const { misVistas: _m, vistaPorDefecto: _d, ...columnas } = p.data;
  const conservar = previas.success ? { ...(previas.data.misVistas ? { misVistas: previas.data.misVistas } : {}), ...(previas.data.vistaPorDefecto ? { vistaPorDefecto: previas.data.vistaPorDefecto } : {}) } : {};
  const limpias = limpiarPreferencias({ ...columnas, ...conservar }, cx.declaradas.map((c) => c.campo), cx.nivel === "campos" ? cx.anadibles : []);
  almacenPreferencias().guardar(app.dir, sesion.usuario.id, clave, limpias);
  return { ok: true };
}

export type AccionVista =
  | { accion: "guardarNueva"; nombre: string }
  | { accion: "actualizar"; id: string }
  | { accion: "renombrar"; id: string; nombre: string }
  | { accion: "eliminar"; id: string }
  | { accion: "porDefecto"; id: string | null }
  | { accion: "aplicar"; id: string | null }
  | { accion: "compartir"; id: string; roles: string[] }
  | { accion: "dejarDeCompartir"; id: string };

/**
 * «Mis vistas» (PERSONALIZACION-REJILLA §3). Las columnas y la consulta se limpian SIEMPRE contra lo que el rol
 * de quien guarda (o aplica) puede ver. «aplicar» devuelve la consulta a la que navegar y deja sus columnas como
 * las actuales del usuario. Compartir exige el permiso de la rejilla y solo con roles de la app.
 */
export async function gestionarVistaRejilla(entrada: { pagina: string; nodo: string; query: Record<string, string> } & AccionVista): Promise<{ ok: boolean; mensaje?: string; consulta?: Record<string, string>; fuentes?: string[] }> {
  const carga = await appDeLaPeticion();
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
  const almacen = almacenPreferencias();
  const clave = clavePreferencias(pagina.id, nodo.id);
  const usuario = sesion.usuario.id;
  const declaradas = cx.declaradas.map((c) => c.campo);
  const anadibles = cx.nivel === "campos" ? cx.anadibles : [];
  const leidas = PreferenciasRejilla.safeParse(almacen.leerTodas(app.dir, usuario)[clave] ?? {});
  const prefs: PreferenciasRejilla = leidas.success ? leidas.data : { version: 1 };
  const mias = [...(prefs.misVistas ?? [])];
  const consulta = consultaDeRejilla(Object.fromEntries(Object.entries(entrada.query ?? {}).map(([k, v]) => [String(k), String(v)])), fuentesDeRejilla(nodo), nodo.id);
  const compartidasTodas = almacen.leerTodas(app.dir, USUARIO_COMPARTIDAS);
  const listaCompartidas = (Array.isArray(compartidasTodas[clave]) ? (compartidasTodas[clave] as unknown[]) : []).flatMap((x) => {
    const v = VistaCompartida.safeParse(x);
    return v.success ? [v.data] : [];
  });
  const guardarMias = (p: PreferenciasRejilla) => almacen.guardar(app.dir, usuario, clave, limpiarPreferencias(p, declaradas, anadibles));
  const nombre = (t: string) => t.trim().slice(0, 80);

  switch (entrada.accion) {
    case "guardarNueva": {
      if (!nombre(entrada.nombre)) return { ok: false, mensaje: "Ponle un nombre" };
      if (mias.length >= 50) return { ok: false, mensaje: "Has llegado al máximo de 50 vistas" };
      const id = randomBytes(6).toString("hex");
      mias.push({ id, nombre: nombre(entrada.nombre), columnas: limpiarColumnas(columnasDe(prefs), declaradas, anadibles), consulta });
      guardarMias({ ...prefs, misVistas: mias });
      return { ok: true, consulta: { ...consulta, [paramVistaUsuario(nodo.id)]: id }, fuentes: fuentesDeRejilla(nodo) };
    }
    case "actualizar":
    case "renombrar": {
      const v = mias.find((x) => x.id === entrada.id);
      if (!v) return { ok: false, mensaje: "Esa vista no es tuya" };
      if (entrada.accion === "renombrar") {
        if (!nombre(entrada.nombre)) return { ok: false, mensaje: "Ponle un nombre" };
        v.nombre = nombre(entrada.nombre);
      } else {
        v.columnas = limpiarColumnas(columnasDe(prefs), declaradas, anadibles);
        v.consulta = consulta;
      }
      guardarMias({ ...prefs, misVistas: mias });
      return { ok: true };
    }
    case "eliminar": {
      const resto = mias.filter((x) => x.id !== entrada.id);
      const p: PreferenciasRejilla = { ...prefs, misVistas: resto };
      if (prefs.vistaPorDefecto === entrada.id) delete p.vistaPorDefecto;
      guardarMias(p);
      // Si estaba compartida por este usuario, deja de estarlo.
      const quedan = listaCompartidas.filter((x) => !(x.id === entrada.id && x.autor === usuario));
      if (quedan.length !== listaCompartidas.length) almacen.guardar(app.dir, USUARIO_COMPARTIDAS, clave, quedan);
      return { ok: true };
    }
    case "porDefecto": {
      const p: PreferenciasRejilla = { ...prefs };
      if (entrada.id && [...mias, ...listaCompartidas.filter((x) => x.roles.includes(rol))].some((x) => x.id === entrada.id)) p.vistaPorDefecto = entrada.id;
      else delete p.vistaPorDefecto;
      guardarMias(p);
      return { ok: true };
    }
    case "aplicar": {
      if (entrada.id === null) {
        // La rejilla del desarrollador: sin columnas propias ni filtros.
        const p: PreferenciasRejilla = { version: 1 };
        if (prefs.misVistas) p.misVistas = prefs.misVistas;
        if (prefs.vistaPorDefecto) p.vistaPorDefecto = prefs.vistaPorDefecto;
        guardarMias(p);
        return { ok: true, consulta: { [paramVistaUsuario(nodo.id)]: "-" }, fuentes: fuentesDeRejilla(nodo) };
      }
      const v = [...mias, ...listaCompartidas.filter((x) => x.roles.includes(rol))].find((x) => x.id === entrada.id);
      if (!v) return { ok: false, mensaje: "Vista desconocida" };
      guardarMias({ ...sinPresentacion(prefs), ...v.columnas });
      return { ok: true, consulta: { ...consultaDeRejilla(v.consulta, fuentesDeRejilla(nodo), nodo.id), [paramVistaUsuario(nodo.id)]: v.id }, fuentes: fuentesDeRejilla(nodo) };
    }
    case "compartir": {
      if (!puedeCompartir((nodo.props ?? {}) as ConfigPersonalizacion, rol)) return { ok: false, mensaje: "No tienes permiso para compartir vistas" };
      const v = mias.find((x) => x.id === entrada.id);
      if (!v) return { ok: false, mensaje: "Solo puedes compartir tus vistas" };
      const roles = [...new Set(entrada.roles.map(String))].filter((r) => app.app.roles.some((x) => x.id === r));
      if (!roles.length) return { ok: false, mensaje: "Elige al menos un rol" };
      const quedan = listaCompartidas.filter((x) => x.id !== v.id);
      quedan.push({ ...v, autor: usuario, roles });
      almacen.guardar(app.dir, USUARIO_COMPARTIDAS, clave, quedan);
      return { ok: true };
    }
    case "dejarDeCompartir": {
      const quedan = listaCompartidas.filter((x) => !(x.id === entrada.id && x.autor === usuario));
      almacen.guardar(app.dir, USUARIO_COMPARTIDAS, clave, quedan);
      return { ok: true };
    }
  }
}

/** Grupo plegable (COMPONENTES-LOTE-V1.md): recuerda por usuario si lo dejó abierto. Solo grupos plegables que el rol ve. */
export async function guardarPreferenciaGrupo(entrada: { pagina: string; nodo: string; abierto: boolean }): Promise<{ ok: boolean }> {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return { ok: false };
  const app = carga.app;
  const pagina = app.paginas.find((p) => p.id === entrada.pagina);
  if (!pagina) return { ok: false };
  const sesion = await sesionActual(app);
  if (!sesion) return { ok: false };
  const camino = caminoA(pagina.raiz, String(entrada.nodo));
  const nodo = camino?.at(-1);
  if (!camino || nodo?.tipo !== "grupo" || !(nodo.props as { plegable?: boolean } | undefined)?.plegable || !rolPermitido(rolesDelCamino(pagina, camino), sesion.usuario.rol)) return { ok: false };
  almacenPreferencias().guardar(app.dir, sesion.usuario.id, `grupo:${pagina.id}/${nodo.id}`, { abierto: entrada.abierto === true });
  return { ok: true };
}

/** Acordeón con «Recordar por usuario»: secciones que dejó abiertas (solo ids de sus secciones). */
export async function guardarPreferenciaAcordeon(entrada: { pagina: string; nodo: string; abiertas: string[] }): Promise<{ ok: boolean }> {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return { ok: false };
  const app = carga.app;
  const pagina = app.paginas.find((p) => p.id === entrada.pagina);
  if (!pagina) return { ok: false };
  const sesion = await sesionActual(app);
  if (!sesion) return { ok: false };
  const camino = caminoA(pagina.raiz, String(entrada.nodo));
  const nodo = camino?.at(-1);
  if (!camino || nodo?.tipo !== "acordeon" || !(nodo.props as { recordar?: boolean } | undefined)?.recordar || !rolPermitido(rolesDelCamino(pagina, camino), sesion.usuario.rol)) return { ok: false };
  const ids = new Set((nodo.hijos ?? []).filter((h) => h.tipo === "seccionAcordeon").map((h) => h.id));
  const abiertas = (Array.isArray(entrada.abiertas) ? entrada.abiertas : []).map(String).filter((x) => ids.has(x)).slice(0, 50);
  almacenPreferencias().guardar(app.dir, sesion.usuario.id, `acordeon:${pagina.id}/${nodo.id}`, { abiertas });
  return { ok: true };
}

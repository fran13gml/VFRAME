"use server";
/**
 * Acciones de servidor del editor. Solo escuchan en 127.0.0.1 (este ordenador).
 * Las claves llegan aquí para escribirse en el .env de la app y nunca se devuelven al navegador.
 */
import { deshacerGuardados, documentosCambiados, ficheroDe, leerLimites, reconstruirEn, resumirCambios, validarEstructura, type AppCargada, type AppJson } from "@velneo-builder/modelo";
import { almacen } from "@/lib/almacen";
import { autorEditor } from "@/lib/autor";
import { anotarDiario, diarioActivo, leerDiario } from "@/lib/diario";
import { anotarHistorial, leerHistorial } from "@/lib/historial";
import { actualizarEsquema, clavesPresentes, comprobarEsquema, diagnosticarApp, medirContexto, medirLista, valoresMaestro, type DiagnosticoApp, type MedidaLista } from "@/lib/conexion";
import { guardarSistema, imagenComoDatos, imagenesDe, sistemasDisponibles } from "@/lib/temas";
import { activarEnDestino, clavePublica, estadoDestino, guardarDestino, leerDestinos, publicar, quitarDestino, versionesLocales, type Destino, type EstadoDestino, type ResumenLocal } from "@/lib/publicar";
import { copiarApp, crearApp, probarConexion, type DatosConexion, type DatosNuevaApp, type ResultadoConexion } from "@/lib/apps";

export type ResultadoGuardar = { ok: true; momento: string } | { ok: false; mensaje: string };

export async function guardarDefinicion(
  id: string,
  app: Record<string, unknown>,
  paginas: Record<string, unknown>[],
  /** Para el diario: lo hecho desde el último guardado (etiquetas del deshacer) y la nota de la Salud. */
  info: { etiquetas?: string[]; salud?: number } = {},
): Promise<ResultadoGuardar> {
  // Se guarda aunque haya errores de esquema (es un borrador), pero nunca algo con la estructura rota.
  const r = validarEstructura(app, paginas.map((p) => ({ fichero: ficheroDe(p), datos: p })));
  if (!r.cargada) return { ok: false, mensaje: `No se guarda: ${r.problemas.map((p) => `${p.donde}: ${p.mensaje}`).join(" · ")}` };
  const a = almacen(id);
  // Lo que había en disco, para contar en el diario lo que cambia (si no se puede leer, el guardado sigue).
  let antes: { app: Record<string, unknown>; paginas: Record<string, unknown>[] } | null = null;
  if (diarioActivo())
    try {
      const d = await a.cargar();
      antes = { app: d.app, paginas: d.paginas };
    } catch {
      antes = null;
    }
  try {
    await a.guardar(app, paginas);
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
  const momento = new Date().toISOString();
  if (antes)
    try {
      const cambios = resumirCambios(antes, { app, paginas });
      const docs = documentosCambiados(antes, { app, paginas });
      if (docs.length) await anotarHistorial(id, { v: 1, cuando: momento, autor: autorEditor(), docs });
      if (cambios.length)
        await anotarDiario(id, {
          v: 1,
          cuando: momento,
          autor: autorEditor(),
          cambios,
          ...(info.etiquetas?.length ? { etiquetas: info.etiquetas.slice(0, 50).map((x) => String(x).slice(0, 120)) } : {}),
          ...(typeof info.salud === "number" && info.salud >= 0 && info.salud <= 100 ? { salud: Math.round(info.salud) } : {}),
        });
    } catch {
      /* el diario es informativo: nunca impide guardar */
    }
  return { ok: true, momento };
}

/** El diario (EQUIPO-Y-NEGOCIO.md §2.1) y el gasto de la IA por persona: solo estructura y cifras. */
export async function accionDiario(id: string) {
  const { leerRegistroIA } = await import("@/lib/ia/registro");
  const [entradas, ia] = await Promise.all([leerDiario(id, 3), leerRegistroIA(id, 92)]);
  return {
    activo: diarioActivo(),
    yo: autorEditor(),
    limites: leerLimites(process.env),
    versiones: versionesLocales(id),
    entradas,
    ia: ia.map((e) => ({ cuando: e.cuando, autor: e.autor ?? "(sin autor)", costeUSD: e.costeUSD ?? 0, ambito: e.ambito ?? "app" })),
  };
}

export async function accionProbarConexion(d: DatosConexion): Promise<ResultadoConexion> {
  return probarConexion(d);
}

/** Probar la conexión de una app con su .env (paso a paso, sus roles y su login). */
export async function accionDiagnosticarApp(id: string): Promise<DiagnosticoApp> {
  try {
    return await diagnosticarApp(id);
  } catch (e) {
    return { ok: false, sinEmpezar: e instanceof Error ? e.message : String(e), conexion: null, certificadoSinComprobar: false, roles: [], login: null };
  }
}

export async function accionCrearApp(d: DatosNuevaApp) {
  return crearApp(d);
}

export async function accionCopiarApp(origen: string) {
  return copiarApp(origen);
}

export type ResultadoBorrador = { ok: true; token: string } | { ok: false; mensaje: string };

/**
 * Manda el borrador (lo que se está editando, sin guardar) al runtime para el lienzo de diseño (LIENZO.md §7).
 * Va de servidor a servidor: el secreto (VFRAME_DISENO_SECRETO) nunca llega al navegador.
 */
export async function enviarBorrador(appId: string, token: string | null, app: Record<string, unknown>, paginas: Record<string, unknown>[]): Promise<ResultadoBorrador> {
  const base = (process.env.VFRAME_RUNTIME_URL ?? "http://localhost:3000").replace(/\/$/, "");
  try {
    const r = await fetch(`${base}/api/diseno`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(process.env.VFRAME_DISENO_SECRETO ? { "x-vframe-diseno": process.env.VFRAME_DISENO_SECRETO } : {}) },
      body: JSON.stringify({ token, appId, app, paginas }),
      cache: "no-store",
    });
    const d = (await r.json().catch(() => ({}))) as { token?: string; error?: string };
    if (!r.ok || !d.token) return { ok: false, mensaje: d.error ?? `El runtime respondió ${r.status}` };
    return { ok: true, token: d.token };
  } catch {
    return { ok: false, mensaje: `No se puede hablar con el runtime en ${base}: ¿está arrancado?` };
  }
}

/** Vuelve a leer el esquema de Velneo (tras crear procesos, campos o dar permisos) y dice qué ha cambiado. */
export async function accionActualizarEsquema(id: string, forzar = false): Promise<{ ok: true; cambios: string[]; sinCambios: boolean; segundos: number } | { ok: false; mensaje: string }> {
  const r = await actualizarEsquema(id, undefined, forzar);
  return r.ok ? { ok: true, cambios: r.cambios, sinCambios: r.sinCambios, segundos: r.segundos } : r;
}

/** Qué claves de rol (VELNEO_KEY_…) tienen valor en el .env de la app. Solo los nombres. */
export async function accionClavesRoles(id: string): Promise<string[]> {
  return clavesPresentes(id);
}

/** ¿Ha cambiado Velneo desde el último esquema? Barato: lo usa el vigilante del editor. null = no se puede saber. */
export async function accionComprobarEsquema(id: string): Promise<boolean | null> {
  return comprobarEsquema(id);
}

// ---------------------------------------------------------------- publicar (PUBLICAR-Y-DESPLEGAR.md)

export interface DatosPublicacion {
  destinos: (Destino & { estado: EstadoDestino })[];
  versiones: ResumenLocal[];
  clave: { publica: string; huella: string };
}

export async function accionDatosPublicacion(id: string): Promise<DatosPublicacion> {
  const destinos = leerDestinos(id);
  const estados = await Promise.all(destinos.map((d) => estadoDestino(id, d.id)));
  return { destinos: destinos.map((d, i) => ({ ...d, estado: estados[i]! })), versiones: versionesLocales(id), clave: clavePublica() };
}

export async function accionGuardarDestino(id: string, d: { id: string; nombre: string; url: string; token?: string }) {
  return guardarDestino(id, d);
}

export async function accionQuitarDestino(id: string, destino: string) {
  quitarDestino(id, destino);
  return { ok: true };
}

export async function accionPublicar(id: string, nota: string, destinos: string[]) {
  return publicar(id, nota, destinos);
}

export async function accionActivarVersion(id: string, destino: string, version: number) {
  return activarEnDestino(id, destino, version);
}

// ---------------------------------------------------------------- estilos (ESTILOS.md)

export async function accionSistemas(appId: string) {
  return { ...sistemasDisponibles(), imagenes: imagenesDe(appId) };
}

export async function accionGuardarSistema(sistema: unknown) {
  return guardarSistema(sistema);
}

export async function accionImagenRecurso(appId: string, ruta: string) {
  return imagenComoDatos(appId, ruta);
}

export async function accionMedirLista(id: string, lista: unknown, vista: string | null): Promise<MedidaLista> {
  return medirLista(id, lista, vista);
}

export async function accionMedirContexto(id: string, contexto: unknown) {
  return medirContexto(id, contexto);
}

export async function accionValoresMaestro(id: string, tabla: string, texto: string) {
  return valoresMaestro(id, tabla, texto);
}

/** Gasto de la IA en una app (registro): hoy, por día (30 días) y las últimas peticiones. Solo cifras. */
export async function accionGastoIA(id: string) {
  const { leerRegistroIA } = await import("@/lib/ia/registro");
  const { leerLimites } = await import("@velneo-builder/modelo");
  const r = await leerRegistroIA(id, 30);
  const hoy = new Date().toISOString().slice(0, 10);
  const porDia = new Map<string, { peticiones: number; costeUSD: number }>();
  for (const e of r) {
    const d = e.cuando.slice(0, 10);
    const x = porDia.get(d) ?? { peticiones: 0, costeUSD: 0 };
    x.peticiones++;
    x.costeUSD += e.costeUSD ?? 0;
    porDia.set(d, x);
  }
  return {
    limites: leerLimites(process.env),
    hoyUSD: porDia.get(hoy)?.costeUSD ?? 0,
    porDia: [...porDia.entries()].map(([dia, x]) => ({ dia, ...x })).reverse(),
    ultimas: r.slice(-20).reverse(),
  };
}

// ---------------------------------------------------------------- máquina del tiempo y deshacer una sesión (E2)

type ResultadoHistorial = { ok: true; app: AppCargada; revertidos?: string[]; conflictos?: string[]; aproximado: boolean } | { ok: false; mensaje: string };

/** La definición guardada en disco, cruda (como el historial). */
async function enDisco(id: string): Promise<AppJson> {
  const d = await almacen(id).cargar();
  return { app: d.app, paginas: d.paginas };
}
/**
 * Comprueba que la app reconstruida es válida y la devuelve tal cual (en crudo, como la abre el editor): la
 * versión validada rellena valores por defecto y saldrían falsos cambios al compararla con la del editor.
 */
function validada(a: AppJson): AppCargada | string {
  const r = validarEstructura(a.app, a.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p })));
  return r.cargada ? (a as unknown as AppCargada) : r.problemas.map((p) => `${p.donde}: ${p.mensaje}`).slice(0, 3).join(" · ");
}

/** La app como estaba en `cuando` (lo guardado, deshaciendo los guardados posteriores). */
export async function accionAppEn(id: string, cuando: string): Promise<ResultadoHistorial> {
  try {
    if (!/^\d{4}-\d{2}-\d{2}T/.test(cuando)) return { ok: false, mensaje: "Fecha no válida" };
    const [actual, guardados] = await Promise.all([enDisco(id), leerHistorial(id, cuando)]);
    const v = validada(reconstruirEn(actual, guardados, cuando));
    if (typeof v === "string") return { ok: false, mensaje: `No se puede reconstruir: ${v}` };
    // Aproximado si el historial empieza después de ese momento (cambios de antes de E2 no tienen historial).
    const todos = await leerHistorial(id);
    return { ok: true, app: v, aproximado: !todos.length || todos[0]!.cuando > cuando };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
}

/** Deshacer la sesión de `autor` entre `desde` y `hasta` (incluidos): lo que tocó vuelve a como estaba antes. */
export async function accionDeshacerSesion(id: string, autor: string, desde: string, hasta: string): Promise<ResultadoHistorial> {
  try {
    const [actual, guardados] = await Promise.all([enDisco(id), leerHistorial(id, desde)]);
    const deLaSesion = guardados.filter((g) => g.autor === autor && g.cuando >= desde && g.cuando <= hasta);
    if (!deLaSesion.length) return { ok: false, mensaje: "Esa sesión no tiene historial (es de antes de que existiera): no se puede deshacer sola" };
    const r = deshacerGuardados(actual, deLaSesion);
    const v = validada(r.app);
    if (typeof v === "string") return { ok: false, mensaje: `Deshacerla dejaría la app rota: ${v}` };
    return { ok: true, app: v, revertidos: r.revertidos, conflictos: r.conflictos, aproximado: false };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
}

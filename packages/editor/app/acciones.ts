"use server";
/**
 * Acciones de servidor del editor. Solo escuchan en 127.0.0.1 (este ordenador).
 * Las claves llegan aquí para escribirse en el .env de la app y nunca se devuelven al navegador.
 */
import { prepararVelneo, type Preparacion } from "@/lib/preparar-velneo";
import { vistaDeSesion, vistaEnNube } from "@/lib/vistas";
import { accion, contextoActual } from "@/lib/sesion";
import { anotarRegistro } from "@/lib/auth/cuentas";
import { deshacerGuardados, ficheroDe, leerLimites, reconstruirEn, validarEstructura, type AppCargada, type AppJson } from "@velneo-builder/modelo";
import { almacenes } from "@/lib/almacenes";
import { autorEditor } from "@/lib/autor";
import { diarioActivo } from "@/lib/diario";
import { guardarPrincipal, type Conflicto } from "@/lib/guardar";
import { actualizarEsquema, clavesPresentes, guardarConexion, leerConexion, type CambioConexion, type ConexionVisible, comprobarEsquema, diagnosticarApp, medirContexto, medirLista, valoresMaestro, type DiagnosticoApp, type MedidaLista } from "@/lib/conexion";
import { guardarCaptura, listarCapturas } from "@/lib/capturas";
import { guardarSistema, imagenComoDatos, imagenesDe, sistemasDisponibles } from "@/lib/temas";
import { activarEnDestino, clavePublica, enviarSoporte, estadoDestino, urlSoporteDe, guardarDestino, leerDestinos, publicar, quitarDestino, versionesLocales, type Destino, type EstadoDestino, type ResumenLocal } from "@/lib/publicar";
import { copiarApp, crearApp, probarConexion, type DatosConexion, type DatosNuevaApp, type ResultadoConexion } from "@/lib/apps";

export type ResultadoGuardar = { ok: true; momento: string; revisiones?: Record<string, number> } | { ok: false; mensaje: string; protegida?: boolean; conflicto?: Conflicto };

export const guardarDefinicion = accion("editor", async function guardarDefinicion(
  id: string,
  app: Record<string, unknown>,
  paginas: Record<string, unknown>[],
  /** Para el diario: lo hecho desde el último guardado (etiquetas del deshacer) y la nota de la Salud. */
  info: { etiquetas?: string[]; salud?: number } = {},
  /** Las revisiones sobre las que se trabajó (con la nube; en ficheros no hay). */
  revisiones?: Record<string, number>,
): Promise<ResultadoGuardar> {
  // App protegida (EQUIPO-Y-NEGOCIO.md §10.2): la app principal solo cambia al fusionar una propuesta.
  if ((await almacenes().app(id).equipo.leer()).proteger) return { ok: false, mensaje: "Esta app está protegida: los cambios van en una propuesta («Guardar en una propuesta»)", protegida: true };
  return guardarPrincipal(id, app, paginas, info, revisiones);
});

/** El diario (EQUIPO-Y-NEGOCIO.md §2.1) y el gasto de la IA por persona: solo estructura y cifras. */
export const accionDiario = accion("lectura", async function accionDiario(id: string) {
  const a = almacenes().app(id);
  const [entradas, ia, versiones] = await Promise.all([a.diario.leer(3), a.ia.leer(92), versionesLocales(id)]);
  return {
    activo: diarioActivo(),
    yo: autorEditor(),
    limites: leerLimites(process.env),
    versiones,
    entradas,
    ia: ia.map((e) => ({ cuando: e.cuando, autor: e.autor ?? "(sin autor)", costeUSD: e.costeUSD ?? 0, ambito: e.ambito ?? "app" })),
  };
});

export const accionProbarConexion = accion("editor", async function accionProbarConexion(d: DatosConexion): Promise<ResultadoConexion> {
  return probarConexion(d);
});

/** Probar la conexión de una app con su .env (paso a paso, sus roles y su login). */
/** «Preparar Velneo»: lo que la solución necesita para esta app, comprobado ahora mismo, con sus pasos y scripts. */
export const accionPrepararVelneo = accion("lectura", async function accionPrepararVelneo(id: string): Promise<Preparacion | { error: string }> {
  try {
    return await prepararVelneo(id);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
});

export const accionDiagnosticarApp = accion("lectura", async function accionDiagnosticarApp(id: string): Promise<DiagnosticoApp> {
  try {
    return await diagnosticarApp(id);
  } catch (e) {
    return { ok: false, sinEmpezar: e instanceof Error ? e.message : String(e), conexion: null, certificadoSinComprobar: false, roles: [], login: null };
  }
});

export const accionCrearApp = accion("editor", async function accionCrearApp(d: DatosNuevaApp) {
  return crearApp(d);
});

export const accionCopiarApp = accion("editor", async function accionCopiarApp(origen: string) {
  return copiarApp(origen);
});

export type ResultadoBorrador = { ok: true; token: string } | { ok: false; mensaje: string };

/**
 * Manda el borrador (lo que se está editando, sin guardar) al runtime para el lienzo de diseño (LIENZO.md §7).
 * Va de servidor a servidor: el secreto (VFRAME_DISENO_SECRETO) nunca llega al navegador.
 */
export const enviarBorrador = accion("lectura", async function enviarBorrador(appId: string, token: string | null, app: Record<string, unknown>, paginas: Record<string, unknown>[]): Promise<ResultadoBorrador> {
  // De servidor a servidor: en la nube, por la red interna (VFRAME_RUNTIME_INTERNO) y con la vista de esta sesión.
  const base = (process.env.VFRAME_RUNTIME_INTERNO ?? process.env.VFRAME_RUNTIME_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const vistaId = vistaEnNube() ? vistaDeSesion(appId) : null;
  if (vistaEnNube() && !vistaId) return { ok: false, mensaje: "La vista previa se ha cerrado: vuelve a abrir la app" };
  try {
    const r = await fetch(`${base}/api/diseno`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(process.env.VFRAME_DISENO_SECRETO ? { "x-vframe-diseno": process.env.VFRAME_DISENO_SECRETO } : {}) },
      body: JSON.stringify({ token, appId, app, paginas, ...(vistaId ? { vistaId } : {}) }),
      cache: "no-store",
    });
    const d = (await r.json().catch(() => ({}))) as { token?: string; error?: string };
    if (!r.ok || !d.token) return { ok: false, mensaje: d.error ?? `El runtime respondió ${r.status}` };
    return { ok: true, token: d.token };
  } catch {
    return { ok: false, mensaje: `No se puede hablar con el runtime en ${base}: ¿está arrancado?` };
  }
});

/** Vuelve a leer el esquema de Velneo (tras crear procesos, campos o dar permisos) y dice qué ha cambiado. */
export const accionActualizarEsquema = accion("editor", async function accionActualizarEsquema(id: string, forzar: boolean = false): Promise<{ ok: true; cambios: string[]; sinCambios: boolean; segundos: number } | { ok: false; mensaje: string }> {
  const r = await actualizarEsquema(id, undefined, forzar);
  return r.ok ? { ok: true, cambios: r.cambios, sinCambios: r.sinCambios, segundos: r.segundos } : r;
});

/** Qué claves de rol (VELNEO_KEY_…) tienen valor en el .env de la app. Solo los nombres. */
export const accionClavesRoles = accion("lectura", async function accionClavesRoles(id: string): Promise<string[]> {
  return clavesPresentes(id);
});

/** ¿Ha cambiado Velneo desde el último esquema? Barato: lo usa el vigilante del editor. null = no se puede saber. */
export const accionComprobarEsquema = accion("lectura", async function accionComprobarEsquema(id: string): Promise<boolean | null> {
  return comprobarEsquema(id);
});

// ---------------------------------------------------------------- publicar (PUBLICAR-Y-DESPLEGAR.md)

export interface DespliegueApp {
  agente: string;
  nombre: string;
  host: string;
  /** La versión que debe tener. */
  version: number | null;
  /** Lo que dice el agente que tiene en marcha (null: todavía nada o no ha informado). */
  actual: number | null;
  visto: string | null;
  sinEnv: boolean;
  error: string | null;
}

export interface DatosPublicacion {
  destinos: (Destino & { estado: EstadoDestino })[];
  versiones: ResumenLocal[];
  clave: { publica: string; huella: string };
  /** Solo en la nube: los agentes del espacio y dónde sirve cada uno esta app. */
  agentes?: { disponibles: { id: string; nombre: string }[]; despliegues: DespliegueApp[] };
}

export const accionDatosPublicacion = accion("lectura", async function accionDatosPublicacion(id: string): Promise<DatosPublicacion> {
  const destinos = await leerDestinos(id);
  const [estados, versiones, clave] = await Promise.all([Promise.all(destinos.map((d) => estadoDestino(id, d.id))), versionesLocales(id), clavePublica()]);
  const ctx = contextoActual();
  let agentes: DatosPublicacion["agentes"];
  if (ctx?.modo === "nube" && ctx.espacio) {
    const { listarAgentes } = await import("@/lib/agentes/almacen");
    const lista = await listarAgentes(ctx.espacio.id);
    agentes = {
      disponibles: lista.map((a) => ({ id: a.id, nombre: a.nombre })),
      despliegues: lista.flatMap((a) =>
        a.despliegues
          .filter((d) => d.app === id)
          .map((d) => {
            const inf = a.informe.find((i) => i.app === id);
            return { agente: a.id, nombre: a.nombre, host: d.host, version: d.version, actual: inf?.actual ?? null, visto: a.visto, sinEnv: inf?.sinEnv ?? false, error: inf?.error ?? null };
          }),
      ),
    };
  }
  return { destinos: destinos.map((d, i) => ({ ...d, estado: estados[i]! })), versiones, clave, ...(agentes ? { agentes } : {}) };
});

export const accionGuardarDestino = accion("editor", async function accionGuardarDestino(id: string, d: { id: string; nombre: string; url: string; token?: string }) {
  return guardarDestino(id, d);
});

export const accionQuitarDestino = accion("editor", async function accionQuitarDestino(id: string, destino: string) {
  await quitarDestino(id, destino);
  return { ok: true };
});

/** En la nube, al registro del espacio: qué versión, a qué destinos y con qué nota (nunca tokens ni contenido). */
async function apuntar(accionRegistro: string, detalle: Record<string, unknown>) {
  const ctx = contextoActual();
  if (ctx?.modo === "nube" && ctx.espacio) await anotarRegistro(ctx.espacio.id, ctx.cuenta?.id ?? null, accionRegistro, detalle);
}

export const accionPublicar = accion("editor", async function accionPublicar(id: string, nota: string, destinos: string[]) {
  const r = await publicar(id, nota, destinos);
  if (r.version) await apuntar("publicar", { app: id, version: r.version, destinos: r.envios.map((e) => `${e.destino}${e.ok ? "" : " (falló)"}`), nota: nota.trim().slice(0, 120) });
  if (r.version) for (const e of r.envios.filter((x) => x.ok)) await soporteTrasPublicar(id, e.destino, r.version);
  // Agentes (N2): la nueva versión es la que deben tener; cada uno la recoge en su siguiente vuelta.
  if (r.version) {
    const agentes = await versionEnAgentes(id, r.version);
    if (agentes.length) {
      await apuntar("publicar", { app: id, version: r.version, destinos: agentes.map((a) => `agente ${a}`), nota: nota.trim().slice(0, 120) });
      return { ...r, ok: r.ok || !r.envios.length, mensaje: `${r.envios.length ? `${r.mensaje} · ` : `Versión ${r.version} publicada · `}${agentes.length === 1 ? "el agente la recogerá" : `${agentes.length} agentes la recogerán`} en su siguiente vuelta` };
    }
  }
  return r;
});

/**
 * Fija la versión que deben tener los agentes que sirven la app (todos o uno) y, con ella, su canal de «Ayuda» (el
 * token se calcula, no se guarda) y las incidencias resueltas. Devuelve los nombres de los agentes.
 */
async function versionEnAgentes(id: string, version: number, agente?: string): Promise<string[]> {
  const ctx = contextoActual();
  if (ctx?.modo !== "nube" || !ctx.espacio) return [];
  const espacio = ctx.espacio.id;
  const { fijarVersion, listarAgentes, tokenSoporteAgente, destinoAgente } = await import("@/lib/agentes/almacen");
  const afectados = await fijarVersion(espacio, id, version, agente);
  if (!afectados.length) return [];
  const { alPublicar, canalesDe, ponerCanal } = await import("@/lib/soporte/almacen");
  const canales = await canalesDe(espacio, id);
  const fusionadas = new Set((await almacenes().app(id).propuestas.listar()).filter((p) => p.estado === "fusionada").map((p) => p.id));
  for (const a of afectados) {
    const destino = destinoAgente(a);
    await ponerCanal(espacio, id, destino, tokenSoporteAgente(espacio, a, id, version), canales.find((c) => c.destino === destino)?.activo ?? true);
    await alPublicar(espacio, id, destino, version, fusionadas);
  }
  const nombres = new Map((await listarAgentes(espacio)).map((x) => [x.id, x.nombre]));
  return afectados.map((a) => nombres.get(a) ?? a);
}

/**
 * Soporte (E4), solo en la nube: tras publicar en un destino, su runtime recibe un token de soporte nuevo (el anterior
 * deja de valer) y las incidencias con su propuesta ya fusionada pasan a Publicada con aviso al cliente. Si algo
 * falla aquí, la publicación sigue siendo buena: el soporte se intenta otra vez en la siguiente.
 */
async function soporteTrasPublicar(id: string, destino: string, version: number) {
  const ctx = contextoActual();
  if (ctx?.modo !== "nube" || !ctx.espacio) return;
  const espacio = ctx.espacio.id;
  try {
    const { alPublicar, canalesDe, nuevoTokenSoporte, ponerCanal } = await import("@/lib/soporte/almacen");
    const url = await urlSoporteDe(id, destino);
    if (url) {
      const activo = (await canalesDe(espacio, id)).find((c) => c.destino === destino)?.activo ?? true;
      const token = nuevoTokenSoporte();
      if ((await enviarSoporte(id, destino, { url, token, activo })).ok) await ponerCanal(espacio, id, destino, token, activo);
    }
    const fusionadas = new Set((await almacenes().app(id).propuestas.listar()).filter((p) => p.estado === "fusionada").map((p) => p.id));
    await alPublicar(espacio, id, destino, version, fusionadas);
  } catch (e) {
    console.error(`Soporte tras publicar ${id} en ${destino}:`, e instanceof Error ? e.message : e);
  }
}

/** Volver atrás (o adelante) en un agente: cambia la versión que debe tener; la recoge en su siguiente vuelta. */
export const accionActivarEnAgente = accion("editor", async function accionActivarEnAgente(id: string, agente: string, version: number): Promise<{ ok: boolean; mensaje: string }> {
  if (!(await almacenes().app(id).versiones.leer(Number(version)))) return { ok: false, mensaje: `No está la versión ${version} en el historial` };
  const a = await versionEnAgentes(id, Number(version), String(agente));
  if (!a.length) return { ok: false, mensaje: "Ese agente no sirve esta app" };
  await apuntar("activar", { app: id, version: Number(version), destinos: a.map((x) => `agente ${x}`) });
  return { ok: true, mensaje: `${a[0]} pondrá la versión ${version} en su siguiente vuelta` };
});

export const accionActivarVersion = accion("editor", async function accionActivarVersion(id: string, destino: string, version: number) {
  const r = await activarEnDestino(id, destino, version);
  if (r.ok) await apuntar("activar", { app: id, version, destinos: [destino] });
  return r;
});

// ---------------------------------------------------------------- estilos (ESTILOS.md)

export const accionSistemas = accion("lectura", async function accionSistemas(appId: string) {
  const [s, imagenes] = await Promise.all([sistemasDisponibles(), imagenesDe(appId)]);
  return { ...s, imagenes };
});

export const accionGuardarSistema = accion("editor", async function accionGuardarSistema(sistema: unknown) {
  return guardarSistema(sistema);
});

export const accionImagenRecurso = accion("lectura", async function accionImagenRecurso(appId: string, ruta: string) {
  return imagenComoDatos(appId, ruta);
});

/** Captura de pantalla del lienzo (D3): se comprueba y se guarda en recursos/capturas/. */
export const accionGuardarCaptura = accion("editor", async function accionGuardarCaptura(appId: string, pagina: string, nodo: string | null, datos: string) {
  return guardarCaptura(appId, pagina, nodo, datos);
});

export const accionCapturas = accion("lectura", async function accionCapturas(appId: string) {
  return listarCapturas(appId);
});

export const accionMedirLista = accion("lectura", async function accionMedirLista(id: string, lista: unknown, vista: string | null): Promise<MedidaLista> {
  return medirLista(id, lista, vista);
});

export const accionMedirContexto = accion("lectura", async function accionMedirContexto(id: string, contexto: unknown) {
  return medirContexto(id, contexto);
});

export const accionValoresMaestro = accion("lectura", async function accionValoresMaestro(id: string, tabla: string, texto: string) {
  return valoresMaestro(id, tabla, texto);
});

/** Gasto de la IA en una app (registro): hoy, por día (30 días) y las últimas peticiones. Solo cifras. */
export const accionGastoIA = accion("lectura", async function accionGastoIA(id: string) {
  const r = await almacenes().app(id).ia.leer(30);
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
});

// ---------------------------------------------------------------- máquina del tiempo y deshacer una sesión (E2)

type ResultadoHistorial = { ok: true; app: AppCargada; revertidos?: string[]; conflictos?: string[]; aproximado: boolean } | { ok: false; mensaje: string };

/** La definición guardada en disco, cruda (como el historial). */
async function enDisco(id: string): Promise<AppJson> {
  const d = await almacenes().app(id).definicion.cargar();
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
export const accionAppEn = accion("lectura", async function accionAppEn(id: string, cuando: string): Promise<ResultadoHistorial> {
  try {
    if (!/^\d{4}-\d{2}-\d{2}T/.test(cuando)) return { ok: false, mensaje: "Fecha no válida" };
    const [actual, guardados] = await Promise.all([enDisco(id), almacenes().app(id).historial.leer(cuando)]);
    const v = validada(reconstruirEn(actual, guardados, cuando));
    if (typeof v === "string") return { ok: false, mensaje: `No se puede reconstruir: ${v}` };
    // Aproximado si el historial empieza después de ese momento (cambios de antes de E2 no tienen historial).
    const inicio = await almacenes().app(id).historial.inicio();
    return { ok: true, app: v, aproximado: !inicio || inicio > cuando };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
});

/** Deshacer la sesión de `autor` entre `desde` y `hasta` (incluidos): lo que tocó vuelve a como estaba antes. */
export const accionDeshacerSesion = accion("editor", async function accionDeshacerSesion(id: string, autor: string, desde: string, hasta: string): Promise<ResultadoHistorial> {
  try {
    const [actual, guardados] = await Promise.all([enDisco(id), almacenes().app(id).historial.leer(desde)]);
    const deLaSesion = guardados.filter((g) => g.autor === autor && g.cuando >= desde && g.cuando <= hasta);
    if (!deLaSesion.length) return { ok: false, mensaje: "Esa sesión no tiene historial (es de antes de que existiera): no se puede deshacer sola" };
    const r = deshacerGuardados(actual, deLaSesion);
    const v = validada(r.app);
    if (typeof v === "string") return { ok: false, mensaje: `Deshacerla dejaría la app rota: ${v}` };
    return { ok: true, app: v, revertidos: r.revertidos, conflictos: r.conflictos, aproximado: false };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
});

/** La conexión de desarrollo, sin valores de claves: la dirección, qué claves hay y cómo se trata el certificado. */
export const accionLeerConexion = accion("lectura", async function accionLeerConexion(id: string): Promise<ConexionVisible> {
  return leerConexion(id);
});

/** Cambiar la conexión de desarrollo (en la nube no hay .env que editar). Al registro van los nombres, nunca los valores. */
export const accionGuardarConexion = accion("editor", async function accionGuardarConexion(id: string, c: CambioConexion): Promise<{ ok: true; cambiadas: string[] } | { ok: false; mensaje: string }> {
  const r = await guardarConexion(id, c);
  const ctx = contextoActual();
  if (r.ok && r.cambiadas.length && ctx?.modo === "nube" && ctx.espacio) await anotarRegistro(ctx.espacio.id, ctx.cuenta?.id ?? null, "conexion", { app: id, variables: r.cambiadas });
  return r;
});

/** Versiones publicadas de la app (para el historial de la documentación): solo número, fecha, autor y nota. */
export const accionVersionesApp = accion("lectura", async function accionVersionesApp(id: string) {
  return versionesLocales(id);
});

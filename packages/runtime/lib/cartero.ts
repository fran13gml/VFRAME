/**
 * El cartero (COMUNICACIONES-APPS.md §3.5): en el servidor del cliente (agente o runtime de producción), cada pocos
 * segundos lee por la API las filas PENDIENTE de la bandeja de salida de SUS apps, las compone con la plantilla de
 * la versión en marcha y las envía por el servidor de correo de la app.
 *   · Cerrojo: al coger una fila se pone ENVIANDO y PROX_TIM pasa 10 minutos adelante; si el cartero se cae a
 *     mitad, a los 10 minutos vuelve sola a PENDIENTE (sin campos nuevos en la tabla).
 *   · Reintentos a 1, 5, 15 y 60 minutos y a las 6 horas; lo que reintentar no arregla (plantilla, direcciones,
 *     fórmula, rechazo 5xx del servidor de correo) va a ERROR directamente.
 *   · Como mucho `porMinuto` correos por minuto y por app.
 * El contenido de los correos nunca sale de aquí: a la nube solo van cifras y el TIPO del último error.
 */
import "server-only";
import { dateAFechaVelneo, type ClienteVelneo, type Filtro, type Registro } from "@velneo-builder/conector";
import {
  CERROJO_CORREO_MIN,
  componerCorreo,
  direcciones,
  ErrorCorreo,
  informesDeApp,
  MAXIMO_DESTINATARIOS,
  REINTENTOS_CORREO,
  rolCartero,
  rolPermitido,
  TABLA_COLA_CORREO,
  usosDePlantilla,
  type PlantillaCorreo,
} from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";
import { ErrorEnvio, faltaParaEnviar, remitenteDe, transporteDe, type Transporte } from "./correo-transporte";
import { consultaDe, crearPase } from "./impresion";
import { impresorConfigurado, pdfDeUrl, urlImpresion } from "./impresor";
import { nuevaCacheMaestros, resolverMaestros } from "./maestros";
import type { SesionActual } from "./sesion";
import { campoClave, clienteSistema, tablaEsquema } from "./velneo";

/** Tipo del último error: es lo único del error que llega a la nube (nunca direcciones ni textos). */
export type TipoErrorCorreo = "plantilla" | "direcciones" | "formula" | "datos" | "registro" | "informe" | "servidor" | "velneo";

export interface EstadoCorreos {
  enviados: number;
  errores: number;
  reintentos: number;
  ultimoError: TipoErrorCorreo | null;
  ultimaVuelta: string | null;
  /** Qué falta para poder enviar (sin servidor de correo, no se envía nada). */
  falta: string | null;
}

interface Global {
  estado: Map<string, EstadoCorreos>;
  /** Envíos del último minuto por app (el límite por minuto). */
  ventana: Map<string, number[]>;
  enCurso: Set<string>;
  temporizador?: ReturnType<typeof setInterval>;
}
const g = globalThis as unknown as { __vfCartero?: Global };
const G: Global = (g.__vfCartero ??= { estado: new Map<string, EstadoCorreos>(), ventana: new Map<string, number[]>(), enCurso: new Set<string>() });

const estadoDe = (app: string): EstadoCorreos => {
  let e = G.estado.get(app);
  if (!e) G.estado.set(app, (e = { enviados: 0, errores: 0, reintentos: 0, ultimoError: null, ultimaVuelta: null, falta: null }));
  return e;
};
export const estadoCorreos = (app: string): EstadoCorreos | null => G.estado.get(app) ?? null;

/** Un fallo al procesar una fila, con su tipo y si reintentar puede arreglarlo. */
class FalloFila extends Error {
  constructor(
    mensaje: string,
    readonly tipo: TipoErrorCorreo,
    readonly permanente: boolean,
  ) {
    super(mensaje);
  }
}

const enVelneo = (d: Date, zona: string) => dateAFechaVelneo(d, zona).slice(0, 19);
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export interface DependenciasCartero {
  ahora?: () => Date;
  transporte?: Transporte | null;
  /** El PDF de un informe (por defecto, el impresor con un pase de un solo uso). */
  pdf?: (app: AppEnEjecucion, informe: string, parametros: Record<string, unknown>, rol: string) => Promise<Buffer>;
  /** Nombre con el que llega la app (agente): el impresor lo repite para que se abra la app buena. */
  host?: string | null;
}

/** El PDF de un informe de la app con la clave del rol del cartero (el impresor entra con un pase). */
async function pdfPorImpresor(app: AppEnEjecucion, informe: string, parametros: Record<string, unknown>, rol: string, host: string | null): Promise<Buffer> {
  if (!impresorConfigurado()) throw new FalloFila("Este servidor no tiene impresor (VFRAME_IMPRESOR): no se puede adjuntar el informe", "informe", false);
  const sp: Record<string, string> = {};
  for (const [k, v] of Object.entries(parametros)) if (v !== null && v !== undefined && v !== "") sp[k] = typeof v === "object" ? JSON.stringify(v) : String(v);
  const consulta = consultaDe(sp);
  const sesion: SesionActual = { usuario: { id: "", nombre: "Correos", rol, roles: [rol] }, variables: {}, conLogin: false };
  const pase = crearPase(app.dir, informe, consulta, sesion);
  const url = `${urlImpresion()}/vf-informe/${encodeURIComponent(informe)}?${consulta ? `${consulta}&` : ""}_vf_impresion=${pase}`;
  return Buffer.from(await pdfDeUrl(url, host ? { "X-Forwarded-Host": host } : {}, (Number(process.env.VFRAME_PLAZO_INFORME_MS) || 60_000) + 15_000));
}

/** El registro de la fila (TABLA/CLAVE) con los campos que pide la plantilla, maestros incluidos (#CLT.NAME). */
async function registroDe(v: ClienteVelneo, app: AppEnEjecucion, p: PlantillaCorreo, tabla: string, clave: string): Promise<Record<string, unknown> | null> {
  if (!tabla || !clave) return null;
  if (p.tabla && p.tabla !== tabla) throw new FalloFila(`La fila es de ${tabla} y la plantilla de ${p.tabla}`, "registro", true);
  const { campos } = usosDePlantilla(p);
  const t = tablaEsquema(app, tabla);
  const cc = campoClave(t);
  const directos = [...new Set([...campos.map((c) => c.split(".")[0]!), ...(cc ? [cc] : [])])];
  const tipo = t?.campos.find((x) => x.id === cc)?.tipo;
  const valor = tipo === "numero" && /^-?\d+$/.test(clave) ? Number(clave) : clave;
  let r: Registro;
  try {
    r = cc ? await v.tablas.leer(tabla, { partes: { [cc]: valor } }, { campos: directos }) : await v.tablas.leer(tabla, { campo: "ID", valor }, { campos: directos });
  } catch (e) {
    const st = (e as { status?: number }).status;
    if (st === 404) throw new FalloFila(`No existe el registro ${clave} en ${tabla}`, "registro", true);
    throw new FalloFila(`No se pudo leer ${tabla} ${clave}: ${e instanceof Error ? e.message : String(e)}`, "velneo", false);
  }
  const filas = [r as Record<string, unknown>];
  await resolverMaestros(v, app, tabla, filas, campos.filter((c) => c.includes(".")), nuevaCacheMaestros());
  return filas[0]!;
}

/** Compone y envía una fila. Lanza FalloFila si algo va mal. */
async function enviarFila(app: AppEnEjecucion, v: ClienteVelneo, t: Transporte, fila: Record<string, unknown>, d: DependenciasCartero, rol: string): Promise<void> {
  const correos = app.app.correos!;
  const id = texto(fila.PLANTILLA);
  const p = correos.plantillas[id];
  if (!p) throw new FalloFila(`La app no tiene la plantilla «${id}» (en la versión en marcha)`, "plantilla", true);
  const lista = (campo: string, max: number) => {
    try {
      return direcciones(texto(fila[campo]), campo, max);
    } catch (e) {
      throw new FalloFila(e instanceof Error ? e.message : String(e), "direcciones", true);
    }
  };
  const para = lista("PARA", MAXIMO_DESTINATARIOS);
  const cc = lista("CC", MAXIMO_DESTINATARIOS);
  const cco = lista("CCO", MAXIMO_DESTINATARIOS);
  if (!para.length) throw new FalloFila("PARA está vacío", "direcciones", true);
  let datos: Record<string, unknown> = {};
  const crudo = texto(fila.DATOS).trim();
  if (crudo) {
    try {
      const x = JSON.parse(crudo);
      if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error("no es un objeto");
      datos = x as Record<string, unknown>;
    } catch {
      throw new FalloFila("DATOS no es un objeto JSON", "datos", true);
    }
  }
  const registro = await registroDe(v, app, p, texto(fila.TABLA).trim(), texto(fila.CLAVE).trim());
  let c;
  try {
    c = componerCorreo(p, { registro, datos, zonaHoraria: app.app.zonaHoraria }, correos.remitente ? { remitente: correos.remitente } : {});
  } catch (e) {
    if (e instanceof ErrorCorreo) throw new FalloFila(e.message, e.message.includes("Responder a") ? "direcciones" : "formula", e.permanente);
    throw e;
  }
  const adjuntos: { nombre: string; contenido: Buffer }[] = [];
  if (c.adjunto) {
    try {
      const inf = informesDeApp(app.app)[c.adjunto.informe];
      if (!inf) throw new FalloFila(`El informe ${c.adjunto.informe} no existe`, "informe", true);
      if (!rolPermitido(inf.roles, rol)) throw new FalloFila(`El rol ${rol} no puede ver el informe ${c.adjunto.informe}`, "informe", true);
      const pdf = await (d.pdf ? d.pdf(app, c.adjunto.informe, c.adjunto.parametros, rol) : pdfPorImpresor(app, c.adjunto.informe, c.adjunto.parametros, rol, d.host ?? null));
      adjuntos.push({ nombre: c.adjunto.nombre, contenido: pdf });
    } catch (e) {
      if (c.adjunto.siFalla !== "sinAdjunto") throw e instanceof FalloFila ? e : new FalloFila(`El informe no se pudo hacer: ${e instanceof Error ? e.message : String(e)}`, "informe", false);
    }
  }
  const de = remitenteDe({ ...process.env, ...app.env }, correos.remitente);
  if (!de) throw new FalloFila("Falta CORREO_DE en el .env de la app", "servidor", false);
  try {
    await t.enviar({ de, para, cc, cco, responderA: c.responderA, asunto: c.asunto, texto: c.texto, html: c.html, adjuntos, referencia: `${app.app.id}-${texto(fila.ID)}` });
  } catch (e) {
    if (e instanceof ErrorEnvio) throw new FalloFila(`Servidor de correo: ${e.message}`, "servidor", e.permanente);
    throw new FalloFila(`Servidor de correo: ${e instanceof Error ? e.message : String(e)}`, "servidor", false);
  }
}

/**
 * Una vuelta del cartero para una app. Devuelve cuántas filas tocó. No lanza: un fallo de Velneo o del servidor de
 * correo se anota y la siguiente vuelta lo vuelve a intentar.
 */
export async function vueltaCartero(app: AppEnEjecucion, d: DependenciasCartero = {}): Promise<{ enviados: number; errores: number; reintentos: number }> {
  const res = { enviados: 0, errores: 0, reintentos: 0 };
  const correos = app.app.correos;
  if (!correos || !Object.keys(correos.plantillas).length) return res;
  const clave = `${app.dir}|${app.app.id}`;
  if (G.enCurso.has(clave)) return res;
  G.enCurso.add(clave);
  const est = estadoDe(app.app.id);
  try {
    const env = { ...process.env, ...app.env };
    est.falta = faltaParaEnviar(env);
    const t = d.transporte !== undefined ? d.transporte : transporteDe(env);
    if (!t) {
      est.falta ??= "Sin servidor de correo";
      return res;
    }
    const rol = rolCartero(app.app);
    if (!rol) return res;
    const v = clienteSistema(app, rol);
    const tabla = correos.tabla ?? TABLA_COLA_CORREO;
    const zona = app.app.zonaHoraria;
    const ahora = d.ahora ?? (() => new Date());
    const de = (f: Record<string, unknown>) => ({ dir: Number(f._dir) });
    const deLaApp: Filtro = { campo: "APP", op: "eq", valor: app.app.id };

    // 1. Lo que se quedó ENVIANDO con el cerrojo vencido vuelve a la cola.
    const colgadas = await v.tablas.listar(tabla, { campos: ["ID", "INTENTOS"], filtros: [deLaApp, { campo: "ESTADO", op: "eq", valor: "ENVIANDO" }, { campo: "PROX_TIM", op: "lte", valor: enVelneo(ahora(), zona) }], limite: 50 });
    for (const f of colgadas.registros) await v.tablas.modificar(tabla, de(f), { ESTADO: "PENDIENTE", PROX_TIM: enVelneo(ahora(), zona) });

    // 2. Las pendientes a las que ya les toca, hasta el límite por minuto.
    const hace = ahora().getTime() - 60_000;
    const ventana = (G.ventana.get(clave) ?? []).filter((x) => x > hace);
    G.ventana.set(clave, ventana);
    const cupo = (correos.porMinuto ?? 30) - ventana.length;
    if (cupo <= 0) return res;
    const pendientes = await v.tablas.listar(tabla, {
      filtros: [deLaApp, { campo: "ESTADO", op: "eq", valor: "PENDIENTE" }, { campo: "PROX_TIM", op: "lte", valor: enVelneo(ahora(), zona) }],
      orden: ["PROX_TIM"],
      limite: Math.min(cupo, 100),
    });
    for (const f of pendientes.registros as Record<string, unknown>[]) {
      // Cerrojo: ENVIANDO hasta dentro de 10 minutos.
      await v.tablas.modificar(tabla, de(f), { ESTADO: "ENVIANDO", PROX_TIM: enVelneo(new Date(ahora().getTime() + CERROJO_CORREO_MIN * 60_000), zona) });
      const intentos = (Number(f.INTENTOS) || 0) + 1;
      try {
        await enviarFila(app, v, t, f, d, rol);
        await v.tablas.modificar(tabla, de(f), { ESTADO: "ENVIADO", ENV_TIM: enVelneo(ahora(), zona), INTENTOS: intentos, ERROR: "" });
        ventana.push(ahora().getTime());
        res.enviados++;
      } catch (e) {
        const x = e instanceof FalloFila ? e : new FalloFila(e instanceof Error ? e.message : String(e), "velneo", false);
        est.ultimoError = x.tipo;
        const espera = REINTENTOS_CORREO[intentos - 1];
        if (x.permanente || espera === undefined) {
          await v.tablas.modificar(tabla, de(f), { ESTADO: "ERROR", INTENTOS: intentos, ERROR: x.message.slice(0, 500) });
          res.errores++;
        } else {
          await v.tablas.modificar(tabla, de(f), { ESTADO: "PENDIENTE", INTENTOS: intentos, PROX_TIM: enVelneo(new Date(ahora().getTime() + espera * 60_000), zona), ERROR: x.message.slice(0, 500) });
          res.reintentos++;
        }
      }
    }
  } catch (e) {
    // Velneo no responde, la tabla no existe…: se reintenta en la próxima vuelta.
    est.ultimoError = "velneo";
    console.warn(`[velella-correos] ${app.app.id}: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    est.enviados += res.enviados;
    est.errores += res.errores;
    est.reintentos += res.reintentos;
    est.ultimaVuelta = new Date().toISOString();
    G.enCurso.delete(clave);
  }
  return res;
}

/** Fila nueva en la bandeja de salida (el comando «Enviar correo» de la web). Devuelve su ID. */
export async function ponerEnCola(
  app: AppEnEjecucion,
  c: { plantilla: string; para: string; cc: string; cco: string; tabla: string; clave: string; datos: string },
): Promise<string> {
  const correos = app.app.correos;
  const rol = rolCartero(app.app);
  if (!correos || !rol) throw new Error("La app no tiene correos");
  const zona = app.app.zonaHoraria;
  const ahora = enVelneo(new Date(), zona);
  const r = await clienteSistema(app, rol).tablas.crear(correos.tabla ?? TABLA_COLA_CORREO, {
    APP: app.app.id,
    PLANTILLA: c.plantilla,
    PARA: c.para,
    CC: c.cc,
    CCO: c.cco,
    TABLA: c.tabla,
    CLAVE: c.clave,
    DATOS: c.datos,
    ESTADO: "PENDIENTE",
    INTENTOS: 0,
    PROX_TIM: ahora,
    ALT_TIM: ahora,
    ERROR: "",
    ORIGEN: "WEB",
  });
  return String(r.clave.ID ?? (r.registro as Registro).ID ?? r.dir);
}

/** ¿Corre el cartero aquí? En el agente y en producción sí; en desarrollo solo con VFRAME_CARTERO=1. */
export function carteroActivo(): boolean {
  if (process.env.VFRAME_CARTERO === "0") return false;
  return process.env.VFRAME_CARTERO === "1" || !!process.env.VFRAME_AGENTE || !!process.env.VFRAME_PUBLICADAS;
}

/** Arranca las vueltas: cada VFRAME_CARTERO_CADA segundos (10 por defecto), con las apps que dé `apps`. */
export function iniciarCartero(apps: () => { app: AppEnEjecucion; host: string | null }[]) {
  if (!carteroActivo() || G.temporizador) return;
  const cada = Math.max(1, Number(process.env.VFRAME_CARTERO_CADA ?? 10)) * 1000;
  G.temporizador = setInterval(() => {
    for (const x of apps()) void vueltaCartero(x.app, { host: x.host });
  }, cada);
}

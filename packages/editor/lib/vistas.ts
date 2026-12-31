/**
 * Vista previa EN LA NUBE (N1.4, NUBE-MINIMA §9): lado del editor. El runtime de la vista (VFRAME_VISTA_REMOTA)
 * no tiene carpeta de trabajo: cada persona que abre una app tiene SU vista (sesión × app), que el runtime pide aquí
 * por la red interna, con VFRAME_DISENO_SECRETO.
 *
 *   · Al abrir una app, `abrirVista` crea la vista y un testigo de UN solo uso (5 min) para el iframe.
 *   · /api/interna/vista/canjear: el runtime cambia el testigo por el identificador interno y el paquete.
 *   · /api/interna/vista/paquete: el runtime pregunta si ha cambiado (huella) y recibe el paquete nuevo.
 *   · Cada vez se vuelve a comprobar la sesión del editor: si se cierra, se cambia de espacio o se pierde el permiso,
 *     la vista deja de servirse.
 *
 * Todo en la memoria del editor (un solo proceso): si se reinicia, basta con volver a abrir la app.
 * El paquete lleva la conexión de desarrollo (VELNEO_URL y claves): solo viaja de servidor a servidor.
 */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { ficheroDe } from "@velneo-builder/modelo";
import { almacenes } from "./almacenes";
import { leerSesion } from "./auth/cuentas";
import { leerRecursos } from "./publicar";
import { conContexto, contextoActual, enNube, type Contexto } from "./sesion";
import { temaResueltoParaPublicar } from "./temas";

interface VistaEditor {
  vistaId: string;
  appId: string;
  espacio: string;
  /** Testigo de la sesión del editor (solo memoria del servidor): para volver a comprobarla en cada consulta. */
  sesion: string;
  usada: number;
}

const g = globalThis as typeof globalThis & { __vfVistasEditor?: Map<string, VistaEditor>; __vfTestigosVista?: Map<string, { vistaId: string; caduca: number }> };
const vistas: Map<string, VistaEditor> = (g.__vfVistasEditor ??= new Map());
const testigos: Map<string, { vistaId: string; caduca: number }> = (g.__vfTestigosVista ??= new Map());

const CADUCIDAD = 12 * 60 * 60 * 1000;
const MINUTOS_TESTIGO = 5;

/** ¿La vista previa va por un runtime de la nube? (si no, la de siempre: VFRAME_RUNTIME_URL y la carpeta activa). */
export const vistaEnNube = () => enNube() && !!process.env.VFRAME_URL_VISTA;
export const urlVista = () => (process.env.VFRAME_URL_VISTA ?? "").replace(/\/$/, "");

const huellaSesion = (t: string) => createHash("sha256").update(t).digest("hex");

function limpiar() {
  const ahora = Date.now();
  for (const [k, v] of vistas) if (ahora - v.usada > CADUCIDAD) vistas.delete(k);
  for (const [k, v] of testigos) if (v.caduca < ahora || !vistas.has(v.vistaId)) testigos.delete(k);
}

/**
 * Al abrir una app (página del editor, con la sesión comprobada): la vista de esta sesión y app (una por sesión × app)
 * y un testigo nuevo para el iframe. Devuelve la URL de entrada (la del navegador; el identificador interno no sale).
 */
export function abrirVista(appId: string): { entrada: string } {
  const ctx = contextoActual();
  if (!ctx?.testigo || !ctx.espacio) throw new Error("Sin sesión comprobada");
  limpiar();
  const hs = huellaSesion(ctx.testigo);
  let v = [...vistas.values()].find((x) => x.appId === appId && x.espacio === ctx.espacio!.id && huellaSesion(x.sesion) === hs);
  if (!v) {
    v = { vistaId: randomBytes(24).toString("hex"), appId, espacio: ctx.espacio.id, sesion: ctx.testigo, usada: Date.now() };
    vistas.set(v.vistaId, v);
  }
  v.usada = Date.now();
  const t = randomBytes(24).toString("base64url");
  testigos.set(t, { vistaId: v.vistaId, caduca: Date.now() + MINUTOS_TESTIGO * 60_000 });
  return { entrada: `${urlVista()}/vf-vista?t=${t}` };
}

/** El identificador interno de la vista de esta sesión y app (para mandar el borrador del lienzo). */
export function vistaDeSesion(appId: string): string | null {
  const ctx = contextoActual();
  if (!ctx?.testigo || !ctx.espacio) return null;
  const hs = huellaSesion(ctx.testigo);
  return [...vistas.values()].find((x) => x.appId === appId && x.espacio === ctx.espacio!.id && huellaSesion(x.sesion) === hs)?.vistaId ?? null;
}

/** Canje del testigo (un solo uso). */
export function canjear(testigo: string): string | null {
  limpiar();
  const t = testigos.get(testigo);
  testigos.delete(testigo);
  if (!t || t.caduca < Date.now()) return null;
  return t.vistaId;
}

export interface PaqueteVista {
  huella: string;
  appId: string;
  app: Record<string, unknown>;
  documentos: { fichero: string; datos: unknown }[];
  esquema: unknown | null;
  recursos: { ruta: string; base64: string }[];
  temas: { id: string; datos: unknown }[];
  env: Record<string, string>;
}

/**
 * El paquete de una vista, si la sesión sigue valiendo (si no, null: el runtime la olvida). Con `huella` igual a la
 * actual devuelve "igual" (nada que mandar).
 */
export async function paqueteDe(vistaId: string, huella: string | null): Promise<PaqueteVista | "igual" | null> {
  const v = vistas.get(vistaId);
  if (!v) return null;
  const s = await leerSesion(v.sesion);
  // Sesión cerrada o caducada, segundo factor sin completar, otro espacio o sin permiso: se acabó la vista.
  if (!s || s.faltaTotp || !s.espacio || s.espacio.id !== v.espacio || !s.permiso) {
    vistas.delete(vistaId);
    return null;
  }
  v.usada = Date.now();
  const ctx: Contexto = { modo: "nube", cuenta: s.cuenta, espacio: s.espacio, permiso: s.permiso, testigo: v.sesion };
  return conContexto(ctx, async () => {
    const a = almacenes().app(v.appId);
    if (!(await almacenes().apps.existe(v.appId))) return null;
    const d = await a.definicion.cargar();
    // El tema viaja resuelto, como al publicar: la vista no necesita los sistemas de diseño.
    const app = d.app.tema ? { ...d.app, tema: await temaResueltoParaPublicar(d.app.tema) } : d.app;
    const documentos = d.paginas.map((p) => {
      const fichero = ficheroDe(p);
      const { ruta: _r, tipo: _t, ...resto } = p;
      return { fichero, datos: p.tipo === "formulario" ? resto : p };
    });
    let recursos: Record<string, string> = {};
    try {
      recursos = await leerRecursos(v.appId);
    } catch {
      recursos = {}; // más de 20 MB: la vista sale sin imágenes (el editor ya lo avisa al publicar)
    }
    const env = (await a.secretos.leer()) ?? {};
    const sinHuella = { appId: v.appId, app, documentos, esquema: d.esquema ?? null, recursos: Object.entries(recursos).map(([ruta, base64]) => ({ ruta, base64 })), temas: [], env };
    const h = createHash("sha256").update(JSON.stringify(sinHuella)).digest("hex");
    if (huella && h === huella) return "igual" as const;
    return { huella: h, ...sinHuella };
  });
}

/** Solo pruebas. */
export function olvidarVistasEditor() {
  vistas.clear();
  testigos.clear();
}

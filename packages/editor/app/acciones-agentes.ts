"use server";
/**
 * Agentes (N2, NUBE-MINIMA.md §13): añadir (código de un solo uso), ver su estado, quitarlos, y decidir qué app sirve
 * cada uno y en qué subdominio. Solo en la nube. Ninguna clave de Velneo pasa por aquí.
 */
import { anotarRegistro } from "@/lib/auth/cuentas";
import { crearCodigo, destinoAgente, listarAgentes, MINUTOS_CODIGO, ponerDespliegue, quitarAgente, quitarDespliegue, tokenSoporteAgente, type Agente } from "@/lib/agentes/almacen";
import { ponerCanal } from "@/lib/soporte/almacen";
import { almacenes } from "@/lib/almacenes";
import { accion, contextoActual } from "@/lib/sesion";

type R<T = object> = ({ ok: true } & T) | { ok: false; mensaje: string };
const SOLO_NUBE = { ok: false as const, mensaje: "Los agentes solo existen en el editor en la nube" };

function nube() {
  const c = contextoActual();
  return c?.modo === "nube" && c.espacio && c.cuenta ? { espacio: c.espacio.id, cuenta: c.cuenta.id, permiso: c.permiso } : null;
}

export const accionAgentes = accion("lectura", async function accionAgentes(): Promise<R<{ agentes: Agente[]; propietario: boolean; nube: string }>> {
  const n = nube();
  if (!n) return SOLO_NUBE;
  return { ok: true, agentes: await listarAgentes(n.espacio), propietario: n.permiso === "propietario", nube: (process.env.VFRAME_URL_PUBLICA ?? "").replace(/\/$/, "") };
});

export const accionNuevoAgente = accion("propietario", async function accionNuevoAgente(nombre: string): Promise<R<{ codigo: string; minutos: number; nube: string }>> {
  const n = nube();
  if (!n) return SOLO_NUBE;
  const limpio = String(nombre ?? "").trim().slice(0, 80);
  if (!limpio) return { ok: false, mensaje: "Ponle un nombre (p. ej. el cliente o el servidor)" };
  const codigo = await crearCodigo(n.espacio, limpio, n.cuenta);
  await anotarRegistro(n.espacio, n.cuenta, "agente.codigo", { nota: limpio });
  return { ok: true, codigo, minutos: MINUTOS_CODIGO, nube: (process.env.VFRAME_URL_PUBLICA ?? "").replace(/\/$/, "") };
});

export const accionQuitarAgente = accion("propietario", async function accionQuitarAgente(id: string): Promise<R> {
  const n = nube();
  if (!n) return SOLO_NUBE;
  if (!(await quitarAgente(n.espacio, String(id)))) return { ok: false, mensaje: "Ese agente no existe" };
  await anotarRegistro(n.espacio, n.cuenta, "agente.quitado", {});
  return { ok: true };
});

/** Que un agente sirva esta app en un subdominio. Si la app ya tiene versiones, debe tener la última. */
export const accionPonerDespliegue = accion("editor", async function accionPonerDespliegue(app: string, agente: string, host: string): Promise<R> {
  const n = nube();
  if (!n) return SOLO_NUBE;
  const versiones = await almacenes().app(String(app)).versiones.listar();
  const ultima = versiones.reduce((m, v) => Math.max(m, v.version), 0) || null;
  const r = await ponerDespliegue(n.espacio, String(agente), String(app), String(host ?? ""), ultima);
  if (!r.ok) return r;
  // Con versión, también su canal de «Ayuda» (el token se calcula; la nube guarda su huella).
  if (ultima) await ponerCanal(n.espacio, String(app), destinoAgente(String(agente)), tokenSoporteAgente(n.espacio, String(agente), String(app), ultima));
  await anotarRegistro(n.espacio, n.cuenta, "despliegue.puesto", { app: String(app), destinos: [String(host).trim().toLowerCase()] });
  return r;
});

export const accionQuitarDespliegue = accion("editor", async function accionQuitarDespliegue(app: string, agente: string): Promise<R> {
  const n = nube();
  if (!n) return SOLO_NUBE;
  if (!(await quitarDespliegue(n.espacio, String(agente), String(app)))) return { ok: false, mensaje: "No estaba en ese agente" };
  await anotarRegistro(n.espacio, n.cuenta, "despliegue.quitado", { app: String(app) });
  return { ok: true };
});

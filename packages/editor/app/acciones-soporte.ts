"use server";
/**
 * Soporte (E4, NUBE-MINIMA.md §10): el tablero del equipo y la ficha de cada incidencia. Solo en la nube.
 * Lo que escribe el cliente son datos suyos: la IA no lo ve nunca.
 */
import { idPropuesta, nuevaPropuesta } from "@velneo-builder/modelo";
import { almacenes } from "@/lib/almacenes";
import { anotarRegistro, miembrosDe } from "@/lib/auth/cuentas";
import { autorEditor } from "@/lib/autor";
import { accion, contextoActual } from "@/lib/sesion";
import {
  activarCanal,
  canalesDe,
  cambiar,
  deLaPropuesta,
  detalle,
  enlazarPropuesta,
  metricasDe,
  pedirRevision,
  pendientesDe,
  responder,
  tablero,
  type Incidencia,
  type Mensaje,
} from "@/lib/soporte/almacen";
import { ESTADOS, TIPOS, type EstadoIncidencia, type TipoIncidencia } from "@/lib/soporte/reglas";
import type { Metricas } from "@/lib/soporte/reglas";

type R<T = object> = ({ ok: true } & T) | { ok: false; mensaje: string };
const SOLO_NUBE = { ok: false as const, mensaje: "El soporte solo funciona en la nube" };

function nube() {
  const ctx = contextoActual();
  if (ctx?.modo !== "nube" || !ctx.espacio || !ctx.cuenta) return null;
  return { espacio: ctx.espacio.id, cuenta: { id: ctx.cuenta.id, nombre: ctx.cuenta.nombre } };
}

export const accionTableroSoporte = accion("lectura", async function accionTableroSoporte(): Promise<R<{ incidencias: Incidencia[]; miembros: { id: string; nombre: string }[]; metricas: Metricas; yo: string }>> {
    const n = nube();
    if (!n) return SOLO_NUBE;
    const [incidencias, miembros, metricas] = await Promise.all([tablero(n.espacio), miembrosDe(n.espacio), metricasDe(n.espacio)]);
    return { ok: true, incidencias, miembros: miembros.map((m) => ({ id: m.cuenta, nombre: m.nombre })), metricas, yo: n.cuenta.id };
  },
);

export const accionIncidencia = accion("lectura", async function accionIncidencia(numero: number): Promise<R<{ incidencia: Incidencia; mensajes: Mensaje[] }>> {
  const n = nube();
  if (!n) return SOLO_NUBE;
  const d = await detalle(n.espacio, Number(numero));
  return d ? { ok: true, ...d } : { ok: false, mensaje: "Esa incidencia no existe" };
});

export const accionCambiarIncidencia = accion("editor", async function accionCambiarIncidencia(numero: number, c: { estado?: EstadoIncidencia; tipo?: TipoIncidencia; asignado?: string | null }): Promise<R> {
    const n = nube();
    if (!n) return SOLO_NUBE;
    if (c.estado && !ESTADOS.includes(c.estado)) return { ok: false, mensaje: "Columna no válida" };
    if (c.tipo && !TIPOS.includes(c.tipo)) return { ok: false, mensaje: "Tipo no válido" };
    const limpio = { ...(c.estado ? { estado: c.estado } : {}), ...(c.tipo ? { tipo: c.tipo } : {}), ...(c.asignado !== undefined ? { asignado: c.asignado || null } : {}) };
    return (await cambiar(n.espacio, Number(numero), limpio)) ? { ok: true } : { ok: false, mensaje: "No se ha podido cambiar (¿existe? ¿la persona es del espacio?)" };
  },
);

export const accionResponderIncidencia = accion("editor", async function accionResponderIncidencia(numero: number, texto: string, interno: boolean): Promise<R> {
  const n = nube();
  if (!n) return SOLO_NUBE;
  if (!String(texto).trim() || String(texto).length > 5000) return { ok: false, mensaje: "Escribe algo (como mucho 5000 caracteres)" };
  return (await responder(n.espacio, Number(numero), n.cuenta, String(texto), !!interno)) ? { ok: true } : { ok: false, mensaje: "Esa incidencia no existe" };
});

/** Crea una propuesta de cambio en la app de la incidencia y la enlaza (la incidencia pasa a En curso). */
export const accionPropuestaDesdeIncidencia = accion("editor", async function accionPropuestaDesdeIncidencia(numero: number): Promise<R<{ app: string; propuesta: string }>> {
  const n = nube();
  if (!n) return SOLO_NUBE;
  const d = await detalle(n.espacio, Number(numero));
  if (!d) return { ok: false, mensaje: "Esa incidencia no existe" };
  const i = d.incidencia;
  if (i.propuesta) return { ok: true, app: i.app, propuesta: i.propuesta };
  if (!(await almacenes().apps.existe(i.app))) return { ok: false, mensaje: `La app «${i.app}» ya no está en el espacio` };
  const cuando = new Date().toISOString();
  // La nota lleva el número y el título, no la conversación: lo que escribió el cliente se queda en la incidencia.
  const p = nuevaPropuesta(idPropuesta(cuando), `INC-${i.numero}: ${i.titulo}`.slice(0, 120), autorEditor(), cuando, `Para resolver la incidencia INC-${i.numero}.`);
  await almacenes().app(i.app).propuestas.guardar(p);
  await enlazarPropuesta(n.espacio, i.numero, p.id, n.cuenta);
  return { ok: true, app: i.app, propuesta: p.id };
});

/** Las incidencias enlazadas a una propuesta (la barra de la propuesta las enseña con «Pedir revisión»). */
export const accionIncidenciasDePropuesta = accion("lectura", async function accionIncidenciasDePropuesta(app: string, propuesta: string): Promise<{ numero: number; titulo: string; estado: EstadoIncidencia }[]> {
    const n = nube();
    return n ? deLaPropuesta(n.espacio, String(app), String(propuesta)) : [];
  },
);

export const accionPedirRevision = accion("editor", async function accionPedirRevision(app: string, propuesta: string): Promise<R<{ incidencias: number[] }>> {
  const n = nube();
  if (!n) return SOLO_NUBE;
  return { ok: true, incidencias: await pedirRevision(n.espacio, String(app), String(propuesta)) };
});

export const accionPendientesSoporte = accion("lectura", async function accionPendientesSoporte(): Promise<number> {
  const n = nube();
  return n ? pendientesDe(n.espacio) : 0;
});

/** El botón «Ayuda» de cada destino de una app: encendido o apagado (se aplica al runtime en la siguiente publicación y al momento en la nube). */
export const accionCanalesSoporte = accion("lectura", async function accionCanalesSoporte(app: string): Promise<{ destino: string; activo: boolean; usado: string | null }[]> {
  const n = nube();
  return n ? canalesDe(n.espacio, String(app)) : [];
});

export const accionActivarSoporte = accion("editor", async function accionActivarSoporte(app: string, destino: string, activo: boolean): Promise<R> {
  const n = nube();
  if (!n) return SOLO_NUBE;
  if (!(await activarCanal(n.espacio, String(app), String(destino), !!activo))) return { ok: false, mensaje: "Ese destino aún no tiene soporte: publica una versión primero" };
  await anotarRegistro(n.espacio, n.cuenta.id, activo ? "soporte.encendido" : "soporte.apagado", { app, destinos: [destino] });
  return { ok: true };
});

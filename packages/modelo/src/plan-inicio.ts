/**
 * Guion fijo para empezar el plan sin IA (IA-APP-COMPLETA.md §4.3 y §4.6): las mismas preguntas que haría la IA,
 * con opciones para elegir y texto libre siempre. Al final, `planDeRespuestas` monta la propuesta automática con lo
 * contestado. Sin estado oculto: las respuestas son un objeto y la siguiente pregunta sale de ellas.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { palabras, propuestaPlan, rankingTablas } from "./ia/dominio.js";
import { idLibre } from "./operaciones.js";
import { idDeTitulo } from "./plantillas-pagina.js";
import { DISPOSITIVOS, type PersonaPlan, type PlanApp } from "./plan-esquema.js";
import type { App } from "./esquemas.js";

export interface RespuestasInicio {
  objetivo?: string;
  roles?: string[];
  dispositivos?: Record<string, (typeof DISPOSITIVOS)[number]>;
  /** Tareas por rol; [] = saltada. */
  tareas?: Record<string, string[]>;
  /** Tablas elegidas como centro de la app; [] = que decida la propuesta. */
  tablas?: string[];
  /** Roles escritos que la app no tiene: se crean al usar el plan (su clave de Velneo se pone luego en el .env). */
  rolesNuevos?: { id: string; nombre: string }[];
}

export interface OpcionInicio {
  valor: string;
  texto: string;
}

export type ClaveInicio = "objetivo" | "roles" | "dispositivo" | "tareas" | "tablas";

export interface PreguntaInicio {
  clave: ClaveInicio;
  /** Rol al que se refiere (dispositivo y tareas). */
  rol?: string;
  pregunta: string;
  ayuda?: string;
  opciones: OpcionInicio[];
  /** Casillas (varias) o botones (una). */
  varias: boolean;
  /** Se puede escribir (en «objetivo» y «tareas» es lo principal; las opciones son ejemplos). */
  libre: boolean;
  /** Se puede saltar. */
  saltable: boolean;
}

const NOMBRE_DISPOSITIVO: Record<(typeof DISPOSITIVOS)[number], string> = { oficina: "En la oficina (pantalla grande)", movil: "En el móvil o la tablet", ambos: "En los dos" };

const textoRespuestas = (r: RespuestasInicio) => [r.objetivo ?? "", ...Object.values(r.tareas ?? {}).flat()].join(" ");

/** La siguiente pregunta del guion, o null si ya está todo. */
export function siguientePreguntaInicio(app: App, esquema: EsquemaLock | null, r: RespuestasInicio): PreguntaInicio | null {
  const nombreRol = (id: string) => app.roles.find((x) => x.id === id)?.nombre ?? r.rolesNuevos?.find((x) => x.id === id)?.nombre ?? id;
  if (r.objetivo === undefined)
    return {
      clave: "objetivo",
      pregunta: "¿Para qué es la app?",
      ayuda: "En una o dos frases, con las palabras del negocio. Puedes partir de un ejemplo.",
      opciones: ["Gestionar las compras a proveedores", "Preparar y servir pedidos de clientes", "Controlar el almacén y el stock", "Mantenimiento de máquinas e instalaciones"].map((t) => ({ valor: t, texto: t })),
      varias: false,
      libre: true,
      saltable: true,
    };
  if (r.roles === undefined)
    return {
      clave: "roles",
      pregunta: "¿Quién la va a usar?",
      ayuda: "Marca los roles de la app o escribe otros, separados por comas (p. ej. «Almacén, Comercial»): se crean al usar el plan y luego les pones su clave de Velneo en el .env.",
      opciones: app.roles.map((x) => ({ valor: x.id, texto: x.nombre })),
      varias: true,
      libre: true,
      saltable: true,
    };
  for (const rol of r.roles)
    if (!r.dispositivos?.[rol])
      return { clave: "dispositivo", rol, pregunta: `¿Dónde trabaja ${nombreRol(rol)}?`, opciones: DISPOSITIVOS.map((d) => ({ valor: d, texto: NOMBRE_DISPOSITIVO[d] })), varias: false, libre: false, saltable: false };
  for (const rol of r.roles)
    if (!r.tareas?.[rol])
      return {
        clave: "tareas",
        rol,
        pregunta: `¿Qué tiene que poder hacer ${nombreRol(rol)}?`,
        ayuda: "Una tarea por línea: «Recepcionar los pedidos de compra», «Ver lo que falta por servir»…",
        opciones: [],
        varias: false,
        libre: true,
        saltable: true,
      };
  if (r.tablas === undefined) {
    const ranking = esquema ? rankingTablas(esquema, { texto: textoRespuestas(r) }).filter((t) => !t.esLineas && t.puntos > 0) : [];
    if (!ranking.length) return null;
    return {
      clave: "tablas",
      pregunta: "¿Con qué datos trabaja la app?",
      ayuda: "Las tablas de Velneo que más encajan con lo que has contado, de más a menos. Marca las que sean el centro de la app o escribe sus nombres (p. ej. «pedidos de venta, artículos, clientes»).",
      opciones: ranking.slice(0, 14).map((t) => ({ valor: t.id, texto: `${t.nombre} (${t.id})` })),
      varias: true,
      libre: true,
      saltable: true,
    };
  }
  return null;
}

/** Aplica una respuesta (elegidas y/o texto escrito) y devuelve las respuestas nuevas. Saltar = sin elegidas ni texto. */
export function responderInicio(r: RespuestasInicio, p: PreguntaInicio, elegidas: readonly string[], texto = "", contexto: { app?: App; esquema?: EsquemaLock | null } = {}): RespuestasInicio {
  const t = texto.trim();
  switch (p.clave) {
    case "objetivo":
      return { ...r, objetivo: t || elegidas[0] || "" };
    case "roles": {
      // Lo escrito: si es un rol de la app (por id o nombre), se marca; si no, es un rol nuevo.
      const roles = [...elegidas];
      const nuevos = [...(r.rolesNuevos ?? [])];
      const existentes = contexto.app?.roles ?? [];
      const normal = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
      for (const nombre of t.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)) {
        const ya = existentes.find((x) => normal(x.id) === normal(nombre) || normal(x.nombre) === normal(nombre));
        if (ya) {
          if (!roles.includes(ya.id)) roles.push(ya.id);
          continue;
        }
        const id = idLibre(idDeTitulo(nombre).replace(/_+/g, "_"), [...existentes.map((x) => x.id), ...nuevos.map((x) => x.id)]);
        nuevos.push({ id, nombre: nombre.slice(0, 60) });
        roles.push(id);
      }
      return { ...r, roles, rolesNuevos: nuevos };
    }
    case "dispositivo": {
      const escrito = normalDispositivo(t);
      const v = escrito ?? ((DISPOSITIVOS as readonly string[]).includes(elegidas[0] ?? "") ? (elegidas[0] as (typeof DISPOSITIVOS)[number]) : "oficina");
      return { ...r, dispositivos: { ...r.dispositivos, [p.rol!]: v } };
    }
    case "tareas":
      return { ...r, tareas: { ...r.tareas, [p.rol!]: t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 30) } };
    case "tablas": {
      // Lo escrito: tablas cuyo nombre o id casa con cada trozo («pedidos de venta, artículos»).
      const tablas = [...elegidas];
      for (const trozo of t.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)) {
        const buscadas = palabras(trozo);
        const id = trozo.toUpperCase();
        const exacta = contexto.esquema?.tablas.find((x) => x.id === id);
        const encaja = exacta
          ? [exacta]
          : (contexto.esquema?.tablas ?? [])
              .map((x) => ({ x, n: buscadas.filter((b) => palabras(`${x.nombre} ${x.singular ?? ""}`).includes(b)).length }))
              .filter((y) => y.n === buscadas.length && y.n > 0)
              .sort((a, b) => a.x.nombre.length - b.x.nombre.length)
              .slice(0, 2)
              .map((y) => y.x);
        for (const x of encaja) if (!tablas.includes(x.id)) tablas.push(x.id);
      }
      return { ...r, tablas };
    }
  }
}

function normalDispositivo(t: string): (typeof DISPOSITIVOS)[number] | null {
  const x = t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!x) return null;
  if (/ambos|los dos|tod|las dos/.test(x)) return "ambos";
  if (/movil|tablet|pda|telefono|smartphone/.test(x)) return "movil";
  if (/oficina|pc|ordenador|escritorio|pantalla/.test(x)) return "oficina";
  return null;
}

/** Texto de lo que se ha contestado (para el chat y para pedirle el plan a la IA). */
export function respuestasComoTexto(app: App, r: RespuestasInicio): string {
  const nombreRol = (id: string) => app.roles.find((x) => x.id === id)?.nombre ?? r.rolesNuevos?.find((x) => x.id === id)?.nombre ?? id;
  const l: string[] = [];
  if (r.objetivo) l.push(`Objetivo: ${r.objetivo}`);
  for (const rol of r.roles ?? []) {
    const d = r.dispositivos?.[rol];
    const t = r.tareas?.[rol] ?? [];
    l.push(`Rol ${rol} (${nombreRol(rol)})${d ? `, trabaja ${d === "movil" ? "en el móvil" : d === "ambos" ? "en oficina y móvil" : "en la oficina"}` : ""}${t.length ? `: ${t.join("; ")}` : ""}`);
  }
  if (r.rolesNuevos?.length) l.push(`Roles nuevos (se crean con el plan; usa estos ids): ${r.rolesNuevos.map((x) => `${x.id} «${x.nombre}»`).join(", ")}`);
  if (r.tablas?.length) l.push(`Tablas centrales: ${r.tablas.join(", ")}`);
  return l.join("\n");
}

/** Plan sin IA con lo contestado: la propuesta automática por relaciones, con las personas y el objetivo. */
export function planDeRespuestas(app: App, esquema: EsquemaLock | null, r: RespuestasInicio): PlanApp {
  const personas: PersonaPlan[] = (r.roles ?? []).map((rol) => ({ rol, tareas: r.tareas?.[rol] ?? [], ...(r.dispositivos?.[rol] ? { dispositivo: r.dispositivos[rol] } : {}) }));
  if (!esquema) return { ...(r.objetivo ? { objetivo: r.objetivo } : {}), personas, modulos: [], origen: { tipo: "cero" } };
  return propuestaPlan(esquema, { ...(r.objetivo ? { objetivo: r.objetivo } : {}), personas, ...(r.tablas?.length ? { tablas: r.tablas } : {}) });
}

/** Operación para crear en app.json los roles nuevos del guion (su clave: VELNEO_KEY_<ID> en el .env de la app). */
export function rolesNuevosComoApp(app: App, r: RespuestasInicio): App["roles"] | null {
  const nuevos = (r.rolesNuevos ?? []).filter((x) => !app.roles.some((y) => y.id === x.id) && (r.roles ?? []).includes(x.id));
  if (!nuevos.length) return null;
  return [...app.roles, ...nuevos.map((x) => ({ id: x.id, nombre: x.nombre, apiKeyEnv: `VELNEO_KEY_${x.id.toUpperCase().replace(/[^A-Z0-9_]/g, "_")}` }))];
}

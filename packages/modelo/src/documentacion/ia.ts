/**
 * IA de la documentación (D2): borradores de la ayuda de una página y de las guías de un rol. La IA recibe SOLO
 * ESTRUCTURA (componentes con sus etiquetas, eventos por nombre, quién ve qué, la navegación), nunca datos. Lo que
 * propone pasa por el juez (formato y referencias que existen) y queda como borrador sin revisar
 * (origen: ia, revisado: false) hasta que el desarrollador lo da por bueno.
 */
import { calcularMapa } from "../mapa.js";
import type { Pagina } from "../esquemas.js";
import type { AppCargada } from "../validar.js";
import { AyudaPagina, GuiaApp } from "./textos.js";
import { nodosDePagina, nombreComponente, paginasDeRol } from "./usuario.js";
import { validarTextosDocumentacion } from "./validar-textos.js";

export const SISTEMA_DOCUMENTACION = `Eres quien escribe la ayuda de una aplicación de gestión hecha con Velella (frontends web para Velneo). Escribes en español de España, claro y breve, para usuarios que no son técnicos: di qué hace cada pantalla y cómo se hacen las tareas, con los nombres que la persona ve en la pantalla (los textos de botones, campos y columnas). No inventes funciones que no estén en la estructura. No hables de Velneo, de la API, de tablas ni de código. Formato: párrafos cortos, listas con «- », títulos con «## » y **negrita** para lo que se pulsa; nada de HTML. Responde SOLO llamando a la herramienta.`;

export const HERRAMIENTA_AYUDA = {
  nombre: "proponer_ayuda",
  descripcion: "Propone la ayuda de una página: el texto general y, si aportan, notas cortas para algunos componentes (por su id).",
  entrada: {
    type: "object",
    additionalProperties: false,
    required: ["texto"],
    properties: {
      texto: { type: "string", description: "Para qué sirve la página y cómo se usa (formato: párrafos, «- » listas, «## » títulos, **negrita**)" },
      componentes: { type: "object", description: "Notas por id de componente: { idComponente: nota corta }", additionalProperties: { type: "string" } },
    },
  },
};

export const HERRAMIENTA_GUIA = {
  nombre: "proponer_guia",
  descripcion: "Propone una guía de usuario: una tarea paso a paso, con la página de cada paso (por su id) si la hay.",
  entrada: {
    type: "object",
    additionalProperties: false,
    required: ["titulo", "pasos"],
    properties: {
      titulo: { type: "string", description: "La tarea, en infinitivo («Dar de alta un pedido»)" },
      resumen: { type: "string", description: "Cuándo sirve, en una frase" },
      pasos: {
        type: "array",
        items: { type: "object", additionalProperties: false, required: ["texto"], properties: { texto: { type: "string" }, pagina: { type: "string" }, componente: { type: "string" } } },
      },
    },
  },
};

const nombresRoles = (c: AppCargada, roles: readonly string[] | undefined) => (roles?.length ? roles.map((r) => c.app.roles.find((x) => x.id === r)?.nombre ?? r).join(", ") : "todos");

/** Estructura de una página para la IA: componentes, eventos por nombre, quién la ve y a dónde lleva. */
export function estructuraPaginaIA(c: AppCargada, p: Pagina, max = 80): string {
  const mapa = calcularMapa(c);
  const lineas = [`Página «${p.titulo ?? p.id}» (id ${p.id}), ruta ${p.ruta ?? "(formulario)"}; la ven: ${nombresRoles(c, p.roles)}.`];
  if (p.descripcion) lineas.push(`Descripción del desarrollador: ${p.descripcion}`);
  const nodos = [...nodosDePagina(p).values()].filter((n) => n.tipo !== "raiz").slice(0, max);
  lineas.push("Componentes (id · lo que ve la persona):");
  for (const n of nodos) {
    const props = (n.props ?? {}) as Record<string, unknown>;
    const columnas = Array.isArray(props.columnas) ? (props.columnas as { titulo?: string; campo?: string }[]).map((x) => x.titulo ?? x.campo).filter(Boolean).slice(0, 12) : [];
    lineas.push(`- ${n.id} · ${nombreComponente(n)}${columnas.length ? ` (columnas: ${columnas.join(", ")})` : ""}`);
  }
  const eventos = (p.conexiones ?? []).map((x) => `${x.control ?? "página"} · ${x.senal} → ${p.manejadores?.[x.manejador]?.nombre ?? x.manejador}`);
  if (eventos.length) lineas.push(`Acciones: ${eventos.slice(0, 40).join("; ")}`);
  const salidas = mapa.flechas.filter((f) => f.desde === p.id).map((f) => `${f.etiqueta} → «${c.paginas.find((x) => x.id === f.hasta)?.titulo ?? f.hasta}»`);
  if (salidas.length) lineas.push(`Lleva a: ${salidas.slice(0, 30).join("; ")}`);
  return lineas.join("\n");
}

/** Lo que ve un rol (páginas y cómo se llega), para pedir una guía. */
export function estructuraRolIA(c: AppCargada, rol: string): string {
  const paginas = paginasDeRol(c, rol);
  const ids = new Set(paginas.map((p) => p.id));
  const menu = (c.app.navegacion?.menu ?? []).filter((m) => ids.has(m.pagina)).map((m) => m.texto ?? m.pagina);
  return [`Rol «${c.app.roles.find((r) => r.id === rol)?.nombre ?? rol}». Menú: ${menu.join(", ") || "(sin menú)"}. Empieza en «${c.paginas.find((p) => p.id === c.app.inicio)?.titulo ?? c.app.inicio}».`, ...paginas.map((p) => `\n${estructuraPaginaIA(c, p, 40)}`)].join("\n");
}

/** Juez de una ayuda de página: formato y componentes que existen (las notas de otros se quitan con aviso). */
export function juzgarAyuda(crudo: unknown, p: Pagina): { ok: true; ayuda: AyudaPagina; avisos: string[] } | { ok: false; errores: string[] } {
  const r = AyudaPagina.safeParse({ ...(crudo as object), origen: { tipo: "ia", revisado: false } });
  if (!r.success) return { ok: false, errores: r.error.issues.slice(0, 6).map((i) => `${i.path.join(".") || "ayuda"}: ${i.message}`) };
  if (!r.data.texto.trim()) return { ok: false, errores: ["El texto está vacío"] };
  const nodos = nodosDePagina(p);
  const avisos: string[] = [];
  const componentes = Object.fromEntries(
    Object.entries(r.data.componentes ?? {}).filter(([id]) => {
      if (nodos.has(id)) return true;
      avisos.push(`Se quita la nota de «${id}»: no está en la página`);
      return false;
    }),
  );
  return { ok: true, ayuda: { ...r.data, ...(Object.keys(componentes).length ? { componentes } : { componentes: undefined }) }, avisos };
}

/** Juez de una guía: formato y páginas, componentes y roles que existen. */
export function juzgarGuia(crudo: unknown, c: AppCargada, rol: string): { ok: true; guia: GuiaApp; avisos: string[] } | { ok: false; errores: string[] } {
  const r = GuiaApp.safeParse({ ...(crudo as object), roles: [rol], origen: { tipo: "ia", revisado: false } });
  if (!r.success) return { ok: false, errores: r.error.issues.slice(0, 6).map((i) => `${i.path.join(".") || "guía"}: ${i.message}`) };
  const problemas = validarTextosDocumentacion({ ...c, app: { ...c.app, guias: { _propuesta: r.data } } }).filter((x) => x.donde.startsWith("app.json › guias › _propuesta"));
  const errores = problemas.filter((x) => x.nivel === "error").map((x) => x.mensaje);
  if (errores.length) return { ok: false, errores };
  return { ok: true, guia: r.data, avisos: problemas.map((x) => x.mensaje) };
}

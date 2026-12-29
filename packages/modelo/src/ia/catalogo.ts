/**
 * Lo que la IA sabe del programa y de la app (GENERADOR-IA.md §2): catálogo de componentes, comandos y señales, y
 * un resumen de la app y del esquema. SOLO ESTRUCTURA: tablas, campos, índices, procesos, búsquedas y páginas;
 * nunca datos de negocio. Sale de las declaraciones (lo que el programa sabe hacer), no de una lista a mano: un
 * componente o comando nuevo, o uno de un tercero, entra solo.
 */
import { resumenLogica } from "../logica-velneo.js";
import { leerPlan, planComoTexto } from "../plan.js";
import { explicacionCarga, usosDeLista } from "../listas.js";
import type { EsquemaLock } from "@velneo-builder/conector";
import { z } from "zod";
import { componentesRegistrados } from "../componentes.js";
import { comandosRegistrados } from "../eventos/catalogo.js";
import { SENALES_PAGINA } from "../eventos/senales.js";
import { TIPOS_VARIABLE } from "../eventos/variables.js";
import { propiedadesDe, type Control, type MetaProp } from "../props.js";
import type { AppCargada } from "../validar.js";
import { relacionesComoTexto } from "./relaciones.js";
import { resumenTablas } from "./dominio.js";

// ---------------------------------------------------------------- forma compacta de un Zod (tipo tipo TS)

type Js = Record<string, unknown>;

function compactar(s: Js | undefined, prof = 0): string {
  if (!s || prof > 6) return "…";
  if (Array.isArray(s.enum)) return (s.enum as unknown[]).map((v) => JSON.stringify(v)).join("|");
  if (s.const !== undefined) return JSON.stringify(s.const);
  const alt = (s.anyOf ?? s.oneOf) as Js[] | undefined;
  if (alt) return [...new Set(alt.map((x) => compactar(x, prof + 1)))].join(" | ");
  switch (s.type) {
    case "string":
    case "number":
    case "boolean":
      return s.type as string;
    case "integer":
      return "number";
    case "array":
      return `${compactar(s.items as Js, prof + 1)}[]`;
    case "object": {
      const props = (s.properties ?? {}) as Record<string, Js>;
      const req = new Set((s.required as string[] | undefined) ?? []);
      const claves = Object.keys(props);
      if (!claves.length) return s.additionalProperties && typeof s.additionalProperties === "object" ? `{[k]: ${compactar(s.additionalProperties as Js, prof + 1)}}` : "object";
      return `{${claves.map((k) => `${k}${req.has(k) ? "" : "?"}: ${compactar(props[k], prof + 1)}`).join(", ")}}`;
    }
    default:
      return "any";
  }
}

/** Forma de un Zod en una línea («{campo: string, op?: "eq"|"lt"}[]»). */
export function formaDe(s: z.ZodType): string {
  try {
    return compactar(z.toJSONSchema(s, { unrepresentable: "any", io: "input" }) as Js);
  } catch {
    return "any";
  }
}

/** Qué se escribe en una propiedad según su control (para la IA). */
function describirControl(c: Control, s: z.ZodType): string {
  switch (c.control) {
    case "texto":
      return "texto";
    case "numero":
      return "número";
    case "booleano":
      return "sí/no";
    case "opciones":
      return c.opciones.map((o) => JSON.stringify(o.valor)).join("|");
    case "formula":
      return `fórmula (${c.contexto})`;
    case "campo":
      return "id de campo";
    case "fuente":
      return `id de fuente de la página${c.tipos ? ` (${c.tipos.join("|")})` : ""}`;
    case "pagina":
      return "id de página";
    case "icono":
      return "nombre de icono Lucide (kebab-case)";
    case "control":
      return `id de un control de la página${c.tipos ? ` (${c.tipos.join("|")})` : ""}`;
    case "variable":
      return c.ambito === "sesion" ? "variable de sesión" : "nombre de variable (MAYÚSCULAS)";
    case "proceso":
      return "id de proceso";
    case "busqueda":
      return "id de búsqueda";
    case "tabla":
      return "id de tabla";
    case "tablaEstatica":
      return "id de tabla estática";
    case "manejador":
      return "nombre de manejador";
    case "roles":
      return "ids de rol[]";
    default:
      return formaDe(s);
  }
}

function lineaProp(nombre: string, s: z.ZodType, m: MetaProp): string {
  const extra = [m.soloSi ? `solo si ${[m.soloSi].flat().map((c) => `${c.prop}${c.en ? `∈${c.en.join("|")}` : ""}${c.no ? `∉${c.no.join("|")}` : ""}`).join(" y ")}` : "", m.defecto !== undefined ? `por defecto ${JSON.stringify(m.defecto)}` : ""].filter(Boolean).join("; ");
  return `  ${nombre}${m.requerida ? "*" : ""}: ${describirControl(m.editor, s)} — ${m.etiqueta}${m.ayuda ? `. ${m.ayuda}` : ""}${extra ? ` (${extra})` : ""}`;
}

/** Catálogo de componentes (tipo, cuándo usarlo, propiedades, señales, dónde puede ir y un ejemplo). */
export function catalogoComponentes(): string {
  return componentesRegistrados()
    .map((d) => {
      const cab = `## ${d.tipo} — ${d.nombre} [${d.categoria}]${d.descripcion ? `: ${d.descripcion}` : ""}`;
      const donde = [d.hijos ? (d.hijosPermitidos ? `hijos: solo ${d.hijosPermitidos.join(", ")}` : "admite hijos") : "sin hijos", d.padresPermitidos ? `solo dentro de ${d.padresPermitidos.join(", ")}` : ""].filter(Boolean).join("; ");
      const props = propiedadesDe(d.propiedades).map(([k, s, m]) => lineaProp(k, s, m));
      const senales = d.senales?.length ? `  señales: ${d.senales.map((x) => `${x.id} (${x.descripcion}${x.registro !== "ninguno" ? `; #CAMPO = ${x.registro}` : ""})`).join("; ")}` : "";
      let ejemplo = "";
      try {
        const p = d.plantilla?.();
        if (p && Object.keys(p).length) ejemplo = `  ejemplo props: ${JSON.stringify(p)}`;
      } catch {
        /* sin ejemplo */
      }
      return [cab, `  ${donde}`, ...props, senales, ejemplo].filter(Boolean).join("\n");
    })
    .join("\n");
}

/** Catálogo de comandos de eventos (los de Velneo y los nuevos de la web). */
export function catalogoComandos(): string {
  return comandosRegistrados()
    .map((c) => {
      const params = propiedadesDe(c.parametros).map(([k, s, m]) => `${k}${m.requerida ? "*" : ""}: ${describirControl(m.editor, s)}`);
      const sub = c.subramas?.length ? ` subramas: ${c.subramas.map((s) => s.clave).join(", ")}.` : "";
      const reglas = [c.sigueA ? `solo tras ${c.sigueA.join("/")}` : "", c.enBucle ? "solo en bucle" : "", c.soloCancelable ? "solo en señales cancelables" : ""].filter(Boolean).join(", ");
      return `- ${c.id}${c.velneo ? ` («${c.velneo}»)` : ""}: ${c.descripcion}${params.length ? ` Parámetros: ${params.join("; ")}.` : ""}${sub}${reglas ? ` (${reglas})` : ""}${c.ejemplo ? ` Ej.: ${c.ejemplo}` : ""}`;
    })
    .join("\n");
}

export function catalogoSenalesPagina(): string {
  return SENALES_PAGINA.map((s) => `- ${s.id}: ${s.descripcion}`).join("\n");
}

// ---------------------------------------------------------------- la app y el esquema (estructura)

/** Resumen de la app para la IA: roles, sesión, páginas (id, ruta, título, carpeta) y navegación. */
export function resumenApp(c: AppCargada): string {
  const a = c.app;
  const l: string[] = [];
  l.push(`App: ${a.nombre} (id ${a.id}). Inicio: ${a.inicio}.`);
  l.push(`Roles: ${a.roles.map((r) => `${r.id} (${r.nombre})`).join(", ")}.`);
  const vs = Object.entries(a.sesion?.variables ?? {});
  if (vs.length) l.push(`Variables de sesión ($NOMBRE en fórmulas): ${vs.map(([k, v]) => `${k}:${(v as { tipo?: string }).tipo ?? "texto"}`).join(", ")}.`);
  l.push("Páginas:");
  for (const p of c.paginas) l.push(`- ${p.id} ${p.tipo === "formulario" ? "[formulario reutilizable]" : p.ruta}${p.titulo ? ` «${p.titulo}»` : ""}${p.carpeta ? ` carpeta ${p.carpeta}` : ""}${p.roles ? ` roles ${p.roles.join(",")}` : ""}`);
  const plan = leerPlan(a);
  if (plan) l.push(`Plan de la app (lo acordado con el desarrollador; respétalo y dilo si una petición lo contradice):\n${planComoTexto(plan, c.paginas)}`);
  const doc = a.documentos;
  if (doc)
    l.push(
      `Ficheros (app.json › documentos): máximo ${doc.maximoMB ?? 7} MB, destino por defecto ${doc.porDefecto}. ${Object.entries(doc.destinos)
        .map(([id, d]) => (d.tipo === "disco" ? `${id}: disco, carpetas ${Object.entries(d.carpetas).map(([c, p]) => `${c} (escriben ${(p.escribir ?? []).join(",") || "nadie"}; borran ${(p.borrar ?? []).join(",") || "nadie"})`).join(", ")}` : `${id}: gestor documental (procesos ${d.subir}/${d.bajar})`))
        .join("; ")}.`,
    );
  else l.push("Ficheros: la app no declara app.json › documentos (sin él no se pueden subir ni ver ficheros).");
  const comps = Object.entries(a.componentes ?? {});
  if (comps.length)
    l.push(
      `Componentes PROPIOS de esta app (nodo {"tipo":"propio","props":{"componente":"<id>","valores":{...}}}): ${comps
        .map(([id, d]) => `${id} «${d.nombre}» (${d.tipo}; props ${Object.entries(d.propiedades).map(([k, x]) => `${k}:${x.tipo}${x.requerida ? "*" : ""}`).join(", ") || "—"}; señales ${d.senales.map((x) => `${x.id}${x.variables.length ? `(${x.variables.map((v) => `#${v}`).join(",")})` : ""}`).join(", ") || "—"})${d.descripcion ? `: ${d.descripcion}` : ""}`)
        .join("; ")}.`,
    );
  const listas = Object.entries(a.listas ?? {});
  if (listas.length)
    l.push(
      `Listas REUTILIZABLES de esta app (app.json › listas; nodo {"tipo":"lista","props":{"lista":"<id>","entradas":{...}}}): ${listas
        .map(([id, x]) => `${id} «${x.nombre}» (${x.tabla}; carga ${x.carga.modo}: ${explicacionCarga(x.carga)}${Object.keys(x.entradas).length ? `; entradas ${Object.entries(x.entradas).map(([k, e]) => `${k}${e.obligatoria ? "*" : ""}`).join(",")}` : ""}${x.vistas.length ? `; vistas ${x.vistas.map((v) => v.id).join(",")}` : ""}${x.fila.abrir ? `; abre ${x.fila.abrir}` : ""}; usos ${usosDeLista(c.paginas, id).length})`)
        .join("; ")}.`,
    );
  const ctxs = Object.entries(a.contextos ?? {});
  if (ctxs.length)
    l.push(
      `CONTEXTOS de datos (app.json › contextos; una página los declara en "contextos": [...] y en ella todo lo de esa tabla solo ve y crea esos registros): ${ctxs
        .map(([id, c]) => `${id} «${c.nombre}» (${c.tabla}; ${c.filtros.map((f) => `${f.campo} ${f.op} ${JSON.stringify(f.valor ?? "")}`).join(" y ") || (c.carga ? `búsqueda ${c.carga.busqueda}` : "sin filtro")}; importan ${c.campos.importan.slice(0, 10).join(",") || "—"}; sobran ${c.campos.sobran.slice(0, 8).join(",") || "—"}${c.revisar.length ? "; PENDIENTE de revisar" : ""})`)
        .join("; ")}.`,
    );
  const reglasLogica = (a.logica ?? []).filter((r) => r.activa !== false);
  if (reglasLogica.length)
    l.push(
      `LÓGICA DE NEGOCIO del desarrollador (cúmplela en todo lo que generes; lo que haya que hacer cumplir, como tarea para Velneo): ${reglasLogica
        .map((r) => `«${r.texto}»${r.ambito.tabla ? ` [${r.ambito.tabla}]` : r.ambito.contexto ? ` [${r.ambito.contexto}]` : ""}`)
        .join("; ")}.`,
    );
  const cmds = Object.entries(a.comandos ?? {});
  if (cmds.length) l.push(`Comandos PROPIOS de esta app ({"cmd":"comandoPropio","comando":"<ID>","argumentos":{...},"variable":"X"}): ${cmds.map(([id, c]) => `${id} «${c.nombre}» (${Object.keys(c.parametros).join(", ") || "sin parámetros"}${c.salida ? ` → ${c.salida}` : ""})`).join("; ")}.`);
  const menu = a.navegacion?.menu ?? [];
  if (menu.length) l.push(`Menú: ${menu.map((m) => `${m.grupo ? `${m.grupo}/` : ""}${m.texto}→${m.pagina}`).join(", ")}.`);
  const acciones = a.navegacion?.acciones ?? [];
  if (acciones.length) l.push(`Acciones rápidas: ${acciones.map((x) => `${x.texto}→${x.pagina}`).join(", ")}.`);
  l.push("Relaciones (qué usa cada página y cómo se conectan):", relacionesComoTexto(c));
  return l.join("\n");
}

/** Lista corta de tablas, procesos y búsquedas (el detalle se pide con las herramientas). */
export function resumenEsquema(e: EsquemaLock | null, contexto: { texto?: string } = {}): string {
  if (!e) return "Sin esquema importado: no hay tablas ni procesos que usar.";
  return [
    resumenTablas(e, contexto),
    e.tablasEstaticas.length ? `Tablas estáticas: ${e.tablasEstaticas.map((t) => `${t.id} (${t.items.map((i) => `${i.id}=${i.nombre}`).join(", ")})`).join("; ")}` : "",
    `Procesos: ${e.procesos.map((p) => p.id).join(", ") || "ninguno"}`,
    `Búsquedas: ${e.busquedas.map((b) => b.id).join(", ") || "ninguna"}`,
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------------------------------------------------------------- herramientas (detalle bajo demanda)

export function verTablas(e: EsquemaLock | null, ids: readonly string[]): string {
  if (!e) return "Sin esquema.";
  return ids
    .slice(0, 12)
    .map((id) => {
      const t = e.tablas.find((x) => x.id === id);
      if (!t) return `${id}: no existe. Tablas parecidas: ${e.tablas.filter((x) => x.id.includes(id.slice(0, 3))).map((x) => x.id).slice(0, 8).join(", ") || "—"}`;
      const campos = t.campos.map((c) => `${c.id}:${c.tipo}${c.calculado ? "(calc)" : c.rellenaVelneo ? "(velneo)" : ""}${c.enlace ? `→${c.enlace.tabla}` : ""} «${c.nombre}»`).join(", ");
      const indices = t.indices.map((i) => `${i.id}(${i.tipo})`).join(", ");
      const logica = resumenLogica(e, t);
      const plurales = (t.plurales ?? []).map((p) => `${p.id}→${p.tabla} «${p.nombre}»`).join(", ");
      return `${t.id} «${t.nombre}»${t.tieneIndiceId ? "" : " [sin índice ID]"}\n  campos: ${campos}\n  índices: ${indices}${plurales ? `\n  plurales: ${plurales}` : ""}${logica ? `\n${logica}` : ""}`;
    })
    .join("\n");
}

export function verProcesos(e: EsquemaLock | null, ids: readonly string[]): string {
  if (!e) return "Sin esquema.";
  return ids
    .slice(0, 20)
    .map((id) => {
      const p = e.procesos.find((x) => x.id === id) ?? e.busquedas.find((x) => x.id === id);
      const que = e.procesos.some((x) => x.id === id) ? "proceso" : "búsqueda";
      return p ? `${id} (${que}): variables ${p.variables.map((v) => `${v.id}:${v.tipo}`).join(", ") || "ninguna"}` : `${id}: no existe`;
    })
    .join("\n");
}

/** Una página tal cual (es estructura: componentes, fuentes, eventos). */
export function verPagina(c: AppCargada, id: string): string {
  const p = c.paginas.find((x) => x.id === id);
  return p ? JSON.stringify(p) : `La página ${id} no existe.`;
}

/** Tipos de variable válidos (para el prompt). */
export const TIPOS_VARIABLE_IA = TIPOS_VARIABLE;

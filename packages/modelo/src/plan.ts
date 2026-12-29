/**
 * Plan de la app (IA-APP-COMPLETA.md §4): el guion de la app. Para quién es (personas con sus tareas), qué módulos
 * tiene, qué páginas lleva cada módulo y el inicio de cada rol. Lo propone la IA (desde cero, o desde una aplicación
 * de vClient) o se escribe a mano; el runtime lo ignora.
 *
 * El ESTADO no se guarda: una página del plan está hecha si existe en la app. Así nunca se desincroniza.
 * Las listas y fichas se generan sin IA (plantillas de página, deterministas y siempre válidas); los paneles, inicios
 * y páginas libres los hace el generador por intención con el «para» de la página.
 */
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { Pagina, type App, type ElementoMenu } from "./esquemas.js";
import { aplicarOperaciones, idLibre, type Operacion } from "./operaciones.js";
import { deducirContexto, pistaDeTexto } from "./contextos.js";
import type { Contexto } from "./esquemas.js";
import { plantilla, rutaDeId, rutasChocan, type TipoPlantilla } from "./plantillas-pagina.js";
import type { AppCargada } from "./validar.js";

import { NOMBRES_TIPO_PAGINA, PlanApp, TIPOS_SIN_IA, type ModuloPlan, type PaginaPlan } from "./plan-esquema.js";
export * from "./plan-esquema.js";

/** Plan vacío para una app: una persona por rol. */
export function planVacio(app: App): PlanApp {
  return { personas: app.roles.map((r) => ({ rol: r.id, tareas: [] })), modulos: [] };
}

/** Lee el plan de la app con sus valores por defecto (el editor trabaja con la definición tal cual). */
export function leerPlan(app: App): PlanApp | null {
  if (!app.plan) return null;
  const r = PlanApp.safeParse(app.plan);
  return r.success ? r.data : null;
}

// ---------------------------------------------------------------- estado

/** esperaVelneo = lista o ficha de una tabla que aún no existe en Velneo (hay que crearla antes de generarla). */
export type EstadoPaginaPlan = "hecha" | "pendiente" | "paraIA" | "esperaVelneo";

export interface EstadoPagina {
  plan: PaginaPlan;
  estado: EstadoPaginaPlan;
  /** Páginas de la app que la cumplen (la lista y su ficha). */
  paginas: string[];
}

export interface EstadoModulo {
  modulo: ModuloPlan;
  paginas: EstadoPagina[];
  hechas: number;
  /** Pendientes que se generan sin IA. */
  generables: number;
  /** Pendientes que necesitan la IA. */
  paraIA: number;
  /** Listas y fichas que esperan a que se cree su tabla en Velneo. */
  esperan: number;
}

export function idFichaDe(id: string): string {
  return `ficha_${id}`;
}

export function estadoPlan(plan: PlanApp, paginas: readonly Pick<Pagina, "id">[], esquema?: EsquemaLock | null): EstadoModulo[] {
  const ids = new Set(paginas.map((p) => p.id));
  const tablas = esquema ? new Set(esquema.tablas.map((t) => t.id)) : null;
  return plan.modulos.map((m) => {
    const ps = m.paginas.map((p): EstadoPagina => {
      const hechas = [p.id, ...(p.tipo === "listaFicha" ? [idFichaDe(p.id)] : [])].filter((x) => ids.has(x));
      const estado: EstadoPaginaPlan = ids.has(p.id) ? "hecha" : TIPOS_SIN_IA.includes(p.tipo) ? (p.tabla && tablas && !tablas.has(p.tabla) ? "esperaVelneo" : "pendiente") : "paraIA";
      return { plan: p, estado, paginas: hechas };
    });
    return {
      modulo: m,
      paginas: ps,
      hechas: ps.filter((p) => p.estado === "hecha").length,
      generables: ps.filter((p) => p.estado === "pendiente").length,
      paraIA: ps.filter((p) => p.estado === "paraIA").length,
      esperan: ps.filter((p) => p.estado === "esperaVelneo").length,
    };
  });
}

// ---------------------------------------------------------------- validación (avisos: el plan no bloquea publicar)

export function validarPlan(app: App, paginasApp: readonly Pick<Pagina, "id">[], esquema: EsquemaLock | null): { donde: string; mensaje: string }[] {
  const plan = leerPlan(app);
  if (!plan) return [];
  const out: { donde: string; mensaje: string }[] = [];
  const base = "app.json › plan";
  const roles = new Set(app.roles.map((r) => r.id));
  const tablas = esquema ? new Map(esquema.tablas.map((t) => [t.id, t])) : null;
  const vistos = new Set<string>();
  for (const p of plan.personas) if (!roles.has(p.rol)) out.push({ donde: `${base} › personas`, mensaje: `El rol "${p.rol}" no existe en app.json` });
  const modulos = new Set<string>();
  const enPlan = new Set<string>();
  for (const m of plan.modulos) {
    const dm = `${base} › modulos › ${m.id}`;
    if (modulos.has(m.id)) out.push({ donde: dm, mensaje: `Hay dos módulos con el id ${m.id}` });
    modulos.add(m.id);
    for (const r of m.roles) if (!roles.has(r)) out.push({ donde: dm, mensaje: `El rol "${r}" no existe en app.json` });
    for (const p of m.paginas) {
      const dp = `${dm} › ${p.id}`;
      for (const id of [p.id, ...(p.tipo === "listaFicha" ? [idFichaDe(p.id)] : [])]) {
        if (vistos.has(id)) out.push({ donde: dp, mensaje: `La página ${id} está dos veces en el plan` });
        vistos.add(id);
        enPlan.add(id);
      }
      if (TIPOS_SIN_IA.includes(p.tipo) && !p.tabla) out.push({ donde: dp, mensaje: `Elige la tabla de «${p.titulo}»` });
      if (p.tabla && tablas && !tablas.has(p.tabla)) out.push({ donde: dp, mensaje: `La tabla ${p.tabla} no está en el esquema` });
      if (!TIPOS_SIN_IA.includes(p.tipo) && !p.para?.trim()) out.push({ donde: dp, mensaje: `Explica en «para» qué tiene que hacer «${p.titulo}» (es lo que recibe la IA)` });
    }
  }
  // Tablas nuevas: las que aún no existen se avisan (son tarea de Velneo); sus punteros, a tablas que existan o sean nuevas.
  const nuevas = new Set((plan.tablasNuevas ?? []).map((t) => t.id));
  for (const t of plan.tablasNuevas ?? []) {
    const dt = `${base} › tablasNuevas › ${t.id}`;
    if (tablas && !tablas.has(t.id) && !plan.modulos.some((m) => m.paginas.some((p) => p.tabla === t.id))) out.push({ donde: dt, mensaje: `La tabla ${t.id} hay que crearla en Velneo` });
    for (const c of t.campos) {
      if ((c.tipo === "puntero" || c.tipo === "estatica") && !c.tabla) out.push({ donde: dt, mensaje: `${t.id}.${c.id}: ¿a qué tabla apunta?` });
      if (c.tipo === "puntero" && c.tabla && tablas && !tablas.has(c.tabla) && !nuevas.has(c.tabla)) out.push({ donde: dt, mensaje: `${t.id}.${c.id} apunta a ${c.tabla}, que ni existe ni es nueva` });
    }
    for (const i of t.indices) for (const parte of i.partes) if (parte !== "ID" && !t.campos.some((c) => c.id === parte)) out.push({ donde: dt, mensaje: `El índice ${i.id} de ${t.id} usa ${parte}, que no es un campo` });
  }
  const paginas = new Set(paginasApp.map((p) => p.id));
  for (const [rol, pag] of Object.entries(plan.inicios ?? {})) {
    if (!roles.has(rol)) out.push({ donde: `${base} › inicios`, mensaje: `El rol "${rol}" no existe en app.json` });
    if (!enPlan.has(pag) && !paginas.has(pag)) out.push({ donde: `${base} › inicios`, mensaje: `La página ${pag} (inicio de ${rol}) no está ni en el plan ni en la app` });
  }
  return out;
}

// ---------------------------------------------------------------- generar un módulo (sin IA)

export interface ModuloGenerado {
  operaciones: Operacion[];
  /** Páginas creadas (ids). */
  creadas: string[];
  /** Pendientes que necesitan la IA (paneles, inicios, libres). */
  paraIA: PaginaPlan[];
  /** Lo que no se ha podido generar, explicado. */
  avisos: string[];
}

/**
 * Operaciones para generar las páginas pendientes de un módulo que no necesitan IA: listas y fichas con las
 * plantillas de página (enlazadas entre sí), en la carpeta del módulo, con sus roles, en el menú (grupo = módulo) y
 * como inicio de los roles que lo tengan en el plan. Las demás se devuelven en `paraIA`.
 */
export function generarModulo(c: AppCargada, esquema: EsquemaLock | null, idModulo: string): ModuloGenerado {
  const plan = leerPlan(c.app);
  const res: ModuloGenerado = { operaciones: [], creadas: [], paraIA: [], avisos: [] };
  const m = plan?.modulos.find((x) => x.id === idModulo);
  if (!plan || !m) {
    res.avisos.push(`El módulo ${idModulo} no está en el plan`);
    return res;
  }
  const tablas = new Map<string, TablaEsquema>((esquema?.tablas ?? []).map((t) => [t.id, t]));
  const existentes = [...c.paginas];
  const ids = () => existentes.map((p) => p.id);
  const carpeta = m.titulo.replace(/\//g, "-").trim();
  const menu: ElementoMenu[] = [...(c.app.navegacion?.menu ?? [])];
  const inicios: Record<string, string> = { ...(c.app.navegacion?.inicioPorRol ?? {}) };
  let tocaMenu = false;
  let tocaInicios = false;
  const listas: Record<string, unknown> = { ...(c.app.listas ?? {}) };
  let tocaListas = false;
  const contextos: Record<string, Contexto> = { ...(c.app.contextos ?? {}) };
  let tocaContextos = false;

  for (const p of m.paginas) {
    if (ids().includes(p.id)) continue;
    if (!TIPOS_SIN_IA.includes(p.tipo)) {
      res.paraIA.push(p);
      continue;
    }
    const t = p.tabla ? tablas.get(p.tabla) : undefined;
    if (!t) {
      res.avisos.push(`«${p.titulo}»: ${p.tabla ? `la tabla ${p.tabla} no está en el esquema` : "falta la tabla"}`);
      continue;
    }
    const tipo = p.tipo as TipoPlantilla;
    const ruta = tipo === "ficha" ? `${rutaDeId(p.id)}/:clave?` : rutaDeId(p.id);
    // Contexto: uno de la app, o deducido de «de» (y se crea con la página).
    let ctx: { id: string; def: Contexto } | undefined = p.contexto && contextos[p.contexto] ? { id: p.contexto, def: contextos[p.contexto]! } : undefined;
    if (!ctx && p.de) {
      const ya = Object.entries(contextos).find(([, x]) => x.tabla === t.id && x.origen?.pista && pistaDeTexto(x.origen.pista).join(" ") === pistaDeTexto(p.de!, t).join(" "));
      if (ya) ctx = { id: ya[0], def: ya[1] };
      else {
        const d = deducirContexto(t, p.de, esquema, { app: c.app });
        if (d) {
          let id = d.id;
          for (let i = 2; contextos[id]; i++) id = `${d.id}_${i}`;
          contextos[id] = d.contexto;
          tocaContextos = true;
          ctx = { id, def: d.contexto };
        }
      }
    }
    const hecho = plantilla({ tipo, titulo: p.titulo, id: p.id, ruta, carpeta, ...(m.roles.length ? { roles: m.roles } : {}), tabla: t, esquema, ...(ctx ? { contexto: ctx } : {}), logica: c.app.logica ?? [] }, ids(), Object.keys(listas));
    const nuevas = hecho.paginas;
    const choca = nuevas.flatMap((n) => existentes.filter((x) => rutasChocan(x.ruta, n.ruta)).map((x) => `${n.ruta} coincide con la de ${x.id}`));
    if (choca.length) {
      res.avisos.push(`«${p.titulo}»: ${choca.join("; ")}`);
      continue;
    }
    for (const [k, l] of Object.entries(hecho.listas)) {
      listas[k] = l;
      tocaListas = true;
    }
    for (const cruda of nuevas) {
      // Con los valores por defecto del formato aplicados: lo que se crea ya es definición completa.
      const n = Pagina.parse(cruda);
      res.operaciones.push({ op: "crearPagina", pagina: n });
      existentes.push(n);
      res.creadas.push(n.id);
    }
    // Al menú, la página de entrada (la lista; o la ficha si va sola).
    const entrada = nuevas[0]!;
    if (!menu.some((x) => x.pagina === entrada.id)) {
      menu.push({
        id: idLibre(entrada.id, menu.map((x) => x.id)),
        texto: p.titulo,
        pagina: entrada.id,
        grupo: carpeta,
        ...(m.icono ? { icono: m.icono } : {}),
        ...(m.roles.length ? { roles: m.roles } : {}),
      });
      tocaMenu = true;
    }
    for (const [rol, pag] of Object.entries(plan.inicios ?? {}))
      if (pag === entrada.id && inicios[rol] !== pag) {
        inicios[rol] = pag;
        tocaInicios = true;
      }
  }
  if (res.creadas.length) {
    const carpetas = [...new Set([...(c.app.carpetas ?? []), carpeta])].sort();
    if (carpetas.length !== (c.app.carpetas ?? []).length) res.operaciones.unshift({ op: "cambiarApp", ruta: ["carpetas"], valor: carpetas });
  }
  if (tocaListas) res.operaciones.unshift({ op: "cambiarApp", ruta: ["listas"], valor: listas });
  if (tocaContextos) res.operaciones.unshift({ op: "cambiarApp", ruta: ["contextos"], valor: contextos });
  if (tocaMenu) res.operaciones.push({ op: "cambiarApp", ruta: ["navegacion", "menu"], valor: menu });
  if (tocaInicios) res.operaciones.push({ op: "cambiarApp", ruta: ["navegacion", "inicioPorRol"], valor: inicios });
  return res;
}

/** Texto del plan para la IA (y para «Copiar el plan»): solo estructura. */
export function planComoTexto(plan: PlanApp, paginas: readonly Pick<Pagina, "id">[], esquema?: EsquemaLock | null): string {
  const l: string[] = [];
  if (plan.objetivo) l.push(`Objetivo: ${plan.objetivo}`);
  for (const p of plan.personas) l.push(`Rol ${p.rol}${p.dispositivo ? ` (${p.dispositivo})` : ""}: ${p.tareas.join("; ") || "sin tareas"}`);
  for (const e of estadoPlan(plan, paginas, esquema)) {
    l.push(`Módulo ${e.modulo.titulo} [${e.modulo.id}]${e.modulo.roles.length ? ` · roles ${e.modulo.roles.join(", ")}` : ""}`);
    for (const p of e.paginas) l.push(`  - ${p.plan.titulo} [${p.plan.id}] ${NOMBRES_TIPO_PAGINA[p.plan.tipo]}${p.plan.tabla ? ` de ${p.plan.tabla}` : ""} · ${p.estado}${p.plan.para ? ` · para: ${p.plan.para}` : ""}`);
  }
  for (const [rol, pag] of Object.entries(plan.inicios ?? {})) l.push(`Inicio de ${rol}: ${pag}`);
  for (const t of plan.tablasNuevas ?? []) l.push(`Tabla nueva ${t.id} «${t.nombre}»: ${t.campos.map((c) => `${c.id}:${c.tipo}${c.tabla ? `→${c.tabla}` : ""}`).join(", ")}`);
  return l.join("\n");
}

// ---------------------------------------------------------------- plan propuesto (IA o propuesta automática)

export interface PlanRevisado {
  plan: PlanApp | null;
  /** El formato no vale (la IA corrige con esto). */
  errores: string[];
  /** Avisos del validador del plan (no impiden aceptarlo). */
  avisos: string[];
}

/** Comprueba un plan que llega de fuera (la IA): formato con Zod y luego los avisos de siempre. */
export function revisarPlan(app: App, paginas: readonly Pick<Pagina, "id">[], esquema: EsquemaLock | null, crudo: unknown): PlanRevisado {
  const r = PlanApp.safeParse(crudo);
  if (!r.success) return { plan: null, errores: r.error.issues.slice(0, 20).map((i) => `${i.path.join(".") || "plan"}: ${i.message}`), avisos: [] };
  const avisos = validarPlan({ ...app, plan: r.data }, paginas, esquema).map((p) => `${p.donde.replace("app.json › plan › ", "")}: ${p.mensaje}`);
  return { plan: r.data, errores: [], avisos };
}

/**
 * Petición para la IA de las páginas pendientes de un módulo que no son plantilla (paneles, inicios, libres): lleva
 * el id, el título, el «para» y dónde va (carpeta, roles, menú) para que la página quede «hecha» en el plan.
 */
export function peticionIAModulo(plan: PlanApp, paginas: readonly Pick<Pagina, "id">[], idModulo: string, soloPagina?: string): string | null {
  const e = estadoPlan(plan, paginas).find((x) => x.modulo.id === idModulo);
  if (!e) return null;
  const pend = e.paginas.filter((p) => p.estado === "paraIA" && (!soloPagina || p.plan.id === soloPagina));
  if (!pend.length) return null;
  const m = e.modulo;
  const inicioDe = (id: string) => Object.entries(plan.inicios ?? {}).filter(([, p]) => p === id).map(([r]) => r);
  const lineas = pend.map((p) => {
    const ini = inicioDe(p.plan.id);
    return `- «${p.plan.titulo}» (id ${p.plan.id}, ${NOMBRES_TIPO_PAGINA[p.plan.tipo]}${p.plan.tabla ? `, tabla principal ${p.plan.tabla}` : ""}): ${p.plan.para ?? ""}${ini.length ? ` Es el inicio de ${ini.join(", ")}.` : ""}`;
  });
  return [
    `Crea ${pend.length === 1 ? "esta página" : `estas ${pend.length} páginas`} del plan, módulo «${m.titulo}» (carpeta «${m.titulo}»${m.roles.length ? `, roles ${m.roles.join(", ")}` : ""}, en el menú en el grupo «${m.titulo}»${m.icono ? ` con el icono ${m.icono}` : ""}):`,
    ...lineas,
    "Usa exactamente esos ids. Enlaza con las listas y fichas del módulo que ya existan cuando tenga sentido.",
  ].join("\n");
}

/**
 * Genera las listas y fichas pendientes de TODOS los módulos (sin IA), encadenando: cada módulo ve lo que crearon los
 * anteriores (rutas, menú). Un solo paso para deshacer en el editor.
 */
export function generarTodo(c: AppCargada, esquema: EsquemaLock | null): ModuloGenerado {
  const plan = leerPlan(c.app);
  const res: ModuloGenerado = { operaciones: [], creadas: [], paraIA: [], avisos: [] };
  if (!plan) return { ...res, avisos: ["La app no tiene plan"] };
  let actual = c;
  for (const m of plan.modulos) {
    const g = generarModulo(actual, esquema, m.id);
    res.avisos.push(...g.avisos.map((a) => `${m.titulo}: ${a}`));
    res.paraIA.push(...g.paraIA);
    if (!g.operaciones.length) continue;
    try {
      actual = aplicarOperaciones(actual, g.operaciones).app;
    } catch (e) {
      res.avisos.push(`${m.titulo}: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    res.operaciones.push(...g.operaciones);
    res.creadas.push(...g.creadas);
  }
  return res;
}

/**
 * Petición para que la IA defina las tablas que el plan usa y no existen ni están definidas («Que la IA defina las
 * tablas que faltan»): devuelve el plan COMPLETO con «tablasNuevas».
 */
export function peticionIATablas(plan: PlanApp, esquema: EsquemaLock | null): string | null {
  const existe = new Set((esquema?.tablas ?? []).map((t) => t.id));
  const definidas = new Set((plan.tablasNuevas ?? []).map((t) => t.id));
  const faltan = new Map<string, string[]>();
  for (const m of plan.modulos)
    for (const p of m.paginas)
      if (p.tabla && !existe.has(p.tabla) && !definidas.has(p.tabla)) faltan.set(p.tabla, [...(faltan.get(p.tabla) ?? []), `«${p.titulo}» (${m.titulo}${p.para ? `: ${p.para}` : ""})`]);
  if (!faltan.size) return null;
  return [
    `Define las tablas que el plan usa y no existen en Velneo, para crearlas en vDevelop: ${[...faltan.keys()].join(", ")}.`,
    ...[...faltan].map(([t, ps]) => `- ${t}: la usan ${ps.join("; ")}`),
    `Objetivo de la app: ${plan.objetivo ?? "(sin objetivo)"}.`,
    "Mira con ver_dominio las tablas que ya existen para enlazarlas (empleados, artículos, proveedores…) y no repetir datos. Devuelve con «proponer_plan» el plan COMPLETO, igual que está, añadiendo «tablasNuevas» con cada una bien definida (campos, tipos, longitudes, punteros, índices y plurales). Si alguna página encaja mejor con una tabla que ya existe, cámbiala en el plan en vez de crear la tabla.",
  ].join("\n");
}

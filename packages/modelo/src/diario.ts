/**
 * Diario de la app (EQUIPO-Y-NEGOCIO.md §2.1): qué cambió en cada guardado, contado como lo diría el
 * desarrollador, y las sesiones de trabajo de cada persona. Todo puro y sobre la definición (estructura):
 * nunca datos de negocio. Lo usan el editor (diario, «¿Quién tocó esto?») y, más adelante, las propuestas de
 * cambio y las notas de versión.
 */
import { lineasVelneo } from "./eventos/codigo.js";
import type { Instruccion } from "./eventos/tipos.js";
import { diferenciaLineas, diferenciaPagina } from "./ia/ambito.js";
import type { Nodo, Pagina } from "./esquemas.js";

/** Un cambio con significado. `pagina`, `nodo` y `manejador` sirven para filtrar y para «¿Quién tocó esto?». */
export interface CambioDiario {
  tipo: "pagina" | "nodo" | "evento" | "pagina-ajuste" | "app";
  /** Qué le pasó: nuevo, cambia o quita. */
  accion: "nuevo" | "cambia" | "quita";
  texto: string;
  pagina?: string;
  nodo?: string;
  manejador?: string;
}

/** Una línea del diario: un guardado. */
export interface EntradaDiario {
  v: 1;
  /** ISO. */
  cuando: string;
  autor: string;
  cambios: CambioDiario[];
  /** Lo que hizo en el editor desde el guardado anterior (p. ej. «IA: aviso de stock», «Añadir Mensaje (GUARDAR)»). */
  etiquetas?: string[];
  /** Nota de la Salud al guardar (0–100). */
  salud?: number;
  /** Si se guardó en una propuesta de cambio (su id) y no en la app principal. */
  propuesta?: string;
}

type Crudo = Record<string, unknown>;
interface AppJson {
  app: Crudo;
  paginas: Crudo[];
}

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const nombrePagina = (p: Crudo) => String(p.titulo ?? p.id);

function porId(raiz: Nodo | undefined, m = new Map<string, Nodo>()): Map<string, Nodo> {
  if (!raiz) return m;
  m.set(raiz.id, raiz);
  for (const h of raiz.hijos ?? []) porId(h, m);
  return m;
}
/** «texto «avisoIa»» o la etiqueta del nodo si la tiene. */
const nombreNodo = (n: Nodo | undefined, id: string) => {
  const e = (n?.props as Crudo | undefined)?.etiqueta ?? (n?.props as Crudo | undefined)?.texto ?? (n?.props as Crudo | undefined)?.titulo;
  return `${n?.tipo ?? "componente"} «${typeof e === "string" && e.length <= 40 ? e : id}»`;
};

/** Cuántas líneas se ven (con las de dentro de un bloque) en las instrucciones de primer nivel indicadas. */
function lineasVisibles(l: readonly Instruccion[], idx: number[]): number {
  const en = new Set(idx);
  return lineasVelneo(l).filter((x) => x.numero !== null && en.has(Number(x.ruta[0]))).length;
}

const plural = (n: number, uno: string, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`;

/** Lo que cambió entre dos versiones de la misma app, en castellano. Vacío si no cambió nada. */
export function resumirCambios(antes: AppJson, despues: AppJson): CambioDiario[] {
  const out: CambioDiario[] = [];
  const pa = new Map(antes.paginas.map((p) => [String(p.id), p]));
  const pd = new Map(despues.paginas.map((p) => [String(p.id), p]));

  for (const [id, p] of pd) {
    const a = pa.get(id);
    if (!a) {
      out.push({ tipo: "pagina", accion: "nuevo", pagina: id, texto: `Página nueva «${nombrePagina(p)}»` });
      continue;
    }
    if (igual(a, p)) continue;
    const titulo = nombrePagina(p);
    // Componentes.
    const d = diferenciaPagina(a as unknown as Pagina, p as unknown as Pagina);
    const na = porId((a as unknown as Pagina).raiz);
    const nd = porId((p as unknown as Pagina).raiz);
    for (const n of d.nuevos) out.push({ tipo: "nodo", accion: "nuevo", pagina: id, nodo: n, texto: `Añade ${nombreNodo(nd.get(n), n)} en ${titulo}` });
    for (const n of d.cambiados) {
      const x = na.get(n);
      const y = nd.get(n);
      const claves = [...new Set([...Object.keys(x ?? {}), ...Object.keys(y ?? {}), ...Object.keys((x?.props as Crudo) ?? {}), ...Object.keys((y?.props as Crudo) ?? {})])].filter(
        (k) => k !== "hijos" && k !== "props" && k !== "id" && !igual((x as Crudo | undefined)?.[k] ?? (x?.props as Crudo | undefined)?.[k], (y as Crudo | undefined)?.[k] ?? (y?.props as Crudo | undefined)?.[k]),
      );
      out.push({ tipo: "nodo", accion: "cambia", pagina: id, nodo: n, texto: `Cambia ${claves.slice(0, 4).join(", ")}${claves.length > 4 ? "…" : ""} de ${nombreNodo(y, n)} en ${titulo}` });
    }
    for (const n of d.quitados) out.push({ tipo: "nodo", accion: "quita", pagina: id, nodo: n, texto: `Quita ${nombreNodo(na.get(n), n)} de ${titulo}` });
    // Eventos.
    const ma = (a.manejadores ?? {}) as Record<string, { instrucciones?: Instruccion[] }>;
    const md = (p.manejadores ?? {}) as Record<string, { instrucciones?: Instruccion[] }>;
    for (const m of new Set([...Object.keys(ma), ...Object.keys(md)])) {
      const x = ma[m];
      const y = md[m];
      if (igual(x, y)) continue;
      if (!x) out.push({ tipo: "evento", accion: "nuevo", pagina: id, manejador: m, texto: `Evento nuevo ${m} en ${titulo} (${plural(lineasVelneo(y!.instrucciones ?? []).filter((l) => l.numero !== null).length, "línea")})` });
      else if (!y) out.push({ tipo: "evento", accion: "quita", pagina: id, manejador: m, texto: `Quita el evento ${m} de ${titulo}` });
      else {
        const li = x.instrucciones ?? [];
        const ld = y.instrucciones ?? [];
        const dl = diferenciaLineas(li, ld);
        const nuevas = lineasVisibles(ld, dl.nuevas);
        const quitadas = lineasVisibles(li, dl.quitadasEn);
        const partes = [nuevas ? `${plural(nuevas, "línea nueva", "líneas nuevas")}` : "", quitadas ? `${plural(quitadas, "quitada", "quitadas")}` : ""].filter(Boolean);
        out.push({ tipo: "evento", accion: "cambia", pagina: id, manejador: m, texto: `${m} en ${titulo}: ${partes.join(" y ") || "cambian sus variables"}` });
      }
    }
    // Lo demás de la página: conexiones, fuentes, variables, título, ruta, roles…
    const otras = [...new Set([...Object.keys(a), ...Object.keys(p)])].filter((k) => k !== "raiz" && k !== "manejadores" && !igual(a[k], p[k]));
    for (const k of otras) {
      if ((k === "fuentes" || k === "variables") && typeof p[k] === "object") {
        const xa = (a[k] ?? {}) as Crudo;
        const xd = (p[k] ?? {}) as Crudo;
        const que = k === "fuentes" ? "Fuente de datos" : "Variable de página";
        for (const v of new Set([...Object.keys(xa), ...Object.keys(xd)])) {
          if (igual(xa[v], xd[v])) continue;
          const accion = !(v in xa) ? "nuevo" : !(v in xd) ? "quita" : "cambia";
          out.push({ tipo: "pagina-ajuste", accion, pagina: id, texto: `${que} ${v} en ${titulo}: ${accion === "nuevo" ? "nueva" : accion === "quita" ? "quitada" : "cambia"}` });
        }
      } else {
        const nombre: Record<string, string> = { conexiones: "Conexiones de eventos", titulo: "Título", ruta: "Ruta", roles: "Roles", carpeta: "Carpeta", contextos: "Contextos" };
        out.push({ tipo: "pagina-ajuste", accion: "cambia", pagina: id, texto: `${nombre[k] ?? k} de ${titulo}` });
      }
    }
  }
  for (const [id, p] of pa) if (!pd.has(id)) out.push({ tipo: "pagina", accion: "quita", pagina: id, texto: `Borra la página «${nombrePagina(p)}»` });

  // La app.
  const nombres: Record<string, string> = {
    navegacion: "Menú y navegación",
    roles: "Roles",
    listas: "Lista",
    informes: "Informe",
    contextos: "Contexto",
    logica: "Lógica de negocio",
    componentes: "Componente propio",
    comandos: "Comando propio",
    pendientesVelneo: "Tareas en Velneo",
    plan: "Plan de la app",
    tema: "Estilo",
    inicio: "Página de inicio",
    nombre: "Nombre de la app",
  };
  for (const k of new Set([...Object.keys(antes.app), ...Object.keys(despues.app)])) {
    if (k === "version" || k === "modelo" || igual(antes.app[k], despues.app[k])) continue;
    const xa = antes.app[k];
    const xd = despues.app[k];
    const mapa = (v: unknown) => v !== null && typeof v === "object" && !Array.isArray(v);
    if ((k === "listas" || k === "informes" || k === "contextos" || k === "componentes" || k === "comandos") && (mapa(xa) || mapa(xd))) {
      const ya = (xa ?? {}) as Crudo;
      const yd = (xd ?? {}) as Crudo;
      for (const v of new Set([...Object.keys(ya), ...Object.keys(yd)])) {
        if (igual(ya[v], yd[v])) continue;
        const accion = !(v in ya) ? "nuevo" : !(v in yd) ? "quita" : "cambia";
        out.push({ tipo: "app", accion, texto: `${nombres[k]} ${v}: ${accion === "nuevo" ? "nuevo" : accion === "quita" ? "quitado" : "cambia"}` });
      }
    } else out.push({ tipo: "app", accion: xa === undefined ? "nuevo" : xd === undefined ? "quita" : "cambia", texto: `${nombres[k] ?? k} de la app` });
  }
  return out;
}

// ---------------------------------------------------------------- sesiones

/** Un tramo de trabajo seguido de una persona en una app. */
export interface SesionDiario {
  autor: string;
  /** ISO del primer y del último guardado. */
  desde: string;
  hasta: string;
  /** Tiempo aproximado: del primer al último guardado, más el margen (lo que se trabajó antes del primero). */
  minutos: number;
  entradas: EntradaDiario[];
  paginas: string[];
  cambios: number;
  /** Cambios que vienen de la IA (etiquetas «IA: …»). */
  deIA: number;
  saludAntes?: number;
  saludDespues?: number;
}

/**
 * Agrupa los guardados por persona: una pausa de más de `huecoMin` minutos sin guardar cierra la sesión. El tiempo
 * es aproximado (se cuenta por guardados, nunca por actividad del teclado o del ratón: EQUIPO-Y-NEGOCIO.md §4).
 */
export function agruparSesiones(entradas: readonly EntradaDiario[], o: { huecoMin?: number; margenMin?: number } = {}): SesionDiario[] {
  const hueco = (o.huecoMin ?? 15) * 60_000;
  const margen = o.margenMin ?? 5;
  const orden = [...entradas].sort((a, b) => a.cuando.localeCompare(b.cuando));
  const abiertas = new Map<string, SesionDiario>();
  const out: SesionDiario[] = [];
  // La nota de Salud anterior a cada sesión: la del último guardado (de quien sea) antes de que empiece.
  let ultimaSalud: number | undefined;
  for (const e of orden) {
    const t = Date.parse(e.cuando);
    let s = abiertas.get(e.autor);
    if (!s || t - Date.parse(s.hasta) > hueco) {
      s = { autor: e.autor, desde: e.cuando, hasta: e.cuando, minutos: 0, entradas: [], paginas: [], cambios: 0, deIA: 0, ...(ultimaSalud !== undefined ? { saludAntes: ultimaSalud } : {}) };
      abiertas.set(e.autor, s);
      out.push(s);
    }
    s.hasta = e.cuando;
    s.entradas.push(e);
    s.cambios += e.cambios.length;
    s.deIA += (e.etiquetas ?? []).filter((x) => x.startsWith("IA:")).length;
    for (const c of e.cambios) if (c.pagina && !s.paginas.includes(c.pagina)) s.paginas.push(c.pagina);
    if (e.salud !== undefined) {
      s.saludDespues = e.salud;
      ultimaSalud = e.salud;
    }
    s.minutos = Math.round((Date.parse(s.hasta) - Date.parse(s.desde)) / 60_000) + margen;
  }
  return out.reverse();
}

/** El último cambio que tocó un componente o un evento (para «¿Quién tocó esto?»). */
export function ultimoCambioDe(entradas: readonly EntradaDiario[], q: { pagina: string; nodo?: string; manejador?: string }): { entrada: EntradaDiario; cambio: CambioDiario } | null {
  let mejor: { entrada: EntradaDiario; cambio: CambioDiario } | null = null;
  for (const e of entradas)
    for (const c of e.cambios)
      if (c.pagina === q.pagina && (q.nodo ? c.nodo === q.nodo : q.manejador ? c.manejador === q.manejador : true) && (!mejor || e.cuando > mejor.entrada.cuando)) mejor = { entrada: e, cambio: c };
  return mejor;
}

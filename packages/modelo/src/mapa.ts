/**
 * Mapa de la app (lógica pura; se prueba en editor/test/mapa.test.ts). Lo usan el mapa del editor y el análisis de
 * impacto del generador por intención (GENERADOR-IA.md §9).
 *
 * Saca de la definición, sin datos ni Velneo:
 *   · una tarjeta por página con su esquema (qué componentes tiene), tablas, roles y problemas;
 *   · una flecha por cada navegación: botones, acciones de fila, «al guardar», «al eliminar», siOk/siError…
 *     (cualquier acción `navegar` en cualquier sitio de la página) y las entradas del menú;
 *   · el análisis: páginas huérfanas, flechas rotas, parámetros que faltan y choques de roles;
 *   · la colocación automática: columnas según la distancia desde Inicio (y el menú).
 */
import { expandirListas } from "./listas.js";
import { subramasDe } from "./eventos/catalogo.js";
import type { Conexion, Instruccion } from "./eventos/tipos.js";
import type { Nodo, Pagina } from "./esquemas.js";
import { segmentosRuta } from "./rutas.js";
import type { AppCargada } from "./validar.js";
import { caminoA, rolesDelCamino } from "./visibilidad.js";

export interface Flecha {
  id: string;
  /** Página de origen; "menu" = el menú de la app. */
  desde: string;
  hasta: string;
  /** Nodo que la provoca (para seleccionarlo al pulsar la flecha). */
  nodo?: string;
  /** Qué la provoca, en palabras: «Botón Ver artículos», «Fila: Editar», «Al guardar», «Menú: Artículos». */
  etiqueta: string;
  /** La página destino no existe. */
  rota: boolean;
  /** Parámetros obligatorios de la ruta destino que no se pasan. */
  faltan: string[];
  /** Roles que ven el origen pero no pueden entrar en el destino. */
  rolesSinAcceso: string[];
}

export interface Tarjeta {
  pagina: Pagina;
  /** Tipos de componentes en orden de lectura (para el dibujo esquemático). */
  esquema: { tipo: string; texto?: string }[];
  tablas: string[];
  esInicio: boolean;
  enMenu: boolean;
  /** Nadie llega: ni flechas de otras páginas ni el menú (y no es la de inicio). */
  huerfana: boolean;
  columna: number;
  fila: number;
}

export interface Mapa {
  tarjetas: Tarjeta[];
  flechas: Flecha[];
  /** Hay menú en la app (dibuja el nodo «Menú»). */
  conMenu: boolean;
  avisos: { tipo: "huerfana" | "rota" | "parametros" | "roles"; texto: string; pagina?: string; flecha?: string }[];
}

const SEÑALES: Record<string, string> = {
  alPulsar: "Al pulsar",
  alGuardar: "Al guardar",
  alEliminar: "Al eliminar",
  antesDeGuardar: "Antes de guardar",
  antesDeEliminar: "Antes de eliminar",
  alCargar: "Al cargar la página",
};

/** «Navegar» de un manejador (y de los que llama con «Interfaz: ejecutar manejador de evento»), sin las líneas desactivadas. */
function navegaciones(p: Pagina, id: string, vistos = new Set<string>()): { pagina: string; parametros?: Record<string, unknown> }[] {
  if (vistos.has(id) || !p.manejadores?.[id]) return [];
  vistos.add(id);
  const out: { pagina: string; parametros?: Record<string, unknown> }[] = [];
  const ver = (l: readonly Instruccion[]) =>
    l.forEach((i) => {
      if (i.desactivada) return;
      if (i.cmd === "navegar" && typeof i.pagina === "string") out.push({ pagina: i.pagina, ...(i.parametros ? { parametros: i.parametros as Record<string, unknown> } : {}) });
      if (i.cmd === "ejecutarManejador" && typeof i.manejador === "string") out.push(...navegaciones(p, i.manejador, vistos));
      subramasDe(i).forEach((s) => ver(s.lista));
    });
  ver(p.manejadores[id]!.instrucciones);
  return out;
}

function texto(n: Nodo): string | undefined {
  const p = n.props as Record<string, unknown> | undefined;
  const t = p?.texto ?? p?.titulo ?? p?.campo;
  return typeof t === "string" ? t : undefined;
}

const NOMBRE_TIPO: Record<string, string> = { boton: "Botón", rejilla: "Rejilla", formulario: "Ficha", texto: "Texto", seccion: "Sección", campo: "Campo" };

function etiquetaDe(n: Nodo | null, c: Conexion): string {
  if (!n) return SEÑALES[c.senal] ?? c.senal;
  if (c.subcontrol) {
    const accion = ((n.props as Record<string, unknown>).accionesFila as { id: string; texto?: string }[] | undefined)?.find((a) => a.id === c.subcontrol);
    return `Fila: ${accion?.texto ?? c.subcontrol}`;
  }
  if (n.tipo === "boton" && c.senal === "alPulsar") return `Botón ${texto(n) ?? n.id}`;
  // «+ Nuevo» de la barra de una lista (U4): para el usuario es un botón más.
  if (c.senal === "alNuevo") return `Botón ${String((n.props as Record<string, unknown> | undefined)?.textoNuevo ?? "Nuevo")}`;
  const quien = `${NOMBRE_TIPO[n.tipo] ?? n.tipo}${texto(n) ? ` ${texto(n)}` : ""}`;
  return `${quien} · ${(SEÑALES[c.senal] ?? c.senal).toLowerCase()}`;
}

function recorrer(n: Nodo, f: (n: Nodo) => void) {
  f(n);
  (n.hijos ?? []).forEach((h) => recorrer(h, f));
}

export function calcularMapa(app: AppCargada): Mapa {
  const paginas = new Map(app.paginas.map((p) => [p.id, p]));
  const todosRoles = app.app.roles.map((r) => r.id);
  const roles = (r: string[] | undefined) => r ?? todosRoles;
  const flechas: Flecha[] = [];

  const nuevaFlecha = (desde: string, hasta: string, etiqueta: string, rolesOrigen: string[] | undefined, nodo?: string, parametros?: Record<string, unknown>) => {
    const destino = paginas.get(hasta);
    const faltan = destino ? segmentosRuta(destino.ruta).filter((s) => s.parametro && !s.opcional && !(parametros && s.parametro in parametros)).map((s) => s.parametro!) : [];
    const entran = new Set(roles(destino?.roles));
    flechas.push({
      id: `f${flechas.length + 1}`,
      desde,
      hasta,
      ...(nodo ? { nodo } : {}),
      etiqueta,
      rota: !destino,
      faltan,
      rolesSinAcceso: destino ? roles(rolesOrigen).filter((r) => !entran.has(r)) : [],
    });
  };

  // Las listas reutilizables llevan su «Abrir»: se ven expandidas (como en la app).
  for (const p of app.paginas.map((x) => expandirListas(x, app.app.listas as Record<string, unknown> | undefined).pagina)) {
    for (const c of p.conexiones ?? []) {
      const camino = c.control ? caminoA(p.raiz, c.control) : null;
      const n = camino?.at(-1) ?? null;
      const rolesOrigen = camino ? rolesDelCamino(p, camino) : p.roles;
      for (const e of navegaciones(p, c.manejador)) nuevaFlecha(p.id, e.pagina, etiquetaDe(n, c), rolesOrigen, n?.id, e.parametros);
    }
  }
  const menu = app.app.navegacion?.menu ?? [];
  for (const m of menu) nuevaFlecha("menu", m.pagina, `Menú: ${m.texto}`, m.roles);

  // Colocación: columnas por distancia (en saltos) desde Inicio y el menú; los inalcanzables, en la última.
  const distancia = new Map<string, number>();
  const cola: string[] = [];
  const marcar = (id: string, d: number) => {
    if (!paginas.has(id) || distancia.has(id)) return;
    distancia.set(id, d);
    cola.push(id);
  };
  marcar(app.app.inicio, 0);
  for (const m of menu) marcar(m.pagina, 1);
  while (cola.length) {
    const id = cola.shift()!;
    for (const f of flechas) if (f.desde === id) marcar(f.hasta, distancia.get(id)! + 1);
  }
  const maxCol = Math.max(0, ...distancia.values());
  const llegan = new Set(flechas.filter((f) => f.desde !== f.hasta && !f.rota).map((f) => f.hasta));
  const enMenu = new Set(menu.map((m) => m.pagina));

  const porColumna = new Map<number, number>();
  const ordenadas = [...app.paginas].sort((a, b) => (distancia.get(a.id) ?? 99) - (distancia.get(b.id) ?? 99) || (a.carpeta ?? "").localeCompare(b.carpeta ?? "") || (a.titulo ?? a.id).localeCompare(b.titulo ?? b.id, "es"));
  const tarjetas: Tarjeta[] = ordenadas.map((p) => {
    const columna = distancia.get(p.id) ?? maxCol + 1;
    const fila = porColumna.get(columna) ?? 0;
    porColumna.set(columna, fila + 1);
    const esquema: Tarjeta["esquema"] = [];
    recorrer(p.raiz, (n) => {
      if (n !== p.raiz && n.tipo !== "seccion") esquema.push({ tipo: n.tipo, ...(texto(n) ? { texto: texto(n)! } : {}) });
    });
    const fuentes = expandirListas(p, app.app.listas as Record<string, unknown> | undefined).pagina.fuentes ?? {};
    const tablas = [...new Set(Object.values(fuentes).map((f) => (f as { tabla?: string }).tabla).filter((t): t is string => !!t))];
    const esInicio = app.app.inicio === p.id;
    return { pagina: p, esquema, tablas, esInicio, enMenu: enMenu.has(p.id), huerfana: !esInicio && !enMenu.has(p.id) && !llegan.has(p.id), columna, fila };
  });

  const avisos: Mapa["avisos"] = [];
  const nombre = (id: string) => (id === "menu" ? "el menú" : `«${paginas.get(id)?.titulo ?? id}»`);
  for (const t of tarjetas) if (t.huerfana) avisos.push({ tipo: "huerfana", pagina: t.pagina.id, texto: `Nadie llega a «${t.pagina.titulo ?? t.pagina.id}»: ni un botón ni el menú` });
  for (const f of flechas) {
    if (f.rota) avisos.push({ tipo: "rota", flecha: f.id, texto: `${f.etiqueta} (${nombre(f.desde)}) lleva a «${f.hasta || "…"}», que no existe` });
    if (f.faltan.length) avisos.push({ tipo: "parametros", flecha: f.id, texto: `${f.etiqueta} (${nombre(f.desde)}) no pasa ${f.faltan.join(", ")}, que pide ${nombre(f.hasta)}` });
    if (f.rolesSinAcceso.length) avisos.push({ tipo: "roles", flecha: f.id, texto: `${f.etiqueta} (${nombre(f.desde)}): ${f.rolesSinAcceso.join(", ")} lo ve pero no puede entrar en ${nombre(f.hasta)}` });
  }
  return { tarjetas, flechas, conMenu: menu.length > 0, avisos };
}

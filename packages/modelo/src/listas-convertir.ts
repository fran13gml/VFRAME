/**
 * «Convertir en lista reutilizable» (LISTAS-OBJETO §7): una rejilla de una página pasa a ser un objeto `lista` de la
 * app y la rejilla, un uso de esa lista. Se conserva lo que la rejilla ya decía (tabla, columnas, filtros y orden de
 * su fuente, búsqueda rápida, filtros del usuario, vistas, exportar, selección) y la ficha que abría cada fila. Lo
 * que la lista pone sola (su fuente, el manejador de «Abrir» y sus conexiones) se quita de la página para no
 * duplicarlo.
 */
import type { CargaLista, Fuente, Lista, Nodo, Pagina } from "./esquemas.js";
import { buscarNodo, idLibre, type Operacion } from "./operaciones.js";

export type ResultadoConvertir = { ok: true; id: string; lista: Lista; operaciones: Operacion[]; avisos: string[] } | { ok: false; mensaje: string };

const usaFuente = (n: Nodo, f: string, salvo: string): boolean => (n.id !== salvo && JSON.stringify(n.props ?? {}).includes(`"${f}"`)) || (n.hijos ?? []).some((h) => usaFuente(h, f, salvo));

function cargaDeFuente(f: Fuente): CargaLista | null {
  if (f.tipo === "lista") {
    if (f.esperarBusqueda) return { modo: "buscarPrimero", orden: f.orden };
    return f.filtros.length ? { modo: "filtro", filtros: f.filtros, orden: f.orden } : { modo: "todo", orden: f.orden };
  }
  if (f.tipo === "busqueda") return { modo: "busqueda", busqueda: f.busqueda, variables: f.variables, ...(f.preguntar ? { preguntar: f.preguntar } : {}), buscarAlAbrir: f.buscarAlAbrir };
  return null;
}

export function convertirEnLista(pagina: Pagina, nodoId: string, listasExistentes: string[], nombre?: string): ResultadoConvertir {
  const b = buscarNodo(pagina.raiz, nodoId);
  if (!b || b.nodo.tipo !== "rejilla") return { ok: false, mensaje: "Solo se convierte una rejilla de datos" };
  const pr = (b.nodo.props ?? {}) as Record<string, unknown>;
  const nombreFuente = pr.fuente as string | undefined;
  const fuente = nombreFuente ? pagina.fuentes?.[nombreFuente] : undefined;
  if (!fuente || !nombreFuente) return { ok: false, mensaje: "La rejilla no tiene fuente" };
  const tabla = fuente.tipo === "busqueda" ? fuente.tabla : fuente.tabla;
  if (!tabla) return { ok: false, mensaje: "La búsqueda de la rejilla no dice su tabla" };
  const carga = cargaDeFuente(fuente);
  if (!carga) return { ok: false, mensaje: "La fuente de la rejilla no es una lista ni una búsqueda" };
  const avisos: string[] = [];
  const ops: Operacion[] = [];

  // Vistas: cada una con la carga de su fuente.
  const vistas: Lista["vistas"] = [];
  const fuentesVistas: string[] = [];
  for (const v of (pr.vistas as { id: string; texto?: string; fuente: string; roles?: string[] }[] | undefined) ?? []) {
    const fv = pagina.fuentes?.[v.fuente];
    const cv = fv ? cargaDeFuente(fv) : null;
    if (!cv) {
      avisos.push(`La vista ${v.id} no se ha podido pasar (su fuente no es una lista ni una búsqueda)`);
      continue;
    }
    if (fv && (fv.tipo === "busqueda" ? fv.tabla : fv.tabla) !== tabla) {
      avisos.push(`La vista ${v.id} es de otra tabla: se ha quitado`);
      continue;
    }
    vistas.push({ id: v.id, nombre: v.texto ?? v.id, carga: cv, ...(v.roles?.length ? { roles: v.roles } : {}) });
    fuentesVistas.push(v.fuente);
  }

  // La ficha que abría la fila: un manejador conectado a la rejilla que solo navega con la clave de la fila.
  let abrir: string | undefined;
  const conexiones = pagina.conexiones ?? [];
  const quitarConexiones = new Set<number>();
  const manejadoresQuitados = new Set<string>();
  conexiones.forEach((c, i) => {
    if (c.control !== nodoId) return;
    const m = pagina.manejadores?.[c.manejador];
    const ins = (m?.instrucciones ?? []) as { cmd?: string; pagina?: string; parametros?: Record<string, unknown> }[];
    const soloNavega = ins.length === 1 && ins[0]!.cmd === "navegar" && Object.values(ins[0]!.parametros ?? {}).some((v) => typeof v === "string" && v.startsWith("#"));
    if (!soloNavega || (c.senal !== "alDobleClic" && !(c.senal === "alPulsar" && c.subcontrol))) return;
    abrir ??= ins[0]!.pagina;
    quitarConexiones.add(i);
    manejadoresQuitados.add(c.manejador);
  });
  const accionesFila = ((pr.accionesFila as { id: string }[] | undefined) ?? []).filter((a) => ![...quitarConexiones].some((i) => conexiones[i]!.subcontrol === a.id));
  if (accionesFila.length) avisos.push("Las otras acciones de fila no pasan a la lista: añádelas en la página si las necesitas");

  const columnas = ((pr.columnas as Lista["columnas"] | undefined) ?? []).filter((c) => (typeof c === "string" ? c : c.campo));
  if (!columnas.length) return { ok: false, mensaje: "La rejilla no tiene columnas" };
  const nombreLista = nombre?.trim() || (pagina.titulo ?? tabla);
  const id = idLibre(nombreLista, listasExistentes);
  const lista: Lista = {
    nombre: nombreLista,
    tabla,
    entradas: {},
    columnas,
    carga,
    buscar: (pr.busquedaRapida as string[] | undefined) ?? [],
    filtros: ((pr.filtrosUsuario as (string | { campo: string })[] | undefined) ?? []).map((f) => (typeof f === "string" ? f : f.campo)),
    vistas,
    fila: {
      ...(abrir ? { abrir } : {}),
      ...(pr.seleccion && pr.seleccion !== "ninguna" ? { seleccion: pr.seleccion as "una" | "varias" } : {}),
      ...(pr.exportar !== false ? { exportar: true } : {}),
    },
    pagina: "pagina" in fuente ? fuente.pagina : 50,
    origen: { tipo: "manual" },
  };
  if (fuente.tipo === "lista" && fuente.filtros.some((f) => JSON.stringify(f.valor ?? "").match(/param\.|fila\.|variables?\./))) {
    avisos.push("La carga usa valores de la página (param., variables): pásalos como entradas de la lista");
  }

  ops.push({ op: "cambiarApp", ruta: ["listas", id], valor: lista });
  ops.push({ op: "cambiarNodo", pagina: pagina.id, nodo: nodoId, ruta: ["tipo"], valor: "lista" });
  ops.push({ op: "cambiarNodo", pagina: pagina.id, nodo: nodoId, ruta: ["props"], valor: { lista: id, entradas: {} } });
  for (const f of [nombreFuente, ...fuentesVistas]) if (!usaFuente(pagina.raiz, f, nodoId)) ops.push({ op: "cambiarPagina", pagina: pagina.id, ruta: ["fuentes", f], valor: undefined });
  if (quitarConexiones.size) ops.push({ op: "cambiarPagina", pagina: pagina.id, ruta: ["conexiones"], valor: conexiones.filter((_, i) => !quitarConexiones.has(i)) });
  for (const m of manejadoresQuitados) {
    if (!conexiones.some((c, i) => !quitarConexiones.has(i) && c.manejador === m)) ops.push({ op: "cambiarPagina", pagina: pagina.id, ruta: ["manejadores", m], valor: undefined });
  }
  return { ok: true, id, lista, operaciones: ops, avisos };
}

/**
 * Asistente de formularios (ASISTENTE-FORMULARIOS.md): de una tabla a una ficha, unas pestañas, un acordeón o un
 * formulario por pasos. Lógica pura: propone campos, controles, anchos y reparto; genera definición normal
 * (layouts, campos, contenedores) que después se edita como cualquier otra. Se genera una vez y se retoca a mano
 * (decisión de Frankie, 2026-12-15): no queda nada «mágico» enlazado al asistente.
 *
 * Lo usan el editor (ventana del asistente) y, más adelante, los conceptos y la IA.
 */
import { destinoPuntero } from "./maestros.js";
import type { CampoEsquema, EsquemaLock, TablaEsquema, TipoSemantico } from "@velneo-builder/conector";
import type { Nodo } from "./esquemas.js";
import { idLibre } from "./operaciones.js";

export const CONTROLES_ASISTENTE = ["campo", "combo", "opciones", "interruptor", "buscadorMaestro", "imagen", "dato"] as const;
export type ControlAsistente = (typeof CONTROLES_ASISTENTE)[number];
export const NOMBRES_CONTROL: Record<ControlAsistente, string> = {
  campo: "Campo",
  combo: "Combo",
  opciones: "Opciones",
  interruptor: "Interruptor",
  buscadorMaestro: "Buscador de maestro",
  imagen: "Imagen",
  dato: "Solo lectura (etiqueta y valor)",
};

export const ANCHOS_ASISTENTE = ["corto", "medio", "largo", "fila"] as const;
export type AnchoAsistente = (typeof ANCHOS_ASISTENTE)[number];
export const NOMBRES_ANCHO: Record<AnchoAsistente, string> = { corto: "Corto", medio: "Medio", largo: "Largo", fila: "Fila entera" };

export const FORMAS_ASISTENTE = ["ficha", "grupos", "pestanas", "acordeon", "pasos"] as const;
export type FormaAsistente = (typeof FORMAS_ASISTENTE)[number];

export type CriterioReparto = "tipo" | "prefijo" | "ninguno";
export type UsoAsistente = "edicion" | "alta" | "consulta";

export interface CampoPlan {
  campo: string;
  control: ControlAsistente;
  /** Vacía: el nombre del campo en Velneo. */
  etiqueta?: string;
  obligatorio?: boolean;
  ayuda?: string;
  ancho: AnchoAsistente;
}

export interface BloquePlan {
  id: string;
  titulo: string;
  campos: string[];
  columnas: 1 | 2 | 3 | 4;
  etiquetas?: "arriba" | "izquierda";
}

export interface PlanAsistente {
  tabla: string;
  uso: UsoAsistente;
  /** Los campos elegidos, con su control. */
  campos: CampoPlan[];
  forma: FormaAsistente;
  /** Grupos, pestañas, secciones o pasos, con sus campos en orden. En «ficha», uno. */
  bloques: BloquePlan[];
  /** Pasos: último paso «Resumen y confirmar». */
  resumen: boolean;
  pasos: { indicador: "numeros" | "barra" | "lateral"; validarAlAvanzar: boolean; permitirSaltar: boolean; textoFinalizar: string };
  /** Plurales de la tabla que se ponen como líneas al final (inspector): ids de `tabla.plurales`. */
  lineas?: string[];
}

/** Un plural que se puede poner como líneas de la ficha: tabla, campo que enlaza con la cabecera y columnas propuestas. */
export interface LineasPropuestas {
  id: string;
  nombre: string;
  tabla: string;
  campoEnlace: string;
  orden: string[];
  columnas: string[];
}

const MAXIMO_COLUMNAS_LINEAS = 5;

/**
 * Plurales de una tabla que se pueden enseñar como líneas (pedido → líneas): los que el inspector conoce, con la
 * tabla publicada en la API y el índice resuelto en partes. La primera parte del índice es el enlace con la
 * cabecera (un puntero a esta tabla); el resto, el orden (p. ej. PED + LIN).
 */
export function lineasPropuestas(tabla: TablaEsquema, esquema: EsquemaLock | null): LineasPropuestas[] {
  if (!esquema) return [];
  return (tabla.plurales ?? []).flatMap((pl) => {
    const t = esquema.tablas.find((x) => x.id === pl.tabla);
    const partes = t?.indices.find((i) => i.id === pl.indice)?.partes;
    if (!t || !partes?.length) return [];
    const campoEnlace = partes[0]!;
    const def = t.campos.find((c) => c.id === campoEnlace);
    // Solo si el enlace apunta de verdad a esta tabla (si no, es un plural por otra vía: histórico por fecha, etc.).
    if (!def || destinoPuntero(def)?.tabla !== tabla.id) return [];
    const clave = campoClaveTabla(t);
    const columnas = proponerCampos(t, esquema, "edicion")
      .filter((c) => c.incluido && c.campo !== campoEnlace && c.campo !== clave)
      .slice(0, MAXIMO_COLUMNAS_LINEAS)
      .map((c) => c.campo);
    return [{ id: pl.id, nombre: pl.nombre || t.nombre, tabla: t.id, campoEnlace, orden: partes.slice(1), columnas }];
  });
}

/** Nodo «líneas» (subrejilla) de un plural, con el valor de la cabecera (su clave). En consulta, de solo lectura. */
export function nodoLineas(l: LineasPropuestas, cabecera: TablaEsquema, id: string, uso: UsoAsistente = "edicion"): Nodo {
  const props: Record<string, unknown> = {
    titulo: l.nombre,
    tabla: l.tabla,
    campoEnlace: l.campoEnlace,
    valorEnlace: `#${campoClaveTabla(cabecera)}`,
    columnas: l.columnas.map((campo) => ({ campo })),
  };
  if (l.orden.length) props.orden = l.orden;
  if (uso === "consulta") Object.assign(props, { permitirAlta: false, permitirEditar: false, permitirEliminar: false });
  return { id, tipo: "subrejilla", props } as Nodo;
}

/** Un campo de la tabla en el paso «Campos»: lo propuesto y por qué está fuera si lo está. */
export interface CampoPropuesto extends CampoPlan {
  nombre: string;
  tipo: TipoSemantico;
  incluido: boolean;
  /** Por qué no se marca de entrada (o no se puede marcar). */
  motivo: string | null;
  /** Se puede elegir (un binario, no). */
  elegible: boolean;
  /** Controles que tienen sentido para él (el primero, el propuesto). */
  controles: ControlAsistente[];
  clave: boolean;
}

/** Campos técnicos de vERP: alta y modificación, empresa (la da la sesión), fechas de cambio, bajas. */
const SISTEMA = /^(ALT|MOD|OFF)_|^EMP(_|$)|_TIM$|^OFF$|^EXTENSION_/;
const PARECE_IMAGEN = /IMG|FOTO|LOGO|IMAGEN|PHOTO/;
/** Cuántos campos se marcan de entrada (el resto, a mano): un formulario no debería nacer con 60 campos. */
export const MAXIMO_PRESELECCION = 16;

export function campoClaveTabla(t: TablaEsquema): string {
  return t.tieneIndiceId || t.campos.some((c) => c.id === "ID") ? "ID" : (t.campos[0]?.id ?? "ID");
}

/** Tabla destino de un puntero (cuando la da el inspector): estática o maestra. */
function destinoEnlace(c: CampoEsquema, esquema: EsquemaLock | null): { tipo: "estatica"; id: string; items: number } | { tipo: "maestro"; id: string } | null {
  // Solo los enlaces que se eligen de una lista: a maestro y a tabla estática (no hermano contiguo, singular de
  // plural, extensión…), y solo si la tabla destino está publicada en la API (si no, no hay de dónde elegir).
  const d = destinoPuntero(c);
  if (!d) return null;
  if (d.tipo === "estatica") {
    const est = esquema?.tablasEstaticas.find((x) => x.id === d.tabla);
    return est || !esquema ? { tipo: "estatica", id: d.tabla, items: est?.items.length ?? 99 } : null;
  }
  return !esquema || esquema.tablas.some((t) => t.id === d.tabla) ? { tipo: "maestro", id: d.tabla } : null;
}

/**
 * Control para un campo que se suelta en una ficha (lienzo, panel «Añadir campo»): como en vDevelop, un puntero a
 * maestro es un buscador de maestro y un enlace a tabla estática, un combo (u opciones si son pocas). El resto,
 * el componente «campo» de siempre.
 */
export function nodoParaCampo(esquema: EsquemaLock | null, tabla: TablaEsquema | null | undefined, campo: string): { tipo: string; props: Record<string, unknown> } {
  const def = tabla?.campos.find((c) => c.id === campo);
  const d = def && !def.calculado && !def.rellenaVelneo ? destinoEnlace(def, esquema) : null;
  if (d?.tipo === "maestro") return { tipo: "buscadorMaestro", props: { campo, tabla: d.id } };
  if (d?.tipo === "estatica") return d.items <= 4 ? { tipo: "opciones", props: { campo, origen: "estatica", estatica: d.id, disposicion: "horizontal" } } : { tipo: "combo", props: { campo, origen: "estatica", estatica: d.id } };
  return { tipo: "campo", props: { campo } };
}

/** Controles posibles para un campo; el primero es el propuesto. */
export function controlesPara(c: CampoEsquema, esquema: EsquemaLock | null): ControlAsistente[] {
  if (c.tipo === "binario") return [];
  if (c.tipo === "imagen" || (c.tipo === "objeto" && PARECE_IMAGEN.test(c.id))) return ["imagen"];
  if (c.tipo === "objeto") return ["dato"];
  if (c.calculado || c.rellenaVelneo) return ["dato"];
  const d = destinoEnlace(c, esquema);
  if (d?.tipo === "estatica") return d.items <= 4 ? ["opciones", "combo", "dato"] : ["combo", "opciones", "dato"];
  if (d?.tipo === "maestro") return ["buscadorMaestro", "combo", "dato"];
  if (c.tipo === "booleano") return ["interruptor", "campo", "dato"];
  return ["campo", "dato"];
}

/** Ancho propuesto por el tipo y la longitud en Velneo. */
export function anchoPara(c: CampoEsquema, control: ControlAsistente): AnchoAsistente {
  if (c.tipo === "textoLargo" || c.tipo === "textoEnriquecido") return "fila";
  if (control === "imagen" || control === "buscadorMaestro") return "medio";
  if (c.tipo === "texto") {
    const l = c.velneo.longitud;
    return l > 0 && l <= 10 ? "corto" : l > 0 && l <= 40 ? "medio" : "largo";
  }
  return "corto";
}

/** Los campos de la tabla, con lo propuesto: marcados los normales (hasta MAXIMO_PRESELECCION), fuera clave, técnicos y calculados. */
export function proponerCampos(tabla: TablaEsquema, esquema: EsquemaLock | null, uso: UsoAsistente = "edicion"): CampoPropuesto[] {
  const clave = campoClaveTabla(tabla);
  let marcados = 0;
  return tabla.campos.map((c) => {
    let controles = controlesPara(c, esquema);
    if (uso === "consulta" && controles.length) controles = controles.includes("imagen") ? ["imagen"] : ["dato"];
    const control = controles[0] ?? "dato";
    let motivo: string | null = null;
    if (!controles.length) motivo = "Binario: no se puede enseñar";
    else if (c.id === clave) motivo = "Clave: la pone Velneo";
    else if (SISTEMA.test(c.id)) motivo = "Técnico (alta, modificación, empresa…)";
    else if (c.calculado) motivo = "Calculado (solo lectura)";
    else if (c.rellenaVelneo) motivo = `Lo escribe Velneo: ${c.rellenaVelneo}`;
    else if (c.tipo === "objeto" && control !== "imagen") motivo = "Objeto: texto largo o binario (lo dirá el inspector)";
    else if (marcados >= MAXIMO_PRESELECCION) motivo = `Se marcan de entrada los ${MAXIMO_PRESELECCION} primeros`;
    const incluido = motivo === null;
    if (incluido) marcados++;
    return { campo: c.id, nombre: c.nombre, tipo: c.tipo, control, controles, ancho: anchoPara(c, control), incluido, motivo, elegible: controles.length > 0, clave: c.id === clave };
  });
}

// ---------------------------------------------------------------- reparto

const TITULOS_PREFIJO: Record<string, string> = {
  DIR: "Dirección",
  FAC: "Facturación",
  ENV: "Envío",
  CTA: "Cuenta",
  BAN: "Banco",
  TEL: "Teléfonos",
  CON: "Contacto",
  FEC: "Fechas",
  IMP: "Importes",
  PVP: "Precios",
  PRE: "Precios",
  OBS: "Observaciones",
  NOT: "Notas",
  WEB: "Web",
  TPV: "TPV",
  STK: "Stock",
  EXS: "Existencias",
  INV: "Inventario",
  NUM: "Numeración",
  REG: "Régimen",
  PDT: "Pendientes",
  IVA: "IVA",
  COM: "Compras",
  VTA: "Ventas",
};

type Categoria = "general" | "importes" | "fechas" | "relaciones" | "notas";
const TITULOS_CATEGORIA: Record<Categoria, string> = { general: "Datos generales", importes: "Importes y cantidades", fechas: "Fechas", relaciones: "Relaciones", notas: "Notas e imágenes" };

function categoria(c: CampoPlan, tipo: TipoSemantico | undefined): Categoria {
  if (c.control === "buscadorMaestro" || c.control === "combo" || c.control === "opciones") return "relaciones";
  if (c.control === "imagen" || tipo === "textoLargo" || tipo === "textoEnriquecido" || tipo === "objeto") return "notas";
  if (tipo === "fecha" || tipo === "hora" || tipo === "fechaHora") return "fechas";
  if (tipo === "numero") return "importes";
  return "general";
}

/** Identificador corto y legible de un título: "Datos generales" → "datosGenerales". */
export function idDeTexto(t: string): string {
  const partes = t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const id = partes.map((p, i) => (i ? p[0]!.toUpperCase() + p.slice(1).toLowerCase() : p.toLowerCase())).join("");
  return /^[a-z]/.test(id) ? id : `b${id}`;
}

/**
 * Propuesta de reparto (punto de partida; en el editor se arrastra):
 *   · por tipo: Datos generales · Importes y cantidades · Fechas · Relaciones · Notas e imágenes;
 *   · por prefijo: los campos que comparten prefijo (DIR_*, FAC_*) van juntos si son al menos dos;
 *   · ninguno: todo en un bloque.
 * Un bloque con un solo campo se junta con «Datos generales» (no hay pasos de un campo).
 */
export function proponerReparto(campos: readonly CampoPlan[], tabla: TablaEsquema, criterio: CriterioReparto, forma: FormaAsistente): BloquePlan[] {
  const columnas = 2 as const;
  if (forma === "ficha" || criterio === "ninguno" || campos.length === 0) return [{ id: "datos", titulo: forma === "pasos" ? "Datos" : "Datos generales", campos: campos.map((c) => c.campo), columnas }];
  const tipo = new Map(tabla.campos.map((c) => [c.id, c.tipo]));
  const grupos = new Map<string, { titulo: string; campos: string[] }>();
  const poner = (k: string, titulo: string, campo: string) => {
    if (!grupos.has(k)) grupos.set(k, { titulo, campos: [] });
    grupos.get(k)!.campos.push(campo);
  };
  if (criterio === "tipo") {
    for (const k of Object.keys(TITULOS_CATEGORIA)) grupos.set(k, { titulo: TITULOS_CATEGORIA[k as Categoria], campos: [] });
    for (const c of campos) poner(categoria(c, tipo.get(c.campo)), "", c.campo);
  } else {
    const prefijo = (id: string) => id.split("_")[0]!;
    const cuenta = new Map<string, number>();
    for (const c of campos) cuenta.set(prefijo(c.campo), (cuenta.get(prefijo(c.campo)) ?? 0) + 1);
    grupos.set("general", { titulo: TITULOS_CATEGORIA.general, campos: [] });
    for (const c of campos) {
      const p = prefijo(c.campo);
      if ((cuenta.get(p) ?? 0) >= 2 && p.length >= 2) poner(`p_${p}`, TITULOS_PREFIJO[p] ?? p, c.campo);
      else poner("general", "", c.campo);
    }
  }
  // Bloques de un campo → al general (que va primero).
  const general = grupos.get("general")!;
  for (const [k, g] of grupos) if (k !== "general" && g.campos.length === 1) {
    general.campos.push(...g.campos);
    g.campos = [];
  }
  const usados = new Set<string>();
  return [...grupos.values()]
    .filter((g) => g.campos.length)
    .map((g) => {
      const id = idLibre(idDeTexto(g.titulo), usados);
      usados.add(id);
      return { id, titulo: g.titulo, campos: g.campos, columnas };
    });
}

// ---------------------------------------------------------------- generación

/** Columnas de la rejilla que ocupa un campo según su ancho y las columnas del bloque. */
export function columnasQueOcupa(ancho: AnchoAsistente, columnas: number): number {
  const n = Math.max(1, Math.min(4, columnas));
  const f = { corto: 0.25, medio: 0.5, largo: 0.75, fila: 1 }[ancho];
  return Math.max(1, Math.min(n, Math.ceil(n * f)));
}

export interface ResultadoAsistente {
  /** Lo que va dentro de la ficha (o del formulario reutilizable). */
  nodos: Nodo[];
  avisos: string[];
}

/**
 * Genera el contenido: un layout por bloque (rejilla de N columnas con el ancho de cada campo) dentro del
 * contenedor de la forma elegida. `ocupados`: ids que ya existen (no se repiten).
 */
export function generarContenido(plan: PlanAsistente, tabla: TablaEsquema, esquema: EsquemaLock | null, ocupados: Iterable<string> = []): ResultadoAsistente {
  const usados = new Set(ocupados);
  const avisos: string[] = [];
  const nuevoId = (base: string) => {
    const id = idLibre(base, usados);
    usados.add(id);
    return id;
  };
  const porCampo = new Map(plan.campos.map((c) => [c.campo, c]));
  const defs = new Map(tabla.campos.map((c) => [c.id, c]));
  const clave = campoClaveTabla(tabla);

  const nodoCampo = (cp: CampoPlan, columnas: number): Nodo | null => {
    const def = defs.get(cp.campo);
    if (!def) {
      avisos.push(`El campo ${cp.campo} no existe en ${tabla.id}`);
      return null;
    }
    const comunes: Partial<Nodo> = {};
    const span = columnasQueOcupa(cp.ancho, columnas);
    if (columnas > 1 && span > 1) comunes.tamano = { columnas: span };
    if (cp.obligatorio && cp.control !== "dato" && cp.control !== "imagen") comunes.obligatorioSi = "true";
    const textos = { ...(cp.etiqueta?.trim() ? { etiqueta: cp.etiqueta.trim() } : {}), ...(cp.ayuda?.trim() ? { ayuda: cp.ayuda.trim() } : {}) };
    const id = nuevoId(`campo_${cp.campo.toLowerCase()}`);
    const d = destinoEnlace(def, esquema);
    switch (cp.control) {
      case "dato":
        return { id, tipo: "etiquetaValor", props: { valor: `#${cp.campo}`, ...(cp.etiqueta?.trim() ? { etiqueta: cp.etiqueta.trim() } : {}) }, ...comunes } as Nodo;
      case "imagen":
        return { id, tipo: "imagen", props: { origen: "campo", campo: cp.campo, ...(cp.etiqueta?.trim() ? { alternativo: cp.etiqueta.trim() } : {}) }, ...comunes } as Nodo;
      case "interruptor":
        return { id, tipo: "interruptor", props: { campo: cp.campo, ...textos }, ...comunes } as Nodo;
      case "opciones":
      case "combo": {
        if (!d) {
          avisos.push(`${cp.campo}: sin tabla destino conocida, va como campo (pon las opciones a mano)`);
          return { id, tipo: "campo", props: { campo: cp.campo, ...textos }, ...comunes } as Nodo;
        }
        const origen = d.tipo === "estatica" ? { origen: "estatica", estatica: d.id } : { origen: "maestro", tabla: d.id };
        return { id, tipo: cp.control, props: { campo: cp.campo, ...textos, ...origen, ...(cp.control === "opciones" ? { disposicion: "horizontal" } : {}) }, ...comunes } as Nodo;
      }
      case "buscadorMaestro":
        if (d?.tipo !== "maestro") {
          avisos.push(`${cp.campo}: sin tabla maestra conocida, va como campo`);
          return { id, tipo: "campo", props: { campo: cp.campo, ...textos }, ...comunes } as Nodo;
        }
        return { id, tipo: "buscadorMaestro", props: { campo: cp.campo, ...textos, tabla: d.id }, ...comunes } as Nodo;
      default: {
        // La clave: se ve (solo lectura) cuando el registro existe; en un alta la pone Velneo.
        const extra = cp.campo === clave ? { visibleSi: `!isEmpty(#${clave})`, soloLecturaSi: "true" } : {};
        return { id, tipo: "campo", props: { campo: cp.campo, ...textos }, ...comunes, ...extra } as Nodo;
      }
    }
  };

  const enBloque = new Set<string>();
  const layout = (b: BloquePlan): Nodo => {
    const hijos = b.campos
      .map((c) => {
        const cp = porCampo.get(c);
        if (!cp) return null;
        enBloque.add(c);
        return nodoCampo(cp, b.columnas);
      })
      .filter((x): x is Nodo => x !== null);
    const props: Record<string, unknown> = b.columnas > 1 ? { tipo: "rejilla", columnas: b.columnas } : { tipo: "vertical" };
    if (b.etiquetas === "izquierda") props.etiquetas = "izquierda";
    return { id: nuevoId(`layout_${b.id}`), tipo: "layout", props, hijos };
  };

  const bloques = plan.forma === "ficha" ? [{ ...(plan.bloques[0] ?? { id: "datos", titulo: "Datos", columnas: 2 }), campos: plan.bloques.flatMap((b) => b.campos) } as BloquePlan] : plan.bloques.filter((b) => b.campos.length);
  let nodos: Nodo[];
  switch (plan.forma) {
    case "ficha":
      nodos = [layout(bloques[0]!)];
      break;
    case "grupos":
      nodos = bloques.map((b) => ({ id: nuevoId(`grupo_${b.id}`), tipo: "grupo", props: { titulo: b.titulo }, hijos: [layout(b)] }) as Nodo);
      break;
    case "pestanas":
      nodos = [{ id: nuevoId("pestanas"), tipo: "pestanas", props: {}, hijos: bloques.map((b) => ({ id: nuevoId(`pestana_${b.id}`), tipo: "pestana", props: { titulo: b.titulo }, hijos: [layout(b)] }) as Nodo) } as Nodo];
      break;
    case "acordeon":
      nodos = [{ id: nuevoId("acordeon"), tipo: "acordeon", props: {}, hijos: bloques.map((b, i) => ({ id: nuevoId(`seccion_${b.id}`), tipo: "seccionAcordeon", props: { titulo: b.titulo, ...(i === 0 ? { abierta: true } : {}) }, hijos: [layout(b)] }) as Nodo) } as Nodo];
      break;
    case "pasos": {
      const pasos = bloques.map((b) => ({ id: nuevoId(`paso_${b.id}`), tipo: "paso", props: { titulo: b.titulo }, hijos: [layout(b)] }) as Nodo);
      if (plan.resumen) pasos.push({ id: nuevoId("paso_resumen"), tipo: "paso", props: { titulo: "Resumen y confirmar", resumen: true } } as Nodo);
      const pp = plan.pasos;
      const props: Record<string, unknown> = {};
      if (pp.indicador !== "numeros") props.indicador = pp.indicador;
      if (!pp.validarAlAvanzar) props.validarAlAvanzar = false;
      if (!pp.permitirSaltar) props.permitirSaltar = false;
      if (pp.textoFinalizar.trim() && pp.textoFinalizar.trim() !== "Finalizar") props.textoFinalizar = pp.textoFinalizar.trim();
      nodos = [{ id: nuevoId("pasos"), tipo: "pasos", props, hijos: pasos } as Nodo];
      break;
    }
  }
  // Líneas (plurales) al final, como en una ficha de pedido de vClient.
  const propuestas = new Map(lineasPropuestas(tabla, esquema).map((l) => [l.id, l]));
  for (const id of plan.lineas ?? []) {
    const l = propuestas.get(id);
    if (!l) avisos.push(`Líneas ${id}: el inspector no da su tabla o su enlace; no se han puesto`);
    else nodos.push(nodoLineas(l, tabla, nuevoId(`lineas_${id.toLowerCase()}`), plan.uso));
  }
  const sinSitio = plan.campos.filter((c) => !enBloque.has(c.campo));
  if (sinSitio.length) avisos.push(`Sin grupo ni paso (no se han puesto): ${sinSitio.map((c) => c.campo).join(", ")}`);
  if (plan.forma === "pasos" && bloques.length < 2) avisos.push("Unos pasos con un solo paso: mejor una ficha");
  return { nodos, avisos };
}

/** Plan inicial a partir de la tabla (lo que enseña el asistente al abrirse). */
export function planInicial(tabla: TablaEsquema, esquema: EsquemaLock | null, forma: FormaAsistente = "ficha", criterio: CriterioReparto = "tipo", uso: UsoAsistente = "edicion"): PlanAsistente {
  const campos = proponerCampos(tabla, esquema, uso)
    .filter((c) => c.incluido)
    .map(({ campo, control, ancho }) => ({ campo, control, ancho }));
  return {
    tabla: tabla.id,
    uso,
    campos,
    forma,
    bloques: proponerReparto(campos, tabla, criterio, forma),
    resumen: true,
    pasos: { indicador: "numeros", validarAlAvanzar: true, permitirSaltar: true, textoFinalizar: "Finalizar" },
  };
}

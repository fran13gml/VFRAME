/**
 * Puntos de partida de «Nueva página» y del plan de la app (lógica pura; se prueba en editor/test/plantillas.test.ts
 * y en test/plan.test.ts).
 * Lo que generan es definición normal: después se cambia todo en el editor (todo es definición; nada es especial).
 *
 *   · En blanco: una sección con el título.
 *   · Lista de una tabla: fuente lista + rejilla con las columnas principales.
 *   · Ficha de una tabla: fuente registro (clave en la ruta, vacía = alta) + formulario con sus campos.
 *   · Lista + ficha: las dos páginas enlazadas (nuevo, editar, volver, guardar, eliminar).
 */
import type { CampoEsquema, TablaEsquema } from "@velneo-builder/conector";
import { encajarRuta } from "./rutas.js";
import { idLibre } from "./operaciones.js";
import type { Nodo, Pagina } from "./esquemas.js";

export type TipoPlantilla = "blanco" | "lista" | "ficha" | "listaFicha";

export interface DatosNuevaPagina {
  tipo: TipoPlantilla;
  titulo: string;
  /** Identificador elegido (por defecto, sacado del título). */
  id: string;
  ruta: string;
  carpeta?: string;
  roles?: string[];
  tabla?: TablaEsquema;
}

/** "Clientes activos" → "clientes_activos" (identificador) y "/clientes-activos" (ruta). */
export function idDeTitulo(titulo: string): string {
  const base = titulo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[^a-z]+/, "")
    .replace(/_+$/g, "");
  return base || "pagina";
}

export function rutaDeId(id: string): string {
  return `/${id.replace(/_/g, "-")}`;
}

/** Identificador y ruta libres para una página nueva. */
export function propuestaPagina(titulo: string, idsExistentes: readonly string[], tipo: TipoPlantilla): { id: string; ruta: string } {
  const id = idLibre(idDeTitulo(titulo), [...idsExistentes]);
  return { id, ruta: tipo === "ficha" ? `${rutaDeId(id)}/:clave?` : rutaDeId(id) };
}

/** Campos técnicos de vERP que no se ponen de entrada: alta/modificación, empresa (la da la sesión) y fechas de cambio. */
const ESPECIALES = /^(ALT|MOD)_|^EMP(_|$)|_TIM$/;
const esVisible = (c: CampoEsquema) => c.tipo !== "objeto";

/** Campo clave de la tabla: ID si tiene índice ID. */
export function campoClave(t: TablaEsquema): string {
  return t.tieneIndiceId || t.campos.some((c) => c.id === "ID") ? "ID" : (t.campos[0]?.id ?? "ID");
}

/** Columnas principales: la clave, NAME y los siguientes campos que se pueden ver (hasta 6). */
export function columnasPrincipales(t: TablaEsquema): string[] {
  const clave = campoClave(t);
  const l = [clave];
  if (t.campos.some((c) => c.id === "NAME") && clave !== "NAME") l.push("NAME");
  for (const c of t.campos) {
    if (l.length >= 6) break;
    if (!l.includes(c.id) && esVisible(c) && !c.calculado && !ESPECIALES.test(c.id)) l.push(c.id);
  }
  return l;
}

/** Campos de la ficha: los editables, sin objetos ni campos técnicos (hasta 12). Con «Añadir los que faltan» se completan. */
export function camposFicha(t: TablaEsquema): string[] {
  const clave = campoClave(t);
  const l = [clave];
  for (const c of t.campos) {
    if (l.length >= 12) break;
    if (!l.includes(c.id) && esVisible(c) && !c.calculado && !ESPECIALES.test(c.id)) l.push(c.id);
  }
  return l;
}

/** Quién crea y quién modifica, si la tabla tiene los campos de vERP (ALT_USR, MOD_USR). */
function valoresUsuario(t: TablaEsquema) {
  const tiene = (id: string) => t.campos.some((c) => c.id === id && !c.calculado && !c.rellenaVelneo);
  const alta: Record<string, string> = {};
  const mod: Record<string, string> = {};
  if (tiene("ALT_USR")) alta.ALT_USR = "usuario.id";
  if (tiene("MOD_USR")) {
    alta.MOD_USR = "usuario.id";
    mod.MOD_USR = "usuario.id";
  }
  return {
    ...(Object.keys(alta).length ? { valoresAlta: alta } : {}),
    ...(Object.keys(mod).length ? { valoresModificacion: mod } : {}),
  };
}

type Eventos = Pick<Pagina, "manejadores" | "conexiones">;
const sinEventos = (): Eventos => ({ manejadores: {}, conexiones: [] });

function base(d: { id: string; ruta: string; titulo: string; carpeta?: string | undefined; roles?: string[] | undefined }, fuentes: Pagina["fuentes"], hijos: Nodo[], ev: Eventos = sinEventos()): Pagina {
  return {
    ...ev,
    variables: {},
    id: d.id,
    ruta: d.ruta,
    titulo: d.titulo,
    ...(d.carpeta ? { carpeta: d.carpeta } : {}),
    ...(d.roles?.length ? { roles: d.roles } : {}),
    fuentes,
    raiz: { id: "principal", tipo: "seccion", props: { titulo: d.titulo }, ...(hijos.length ? { hijos } : {}) },
  } as Pagina;
}

function paginaLista(d: DatosNuevaPagina, t: TablaEsquema, ficha: { id: string } | null): Pagina {
  const clave = campoClave(t);
  const hijos: Nodo[] = [];
  const ev = sinEventos();
  if (ficha) {
    hijos.push({ id: "nuevo", tipo: "boton", props: { texto: "+ Nuevo" } } as Nodo);
    ev.manejadores.NUEVO_AL_PULSAR = { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "navegar", pagina: ficha.id }] };
    ev.manejadores.EDITAR = { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "navegar", pagina: ficha.id, parametros: { clave: `#${clave}` } }] };
    ev.conexiones.push({ control: "nuevo", senal: "alPulsar", manejador: "NUEVO_AL_PULSAR" }, { control: "rejilla", subcontrol: "editar", senal: "alPulsar", manejador: "EDITAR" });
  }
  hijos.push({
    id: "rejilla",
    tipo: "rejilla",
    props: {
      fuente: "lista",
      columnas: columnasPrincipales(t),
      ...(ficha ? { accionesFila: [{ id: "editar", texto: "Editar" }] } : {}),
    },
  } as Nodo);
  const orden = t.campos.some((c) => c.id === "NAME") ? { orden: ["NAME"] } : {};
  return base(d, { lista: { tipo: "lista", tabla: t.id, ...orden, pagina: 20 } } as unknown as Pagina["fuentes"], hijos, ev);
}

function paginaFicha(d: DatosNuevaPagina & { id: string; ruta: string; titulo: string }, t: TablaEsquema, lista: { id: string } | null): Pagina {
  const clave = campoClave(t);
  const hijos: Nodo[] = [];
  const ev = sinEventos();
  if (lista) {
    hijos.push({ id: "volver", tipo: "boton", props: { texto: "‹ Volver a la lista", variante: "secundario" } } as Nodo);
    ev.manejadores.VOLVER_AL_PULSAR = { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "navegar", pagina: lista.id }] };
    ev.conexiones.push({ control: "volver", senal: "alPulsar", manejador: "VOLVER_AL_PULSAR" });
  }
  // Tras guardar: aviso y, en un alta, quedarse en la ficha del registro nuevo (con su clave en la dirección).
  ev.manejadores.FICHA_AL_GUARDAR = {
    lenguaje: "velneo",
    variables: {},
    instrucciones: [
      { cmd: "notificar", texto: "'Guardado'", tipo: "exito" },
      { cmd: "navegar", pagina: d.id, parametros: { clave: `#${clave}` }, reemplazar: true },
    ],
  };
  ev.manejadores.FICHA_AL_ELIMINAR = {
    lenguaje: "velneo",
    variables: {},
    instrucciones: [{ cmd: "notificar", texto: "'Eliminado'", tipo: "exito" }, ...(lista ? [{ cmd: "navegar", pagina: lista.id, reemplazar: true }] : [])],
  };
  ev.conexiones.push({ control: "ficha", senal: "alGuardar", manejador: "FICHA_AL_GUARDAR" }, { control: "ficha", senal: "alEliminar", manejador: "FICHA_AL_ELIMINAR" });
  const campos: Nodo[] = camposFicha(t).map((c) =>
    c === clave
      ? ({ id: `campo_${c.toLowerCase()}`, tipo: "campo", visibleSi: `!isEmpty(#${c})`, soloLecturaSi: "true", props: { campo: c } } as Nodo)
      : ({ id: `campo_${c.toLowerCase()}`, tipo: "campo", props: { campo: c } } as Nodo),
  );
  hijos.push({
    id: "ficha",
    tipo: "formulario",
    props: {
      fuente: "registro",
      permitirEliminar: true,
      confirmarEliminar: "¿Eliminar este registro? No se puede deshacer.",
      ...valoresUsuario(t),
    },
    hijos: campos,
  } as Nodo);
  return base(d, { registro: { tipo: "registro", tabla: t.id, clave: "param.clave", campoClave: clave } } as unknown as Pagina["fuentes"], hijos, ev);
}

/**
 * Páginas que crea la plantilla. «Lista + ficha» crea dos: la lista con el id elegido y la ficha
 * `ficha_<id>` en `/ficha-<id>/:clave?` (no `/<id>/:clave?`, que encajaría también con la lista).
 */
export function paginasDePlantilla(d: DatosNuevaPagina, idsExistentes: readonly string[]): Pagina[] {
  if (d.tipo === "blanco" || !d.tabla) return [base(d, {}, [])];
  const t = d.tabla;
  if (d.tipo === "lista") return [paginaLista(d, t, null)];
  if (d.tipo === "ficha") return [paginaFicha(d, t, null)];
  const fichaId = idLibre(`ficha_${d.id}`, [...idsExistentes, d.id]);
  const ficha = { ...d, id: fichaId, ruta: `${rutaDeId(fichaId)}/:clave?`, titulo: `Ficha de ${d.titulo}` };
  return [paginaLista(d, t, ficha), paginaFicha(ficha, t, d)];
}

/** Caminos de ejemplo de una ruta: "/cliente/:clave?" → ["/cliente/x", "/cliente"]. */
function ejemplos(ruta: string): string[] {
  const conTodo = ruta.replace(/:[^/?]+\??/g, "x");
  const sinOpcional = ruta.replace(/\/:[^/?]+\?$/, "");
  return [...new Set([conTodo, sinOpcional || "/"])];
}

/** ¿Dos rutas pueden recibir la misma dirección? (p. ej. "/clientes" y "/clientes/:clave?") */
export function rutasChocan(a: string, b: string): boolean {
  return ejemplos(a).some((c) => encajarRuta(b, c) !== null) || ejemplos(b).some((c) => encajarRuta(a, c) !== null);
}

/**
 * Puntos de partida de «Nueva página» y del plan de la app (lógica pura; se prueba en editor/test/plantillas.test.ts
 * y en test/plan.test.ts).
 * Lo que generan es definición normal: después se cambia todo en el editor (todo es definición; nada es especial).
 *
 *   · En blanco: una sección con el título.
 *   · Lista de una tabla: fuente lista + rejilla con las columnas principales.
 *   · Ficha de una tabla: fuente registro (clave en la ruta, vacía = alta) + formulario con sus campos. Como en
 *     vDevelop: los punteros a maestro son buscadores de maestro, los enlaces a tabla estática combos, y los
 *     plurales de la tabla (líneas del pedido…) van debajo como líneas, cuando el registro ya existe.
 *   · Lista + ficha: las dos páginas enlazadas (nuevo, editar, volver, guardar, eliminar).
 */
import type { CampoEsquema, EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { nodoParaCampo } from "./asistente.js";
import { listaDeTabla } from "./listas-negocio.js";
import type { Contexto, Lista, ReglaLogica } from "./esquemas.js";
import { camposFijados, camposPorPerfil, perfilCampos } from "./contextos.js";
import { encajarRuta } from "./rutas.js";
import { idLibre } from "./operaciones.js";
import type { Nodo, Pagina, SeccionFicha } from "./esquemas.js";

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
  /** Para saber qué es cada puntero (maestro o estática) y las tablas de los plurales. */
  esquema?: EsquemaLock | null;
  /** Contexto de datos (CONTEXTOS-DATOS.md): la página lo declara y sus campos salen de su perfil. */
  contexto?: { id: string; def: Contexto };
  /** Reglas de lógica de negocio de la app: las de esta tabla se aplican a lo que se genera. */
  logica?: readonly ReglaLogica[];
}

/** Reglas activas con efecto que tocan esta tabla (y este contexto, o ninguno). */
export function reglasDe(d: Pick<DatosNuevaPagina, "logica" | "contexto">, t: TablaEsquema): ReglaLogica[] {
  return (d.logica ?? []).filter((r) => r.activa !== false && r.efecto && (!r.ambito.tabla || r.ambito.tabla === t.id) && (!r.ambito.contexto || r.ambito.contexto === d.contexto?.id) && (r.ambito.tabla || r.ambito.contexto));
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

function base(d: { id: string; ruta: string; titulo: string; carpeta?: string | undefined; roles?: string[] | undefined; contexto?: { id: string } | undefined }, fuentes: Pagina["fuentes"], hijos: Nodo[], ev: Eventos = sinEventos()): Pagina {
  return {
    ...ev,
    variables: {},
    id: d.id,
    ruta: d.ruta,
    titulo: d.titulo,
    ...(d.carpeta ? { carpeta: d.carpeta } : {}),
    ...(d.roles?.length ? { roles: d.roles } : {}),
    ...(d.contexto ? { contextos: [d.contexto.id] } : {}),
    fuentes,
    raiz: { id: "principal", tipo: "seccion", props: { titulo: d.titulo }, ...(hijos.length ? { hijos } : {}) },
  } as Pagina;
}

function paginaLista(d: DatosNuevaPagina, t: TablaEsquema, ficha: { id: string } | null, lista: string): Pagina {
  const hijos: Nodo[] = [];
  const ev = sinEventos();
  // «+ Nuevo» va en la barra de la lista, junto a la búsqueda (UX-EDITOR-Y-APP.md §2.2), y en la lista vacía.
  if (ficha) {
    ev.manejadores.NUEVO_AL_PULSAR = { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "navegar", pagina: ficha.id }] };
    ev.conexiones.push({ control: "rejilla", senal: "alNuevo", manejador: "NUEVO_AL_PULSAR" });
  }
  // La lista es un objeto reutilizable (LISTAS-OBJETO.md): columnas, carga inicial y «Abrir» van en ella.
  hijos.push({ id: "rejilla", tipo: "lista", props: { lista, entradas: {}, ...(ficha ? { textoNuevo: "+ Nuevo" } : {}) } } as Nodo);
  return base(d, {} as Pagina["fuentes"], hijos, ev);
}

/** Campos que van en el cuerpo de una ficha ERP; el resto, plegados en «Más datos». */
export const MAX_IMPORTA = 8;

/** El campo que da nombre al registro (título de la ficha ERP): NAME o el primer texto «nombre/descripción». */
export function campoTituloDe(t: TablaEsquema, campos: readonly string[]): string | undefined {
  const def = (id: string) => t.campos.find((c) => c.id === id);
  const textos = campos.filter((c) => def(c)?.tipo === "texto");
  return textos.find((c) => c === "NAME") ?? textos.find((c) => /NOM|NAME|DESC|TITULO/i.test(c)) ?? textos[0];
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
  const esquema = d.esquema ?? null;
  const reglas = reglasDe(d, t);
  // Con contexto o reglas de campos: el perfil manda (los que importan primero; sin los que sobran ni los fijados).
  const conPerfil = !!d.contexto || reglas.some((r) => r.efecto!.tipo === "camposSobran" || r.efecto!.tipo === "camposImportan");
  const perfil = d.contexto
    ? (() => {
        const p = perfilCampos(t, [], camposFijados(d.contexto.def), undefined, reglas);
        const importan = [...new Set([...d.contexto.def.campos.importan, ...p.importan.filter((c) => !d.contexto!.def.campos.sobran.includes(c))])];
        return { importan, sobran: [...new Set([...d.contexto.def.campos.sobran, ...camposFijados(d.contexto.def), ...p.sobran.filter((c) => !importan.includes(c))])] };
      })()
    : perfilCampos(t, [], [], undefined, reglas);
  const elegidos = conPerfil ? camposPorPerfil(t, perfil) : camposFicha(t);
  const obligatorios = new Set(reglas.flatMap((r) => (r.efecto!.tipo === "campoObligatorio" ? [r.efecto!.campo] : [])));
  // Ficha ERP (UX-EDITOR-Y-APP.md §2.1): identificación arriba (clave, el campo del título y una referencia),
  // lo que importa en el cuerpo (los 8 primeros del perfil) y el resto plegado en «Más datos».
  const ordenados = elegidos.includes(clave) ? elegidos : [clave, ...elegidos];
  const titulo = campoTituloDe(t, ordenados);
  const referencia = ordenados.find((c) => c !== clave && c !== titulo && /^(REF|COD_?BAR|EAN|NIF|CIF|DNI|MATRICULA)/i.test(c));
  const identificacion = new Set([clave, titulo, referencia].filter((c): c is string => !!c));
  const resto = ordenados.filter((c) => !identificacion.has(c));
  const seccionDe = (c: string): SeccionFicha => (identificacion.has(c) ? "identificacion" : resto.indexOf(c) < MAX_IMPORTA ? "importa" : "mas");
  const conSeccion = (n: Nodo, c: string): Nodo => (seccionDe(c) === "importa" ? n : { ...n, seccion: seccionDe(c) });
  const campos: Nodo[] = [...ordenados.filter((c) => identificacion.has(c)), ...resto].map((c) =>
    c === clave
      ? conSeccion({ id: `campo_${c.toLowerCase()}`, tipo: "campo", visibleSi: `!isEmpty(#${c})`, soloLecturaSi: "true", props: { campo: c } } as Nodo, c)
      : conSeccion({ id: `campo_${c.toLowerCase()}`, ...nodoParaCampo(esquema, t, c), ...(obligatorios.has(c) ? { obligatorioSi: "true" } : {}) } as Nodo, c),
  );
  // Componentes que pide la lógica de negocio («toda entrega lleva la firma»).
  for (const r of reglas) {
    if (r.efecto!.tipo !== "componente") continue;
    const tipo = r.efecto!.componente;
    if (tipo === "firma") {
      const img = t.campos.find((c) => (c.tipo === "imagen" || c.tipo === "objeto") && /FIR/.test(c.id));
      campos.push({ id: "firma", tipo: "firma", props: { etiqueta: "Firma", pedirNombre: true, ...(img ? { campoImagen: img.id } : {}) } } as Nodo);
    } else if (tipo === "actividad") campos.push({ id: "actividad", tipo: "actividad", props: {} } as Nodo);
  }
  campos.push(...lineasDe(t, esquema, clave));
  // Acción principal que pide la lógica de negocio (un proceso de Velneo sobre el registro), visible con registro.
  for (const r of reglas) {
    if (r.efecto!.tipo !== "accionPrincipal" || !r.efecto!.proceso) continue;
    const e = r.efecto!;
    // Dentro de la ficha (ahí #CLAVE es el registro abierto); el primero, para que se vea.
    campos.unshift({ id: "accion_principal", tipo: "boton", visibleSi: `!isEmpty(#${clave})`, props: { texto: e.texto, variante: "principal" } } as Nodo);
    ev.manejadores.ACCION_PRINCIPAL = {
      lenguaje: "velneo",
      variables: {},
      instrucciones: [
        {
          cmd: "ejecutarProceso",
          proceso: e.proceso!,
          argumentos: { [clave]: `#${clave}` },
          siOk: [{ cmd: "notificar", texto: `'${e.texto.replace(/'/g, "''")}: hecho'`, tipo: "exito" }],
          siError: [{ cmd: "notificar", texto: "error.mensaje", tipo: "error" }],
        },
      ],
    } as unknown as (typeof ev.manejadores)[string];
    ev.conexiones.push({ control: "accion_principal", senal: "alPulsar", manejador: "ACCION_PRINCIPAL" });
    break;
  }
  hijos.push({
    id: "ficha",
    tipo: "formulario",
    props: {
      fuente: "registro",
      disposicion: "erp",
      ...(titulo ? { campoTitulo: titulo } : {}),
      permitirEliminar: true,
      confirmarEliminar: "¿Eliminar este registro? No se puede deshacer.",
      ...valoresUsuario(t),
    },
    hijos: campos,
  } as Nodo);
  return base(d, { registro: { tipo: "registro", tabla: t.id, clave: "param.clave", campoClave: clave } } as unknown as Pagina["fuentes"], hijos, ev);
}

/** Peso para elegir los plurales que son «líneas» (pedido → líneas de pedido) antes que otros (lotes, históricos…). */
function pesoPlural(p: { nombre: string; tabla: string }): number {
  return (/l[ií]nea/i.test(p.nombre) ? 2 : 0) + (/(^|_)LIN(_|$)/.test(p.tabla) ? 1 : 0);
}

/**
 * Las líneas de la ficha (plural de Velneo): hasta 2 plurales de la tabla, primero los de «líneas». Cada una es una
 * subrejilla con sus columnas principales (los punteros con buscador), que se ve cuando el registro ya existe.
 */
export function lineasDe(t: TablaEsquema, esquema: EsquemaLock | null, clave = campoClave(t)): Nodo[] {
  if (!esquema) return [];
  const plurales = [...(t.plurales ?? [])].filter((p) => esquema.tablas.some((x) => x.id === p.tabla)).sort((a, b) => pesoPlural(b) - pesoPlural(a)).slice(0, 2);
  return plurales.flatMap((p) => {
    const tl = esquema.tablas.find((x) => x.id === p.tabla)!;
    // El campo de la línea que apunta a la cabecera: el puntero a esta tabla; si no, la primera parte del índice del plural.
    const enlace = tl.campos.find((c) => c.enlace?.tabla === t.id && c.enlace.tipo === "maestro")?.id ?? tl.indices.find((i) => i.id === p.indice)?.partes?.[0];
    if (!enlace) return [];
    const claveLinea = campoClave(tl);
    const columnas = columnasPrincipales(tl)
      .filter((c) => c !== enlace && c !== claveLinea)
      .concat(tl.campos.filter((c) => /^(CAN|IMP|PRE|PVP|TOT)/.test(c.id) && !c.calculado && c.tipo === "numero").map((c) => c.id))
      .filter((c, i, l) => l.indexOf(c) === i)
      .slice(0, 7)
      .map((c) => {
        const def = tl.campos.find((x) => x.id === c)!;
        const n = nodoParaCampo(esquema, tl, c);
        const escribible = !def.calculado && !def.rellenaVelneo && def.tipo !== "objeto";
        return {
          campo: c,
          ...(escribible ? { editable: true } : {}),
          ...(n.tipo === "buscadorMaestro" ? { buscarEn: { tabla: String(n.props.tabla) } } : {}),
          ...(def.tipo === "numero" && /^(IMP|TOT)/.test(c) ? { total: "suma" as const } : {}),
        };
      });
    return [
      {
        id: `lineas_${p.id.toLowerCase()}`,
        tipo: "subrejilla",
        visibleSi: `!isEmpty(#${clave})`,
        props: { titulo: p.nombre || tl.nombre, tabla: tl.id, campoEnlace: enlace, valorEnlace: `#${clave}`, columnas, orden: [claveLinea] },
      } as Nodo,
    ];
  });
}

/**
 * Lo que crea la plantilla: páginas y, en las de lista, su objeto Lista reutilizable (con columnas y carga inicial de
 * sentido común: listas-negocio.ts). «Lista + ficha» crea dos páginas: la lista con el id elegido y la ficha
 * `ficha_<id>` en `/ficha-<id>/:clave?` (no `/<id>/:clave?`, que encajaría también con la lista).
 * `listasExistentes`: ids de las listas que ya tiene la app (la nueva no los repite).
 */
export function plantilla(d: DatosNuevaPagina, idsExistentes: readonly string[], listasExistentes: readonly string[] = []): { paginas: Pagina[]; listas: Record<string, Lista> } {
  if (d.tipo === "blanco" || !d.tabla) return { paginas: [base(d, {}, [])], listas: {} };
  const t = d.tabla;
  if (d.tipo === "ficha") return { paginas: [paginaFicha(d, t, null)], listas: {} };
  const idLista = idLibre(d.id, [...listasExistentes]);
  const deContexto = { ...(d.contexto ? { contexto: d.contexto } : {}), ...(d.logica ? { logica: reglasDe(d, t) } : {}) };
  if (d.tipo === "lista") return { paginas: [paginaLista(d, t, null, idLista)], listas: { [idLista]: listaDeTabla(t, d.esquema ?? null, { nombre: d.titulo, ...deContexto }) } };
  const fichaId = idLibre(`ficha_${d.id}`, [...idsExistentes, d.id]);
  const ficha = { ...d, id: fichaId, ruta: `${rutaDeId(fichaId)}/:clave?`, titulo: `Ficha de ${d.titulo}` };
  return {
    paginas: [paginaLista(d, t, ficha, idLista), paginaFicha(ficha, t, d)],
    listas: { [idLista]: listaDeTabla(t, d.esquema ?? null, { nombre: d.titulo, abrir: fichaId, ...deContexto }) },
  };
}

/** Solo las páginas de la plantilla (las listas que creen, aparte: usa `plantilla`). */
export function paginasDePlantilla(d: DatosNuevaPagina, idsExistentes: readonly string[]): Pagina[] {
  return plantilla(d, idsExistentes).paginas;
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

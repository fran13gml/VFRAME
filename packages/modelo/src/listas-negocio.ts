/**
 * Listas con sentido común de negocio (LISTAS-OBJETO.md §4): qué columnas y qué carga inicial tiene una lista de una
 * tabla, sin IA, mirando lo que la tabla ES (un documento con fecha y maestro, o un maestro), no el orden del esquema.
 */
import type { CampoEsquema, EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import type { CargaLista, Contexto, Lista, ReglaLogica } from "./esquemas.js";

/** Campos técnicos que no van en una lista: alta/modificación, empresa (la da la sesión), marcas de tiempo. */
const TECNICOS = /^(ALT|MOD)_|^EMP(_|$)|_TIM$|^(DIV|EJE)$/;
const NOMBRE = /^(NAME|NOM|NOMBRE|DSC|DES|DESC|DESCRIPCION|TIT|TITULO)$/;
const CODIGO_TEXTO = /^(REF|COD|CODIGO|NIF|CIF|MAT|SKU|EAN)$/;
const FECHA = /^(FCH|FEC|FECHA|DAT)(_|$)/;
const IMPORTE = /^(TOT|IMP|BAS|PVP|PRE|CAN|SAL|CANT|IMPORTE|TOTAL)(_|$)/;

const visible = (c: CampoEsquema) => c.tipo !== "objeto" && c.tipo !== "imagen" && c.tipo !== "binario" && !TECNICOS.test(c.id);

/** Campo «nombre» de una tabla (NAME, DSC…), el primero de texto si no hay. */
export function nombreDeTabla(t: TablaEsquema): string | null {
  const texto = t.campos.filter((c) => c.tipo === "texto" && visible(c));
  return (texto.find((c) => NOMBRE.test(c.id)) ?? texto.find((c) => c.id !== "ID" && !CODIGO_TEXTO.test(c.id)))?.id ?? null;
}

function clave(t: TablaEsquema): string {
  return t.tieneIndiceId || t.campos.some((c) => c.id === "ID") ? "ID" : (t.campos[0]?.id ?? "ID");
}

export type TipoTablaNegocio = "documento" | "maestro";

/** Qué es la tabla para el negocio: un documento o movimiento (tiene fecha y un maestro o líneas) o un maestro. */
export function tipoNegocio(t: TablaEsquema): TipoTablaNegocio {
  if (t.tipoTabla === "historica") return "documento";
  // Fechas de la vida de un maestro (caducidad, nacimiento, baja, garantía…) no lo hacen documento.
  const fecha = t.campos.some((c) => (c.tipo === "fecha" || c.tipo === "fechaHora") && visible(c) && !/CADUC|VENC|NAC|BAJA|GARANT|REVIS|CAD_/.test(c.id));
  const maestro = t.campos.some((c) => c.enlace?.tipo === "maestro" && visible(c));
  return fecha && (maestro || !!t.plurales?.length) ? "documento" : "maestro";
}

export interface PiezasLista {
  nombre: string | null;
  maestro: { campo: string; columna: string } | null;
  fecha: string | null;
  estado: string | null;
  importe: string | null;
}

/** Las piezas de negocio de una tabla: su nombre, su maestro principal (por su nombre), su fecha, su estado y su importe. */
export function piezasDeTabla(t: TablaEsquema, esquema: EsquemaLock | null): PiezasLista {
  const nombre = nombreDeTabla(t);
  const punteros = t.campos.filter((c) => c.enlace?.tipo === "maestro" && visible(c) && c.enlace.tabla !== t.id);
  const p = punteros[0];
  let maestro: PiezasLista["maestro"] = null;
  if (p) {
    const destino = esquema?.tablas.find((x) => x.id === p.enlace!.tabla);
    const n = destino ? nombreDeTabla(destino) : null;
    maestro = { campo: p.id, columna: n ? `${p.id}.${n}` : p.id };
  }
  const fechas = t.campos.filter((c) => (c.tipo === "fecha" || c.tipo === "fechaHora") && visible(c));
  const fecha = (fechas.find((c) => FECHA.test(c.id)) ?? fechas[0])?.id ?? null;
  const estaticas = t.campos.filter((c) => c.enlace?.tipo === "estatica" && visible(c));
  const estado = (estaticas.find((c) => /^(EST|SIT|ESTADO)/.test(c.id)) ?? estaticas[0])?.id ?? null;
  const numeros = t.campos.filter((c) => (c.tipo === "numero" || c.tipo === "formula") && !c.enlace && !TECNICOS.test(c.id) && c.id !== "ID");
  const importe = (numeros.find((c) => /^(TOT|IMP)/.test(c.id)) ?? numeros.find((c) => IMPORTE.test(c.id)))?.id ?? null;
  return { nombre, maestro, fecha, estado, importe };
}

/** Columnas con sentido: código, nombre, maestro por su nombre, fecha, estado, importe; hasta 7. */
export function columnasDeNegocio(t: TablaEsquema, esquema: EsquemaLock | null): string[] {
  const k = clave(t);
  const pz = piezasDeTabla(t, esquema);
  const l: string[] = [];
  const poner = (c: string | null | undefined) => {
    if (c && !l.includes(c) && l.length < 7) l.push(c);
  };
  poner(k);
  poner(pz.nombre);
  poner(t.campos.find((c) => c.tipo === "texto" && CODIGO_TEXTO.test(c.id))?.id);
  poner(pz.maestro?.columna);
  poner(pz.fecha);
  poner(pz.estado);
  poner(pz.importe);
  // Si quedan pocas, las siguientes que se ven (sin técnicas ni objetos).
  for (const c of t.campos) {
    if (l.length >= 5) break;
    if (visible(c) && !c.enlace && !l.includes(c.id)) poner(c.id);
  }
  return l;
}

/** Una lista con sentido común para una tabla. `abrir`: la ficha que abre cada fila. */
export function listaDeTabla(t: TablaEsquema, esquema: EsquemaLock | null, o: { nombre?: string; abrir?: string; contexto?: { id: string; def: Contexto }; logica?: readonly ReglaLogica[] } = {}): Lista {
  const k = clave(t);
  const pz = piezasDeTabla(t, esquema);
  const tipo = tipoNegocio(t);
  const buscar = [pz.nombre, t.campos.find((c) => c.tipo === "texto" && CODIGO_TEXTO.test(c.id))?.id].filter((x): x is string => !!x);
  let filtros = [pz.fecha, pz.estado, pz.maestro?.campo].filter((x): x is string => !!x).slice(0, 4);
  let carga: CargaLista;
  const vistas: Lista["vistas"] = [];
  let columnas = columnasDeNegocio(t, esquema);
  const cx = o.contexto?.def;
  const regla = (o.logica ?? []).find((r) => r.efecto?.tipo === "cargaInicial");
  if (cx) {
    // Contexto (CONTEXTOS-DATOS §2.4): el servidor ya filtra el subconjunto; columnas y filtros salen de su perfil.
    const fijados = new Set([...cx.filtros.filter((f) => f.op === "eq").map((f) => f.campo), ...Object.keys(cx.alta)]);
    const sobran = new Set([...cx.campos.sobran, ...fijados]);
    const propios = cx.campos.importan.filter((c) => c !== k && c !== pz.nombre && !CODIGO_TEXTO.test(c) && !sobran.has(c) && t.campos.some((x) => x.id === c && visible(x)));
    const stock = t.campos.find((c) => /^(EXS|STK|STOCK|EXISTENCIAS)(_|$)/.test(c.id) && c.tipo === "numero");
    const base = columnas.filter((c) => c === k || c === pz.nombre || CODIGO_TEXTO.test(c));
    columnas = [...new Set([...base, ...propios.slice(0, 4), ...(stock ? [stock.id] : [])])].slice(0, 7);
    const filtrables = propios.filter((c) => {
      const x = t.campos.find((y) => y.id === c)!;
      return !!x.enlace || x.tipo === "booleano" || (x.tipo === "texto" && x.velneo.longitud > 0 && x.velneo.longitud <= 20);
    });
    filtros = [...new Set([...filtrables, ...filtros.filter((f) => !sobran.has(f))])].slice(0, 4);
    const caduca = propios.find((c) => /CADUC|CAD_|VENC/.test(c) && t.campos.some((x) => x.id === c && (x.tipo === "fecha" || x.tipo === "fechaHora")));
    if (caduca) vistas.push({ id: "por_caducar", nombre: "Por caducar", carga: { modo: "filtro", filtros: [{ campo: caduca, op: "lte", valor: "addDays(currentDate(), 30)" }], orden: [caduca], explicacion: "Caducan en los próximos 30 días" } });
  }
  if (regla?.efecto?.tipo === "cargaInicial") {
    carga = { modo: "filtro", filtros: regla.efecto.filtros, orden: regla.efecto.orden, explicacion: regla.efecto.explicacion ?? regla.texto };
  } else if (cx?.carga?.busqueda) {
    carga = { modo: "busqueda", busqueda: cx.carga.busqueda, variables: {}, buscarAlAbrir: true, explicacion: cx.nombre };
  } else if (cx && tipo !== "documento") {
    carga = { modo: "todo", orden: [pz.nombre ?? k], explicacion: cx.nombre };
  } else if (tipo === "documento" && pz.fecha) {
    carga = { modo: "filtro", filtros: [{ campo: pz.fecha, op: "gte", valor: "addDays(currentDate(), -30)" }], orden: [`-${pz.fecha}`, `-${k}`], explicacion: "Últimos 30 días" };
    vistas.push({ id: "todas", nombre: "Todas", carga: { modo: "buscarPrimero", orden: [`-${pz.fecha}`], explicacion: "Busca o filtra para ver el histórico" } });
  } else {
    // Maestros: los pequeños (catálogos de pocos campos), enteros; los grandes, al buscar.
    const pequena = t.campos.filter(visible).length <= 8 && !t.campos.some((c) => c.enlace?.tipo === "maestro");
    const orden = [pz.nombre ?? k];
    carga = pequena || (!buscar.length && !filtros.length) ? { modo: "todo", orden, explicacion: "Todos" } : { modo: "buscarPrimero", orden, explicacion: "Busca para ver resultados" };
  }
  // Totales al pie (UX §2.2): importes y cantidades suman; precios unitarios y stocks no (no tiene sentido sumarlos).
  const conTotal = columnas.map((c) => {
    const def = t.campos.find((x) => x.id === c);
    return def?.tipo === "numero" && /^(IMP|TOT|CAN|UDS|UNI|KIL|PES|HOR)/i.test(c) && !/^(PRE|PVP)/i.test(c) ? { campo: c, total: "suma" as const } : c;
  });
  return {
    nombre: o.nombre ?? t.nombre,
    tabla: t.id,
    campoClave: k,
    entradas: {},
    columnas: conTotal,
    carga,
    buscar,
    filtros,
    vistas,
    fila: { ...(o.abrir ? { abrir: o.abrir } : {}), exportar: true },
    pagina: 50,
    ...(o.contexto ? { contexto: o.contexto.id } : {}),
    origen: { tipo: "plantilla" },
  };
}

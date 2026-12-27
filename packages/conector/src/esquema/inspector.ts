/**
 * Inspector de esquema (INSPECTOR-ESQUEMA-CONTRATO.md, PLAN-VERSION-INTERNA.md §2).
 *
 * Lee el proceso FWK_INSPECTOR de la solución Velneo (trozo a trozo) y enriquece el esquema de la API con lo
 * que ella no da: tabla destino de los enlaces, plurales, subtipo de los campos objeto, partes de índices,
 * nombre en singular y tipo de tabla.
 *
 * Sondeo 8 (2026-12-20, vERP completo): 283 tablas, 5.756 campos, 1.585 enlaces, 1.406 plurales, 2.417 índices
 * con partes; 3,3 MB; ~20 s por llamada (recorre la solución entera en cada una).
 * Es opcional: si el proceso no existe (404), la importación sigue como siempre.
 */
import { VelneoError } from "../errores.js";
import type { ClienteVelneo } from "../index.js";
import type { AvisoEsquema, TablaEsquema, TipoSemantico, TipoTabla } from "./tipos.js";

export const PROCESO_INSPECTOR = "FWK_INSPECTOR";
/** Una llamada tarda ~20 s con vERP; se deja margen. */
const TIMEOUT_INSPECTOR_MS = 180_000;
/**
 * Cada trozo recorre la solución entera (~20 s con vERP): con muchos trozos la importación duraría media hora.
 * La versión actual del proceso usa trozos de 2 MB (vERP cabe en 2); la primera, de 30 KB, daba 109.
 */
const MAX_PARTES = 20;

// ---------------------------------------------------------------- formato del contrato 1.x

export interface CampoInspector {
  id: string;
  nombre: string;
  tipo: string;
  velneo: { tipo: number; subtipoObjeto: number | null; enlace: number; buffer?: number | null };
  calculado: boolean;
  privado: boolean;
  enlace: { tipo: string; tabla: string | null } | null;
}

export interface TablaInspector {
  idRef: string;
  id: string;
  proyecto: string;
  nombre: string;
  nombreSingular: string;
  tipo: string;
  privada: boolean;
  clave: string[];
  campos: CampoInspector[];
  indices: { id: string; nombre: string; tipo: string; partes: { campo: string | null }[] | null }[];
  plurales: { id: string; nombre: string; tabla: string; indice: string }[];
}

export interface EsquemaInspector {
  contrato: string;
  generado: string;
  huella: string;
  tablas: TablaInspector[];
  avisos: AvisoEsquema[];
}

// ---------------------------------------------------------------- lectura

export interface OpcionesInspector {
  proceso?: string;
  alProgreso?: (mensaje: string) => void;
  timeoutMs?: number;
}

/** null si el proceso no está instalado o no está permitido en el perfil (404). */
export async function leerInspector(cliente: ClienteVelneo, op: OpcionesInspector = {}): Promise<EsquemaInspector | null> {
  const proceso = op.proceso ?? PROCESO_INSPECTOR;
  const progreso = op.alProgreso ?? (() => {});
  const llamar = async (parte: number) => {
    const r = await cliente.procesos.ejecutar(
      proceso,
      { OPERACION: "esquema", PROYECTOS: "", INCLUIR_HEREDADAS: true, PARTE: parte },
      { timeoutMs: op.timeoutMs ?? TIMEOUT_INSPECTOR_MS },
    );
    const error = String(r.variables.ERROR ?? "");
    if (error) throw new Error(`El inspector de esquema ha fallado en Velneo: ${error}`);
    return { texto: String(r.variables.RESULTADO ?? ""), partes: Number(r.variables.PARTES ?? 1) };
  };

  let primera;
  try {
    progreso("Inspector de esquema (relaciones, plurales, índices)…");
    primera = await llamar(1);
  } catch (e) {
    if (e instanceof VelneoError && e.status === 404) return null;
    throw e;
  }
  const partes = primera.partes;
  if (!Number.isInteger(partes) || partes < 1) throw new Error(`El inspector devolvió PARTES = ${partes}`);
  if (partes > MAX_PARTES) {
    throw new Error(`El inspector devuelve ${partes} trozos (~${Math.round((partes * 20) / 60)} min): instala la versión actual de FWK_INSPECTOR.js, que usa trozos de 2 MB, o sube su variable TAM_PARTE`);
  }
  let texto = primera.texto;
  for (let p = 2; p <= partes; p++) {
    progreso(`  inspector: trozo ${p} de ${partes}`);
    const r = await llamar(p);
    // Si la solución cambia a mitad, los trozos no casan: mejor fallar que juntar dos esquemas.
    if (r.partes !== partes) throw new Error("El esquema cambió mientras se leía el inspector; vuelve a intentarlo");
    texto += r.texto;
  }
  let datos: EsquemaInspector;
  try {
    datos = JSON.parse(texto) as EsquemaInspector;
  } catch {
    throw new Error(`El inspector devolvió un JSON incompleto (${texto.length} caracteres en ${partes} trozos)`);
  }
  if (!String(datos.contrato ?? "").startsWith("1.")) throw new Error(`Contrato del inspector no soportado: ${datos.contrato}`);
  return datos;
}

// ---------------------------------------------------------------- enriquecer

const SUBTIPOS_OBJETO: ReadonlySet<string> = new Set(["imagen", "textoLargo", "textoEnriquecido", "binario", "formula"]);
const TIPOS_TABLA: ReadonlySet<string> = new Set(["maestra", "historica", "submaestra", "arbolada", "extension"]);

/** «alias/ART_M» (o «idProyecto@ART_M», como en las propiedades de Velneo) → «ART_M»: la API usa el id sin alias. */
export function idDeRef(ref: string): string {
  const i = Math.max(ref.lastIndexOf("/"), ref.lastIndexOf("@"));
  return i < 0 ? ref : ref.slice(i + 1);
}

/**
 * Añade a `tablas` (las de la API, que mandan) lo que aporta el inspector. Modifica en el sitio.
 * Lo que no casa se resume en avisos (uno por motivo, con ejemplos), no uno por campo.
 */
export function enriquecerConInspector(tablas: TablaEsquema[], ins: EsquemaInspector, avisos: AvisoEsquema[]): void {
  const porId = new Map<string, TablaInspector>();
  const repetidas: string[] = [];
  for (const t of ins.tablas) {
    if (porId.has(t.id)) repetidas.push(t.idRef);
    else porId.set(t.id, t);
  }
  if (repetidas.length) {
    avisos.push({ codigo: "INSPECTOR_ID_REPETIDO", objeto: repetidas.slice(0, 5).join(", "), mensaje: `${repetidas.length} tablas con el mismo id en proyectos distintos: se usa la primera (la API no distingue proyectos)` });
  }
  const enApi = new Set(tablas.map((t) => t.id));
  const sinInspector: string[] = [];
  const destinoFuera: string[] = [];
  const estaticasSinTabla: string[] = [];

  for (const t of tablas) {
    const it = porId.get(t.id);
    if (!it) {
      sinInspector.push(t.id);
      continue;
    }
    if (it.nombreSingular) t.singular = it.nombreSingular;
    if (it.idRef) t.idRef = it.idRef;
    if (TIPOS_TABLA.has(it.tipo)) t.tipoTabla = it.tipo as TipoTabla;

    const camposIns = new Map(it.campos.map((c) => [c.id, c]));
    for (const c of t.campos) {
      const ci = camposIns.get(c.id);
      if (!ci) continue;
      if (c.tipo === "objeto" && SUBTIPOS_OBJETO.has(ci.tipo)) {
        c.tipo = ci.tipo as TipoSemantico;
        if (ci.tipo === "formula") c.calculado = true;
      }
      if (ci.velneo.subtipoObjeto !== null && ci.velneo.subtipoObjeto !== undefined) c.velneo.subtipoObjeto = ci.velneo.subtipoObjeto;
      if (ci.enlace) {
        if (ci.enlace.tabla) {
          const destino = idDeRef(ci.enlace.tabla);
          c.enlace = { tipo: ci.enlace.tipo, tabla: destino };
          if (ci.enlace.tipo !== "estatica" && !enApi.has(destino)) destinoFuera.push(`${t.id}.${c.id} → ${destino}`);
        } else if (ci.enlace.tipo === "estatica") estaticasSinTabla.push(`${t.id}.${c.id}`);
      }
    }

    const indicesIns = new Map(it.indices.map((i) => [i.id, i]));
    for (const i of t.indices) {
      const partes = indicesIns.get(i.id)?.partes;
      if (partes?.length && partes.every((p) => p.campo)) i.partes = partes.map((p) => p.campo!);
    }

    const plurales = it.plurales
      .map((p) => ({ id: p.id, nombre: p.nombre, tabla: idDeRef(p.tabla), indice: p.indice }))
      .filter((p) => enApi.has(p.tabla));
    if (plurales.length) t.plurales = plurales;
  }

  const resumen = (codigo: string, lista: string[], mensaje: string) => {
    if (lista.length) avisos.push({ codigo, objeto: lista.slice(0, 5).join(", ") + (lista.length > 5 ? "…" : ""), mensaje: `${lista.length} ${mensaje}` });
  };
  resumen("INSPECTOR_SIN_TABLA", sinInspector, "tablas de la API que el inspector no ve (¿proyecto que el proceso no alcanza?)");
  resumen("ENLACE_FUERA_DE_LA_API", destinoFuera, "enlaces a tablas que este perfil no publica: sin buscador ni datos del maestro");
  resumen("ESTATICA_SIN_TABLA", estaticasSinTabla, "enlaces a tabla estática sin saber cuál [VALIDAR]: se usan como texto");
  for (const a of ins.avisos ?? []) avisos.push({ codigo: `INSPECTOR_${a.codigo}`, objeto: a.objeto, mensaje: a.mensaje });
}

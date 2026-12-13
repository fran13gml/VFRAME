/**
 * Formulario de búsqueda (FILTROS-REJILLA §8): las variables de un objeto búsqueda de Velneo que se preguntan al
 * usuario, con el control que les toca, y la conversión de lo que escribe a lo que se envía a Velneo.
 *
 * Sin configurar funciona solo: se preguntan todas las variables no fijas, el control se deduce del tipo del
 * openapi y del nombre, y las parejas desde-hasta se deducen por el nombre. `preguntar` y `rangos` lo cambian todo.
 * Seguridad: solo se aceptan de la URL las variables que se preguntan; las fijas las pone el servidor.
 */
import type { BusquedaEsquema } from "@velneo-builder/conector";
import type { PreguntaBusqueda } from "../esquemas.js";
import { numeroDeTexto } from "../rejilla/filtros.js";

export type ControlBusqueda = NonNullable<PreguntaBusqueda["control"]>;

export interface CampoBusqueda {
  variable: string;
  etiqueta: string;
  control: ControlBusqueda;
  obligatoria: boolean;
  inicial?: string;
  opciones?: { valor: string | number; texto: string }[];
}
export type ElementoBusqueda = { tipo: "campo"; campo: CampoBusqueda } | { tipo: "rango"; etiqueta: string; desde: CampoBusqueda; hasta: CampoBusqueda };

/** Lo que necesita de la fuente (para no depender del tipo completo). */
export interface FuenteBusquedaForm {
  variables: Record<string, unknown>;
  preguntar?: Record<string, PreguntaBusqueda> | undefined;
  rangos?: { desde: string; hasta: string; etiqueta?: string | undefined }[] | undefined;
  buscarAlAbrir?: boolean | undefined;
}

export const paramVariable = (fuente: string, variable: string) => `${fuente}.var.${variable}`;
export const paramBuscar = (fuente: string) => `${fuente}.buscar`;

/** «FECHA_ALTA» → «Fecha alta». */
export function etiquetaDeVariable(id: string): string {
  const t = id.replace(/_+/g, " ").trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Control deducido del tipo del openapi y del nombre (FEC → fecha, _TIM → fecha-hora…). */
export function controlDeducido(id: string, tipoOpenapi: string | undefined): ControlBusqueda {
  if (tipoOpenapi === "integer" || tipoOpenapi === "number") return "numero";
  if (tipoOpenapi === "boolean") return "sino";
  const n = id.toUpperCase();
  if (/(^|_)TIM($|_)|FECHA_?HORA/.test(n)) return "fechaHora";
  if (/(^|_)(FEC|FECHA|DIA)($|_)|^F_/.test(n)) return "fecha";
  if (/(^|_)HORA($|_)/.test(n)) return "hora";
  return "texto";
}

const PREFIJOS: [RegExp, (b: string) => string][] = [
  [/^DESDE_(.+)$/, (b) => `HASTA_${b}`],
  [/^D_(.+)$/, (b) => `H_${b}`],
  [/^(.+)_DESDE$/, (b) => `${b}_HASTA`],
  [/^(.+)_INI$/, (b) => `${b}_FIN`],
  [/^(.+)_D$/, (b) => `${b}_H`],
];

/** Parejas desde-hasta por el nombre: DESDE_X/HASTA_X, D_X/H_X, X_DESDE/X_HASTA, X_INI/X_FIN, X_D/X_H. */
export function rangosDeducidos(ids: string[]): { desde: string; hasta: string; etiqueta: string }[] {
  const res: { desde: string; hasta: string; etiqueta: string }[] = [];
  const usados = new Set<string>();
  for (const id of ids) {
    if (usados.has(id)) continue;
    for (const [re, pareja] of PREFIJOS) {
      const m = re.exec(id.toUpperCase());
      if (!m) continue;
      const otra = ids.find((x) => x.toUpperCase() === pareja(m[1]!) && !usados.has(x));
      if (otra) {
        res.push({ desde: id, hasta: otra, etiqueta: etiquetaDeVariable(m[1]!) });
        usados.add(id).add(otra);
        break;
      }
    }
  }
  return res;
}

/** Los elementos del formulario, en orden. Sin esquema y sin `preguntar` no hay nada que preguntar. */
export function formularioBusqueda(f: FuenteBusquedaForm, b: BusquedaEsquema | undefined): ElementoBusqueda[] {
  const tipos = new Map((b?.variables ?? []).map((v) => [v.id, v.tipo]));
  const ids = f.preguntar ? Object.keys(f.preguntar) : (b?.variables ?? []).map((v) => v.id).filter((v) => !(v in f.variables) && !v.startsWith("_"));
  const campo = (id: string): CampoBusqueda => {
    const p = f.preguntar?.[id] ?? {};
    const c: CampoBusqueda = {
      variable: id,
      etiqueta: p.etiqueta || etiquetaDeVariable(id),
      control: p.control ?? (p.opciones?.length ? "opciones" : controlDeducido(id, tipos.get(id))),
      obligatoria: p.obligatoria ?? false,
    };
    if (p.inicial) c.inicial = p.inicial;
    if (p.opciones) c.opciones = p.opciones;
    return c;
  };
  const rangos = (f.rangos ?? rangosDeducidos(ids)).filter((r) => ids.includes(r.desde) && ids.includes(r.hasta));
  const enRango = new Map<string, (typeof rangos)[number]>();
  for (const r of rangos) enRango.set(r.desde, r).set(r.hasta, r);
  const res: ElementoBusqueda[] = [];
  const hechos = new Set<string>();
  for (const id of ids) {
    if (hechos.has(id)) continue;
    const r = enRango.get(id);
    if (r) {
      res.push({ tipo: "rango", etiqueta: r.etiqueta || etiquetaDeVariable(r.desde), desde: campo(r.desde), hasta: campo(r.hasta) });
      hechos.add(r.desde).add(r.hasta);
    } else {
      res.push({ tipo: "campo", campo: campo(id) });
      hechos.add(id);
    }
  }
  return res;
}

export const camposDe = (els: ElementoBusqueda[]): CampoBusqueda[] => els.flatMap((e) => (e.tipo === "campo" ? [e.campo] : [e.desde, e.hasta]));

/** Convierte lo escrito al valor que se envía; null si no es válido. */
export function convertirValorBusqueda(c: CampoBusqueda, texto: string): string | number | boolean | null {
  const t = texto.trim();
  switch (c.control) {
    case "numero":
      return numeroDeTexto(t);
    case "fecha":
      return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
    case "fechaHora":
      if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return `${t}T00:00:00`;
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t)) return `${t}:00`;
      return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(t) ? t : null;
    case "hora":
      return /^\d{1,2}:\d{2}(:\d{2})?$/.test(t) ? t : null;
    case "sino":
      return t === "si" ? true : t === "no" ? false : null;
    case "opciones": {
      const o = c.opciones?.find((x) => String(x.valor) === t);
      return o ? o.valor : null;
    }
    default:
      return t;
  }
}

export interface EstadoBusqueda {
  elementos: ElementoBusqueda[];
  /** Lo que se pinta en el formulario (texto). */
  valores: Record<string, string>;
  /** Lo que se envía a Velneo (solo las preguntadas, convertidas; las vacías no van). */
  enviar: Record<string, string | number | boolean>;
  /** Etiquetas de las obligatorias sin valor. */
  faltan: string[];
  avisos: string[];
  /** ¿Se llama a Velneo? */
  buscar: boolean;
}

/**
 * Estado del formulario a partir de la URL. `inicial` evalúa la fórmula del valor inicial (solo se usa si la URL
 * no trae esa variable).
 */
export function estadoBusqueda(
  f: FuenteBusquedaForm,
  b: BusquedaEsquema | undefined,
  query: Record<string, string>,
  fuente: string,
  inicial: (formula: string) => unknown,
): EstadoBusqueda {
  const elementos = formularioBusqueda(f, b);
  const est: EstadoBusqueda = { elementos, valores: {}, enviar: {}, faltan: [], avisos: [], buscar: false };
  let tocada = query[paramBuscar(fuente)] !== undefined;
  for (const c of camposDe(elementos)) {
    const k = paramVariable(fuente, c.variable);
    let texto: string;
    if (k in query) {
      texto = query[k]!;
      tocada = true;
    } else if (c.inicial) {
      const v = inicial(c.inicial);
      texto = v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "si" : "no") : String(v);
    } else texto = "";
    est.valores[c.variable] = texto;
    if (!texto.trim()) {
      if (c.obligatoria) est.faltan.push(c.etiqueta);
      continue; // opcional vacía: no se envía (Velneo usa su contenido inicial) [VALIDAR]
    }
    const v = convertirValorBusqueda(c, texto);
    if (v === null) {
      est.avisos.push(`${c.etiqueta}: «${texto}» no es válido`);
      if (c.obligatoria) est.faltan.push(c.etiqueta);
    } else est.enviar[c.variable] = v;
  }
  est.buscar = est.faltan.length === 0 && (f.buscarAlAbrir !== false || tocada);
  return est;
}

/** Variables con pinta de seguridad: si se dejan al usuario, el validador avisa. */
export const PARECE_SEGURIDAD = /^(EMP|EMPRESA|EJE|EJERCICIO|USR|USUARIO|DIV|DELEGACION|CENTRO)(_|$)/i;

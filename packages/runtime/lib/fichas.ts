/**
 * Lógica de las fichas (formulario + campo), sin Next: qué campos se ven y se graban, conversión de los valores
 * del navegador a valores de Velneo y comprobaciones. La usan el pintado y las acciones de guardar.
 *
 * Seguridad: lo que llega del navegador solo aporta VALORES; qué campos existen, cuáles se pueden grabar y si
 * son obligatorios lo decide el servidor con la definición, el esquema y el registro real.
 */
import type { CampoEsquema, CamposGrabar, Registro, TablaEsquema } from "@velneo-builder/conector";
import { COMPONENTES_CAMPO, aTexto, esVerdadero, estadoNodo, evaluarValor, type ContextoValores, type EstadoNodo, type EstadoPadre, type Nodo, type ValorExpresion } from "@velneo-builder/modelo";

/** Tipos que la ficha sabe editar (el resto se muestra sin editar). */
export const TIPOS_EDITABLES = new Set(["texto", "numero", "booleano", "fecha", "fechaHora", "hora"]);

export interface CampoFicha {
  nodo: Nodo;
  campo: string;
  etiqueta: string;
  ayuda: string | undefined;
  def: CampoEsquema | undefined;
  estado: EstadoNodo;
  /** Se puede escribir en él (permitido, visible, activo, no solo lectura, tipo editable, no calculado). */
  editable: boolean;
}

type Ctx = ContextoValores & { usuario: { rol: string } };

/** Campos del formulario tal como los ve este usuario con este registro (recorre la estructura de dentro). */
export function camposDeFormulario(formulario: Nodo, padre: EstadoPadre, tabla: TablaEsquema | undefined, ctx: Ctx): CampoFicha[] {
  const out: CampoFicha[] = [];
  const visitar = (n: Nodo, p: EstadoPadre) => {
    const e = estadoNodo(n, p, ctx);
    if (!e.permitido || !e.visible) return;
    if (COMPONENTES_CAMPO.has(n.tipo)) {
      const campo = String(n.props?.campo ?? "");
      const def = tabla?.campos.find((c) => c.id === campo);
      const editable = !!def && !def.calculado && !def.rellenaVelneo && TIPOS_EDITABLES.has(def.tipo) && e.activo && !e.soloLectura;
      out.push({
        nodo: n,
        campo,
        etiqueta: (n.props?.etiqueta as string | undefined) || def?.nombre || campo,
        ayuda: n.props?.ayuda as string | undefined,
        def,
        estado: e,
        editable,
      });
    }
    for (const h of n.hijos ?? []) visitar(h, { roles: e.roles, activo: e.activo, soloLectura: e.soloLectura });
  };
  for (const h of formulario.hijos ?? []) visitar(h, padre);
  return out;
}

/** Valor de Velneo → valor del control HTML. */
export function valorControl(def: CampoEsquema | undefined, v: unknown): string {
  if (v === null || v === undefined) return "";
  const t = String(v);
  switch (def?.tipo) {
    case "fecha":
      return t.slice(0, 10);
    case "fechaHora":
      return t.length >= 16 ? t.slice(0, 16) : t;
    case "hora":
      return t.slice(0, 5);
    default:
      return t;
  }
}

export type ResultadoConversion = { ok: true; valor: string | number | boolean | null } | { ok: false; mensaje: string };

/**
 * Valor del navegador → valor para Velneo.
 * Fechas: "AAAA-MM-DD", fecha y hora "AAAA-MM-DDTHH:mm:ss", hora "HH:mm:ss" (como las devuelve Velneo, sin zona).
 */
export function convertir(def: CampoEsquema, texto: string | null): ResultadoConversion {
  const t = (texto ?? "").trim();
  switch (def.tipo) {
    case "booleano":
      return { ok: true, valor: texto !== null && texto !== "" && texto !== "0" && texto !== "false" };
    case "numero": {
      if (t === "") return { ok: true, valor: 0 };
      const n = Number(t.replace(",", "."));
      if (!Number.isFinite(n)) return { ok: false, mensaje: "no es un número" };
      const d = Math.max(0, def.velneo.decimales);
      return { ok: true, valor: d === 0 ? Math.round(n) : Number(n.toFixed(d)) };
    }
    case "fecha":
      if (t === "") return { ok: true, valor: null };
      return /^\d{4}-\d{2}-\d{2}$/.test(t) ? { ok: true, valor: t } : { ok: false, mensaje: "fecha no válida" };
    case "fechaHora":
      if (t === "") return { ok: true, valor: null };
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t)) return { ok: true, valor: `${t}:00` };
      return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(t) ? { ok: true, valor: t.slice(0, 19) } : { ok: false, mensaje: "fecha y hora no válidas" };
    case "hora":
      if (t === "") return { ok: true, valor: null };
      if (/^\d{2}:\d{2}$/.test(t)) return { ok: true, valor: `${t}:00` };
      return /^\d{2}:\d{2}:\d{2}$/.test(t) ? { ok: true, valor: t } : { ok: false, mensaje: "hora no válida" };
    default: {
      const longitud = def.velneo.longitud;
      if (longitud > 0 && t.length > longitud) return { ok: false, mensaje: `máximo ${longitud} caracteres` };
      return { ok: true, valor: t };
    }
  }
}

function vacio(v: unknown): boolean {
  return v === null || v === undefined || v === "" || v === false;
}

function igual(def: CampoEsquema, nuevo: unknown, actual: unknown): boolean {
  if (def.tipo === "numero") return Number(nuevo ?? 0) === Number(actual ?? 0);
  if (def.tipo === "booleano") return Boolean(nuevo) === Boolean(actual);
  if (def.tipo === "fecha" || def.tipo === "fechaHora" || def.tipo === "hora") {
    const n = nuevo === null || nuevo === undefined ? "" : String(nuevo);
    const a = actual === null || actual === undefined ? "" : String(actual);
    return n === a.slice(0, n.length) && (n === "" ? a === "" : true);
  }
  return String(nuevo ?? "") === String(actual ?? "");
}

/** ¿Mismo valor para este campo? (en los dos sentidos: fechas con y sin hora, números y texto). */
export function mismoValor(def: CampoEsquema, a: unknown, b: unknown): boolean {
  return igual(def, a, b) && igual(def, b, a);
}

export interface Grabacion {
  /** Campos a enviar a Velneo (en modificación, solo los que cambian). */
  cambios: CamposGrabar;
  /** Errores para el usuario: "Nombre: es obligatorio". */
  errores: string[];
  /** Los mismos, con el nodo del campo (para enseñarlos junto a él): { nodo: "campo_name", mensaje: "es obligatorio" }. */
  porCampo?: { nodo: string; mensaje: string }[];
}

/**
 * Prepara la grabación a partir de los valores del navegador.
 * `leer(campo)` devuelve el texto enviado (null si no vino). En los sí/no, la marca `presente` indica que el
 * control estaba en el formulario (un check desmarcado no se envía).
 */
export function prepararGrabacion(
  campos: readonly CampoFicha[],
  leer: (campo: string) => string | null,
  presente: (campo: string) => boolean,
  actual: Registro | null,
): Grabacion {
  const cambios: CamposGrabar = {};
  const errores: string[] = [];
  const porCampo: { nodo: string; mensaje: string }[] = [];
  for (const c of campos) {
    if (!c.def) continue;
    const valorActual = actual ? actual[c.campo] : undefined;
    let valor: unknown = valorActual;
    if (c.editable) {
      if (c.def.tipo === "booleano" ? !presente(c.campo) : leer(c.campo) === null) continue; // no vino: no se toca
      const r = convertir(c.def, leer(c.campo));
      if (!r.ok) {
        errores.push(`${c.etiqueta}: ${r.mensaje}`);
        porCampo.push({ nodo: c.nodo.id, mensaje: r.mensaje });
        continue;
      }
      valor = r.valor;
      const alta = actual === null;
      // En un alta, lo vacío no se envía: Velneo pone su valor por defecto.
      const vacioAlta = vacio(valor) || (c.def.tipo === "numero" && leer(c.campo)?.trim() === "");
      if (alta ? !vacioAlta : !igual(c.def, valor, valorActual)) cambios[c.campo] = r.valor;
    }
    if (c.estado.obligatorio && (vacio(valor) || (c.def.tipo === "numero" && Number(valor) === 0 && leer(c.campo)?.trim() === ""))) {
      errores.push(`${c.etiqueta}: es obligatorio`);
      porCampo.push({ nodo: c.nodo.id, mensaje: "es obligatorio" });
    }
  }
  return { cambios, errores, porCampo };
}

/** Un campo que el usuario cambió y que otra persona también cambió mientras tanto. */
export interface Conflicto {
  campo: string;
  etiqueta: string;
  /** Lo que había cuando el usuario abrió la ficha. */
  antes: unknown;
  /** Lo que hay ahora en Velneo (lo puso otra persona). */
  suyo: unknown;
  /** Lo que quiere grabar el usuario. */
  tuyo: unknown;
}

/**
 * Concurrencia optimista campo a campo (AUDITORIA-PROPUESTAS §3). Velneo no da versión ni ETag, así que se compara
 * con lo que el usuario VIO al abrir la ficha (`original`, lo manda el navegador):
 *   · un campo que el usuario no tocó no se envía, aunque en Velneo haya cambiado (antes se pisaba con el valor viejo);
 *   · uno que tocó y nadie más cambió, se graba;
 *   · uno que tocó y que otra persona también cambió (y a otra cosa) es un CONFLICTO: no se graba nada y se pregunta.
 *     Los de `forzados` (el usuario eligió «guardar lo mío») se graban igualmente.
 * Sin `original` (navegador antiguo), como antes: se compara con lo que hay.
 * `original` no da permisos: solo decide qué se envía de lo que el usuario ya podía grabar.
 */
export function grabacionConcurrente(
  campos: readonly CampoFicha[],
  leer: (campo: string) => string | null,
  presente: (campo: string) => boolean,
  actual: Registro,
  original: Record<string, unknown> | null,
  forzados: ReadonlySet<string> = new Set(),
): Grabacion & { conflictos: Conflicto[] } {
  if (!original) return { ...prepararGrabacion(campos, leer, presente, actual), conflictos: [] };
  const base: Registro = { ...actual };
  for (const c of campos) if (Object.hasOwn(original, c.campo)) base[c.campo] = original[c.campo] as Registro[string];
  const g = prepararGrabacion(campos, leer, presente, base);
  const conflictos: Conflicto[] = [];
  for (const [campo, tuyo] of Object.entries(g.cambios)) {
    const c = campos.find((x) => x.campo === campo);
    if (!c?.def) continue;
    // Ya está así en Velneo (otra persona puso lo mismo): nada que enviar.
    if (igual(c.def, tuyo, actual[campo])) {
      delete g.cambios[campo];
      continue;
    }
    const antes = original[campo];
    const cambioDeOtro = Object.hasOwn(original, campo) && !mismoValor(c.def, actual[campo], antes);
    if (cambioDeOtro && !forzados.has(campo)) conflictos.push({ campo, etiqueta: c.etiqueta, antes, suyo: actual[campo], tuyo });
  }
  return { ...g, conflictos };
}

/**
 * Valores que pone el servidor al grabar (`valoresAlta` / `valoresModificacion`), convertidos al tipo del campo.
 * Un valor vacío no se envía (p. ej. `usuario.id` sin login). Si no encaja con el tipo, es un error de la
 * definición y se informa en lugar de grabar algo incorrecto.
 */
export function valoresFijos(
  mapa: Record<string, ValorExpresion>,
  tabla: TablaEsquema | undefined,
  ctx: ContextoValores,
): Grabacion {
  const cambios: CamposGrabar = {};
  const errores: string[] = [];
  for (const [campo, expr] of Object.entries(mapa)) {
    const v = evaluarValor(expr, ctx);
    if (v === null || v === "") continue;
    const def = tabla?.campos.find((c) => c.id === campo);
    if (def?.tipo === "numero") {
      const n = typeof v === "number" ? v : Number(aTexto(v).replace(",", "."));
      if (!Number.isFinite(n)) {
        errores.push(`Valor fijo de ${campo}: "${aTexto(v)}" no es un número (revisa la definición de la ficha)`);
        continue;
      }
      cambios[campo] = n;
    } else if (def?.tipo === "booleano") cambios[campo] = esVerdadero(v);
    else cambios[campo] = typeof v === "boolean" ? v : aTexto(v);
  }
  return { cambios, errores };
}

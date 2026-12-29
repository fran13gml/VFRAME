/**
 * Reglas de datos (AUDITORIA-PROPUESTAS §4, app.json › reglasDatos): aislamiento por diseño.
 *
 * El cliente de Velneo que usa el servidor va ENVUELTO: toda lectura y escritura de una tabla con regla pasa por
 * aquí, la pida quien la pida (listas, fichas, combos, indicadores, gráficos, líneas, exportar, imágenes,
 * búsquedas). Así el aislamiento (p. ej. `EMP = $EMPRESA`) no depende de que cada página se acuerde de ponerlo.
 *
 *   · listar / recorrer: los filtros de la regla se SUMAN (AND) a los de quien pide.
 *   · leer: el registro tiene que cumplir la regla; si no, es como si no existiera (404).
 *   · crear: los valores de `alta` se imponen (y los «igual a» de los filtros); lo demás tiene que cumplirla.
 *   · modificar / eliminar / descargar un objeto: el registro tiene que cumplirla antes, y seguir cumpliéndola.
 *   · búsquedas: con tabla conocida, sus registros se filtran después (los que no cumplen no salen). Sin tabla,
 *     no se ejecutan (falla cerrada; el validador ya lo avisa).
 *   · procesos: no se tocan. Un proceso de Velneo hace su propia seguridad (perfil del rol en vServer).
 *
 * Si un valor de la regla queda vacío (p. ej. la sesión no tiene EMPRESA), la regla NO deja ver ni grabar nada.
 */
import "server-only";
import { VelneoError, type TablaEsquema, type CamposGrabar, type ClaveRegistro, type ClienteVelneo, type Filtro, type OpcionesLista, type Pagina, type Registro } from "@velneo-builder/conector";
import { evaluarValor, type App, type ContextoValores } from "@velneo-builder/modelo";

export interface ReglaActiva {
  filtros: Filtro[];
  alta: CamposGrabar;
  /** Si no se puede aplicar (un valor vacío): por qué. La tabla queda cerrada. */
  cerrada: string | null;
}

const vacio = (v: unknown) => v === undefined || v === null || v === "";

/** Una regla (o un contexto) evaluada con el usuario y la sesión. */
function activar(tabla: string, que: string, filtros: readonly { campo: string; op: string; valor?: unknown }[], altaExpr: Record<string, unknown>, ctx: ContextoValores): ReglaActiva {
  const activa: ReglaActiva = { filtros: [], alta: {}, cerrada: null };
  const valor = (expr: unknown, campo: string) => {
    // Un valor literal (true, 12) vale tal cual; una fórmula se evalúa.
    const v = typeof expr === "string" ? evaluarValor(expr, ctx) : expr;
    if (vacio(v)) activa.cerrada ??= `${que} de ${tabla} necesita ${campo} y está vacío`;
    return v as string | number | boolean;
  };
  for (const f of filtros) {
    if (f.op === "empty" || f.op === "notEmpty") activa.filtros.push({ campo: f.campo, op: f.op });
    else if (f.op === "between") {
      const [a, b] = Array.isArray(f.valor) ? f.valor : [f.valor, f.valor];
      activa.filtros.push({ campo: f.campo, op: "between", valor: [valor(a, f.campo) as string | number, valor(b, f.campo) as string | number] });
    } else activa.filtros.push({ campo: f.campo, op: f.op as Exclude<Filtro["op"], "between" | "empty" | "notEmpty">, valor: valor(f.valor, f.campo) });
  }
  for (const [campo, expr] of Object.entries(altaExpr)) activa.alta[campo] = valor(expr, campo);
  // Un «igual a» de los filtros también se impone en el alta (el registro nace dentro de la regla).
  for (const f of activa.filtros) if (f.op === "eq" && !(f.campo in activa.alta)) activa.alta[f.campo] = f.valor;
  return activa;
}

/** Suma dos reglas de la misma tabla (AND): filtros de las dos, alta de las dos, cerrada si cualquiera lo está. */
function sumar(a: ReglaActiva | undefined, b: ReglaActiva): ReglaActiva {
  if (!a) return b;
  return { filtros: [...a.filtros, ...b.filtros], alta: { ...b.alta, ...a.alta }, cerrada: a.cerrada ?? b.cerrada };
}

/**
 * Reglas que se aplican a este rol con este usuario y sesión: las reglas de datos de la app y, encima, los
 * contextos de datos de la página que se sirve (`ctx.contextosDatos`, que pone solo el servidor desde la definición).
 * `tablas`: el esquema; un contexto que espera un campo nuevo que aún no existe queda cerrado (no ve nada).
 */
export function reglasActivas(app: App, rol: string, ctx: ContextoValores, tablas?: readonly TablaEsquema[]): Map<string, ReglaActiva> {
  const res = new Map<string, ReglaActiva>();
  for (const [tabla, r] of Object.entries(app.reglasDatos ?? {})) {
    if (r.exentos.includes(rol)) continue;
    res.set(tabla, activar(tabla, "la regla de datos", r.filtros, r.alta, ctx));
  }
  for (const id of ctx.contextosDatos ?? []) {
    const c = app.contextos?.[id];
    if (!c) continue;
    const activa = activar(c.tabla, `el contexto «${c.nombre}»`, c.filtros, c.alta, ctx);
    const t = tablas?.find((x) => x.id === c.tabla);
    const falta = t ? c.filtros.map((f) => f.campo).find((campo) => !t.campos.some((x) => x.id === campo)) : undefined;
    if (falta) activa.cerrada = `«${c.nombre}» espera a Velneo: falta el campo ${c.tabla}.${falta}`;
    if (c.revisar.some((r) => r.tipo === "valor")) activa.cerrada = `«${c.nombre}»: falta elegir el valor de ${c.revisar.find((r) => r.tipo === "valor")!.campo} (pestaña Contextos del editor)`;
    res.set(c.tabla, sumar(res.get(c.tabla), activa));
  }
  return res;
}

// ---------------------------------------------------------------- cumplir un filtro

const normal = (x: unknown) =>
  String(x ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
const numerico = (x: unknown) => typeof x === "number" || (typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x)));
function comparar(a: unknown, b: unknown): number {
  if (numerico(a) && numerico(b)) return Number(a) - Number(b);
  return String(a ?? "").localeCompare(String(b ?? ""));
}
function iguales(a: unknown, b: unknown): boolean {
  if (typeof a === "boolean" || typeof b === "boolean") return String(a).toLowerCase() === String(b).toLowerCase() || (a === true && b === 1) || (a === false && b === 0);
  if (numerico(a) && numerico(b)) return Number(a) === Number(b);
  return String(a ?? "") === String(b ?? "");
}

/** ¿El registro cumple el filtro? Sin el campo en el registro, NO (falla cerrada). */
export function cumpleFiltro(r: Registro, f: Filtro): boolean {
  if (!Object.hasOwn(r, f.campo)) return false;
  const v = r[f.campo];
  const esVacio = vacio(v) || v === 0 || v === false;
  switch (f.op) {
    case "empty":
      return esVacio;
    case "notEmpty":
      return !esVacio;
    case "between":
      return !vacio(v) && comparar(v, f.valor[0]) >= 0 && comparar(v, f.valor[1]) <= 0;
    case "eq":
      return iguales(v, f.valor);
    case "ne":
      return !iguales(v, f.valor);
    case "gt":
      return !vacio(v) && comparar(v, f.valor) > 0;
    case "gte":
      return !vacio(v) && comparar(v, f.valor) >= 0;
    case "lt":
      return !vacio(v) && comparar(v, f.valor) < 0;
    case "lte":
      return !vacio(v) && comparar(v, f.valor) <= 0;
    case "contains":
      return normal(v).includes(normal(f.valor));
    case "notContains":
      return !normal(v).includes(normal(f.valor));
    default:
      return false;
  }
}

export const cumpleRegla = (r: Registro, regla: ReglaActiva) => regla.cerrada === null && regla.filtros.every((f) => cumpleFiltro(r, f));

// ---------------------------------------------------------------- cliente envuelto

const fuera = (tabla: string, metodo: string, mensaje = "No existe o no está en tu ámbito de datos") =>
  new VelneoError({ status: 404, tipo: "regla-datos", mensaje, metodo, ruta: `data/tables/${tabla}`, codigo: undefined, campos: undefined, requestId: undefined, problema: undefined });
const cerrada = (tabla: string, metodo: string, motivo: string) =>
  new VelneoError({ status: 403, tipo: "regla-datos", mensaje: `Sin acceso a ${tabla}: ${motivo}`, metodo, ruta: `data/tables/${tabla}`, codigo: undefined, campos: undefined, requestId: undefined, problema: undefined });

const conCampos = (campos: readonly string[] | undefined, regla: ReglaActiva) => (campos && campos.length ? [...new Set([...campos, ...regla.filtros.map((f) => f.campo)])] : campos);

/**
 * Cliente de Velneo que aplica las reglas. Sin reglas activas devuelve el mismo cliente.
 * `tablaDeBusqueda`: de qué tabla son los registros de cada búsqueda (las fuentes lo declaran).
 */
export function conReglas(c: ClienteVelneo, reglas: Map<string, ReglaActiva>): ClienteVelneo {
  if (!reglas.size) return c;
  // Registros ya comprobados en esta petición (leer y luego modificar no repite la lectura).
  const comprobados = new Set<string>();
  const llave = (tabla: string, clave: ClaveRegistro) => `${tabla}|${JSON.stringify(clave)}`;

  const comprobar = async (tabla: string, clave: ClaveRegistro, metodo: string) => {
    const regla = reglas.get(tabla);
    if (!regla) return;
    if (regla.cerrada) throw cerrada(tabla, metodo, regla.cerrada);
    if (comprobados.has(llave(tabla, clave))) return;
    const r = await c.tablas.leer(tabla, clave, { campos: regla.filtros.map((f) => f.campo) });
    if (!cumpleRegla(r, regla)) throw fuera(tabla, metodo);
    comprobados.add(llave(tabla, clave));
  };
  /** Lo que se graba no puede sacar el registro de la regla. */
  const grabable = (tabla: string, campos: CamposGrabar, metodo: string, alta: boolean): CamposGrabar => {
    const regla = reglas.get(tabla);
    if (!regla) return campos;
    if (regla.cerrada) throw cerrada(tabla, metodo, regla.cerrada);
    const final = alta ? { ...campos, ...regla.alta } : campos;
    for (const f of regla.filtros) {
      if (!(f.campo in final)) continue;
      if (!cumpleFiltro(final as Registro, f)) throw fuera(tabla, metodo, `El valor de ${f.campo} queda fuera de tu ámbito de datos`);
    }
    return final;
  };

  const base = c.tablas;
  const tablas = Object.create(base) as typeof base;
  Object.assign(tablas, {
    async listar(tabla: string, op: OpcionesLista = {}): Promise<Pagina<Registro>> {
      const regla = reglas.get(tabla);
      if (!regla) return base.listar(tabla, op);
      if (regla.cerrada) return { registros: [], total: 0, offset: op.offset ?? 0, limite: op.limite ?? 0, hayMas: false, totalExacto: true };
      return base.listar(tabla, { ...op, filtros: [...(op.filtros ?? []), ...regla.filtros] });
    },
    recorrer(tabla: string, op: Omit<OpcionesLista, "offset"> = {}) {
      const regla = reglas.get(tabla);
      if (!regla) return base.recorrer(tabla, op);
      if (regla.cerrada) return (async function* () {})();
      return base.recorrer(tabla, { ...op, filtros: [...(op.filtros ?? []), ...regla.filtros] });
    },
    async leer(tabla: string, clave: ClaveRegistro, op: { campos?: readonly string[] } = {}) {
      const regla = reglas.get(tabla);
      if (!regla) return base.leer(tabla, clave, op);
      if (regla.cerrada) throw cerrada(tabla, "GET", regla.cerrada);
      const campos = conCampos(op.campos, regla);
      const r = await base.leer(tabla, clave, campos ? { campos } : {});
      if (!cumpleRegla(r, regla)) throw fuera(tabla, "GET");
      comprobados.add(llave(tabla, clave));
      return r;
    },
    async crear(tabla: string, campos: CamposGrabar) {
      return base.crear(tabla, grabable(tabla, campos, "POST", true));
    },
    async crearVarios(tabla: string, registros: readonly CamposGrabar[]) {
      return base.crearVarios(tabla, registros.map((r) => grabable(tabla, r, "POST", true)));
    },
    async modificar(tabla: string, clave: ClaveRegistro, campos: CamposGrabar) {
      await comprobar(tabla, clave, "PATCH");
      return base.modificar(tabla, clave, grabable(tabla, campos, "PATCH", false));
    },
    async eliminar(tabla: string, clave: ClaveRegistro) {
      await comprobar(tabla, clave, "DELETE");
      return base.eliminar(tabla, clave);
    },
  });

  const objetos = Object.create(c.objetos) as typeof c.objetos;
  Object.assign(objetos, {
    async descargar(tabla: string, clave: ClaveRegistro, campo: string) {
      await comprobar(tabla, clave, "GET");
      return c.objetos.descargar(tabla, clave, campo);
    },
    async descargarUrl(url: string) {
      // La URL de un objeto lleva su tabla y su registro: se comprueba como cualquier lectura.
      const m = /data\/tables\/([A-Za-z0-9_]+)\/records\/(\d+)\//.exec(url);
      if (m && reglas.has(m[1]!)) await comprobar(m[1]!, { dir: Number(m[2]) }, "GET");
      return c.objetos.descargarUrl(url);
    },
  });

  // Sobre el cliente que llega (sea el de Velneo u otro envoltorio): lo que no se toca, se hereda.
  return Object.create(c, {
    tablas: { value: tablas, enumerable: true },
    objetos: { value: objetos, enumerable: true },
    http: {
      enumerable: true,
      get(): never {
        throw new Error("Con reglas de datos no se usa el acceso de bajo nivel a Velneo");
      },
    },
  }) as ClienteVelneo;
}

/**
 * Búsqueda con regla: los registros que no cumplen no salen. `tabla` es la que declara la fuente; sin ella, con
 * reglas activas, no se ejecuta.
 */
export async function ejecutarBusqueda(
  c: ClienteVelneo,
  reglas: Map<string, ReglaActiva>,
  busqueda: string,
  tabla: string | null,
  variables: Record<string, string | number | boolean>,
  op: { limite?: number; offset?: number } = {},
) {
  const sinRegla = async () => {
    const r = await c.busquedas.ejecutar(busqueda, variables, op);
    return { ...r, recibidos: r.registros.length };
  };
  if (!reglas.size) return sinRegla();
  if (!tabla) throw cerrada(busqueda, "GET", "con reglas de datos, una búsqueda tiene que decir de qué tabla son sus registros");
  const regla = reglas.get(tabla);
  if (!regla) return sinRegla();
  if (regla.cerrada) throw cerrada(tabla, "GET", regla.cerrada);
  const r = await c.busquedas.ejecutar(busqueda, variables, op);
  const registros = r.registros.filter((x) => cumpleRegla(x, regla));
  // El total de Velneo ya no vale (incluía los de fuera): se da lo que se ve y se marca como no exacto.
  // `recibidos`: los que dio Velneo (para seguir paginando con offset).
  return { ...r, registros, recibidos: r.registros.length, total: registros.length === r.registros.length ? r.total : registros.length, totalExacto: registros.length === r.registros.length && r.totalExacto };
}

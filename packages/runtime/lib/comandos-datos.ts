/**
 * Comandos de datos de los manejadores (Cargar lista, Leer, Alta, Modificar, Eliminar, ¿Ya existe?), en el servidor.
 * La petición ya viene construida por `peticionDatos` del modelo: tabla, campos, operadores y búsqueda salen de la
 * definición; del navegador solo los valores. El cliente que llega trae reglas de datos, memoria, auditoría y límites.
 */
import { VelneoError, type ClaveRegistro, type ClienteVelneo, type Filtro, type Registro, type TablaEsquema } from "@velneo-builder/conector";
import { campoClaveDurable, type PeticionDatos, type PeticionFilas, type RespuestaDatos } from "@velneo-builder/modelo";
import type { ReglaActiva } from "./reglas";
import { ejecutarBusqueda } from "./reglas";

/** Velneo recorta a 500 por página (HALLAZGOS-API-V38). */
const POR_PAGINA = 500;

/** Clave por el campo durable de la tabla; sin él, la posición (_dir) si es un número. */
export function claveDe(t: TablaEsquema | undefined, valor: string | number): ClaveRegistro {
  const campo = campoClaveDurable(t);
  if (campo) return { partes: { [campo]: valor } };
  const dir = Number(valor);
  if (!Number.isInteger(dir) || dir < 0) throw new VelneoError({ status: 400, tipo: "valor", mensaje: `«${String(valor)}» no es una clave válida`, metodo: "GET", ruta: "", codigo: undefined, campos: undefined, requestId: undefined, problema: undefined });
  return { dir };
}

/** Filtros de la petición en el formato del conector (los que quedaron sin valor no llegan). */
export function filtrosConector(fs: Extract<PeticionDatos, { op: "lista" }>["filtros"]): Filtro[] {
  const out: Filtro[] = [];
  for (const f of fs) {
    if (f.op === "empty" || f.op === "notEmpty") out.push({ campo: f.campo, op: f.op });
    else if (f.op === "between") {
      const [a, b] = Array.isArray(f.valor) ? f.valor : [f.valor, f.valor];
      if (a === null || b === null || typeof a === "boolean" || typeof b === "boolean") continue;
      out.push({ campo: f.campo, op: "between", valor: [a, b] });
    } else if (f.valor !== null && !Array.isArray(f.valor)) out.push({ campo: f.campo, op: f.op, valor: f.valor });
  }
  return out;
}

export async function ejecutarDatos(c: ClienteVelneo, reglas: Map<string, ReglaActiva>, tablas: readonly TablaEsquema[], p: PeticionDatos): Promise<RespuestaDatos> {
  const t = (id: string) => tablas.find((x) => x.id === id);
  switch (p.op) {
    case "lista": {
      const registros: Registro[] = [];
      let total = 0;
      for (let offset = 0; registros.length < p.limite; ) {
        const pag = await c.tablas.listar(p.tabla, {
          filtros: filtrosConector(p.filtros),
          ...(p.orden.length ? { orden: p.orden } : {}),
          ...(p.campos.length ? { campos: p.campos } : {}),
          limite: Math.min(POR_PAGINA, p.limite - registros.length),
          offset,
        });
        registros.push(...pag.registros);
        total = pag.total;
        offset += pag.registros.length;
        if (!pag.hayMas || !pag.registros.length) break;
      }
      return { registros, total: Math.max(total, registros.length) };
    }
    case "busqueda": {
      const registros: Registro[] = [];
      let total: number | undefined;
      for (let offset = 0; registros.length < p.limite; ) {
        const pedir = Math.min(POR_PAGINA, p.limite - registros.length);
        const r = await ejecutarBusqueda(c, reglas, p.busqueda, p.tabla, p.variables, { limite: pedir, offset });
        registros.push(...(r.registros as Registro[]));
        total = r.total ?? total;
        offset += r.recibidos;
        // Velneo dio menos de lo pedido: no hay más.
        if (r.recibidos < pedir) break;
      }
      return { registros: registros.slice(0, p.limite), total: Math.max(total ?? 0, registros.length) };
    }
    case "leer":
      try {
        return { registro: await c.tablas.leer(p.tabla, claveDe(t(p.tabla), p.clave), p.campos.length ? { campos: p.campos } : {}) };
      } catch (e) {
        // No existe (o está fuera de las reglas de datos): «Si no existe», no un error.
        if (e instanceof VelneoError && e.status === 404) return { registro: null };
        throw e;
      }
    case "crear": {
      const r = await c.tablas.crear(p.tabla, p.valores);
      return { registro: r.registro ?? null };
    }
    case "modificar":
      await c.tablas.modificar(p.tabla, claveDe(t(p.tabla), p.clave), p.valores);
      return {};
    case "eliminar":
      await c.tablas.eliminar(p.tabla, claveDe(t(p.tabla), p.clave));
      return {};
    case "existe": {
      // Basta un registro y un campo (el de un filtro o la clave): la respuesta es mínima.
      const campo = p.filtros[0]?.campo ?? campoClaveDurable(t(p.tabla));
      const pag = await c.tablas.listar(p.tabla, { filtros: filtrosConector(p.filtros), ...(campo ? { campos: [campo] } : {}), limite: 1 });
      return { existe: pag.registros.length > 0 };
    }
  }
}

/**
 * Modificar o eliminar filas de una rejilla, de 4 en 4 (no bloquea Velneo con cientos a la vez). Las que fallan no
 * paran a las demás; al final, si alguna falló, error con cuántas y el primer motivo.
 */
export async function ejecutarFilas(c: ClienteVelneo, tablas: readonly TablaEsquema[], p: PeticionFilas): Promise<{ hechas: number }> {
  const t = tablas.find((x) => x.id === p.tabla);
  const fallos: string[] = [];
  let hechas = 0;
  const cola = [...p.claves];
  const trabajador = async () => {
    for (let k = cola.shift(); k !== undefined; k = cola.shift()) {
      try {
        if (p.valores) await c.tablas.modificar(p.tabla, claveDe(t, k), p.valores);
        else await c.tablas.eliminar(p.tabla, claveDe(t, k));
        hechas++;
      } catch (e) {
        fallos.push(`${String(k)}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, p.claves.length) }, trabajador));
  if (fallos.length) {
    const que = p.valores ? "modificar" : "eliminar";
    const mensaje = p.claves.length === 1 ? `No se pudo ${que}: ${fallos[0]!.replace(/^[^:]*: /, "")}` : `No se pudieron ${que} ${fallos.length} de ${p.claves.length} (${fallos[0]})`;
    throw new VelneoError({ status: 400, tipo: "filas", mensaje, metodo: p.valores ? "PATCH" : "DELETE", ruta: `data/tables/${p.tabla}`, codigo: undefined, campos: undefined, requestId: undefined, problema: undefined });
  }
  return { hechas };
}

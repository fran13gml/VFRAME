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

/**
 * «Interfaz: Procesar»: graba los cambios de cada ficha (cada una los suyos), por clave, de 4 en 4. Las que fallan no
 * paran a las demás; al final se informa de cuántas y de la primera.
 */
export async function grabarCambios(c: ClienteVelneo, tablas: readonly TablaEsquema[], tabla: string, cambios: { clave: string | number; valores: Record<string, string | number | boolean | null> }[]): Promise<{ hechas: number }> {
  const t = tablas.find((x) => x.id === tabla);
  const fallos: string[] = [];
  let hechas = 0;
  const cola = [...cambios];
  const trabajador = async () => {
    for (let x = cola.shift(); x !== undefined; x = cola.shift()) {
      try {
        await c.tablas.modificar(tabla, claveDe(t, x.clave), x.valores);
        hechas++;
      } catch (e) {
        fallos.push(`${String(x.clave)}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, cambios.length) }, trabajador));
  if (fallos.length) {
    const mensaje = cambios.length === 1 ? `No se pudo modificar: ${fallos[0]!.replace(/^[^:]*: /, "")}` : `No se pudieron modificar ${fallos.length} de ${cambios.length} (${fallos[0]})`;
    throw new VelneoError({ status: 400, tipo: "filas", mensaje, metodo: "PATCH", ruta: `data/tables/${tabla}`, codigo: undefined, campos: undefined, requestId: undefined, problema: undefined });
  }
  return { hechas };
}

/** «Interfaz: Procesar» por claves: lee cada ficha (los campos que usa la subrama), de 4 en 4. Las que ya no están, fuera. */
export async function leerFichas(c: ClienteVelneo, tablas: readonly TablaEsquema[], tabla: string, claves: (string | number)[], campos: string[]): Promise<{ clave: string | number; registro: Registro }[]> {
  const t = tablas.find((x) => x.id === tabla);
  const out = new Map<number, { clave: string | number; registro: Registro }>();
  const cola = claves.map((clave, n) => ({ clave, n }));
  const trabajador = async () => {
    for (let x = cola.shift(); x !== undefined; x = cola.shift()) {
      try {
        out.set(x.n, { clave: x.clave, registro: await c.tablas.leer(tabla, claveDe(t, x.clave), { campos }) });
      } catch (e) {
        if (!(e instanceof VelneoError && e.status === 404)) throw e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, claves.length) }, trabajador));
  return [...out.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
}

/** «Interfaz: Procesar» con «Eliminar ficha»: borra por clave, de 4 en 4; las que fallan no paran a las demás. */
export async function eliminarClaves(c: ClienteVelneo, tablas: readonly TablaEsquema[], tabla: string, claves: (string | number)[]): Promise<{ hechas: number }> {
  const t = tablas.find((x) => x.id === tabla);
  const fallos: string[] = [];
  let hechas = 0;
  const cola = [...claves];
  const trabajador = async () => {
    for (let k = cola.shift(); k !== undefined; k = cola.shift()) {
      try {
        await c.tablas.eliminar(tabla, claveDe(t, k));
        hechas++;
      } catch (e) {
        if (e instanceof VelneoError && e.status === 404) {
          hechas++; // ya no estaba: lo que se quería
          continue;
        }
        fallos.push(`${String(k)}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, claves.length) }, trabajador));
  if (fallos.length) {
    const mensaje = claves.length === 1 ? `No se pudo eliminar: ${fallos[0]!.replace(/^[^:]*: /, "")}` : `No se pudieron eliminar ${fallos.length} de ${claves.length} (${fallos[0]})`;
    throw new VelneoError({ status: 400, tipo: "filas", mensaje, metodo: "DELETE", ruta: `data/tables/${tabla}`, codigo: undefined, campos: undefined, requestId: undefined, problema: undefined });
  }
  return { hechas };
}

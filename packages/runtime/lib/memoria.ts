/**
 * Lecturas iguales, una sola vez por petición (AUDITORIA-PROPUESTAS §1).
 *
 * Dos componentes de la misma página que necesitan lo mismo de Velneo (dos indicadores con la misma fuente,
 * varios combos del mismo maestro, el contador de una pestaña y su lista…) comparten la petición: la segunda
 * espera a la primera. Cada uno recibe su copia (nadie puede estropear los datos de otro).
 *
 * Cualquier escritura (alta, modificación, baja) vacía la memoria: lo que se lee después de grabar siempre es de
 * Velneo. Los procesos NO la vacían: al pintar una página son fuentes de datos (gráficos, indicadores), y cada
 * acción del usuario que ejecuta un proceso es su propia petición, con su propia memoria.
 */
import type { ClienteVelneo } from "@velneo-builder/conector";

export type Memoria = Map<string, Promise<unknown>>;

const copia = <T>(v: T): T => (v === undefined || v === null ? v : structuredClone(v));

export function conMemoria(c: ClienteVelneo, memoria: Memoria | null): ClienteVelneo {
  if (!memoria) return c;
  const una = <T>(clave: string, leer: () => Promise<T>): Promise<T> => {
    let p = memoria.get(clave) as Promise<T> | undefined;
    if (!p) {
      p = leer();
      memoria.set(clave, p);
    }
    return p.then(copia);
  };
  const vaciar = () => memoria.clear();

  const base = c.tablas;
  const tablas = Object.create(base) as typeof base;
  Object.assign(tablas, {
    listar: (tabla: string, op?: object) => una(`L|${tabla}|${JSON.stringify(op ?? {})}`, () => base.listar(tabla, op)),
    leer: (tabla: string, clave: object, op?: object) => una(`R|${tabla}|${JSON.stringify(clave)}|${JSON.stringify(op ?? {})}`, () => base.leer(tabla, clave as never, op)),
    crear: (...a: Parameters<typeof base.crear>) => (vaciar(), base.crear(...a)),
    crearVarios: (...a: Parameters<typeof base.crearVarios>) => (vaciar(), base.crearVarios(...a)),
    modificar: (...a: Parameters<typeof base.modificar>) => (vaciar(), base.modificar(...a)),
    eliminar: (...a: Parameters<typeof base.eliminar>) => (vaciar(), base.eliminar(...a)),
  });
  const bb = c.busquedas;
  const busquedas = Object.create(bb) as typeof bb;
  Object.assign(busquedas, {
    ejecutar: (id: string, vars?: object, op?: object) => una(`B|${id}|${JSON.stringify(vars ?? {})}|${JSON.stringify(op ?? {})}`, () => bb.ejecutar(id, vars as never, op as never)),
  });
  const r = Object.create(c) as ClienteVelneo;
  Object.defineProperty(r, "tablas", { value: tablas, enumerable: true });
  Object.defineProperty(r, "busquedas", { value: busquedas, enumerable: true });
  return r;
}

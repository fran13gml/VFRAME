/**
 * Informes en el servidor (INFORMES-DISENO.md §5.1): parámetros de la URL validados por su tipo, y los datos de
 * cada fuente leídos con la clave del rol y sus reglas de datos (el cliente de Velneo ya va envuelto). Lo que se
 * recorre se lee entero hasta `limiteFilas`. Las fórmulas de las fuentes solo ven param, usuario y la sesión.
 */
import "server-only";
import { camposDeInforme, evaluarValor, esLista, esObjeto, comoValor, type ContextoValores, type DatosInforme, type Informe, type ParametroInforme } from "@velneo-builder/modelo";
import type { Filtro, Registro } from "@velneo-builder/conector";
import { mensajeError } from "./errores";
import type { AppEnEjecucion } from "./app";
import { filtroDe } from "./datos";
import { nuevaCacheMaestros, resolverMaestros } from "./maestros";
import { ejecutarBusqueda } from "./reglas";
import { campoClave, clienteVelneo, reglasDe, tablaEsquema } from "./velneo";

export interface ParametrosInforme {
  valores: Record<string, string | number | boolean | null>;
  /** Obligatorios sin valor (se preguntan). */
  faltan: string[];
  /** Los que llegaron con un valor que no vale para su tipo. */
  errores: Record<string, string>;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function convertir(p: ParametroInforme, crudo: string): { ok: true; v: string | number | boolean } | { ok: false; error: string } {
  const t = crudo.trim();
  switch (p.tipo) {
    case "numero": {
      const n = Number(t.replace(",", "."));
      return Number.isFinite(n) ? { ok: true, v: n } : { ok: false, error: "No es un número" };
    }
    case "fecha":
      return FECHA.test(t) && !Number.isNaN(Date.parse(t)) ? { ok: true, v: t } : { ok: false, error: "Fecha no válida (aaaa-mm-dd)" };
    case "booleano":
      return { ok: true, v: t === "1" || t === "true" || t === "si" || t === "sí" };
    default:
      return t.length <= 500 ? { ok: true, v: t } : { ok: false, error: "Demasiado largo" };
  }
}

/** Solo se aceptan los parámetros declarados; los que faltan toman su valor inicial (si lo tienen). */
export function parametrosDe(informe: Informe, query: Record<string, string>, ctx: ContextoValores): ParametrosInforme {
  const r: ParametrosInforme = { valores: {}, faltan: [], errores: {} };
  for (const [id, p] of Object.entries(informe.parametros)) {
    const crudo = query[id];
    if (crudo !== undefined && crudo !== "") {
      const c = convertir(p, crudo);
      if (c.ok) r.valores[id] = c.v;
      else {
        r.errores[id] = c.error;
        r.valores[id] = null;
      }
      continue;
    }
    let inicial: unknown = null;
    if (p.inicial && crudo === undefined) {
      try {
        inicial = evaluarValor(p.inicial, ctx);
      } catch {
        inicial = null;
      }
    }
    if (p.tipo === "fecha" && inicial instanceof Date) inicial = inicial.toISOString().slice(0, 10);
    r.valores[id] = inicial === undefined || inicial === "" ? null : (inicial as string | number | boolean | null);
    if ((r.valores[id] === null || crudo === "") && p.obligatorio) r.faltan.push(id);
  }
  return r;
}

const vacio = (v: unknown) => v === undefined || v === null || v === "";

/** Lee todas las fuentes del informe. Un fallo en una fuente no tumba las demás (sale como aviso). */
export async function datosDeInforme(app: AppEnEjecucion, informe: Informe, ctx: ContextoValores & { usuario: { rol: string } }): Promise<DatosInforme> {
  const velneo = clienteVelneo(app, ctx.usuario.rol, ctx);
  const reglas = reglasDe(app, ctx.usuario.rol, ctx);
  const usados = camposDeInforme(informe);
  const cache = nuevaCacheMaestros();
  const valor = (v: unknown) => evaluarValor(v as string, ctx);
  const entradas = await Promise.all(
    Object.entries(informe.datos).map(async ([id, f]): Promise<[string, DatosInforme[string]]> => {
      const recorre = id === informe.recorre;
      const limite = informe.limiteFilas;
      const campos = new Set(recorre ? usados.fila : (usados.fuentes[id] ?? []));
      try {
        if (f.tipo === "lista" || f.tipo === "registro") {
          const clave = campoClave(tablaEsquema(app, f.tabla));
          if (clave) campos.add(clave);
          const directos = [...campos].filter((c) => !c.includes("."));
          for (const c of campos) if (c.includes(".")) directos.push(c.split(".")[0]!);
          const pedir = Array.isArray(f.campos) ? [...new Set([...f.campos, ...directos])] : [...new Set(directos)];
          let filas: Registro[] = [];
          let recortado = false;
          if (f.tipo === "lista") {
            const filtros = f.filtros.map((x) => filtroDe(x, ctx)).filter((x): x is Filtro => x !== null);
            const max = recorre ? limite : Math.min(limite, f.pagina);
            for await (const r of velneo.tablas.recorrer(f.tabla, { campos: pedir, filtros, orden: f.orden, limite: Math.min(500, max + 1) })) {
              if (filas.length >= max) {
                recortado = true;
                break;
              }
              filas.push(r);
            }
          } else {
            const v = valor(f.clave);
            const campo = f.campoClave ?? clave;
            const reg = vacio(v) ? null : campo ? await velneo.tablas.leer(f.tabla, { partes: { [campo]: v as string | number } }, { campos: pedir }) : await velneo.tablas.leer(f.tabla, { dir: Number(v) }, { campos: pedir });
            filas = reg ? [reg] : [];
          }
          await resolverMaestros(velneo, app, f.tabla, filas as Record<string, unknown>[], [...campos].filter((c) => c.includes(".")), cache);
          return [id, f.tipo === "registro" ? { registro: filas[0] ?? null } : { filas, recortado }];
        }
        if (f.tipo === "busqueda") {
          const vars = Object.fromEntries(
            Object.entries(f.variables)
              .map(([k, v]) => [k, valor(v)] as const)
              .filter((e): e is readonly [string, string | number | boolean] => !vacio(e[1]) && typeof e[1] !== "object"),
          );
          const filas: Registro[] = [];
          let offset = 0;
          let recortado = false;
          for (;;) {
            const p = await ejecutarBusqueda(velneo, reglas, f.busqueda, f.tabla ?? null, vars, { limite: 500, offset });
            filas.push(...p.registros);
            offset += p.recibidos;
            if (filas.length >= limite) {
              recortado = filas.length > limite || p.hayMas;
              filas.length = Math.min(filas.length, limite);
              break;
            }
            if (!p.hayMas || !p.recibidos) break;
          }
          if (f.tabla) await resolverMaestros(velneo, app, f.tabla, filas as Record<string, unknown>[], [...campos].filter((c) => c.includes(".")), cache);
          return [id, { filas, recortado }];
        }
        // Proceso: su variable de salida es un JSON (lista u objeto). La seguridad la pone el perfil del rol en Velneo.
        const args = Object.fromEntries(Object.entries(f.variables).map(([k, v]) => [k, (() => {
          const x = valor(v);
          return x === undefined ? null : typeof x === "object" && x !== null ? JSON.stringify(x) : x;
        })()]));
        const r = await velneo.procesos.ejecutar(f.proceso, args as Record<string, string | number | boolean | null>);
        const crudo = r.variables[f.salida];
        let json: unknown = crudo;
        if (typeof crudo === "string") {
          try {
            json = JSON.parse(crudo);
          } catch {
            return [id, { error: `El proceso ${f.proceso} no devolvió un JSON en ${f.salida}` }];
          }
        }
        const v = comoValor(json);
        if (esLista(v)) {
          const filas = v.filter(esObjeto) as Registro[];
          return [id, { filas: filas.slice(0, limite), recortado: filas.length > limite }];
        }
        return [id, esObjeto(v) ? { registro: v as Registro } : { error: `${f.salida} no es una lista ni un objeto` }];
      } catch (e) {
        return [id, { error: mensajeError(e, "No se pudieron leer los datos") }];
      }
    }),
  );
  return Object.fromEntries(entradas);
}

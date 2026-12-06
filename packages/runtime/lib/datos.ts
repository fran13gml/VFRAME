/** Carga de las fuentes de datos de una página. */
import "server-only";
import { VelneoError, type Filtro, type Pagina as PaginaDatos, type Registro } from "@velneo-builder/conector";
import { evaluar, referencias, type ContextoExpresion, type Fuente, type Nodo, type Pagina } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";
import { campoClave, clienteVelneo, tablaEsquema } from "./velneo";

export interface DatosFuente {
  tabla: string | null;
  campoClave: string | null;
  pagina?: PaginaDatos<Registro>;
  registro?: Registro | null;
  error?: string;
}

/** Campos que la página usa de cada fuente (para `campos: "auto"`). */
export function camposUsados(pagina: Pagina): Map<string, Set<string>> {
  const usados = new Map<string, Set<string>>();
  const anadir = (fuente: string, campo: string) => {
    let s = usados.get(fuente);
    if (!s) usados.set(fuente, (s = new Set()));
    s.add(campo);
  };
  const recogerFila = (fuente: string, valor: unknown) => {
    if (typeof valor === "string") {
      for (const r of referencias(valor).validas) {
        if (r.origen === "fila") anadir(fuente, r.ruta[0]!);
      }
    } else if (valor && typeof valor === "object") {
      for (const v of Object.values(valor)) recogerFila(fuente, v);
    }
  };
  const visitar = (n: Nodo) => {
    if (n.tipo === "rejilla" && n.props) {
      const fuente = String(n.props.fuente);
      for (const c of (n.props.columnas as (string | { campo: string })[]) ?? []) anadir(fuente, typeof c === "string" ? c : c.campo);
      recogerFila(fuente, n.props.accionesFila);
    }
    for (const h of n.hijos ?? []) visitar(h);
  };
  visitar(pagina.raiz);
  return usados;
}

function filtroDe(f: { campo: string; op: string; valor?: unknown }, ctx: ContextoExpresion): Filtro | null {
  if (f.op === "empty" || f.op === "notEmpty") return { campo: f.campo, op: f.op };
  if (f.op === "between" && Array.isArray(f.valor)) {
    const a = evaluar(f.valor[0], ctx);
    const b = evaluar(f.valor[1], ctx);
    if (a === undefined || a === null || a === "" || b === undefined || b === null || b === "") return null;
    return { campo: f.campo, op: "between", valor: [a as string | number, b as string | number] };
  }
  const v = evaluar(f.valor as string, ctx);
  // Un filtro cuyo valor queda vacío se omite (búsquedas opcionales).
  if (v === undefined || v === null || v === "") return null;
  return { campo: f.campo, op: f.op as Exclude<Filtro["op"], "between" | "empty" | "notEmpty">, valor: v as string | number | boolean };
}

export async function cargarFuentes(
  app: AppEnEjecucion,
  pagina: Pagina,
  ctx: ContextoExpresion,
  numeroPagina: (fuente: string) => number,
): Promise<Record<string, DatosFuente>> {
  const velneo = clienteVelneo(app);
  const usados = camposUsados(pagina);
  const entradas = await Promise.all(
    Object.entries(pagina.fuentes).map(async ([nombre, f]: [string, Fuente]): Promise<[string, DatosFuente]> => {
      const tabla = f.tipo === "busqueda" ? null : f.tabla;
      const clave = campoClave(tabla ? tablaEsquema(app, tabla) : undefined);
      const campos = f.tipo !== "busqueda" && Array.isArray(f.campos) ? new Set(f.campos) : new Set(usados.get(nombre) ?? []);
      if (clave) campos.add(clave);
      const datos: DatosFuente = { tabla, campoClave: clave };
      try {
        if (f.tipo === "lista") {
          const n = numeroPagina(nombre);
          datos.pagina = await velneo.tablas.listar(f.tabla, {
            campos: [...campos],
            orden: f.orden,
            filtros: f.filtros.map((x) => filtroDe(x, ctx)).filter((x): x is Filtro => x !== null),
            limite: f.pagina,
            offset: (n - 1) * f.pagina,
          });
        } else if (f.tipo === "busqueda") {
          const n = numeroPagina(nombre);
          const vars = Object.fromEntries(
            Object.entries(f.variables)
              .map(([k, v]) => [k, evaluar(v, ctx)] as const)
              .filter((e): e is readonly [string, string | number | boolean] => e[1] !== undefined && e[1] !== null),
          );
          datos.pagina = await velneo.busquedas.ejecutar(f.busqueda, vars, { limite: f.pagina, offset: (n - 1) * f.pagina });
        } else {
          const valor = evaluar(f.clave, ctx);
          if (valor === undefined || valor === null || valor === "") datos.registro = null;
          else {
            const campo = f.campoClave ?? clave;
            datos.registro = campo
              ? await velneo.tablas.leer(f.tabla, { partes: { [campo]: valor as string | number } }, { campos: [...campos] })
              : await velneo.tablas.leer(f.tabla, { dir: Number(valor) }, { campos: [...campos] });
          }
        }
      } catch (e) {
        datos.error = e instanceof VelneoError ? `Velneo ${e.status || ""}: ${e.mensaje}` : e instanceof Error ? e.message : String(e);
      }
      return [nombre, datos];
    }),
  );
  return Object.fromEntries(entradas);
}

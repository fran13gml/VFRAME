/**
 * Renderizado de nodos (Server Components). Cada `tipo` del modelo se asocia a un componente React.
 * Para añadir un componente: declararlo en @velneo-builder/modelo y registrarlo aquí (extensibilidad uniforme).
 */
import type { ReactNode } from "react";
import type { CampoEsquema } from "@velneo-builder/conector";
import type { Nodo, Pagina } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import type { DatosFuente } from "@/lib/datos";
import { tablaEsquema } from "@/lib/velneo";
import { BotonAccion } from "./BotonAccion";
import { alineacion, formatear } from "./formato";

export interface ContextoRender {
  app: AppEnEjecucion;
  pagina: Pagina;
  datos: Record<string, DatosFuente>;
  /** Parámetros de la URL actual (para la paginación). */
  query: Record<string, string>;
}

type ComponenteRuntime = (p: { nodo: Nodo; ctx: ContextoRender }) => ReactNode | Promise<ReactNode>;

const componentes: Record<string, ComponenteRuntime> = {
  seccion: Seccion,
  texto: Texto,
  rejilla: Rejilla,
};

export function Renderizar({ nodo, ctx }: { nodo: Nodo; ctx: ContextoRender }) {
  const C = componentes[nodo.tipo];
  if (!C) return <div className="aviso aviso-error">Componente sin implementar en el runtime: {nodo.tipo}</div>;
  return <C nodo={nodo} ctx={ctx} />;
}

function Hijos({ nodo, ctx }: { nodo: Nodo; ctx: ContextoRender }) {
  return (
    <>
      {(nodo.hijos ?? []).map((h) => (
        <Renderizar key={h.id} nodo={h} ctx={ctx} />
      ))}
    </>
  );
}

function Seccion({ nodo, ctx }: { nodo: Nodo; ctx: ContextoRender }) {
  const titulo = nodo.props?.titulo as string | undefined;
  return (
    <section className="seccion" data-nodo={nodo.id}>
      {titulo && <h2>{titulo}</h2>}
      <Hijos nodo={nodo} ctx={ctx} />
    </section>
  );
}

function Texto({ nodo }: { nodo: Nodo }) {
  const estilo = (nodo.props?.estilo as string) ?? "normal";
  const texto = String(nodo.props?.texto ?? "");
  if (estilo === "titulo") return <h1 data-nodo={nodo.id}>{texto}</h1>;
  if (estilo === "subtitulo") return <h3 data-nodo={nodo.id}>{texto}</h3>;
  return (
    <p className={estilo === "nota" ? "nota" : undefined} data-nodo={nodo.id}>
      {texto}
    </p>
  );
}

interface PropsRejilla {
  fuente: string;
  columnas: (string | { campo: string; titulo?: string; ancho?: number })[];
  accionesFila?: { id: string; texto: string }[];
  miniaturas?: boolean;
}

function Rejilla({ nodo, ctx }: { nodo: Nodo; ctx: ContextoRender }) {
  const p = nodo.props as unknown as PropsRejilla;
  const datos = ctx.datos[p.fuente];
  if (!datos) return <div className="aviso aviso-error">Fuente inexistente: {p.fuente}</div>;
  if (datos.error) return <div className="aviso aviso-error">{datos.error}</div>;
  const pagina = datos.pagina;
  if (!pagina) return null;

  const tabla = datos.tabla ? tablaEsquema(ctx.app, datos.tabla) : undefined;
  const cols = p.columnas.map((c) => {
    const campo = typeof c === "string" ? c : c.campo;
    const def: CampoEsquema | undefined = tabla?.campos.find((x) => x.id === campo);
    return { campo, def, titulo: (typeof c === "object" && c.titulo) || def?.nombre || campo };
  });
  const acciones = p.accionesFila ?? [];
  const limite = pagina.limite || 1;
  const actual = Math.floor(pagina.offset / limite) + 1;
  const totalPaginas = Math.max(1, Math.ceil(pagina.total / limite));
  const enlace = (n: number) => {
    const q = new URLSearchParams(ctx.query);
    q.set(`${p.fuente}.p`, String(n));
    return `?${q.toString()}`;
  };

  return (
    <div className="rejilla" data-nodo={nodo.id}>
      <table>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.campo} style={{ textAlign: alineacion(c.def) }}>
                {c.titulo}
              </th>
            ))}
            {acciones.length > 0 && <th />}
          </tr>
        </thead>
        <tbody>
          {pagina.registros.length === 0 && (
            <tr>
              <td colSpan={cols.length + 1} className="vacio">
                Sin registros
              </td>
            </tr>
          )}
          {pagina.registros.map((fila) => {
            const clave = datos.campoClave ? String(fila[datos.campoClave]) : `dir:${fila._dir}`;
            return (
              <tr key={fila._dir}>
                {cols.map((c) => {
                  const v = fila[c.campo];
                  const esObjeto = c.def?.tipo === "objeto" || c.def?.tipo === "imagen";
                  return (
                    <td key={c.campo} style={{ textAlign: alineacion(c.def) }}>
                      {esObjeto ? (
                        v && p.miniaturas !== false && datos.campoClave ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            className="miniatura"
                            loading="lazy"
                            alt={c.titulo}
                            src={`/api/objeto/${datos.tabla}/${encodeURIComponent(clave)}/${c.campo}`}
                          />
                        ) : v ? (
                          "●"
                        ) : (
                          ""
                        )
                      ) : (
                        formatear(v, c.def)
                      )}
                    </td>
                  );
                })}
                {acciones.length > 0 && (
                  <td className="acciones">
                    {acciones.map((a) => (
                      <BotonAccion key={a.id} pagina={ctx.pagina.id} nodo={nodo.id} accion={a.id} clave={clave} texto={a.texto} />
                    ))}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <nav className="paginacion">
        <span>
          {pagina.total} registros · página {actual} de {totalPaginas}
        </span>
        {actual > 1 && <a href={enlace(actual - 1)}>‹ Anterior</a>}
        {pagina.hayMas && <a href={enlace(actual + 1)}>Siguiente ›</a>}
      </nav>
    </div>
  );
}

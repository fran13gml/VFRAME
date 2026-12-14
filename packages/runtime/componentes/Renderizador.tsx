/**
 * Renderizado de nodos (Server Components). Cada `tipo` del modelo se asocia a un componente React.
 * Para añadir un componente: declararlo en @velneo-builder/modelo y registrarlo aquí (extensibilidad uniforme).
 */
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import type { CampoEsquema, Registro, TablaEsquema } from "@velneo-builder/conector";
import { clasesLayout, estiloCelda, estiloLayout, type PropsLayout, clavePreferencias, columnasEfectivas, controlPorTipo, cumpleResaltado, PreferenciasRejilla, puedeCompartir, puedeExportar, type ConfigPersonalizacion, estadoAccionFila, estadoNodo, paramRejilla, paramVista, vistaActiva, vistasVisibles, type VistaDecl, type ConfigFiltrosRejilla, type AccionFila, type ContextoValores, type EstadoNodo, type EstadoPadre, type Nodo, type Pagina } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import type { DatosFuente } from "@/lib/datos";
import { tablaEsquema } from "@/lib/velneo";
import { TIPOS_EDITABLES, valorControl } from "@/lib/fichas";
import { BarraRejilla, type FiltroBarra } from "./BarraRejilla";
import { FormularioBusqueda } from "./FormularioBusqueda";
import { BotonAccion } from "./BotonAccion";
import { ObjetoCelda } from "./ObjetoCelda";
import { CasillaFila, CasillaTodas, SeleccionRejilla } from "./SeleccionRejilla";
import { AsaAncho, PanelColumnas, PersonalizacionRejilla } from "./PersonalizacionRejilla";
import { contextoPersonalizacion, vistasDisponibles } from "@/lib/personalizacion";
import { MisVistas } from "./MisVistas";
import { FijarColumnas } from "./FijarColumnas";
import { FiltroCabecera } from "./FiltroCabecera";
import { BotonPagina } from "./BotonPagina";
import { FormularioCliente } from "./FormularioCliente";
import { Controlado } from "./eventos/Controlado";
import { alineacion, formatear } from "./formato";

export interface ContextoRender {
  app: AppEnEjecucion;
  pagina: Pagina;
  datos: Record<string, DatosFuente>;
  /** Parámetros de la URL actual (para la paginación). */
  query: Record<string, string>;
  /** Contexto de las fórmulas (param, usuario, zona horaria). */
  valores: ContextoValores & { usuario: { rol: string } };
  /** Lo que el nodo hereda de su padre: roles, activo, solo lectura. */
  padre: EstadoPadre;
  /** Camino de la URL actual (lo reenvían botones y fichas para que el servidor recalcule los parámetros). */
  camino: string;
  /** Preferencias del usuario (clave → valor): rejillas personalizadas. */
  preferencias?: Record<string, unknown>;
  /** Vistas compartidas (clave → lista). */
  compartidas?: Record<string, unknown>;
  /** Lienzo del editor (modo diseño): enseñar también lo oculto por «visible si», marcado. */
  diseno?: { ocultos: boolean };
  /** Dentro de un formulario: su tabla y el registro (null en un alta). */
  formulario?: { tabla: TablaEsquema | undefined; registro: Registro | null };
}

type ComponenteRuntime = (p: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) => ReactNode | Promise<ReactNode>;

/** Clases CSS de las propiedades comunes de pantalla. */
function clases(base: string, e: EstadoNodo): string {
  return [base, e.variante && `variante-${e.variante}`, !e.activo && "inactivo"].filter(Boolean).join(" ");
}

const componentes: Record<string, ComponenteRuntime> = {
  layout: Layout,
  seccion: Seccion,
  texto: Texto,
  rejilla: Rejilla,
  formulario: Formulario,
  campo: Campo,
  boton: Boton,
};

/**
 * Pinta un nodo aplicando las propiedades comunes. Sin el rol, el nodo y sus hijos NO se envían al navegador
 * (seguridad, en el servidor). Con visibleSi falso no se pinta; con activoSi falso se pinta inactivo.
 */
export function Renderizar({ nodo, ctx }: { nodo: Nodo; ctx: ContextoRender }) {
  const estado = estadoNodo(nodo, ctx.padre, ctx.valores);
  if (!estado.permitido) return null;
  // En el lienzo, lo oculto por «visible si» se puede enseñar (rayado) para poder diseñarlo.
  const oculto = !estado.visible;
  if (oculto && !ctx.diseno?.ocultos) return null;
  const C = componentes[nodo.tipo];
  if (!C) return <div className="aviso aviso-error">Componente sin implementar en el runtime: {nodo.tipo}</div>;
  const hijo: ContextoRender = { ...ctx, padre: { roles: estado.roles, activo: estado.activo, soloLectura: estado.soloLectura } };
  const contenido = (
    <Controlado id={nodo.id}>
      <C nodo={nodo} ctx={hijo} estado={estado} />
    </Controlado>
  );
  return oculto ? <div className="vf-oculto-diseno">{contenido}</div> : contenido;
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

/** Layout (LIENZO.md): reparte los hijos como los layouts de Velneo; cada hijo, en su celda con su tamaño. */
function Layout({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as PropsLayout;
  const tipo = p.tipo ?? "vertical";
  return (
    <div className={`${clasesLayout(p)} ${clases("", estado)}`.trim()} style={estiloLayout(p)} data-nodo={nodo.id} aria-disabled={!estado.activo || undefined}>
      {(nodo.hijos ?? []).map((h) => (
        <div key={h.id} className="vf-celda" data-celda={h.id} style={estiloCelda(tipo, h.tamano, h.posicion)}>
          <Renderizar nodo={h} ctx={ctx} />
        </div>
      ))}
    </div>
  );
}

function Seccion({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const titulo = nodo.props?.titulo as string | undefined;
  return (
    <section className={clases("seccion", estado)} data-nodo={nodo.id} aria-disabled={!estado.activo || undefined}>
      {titulo && <h2>{titulo}</h2>}
      <Hijos nodo={nodo} ctx={ctx} />
    </section>
  );
}

function Texto({ nodo, estado }: { nodo: Nodo; estado: EstadoNodo }) {
  const estilo = (nodo.props?.estilo as string) ?? "normal";
  const texto = String(nodo.props?.texto ?? "");
  if (estilo === "titulo") return <h1 className={clases("", estado) || undefined} data-nodo={nodo.id}>{texto}</h1>;
  if (estilo === "subtitulo") return <h3 className={clases("", estado) || undefined} data-nodo={nodo.id}>{texto}</h3>;
  return (
    <p className={clases(estilo === "nota" ? "nota" : "", estado) || undefined} data-nodo={nodo.id}>
      {texto}
    </p>
  );
}

interface PropsRejilla {
  fuente: string;
  columnas: (string | { campo: string; titulo?: string; ancho?: number })[];
  accionesFila?: AccionFila[];
  miniaturas?: boolean;
  busquedaRapida?: ConfigFiltrosRejilla["busquedaRapida"];
  filtrosUsuario?: ConfigFiltrosRejilla["filtrosUsuario"];
  ordenUsuario?: string[];
  textoVistaPrincipal?: string;
  vistas?: VistaDecl[];
  seleccion?: "ninguna" | "una" | "varias";
  variableSeleccion?: string;
}

function Rejilla({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p0 = nodo.props as unknown as PropsRejilla;
  // Vistas: la elegida en la URL manda (solo se han cargado sus datos).
  const vistas = vistasVisibles(p0, ctx.valores.usuario.rol);
  const vista = vistaActiva(p0, ctx.query, ctx.valores.usuario.rol);
  const p = { ...p0, fuente: vista.fuente };
  const enlaceVista = (id: string) => {
    const q = new URLSearchParams(ctx.query);
    if (id) q.set(paramVista(p0.fuente), id);
    else q.delete(paramVista(p0.fuente));
    q.delete(paramRejilla.pagina(vista.fuente));
    const s = q.toString();
    return s ? `?${s}` : ctx.camino;
  };
  const pestanas =
    vistas.length > 1 ? (
      <nav className="vistas-rejilla" aria-label="Vistas">
        {vistas.map((v) => (
          <Link key={v.id || "principal"} href={enlaceVista(v.id)} scroll={false} className={v.id === vista.id ? "activa" : undefined} aria-current={v.id === vista.id ? "page" : undefined}>
            {v.texto}
          </Link>
        ))}
      </nav>
    ) : null;
  const datos = ctx.datos[p.fuente];
  if (!datos) return <div className="aviso aviso-error">Fuente inexistente: {p.fuente}</div>;
  if (datos.error)
    return (
      <div className={clases("rejilla", estado)} data-nodo={nodo.id}>
        {pestanas}
        <div className="aviso aviso-error">{datos.error}</div>
      </div>
    );
  const pagina = datos.pagina;
  // Formulario de búsqueda: las variables de la búsqueda de Velneo que se preguntan al usuario.
  const formBusqueda =
    datos.busqueda && datos.busqueda.elementos.length > 0 ? (
      <Suspense>
        <FormularioBusqueda fuente={p.fuente} elementos={datos.busqueda.elementos} valores={datos.busqueda.valores} avisos={datos.busqueda.avisos} />
      </Suspense>
    ) : null;
  if (!pagina) {
    if (!datos.busqueda) return null;
    const faltan = datos.busqueda.faltan;
    return (
      <div className={clases("rejilla", estado)} data-nodo={nodo.id}>
        {pestanas}
        {formBusqueda}
        <div className="rejilla-espera">{faltan.length ? `Rellena ${faltan.join(", ")} para buscar.` : "Escribe lo que buscas y pulsa Intro."}</div>
      </div>
    );
  }

  const tabla = datos.tabla ? tablaEsquema(ctx.app, datos.tabla) : undefined;
  // Personalización del usuario (PERSONALIZACION-REJILLA): el servidor recalcula lo que puede ver.
  const rol = ctx.valores.usuario.rol;
  const cx = contextoPersonalizacion(ctx.app, ctx.pagina, nodo, rol, ctx.query);
  const prefsLeidas = PreferenciasRejilla.safeParse(ctx.preferencias?.[clavePreferencias(ctx.pagina.id, nodo.id)] ?? null);
  const prefs = prefsLeidas.success ? prefsLeidas.data : null;
  const efectivas = columnasEfectivas(cx.declaradas, prefs, cx.anadibles, cx.nivel);
  const tituloDe = (campo: string, titulo?: string) => titulo || tabla?.campos.find((x) => x.id === campo)?.nombre || campo;
  const cols = efectivas.map((c) => {
    const def: CampoEsquema | undefined = tabla?.campos.find((x) => x.id === c.campo);
    return { campo: c.campo, def, titulo: tituloDe(c.campo, c.titulo), ancho: c.ancho, anadida: c.anadida, formato: c.formato, ajustar: c.ajustar, total: c.total };
  });
  const personalizable = cx.nivel !== "ninguna";
  const panelColumnas = personalizable ? (
    <PanelColumnas
      nivel={cx.nivel}
      visibles={cols.map((c) => ({ campo: c.campo, titulo: c.titulo, declarada: !c.anadida, tipo: c.def?.tipo }))}
      ocultas={cx.declaradas.filter((d) => !cols.some((c) => c.campo === d.campo)).map((d) => ({ campo: d.campo, titulo: tituloDe(d.campo, d.titulo), declarada: true }))}
      anadibles={cx.anadibles.filter((a) => !cols.some((c) => c.campo === a)).map((a) => ({ campo: a, titulo: `${tituloDe(a)} (${a})` }))}
    />
  ) : null;
  // Acciones de fila: las que el rol no puede usar no se envían (seguridad).
  const acciones = (p.accionesFila ?? []).filter((a) => estadoAccionFila(a, estado.roles, { ...ctx.valores, fila: {} }).permitido);
  const limite = pagina.limite || 1;
  const actual = Math.floor(pagina.offset / limite) + 1;
  const totalPaginas = Math.max(1, Math.ceil(pagina.total / limite));
  const enlace = (n: number) => {
    const q = new URLSearchParams(ctx.query);
    q.set(`${p.fuente}.p`, String(n));
    return `?${q.toString()}`;
  };

  // Filtros del usuario: solo en fuentes de lista (una búsqueda de Velneo solo filtra con sus variables).
  const esLista = ctx.pagina.fuentes[p.fuente]?.tipo === "lista";
  const nombreCampo = (c: string) => tabla?.campos.find((x) => x.id === c)?.nombre ?? c;
  const busqueda = esLista ? (p.busquedaRapida ?? []).filter((c) => tabla?.campos.some((x) => x.id === c)).map((c) => ({ campo: c, titulo: nombreCampo(c) })) : [];
  const filtros: FiltroBarra[] = esLista
    ? (p.filtrosUsuario ?? []).flatMap((fu) => {
        const f = typeof fu === "string" ? { campo: fu } : fu;
        const def = tabla?.campos.find((x) => x.id === f.campo);
        const control = f.control ?? (def ? controlPorTipo(def.tipo) : null);
        return def && control ? [{ campo: f.campo, titulo: f.titulo || def.nombre || f.campo, control, tipo: def.tipo }] : [];
      })
    : [];
  // Personalizable: cualquier columna visible filtrable se filtra desde la cabecera y se ordena (lo vuelve a
  // comprobar el servidor en filtrosUsuarioDePagina).
  const visiblesFiltrables = esLista && personalizable ? cols.filter((c) => c.def && controlPorTipo(c.def.tipo)).map((c) => c.campo) : [];
  const ordenables = new Set(esLista ? [...(p.ordenUsuario ?? []), ...visiblesFiltrables] : []);
  const filtroDeCabecera = new Map<string, FiltroBarra>();
  for (const f of filtros) filtroDeCabecera.set(f.campo, f);
  for (const c of cols) {
    if (!visiblesFiltrables.includes(c.campo) || filtroDeCabecera.has(c.campo)) continue;
    filtroDeCabecera.set(c.campo, { campo: c.campo, titulo: c.titulo, control: controlPorTipo(c.def!.tipo)!, tipo: c.def!.tipo });
  }
  const filtroActivo = (campo: string) => Object.keys(ctx.query).some((k) => k === paramRejilla.filtro(p.fuente, campo) || k.startsWith(`${paramRejilla.filtro(p.fuente, campo)}.`));
  const vistasUsuario = personalizable ? vistasDisponibles(clavePreferencias(ctx.pagina.id, nodo.id), ctx.preferencias ?? {}, ctx.compartidas ?? {}, rol) : null;
  const yo = (ctx.valores.usuario as { id?: string }).id ?? "";
  const todasCompartidas = personalizable ? (Array.isArray(ctx.compartidas?.[clavePreferencias(ctx.pagina.id, nodo.id)]) ? (ctx.compartidas![clavePreferencias(ctx.pagina.id, nodo.id)] as { id: string; autor: string; roles: string[]; nombre: string }[]) : []) : [];
  const ordenActual = ctx.query[paramRejilla.orden(p.fuente)] ?? "";
  /** Clic en la cabecera: ascendente → descendente → sin orden (el de la fuente). */
  const enlaceOrden = (campo: string) => {
    const q = new URLSearchParams(ctx.query);
    const sig = ordenActual === campo ? `-${campo}` : ordenActual === `-${campo}` ? null : campo;
    if (sig) q.set(paramRejilla.orden(p.fuente), sig);
    else q.delete(paramRejilla.orden(p.fuente));
    q.delete(paramRejilla.pagina(p.fuente));
    const s = q.toString();
    return s ? `?${s}` : ctx.camino;
  };
  const usuario = datos.usuario;
  // Selección: hace falta la clave del registro (nunca el _dir).
  const conSeleccion = (p0.seleccion ?? "ninguna") !== "ninguna" && !!datos.campoClave;

  // Tanda C: aspecto del usuario, totales de la página, resaltado y exportar.
  const conTotales = cols.some((c) => c.total && c.def?.tipo === "numero");
  const reglas = cx.nivel !== "ninguna" ? (prefs?.resaltados ?? []) : [];
  const claseResaltado = (fila: Record<string, unknown>) => {
    const r = reglas.find((x) => cumpleResaltado(x, fila));
    return r ? `resaltado-${r.color}` : undefined;
  };
  const exportable = puedeExportar(p0 as ConfigPersonalizacion, rol) && cols.length > 0;
  const enlaceExportar = `/api/exportar?${new URLSearchParams({ ...ctx.query, _pagina: ctx.pagina.id, _nodo: nodo.id, _camino: ctx.camino }).toString()}`;
  const densidad = cx.nivel !== "ninguna" && prefs?.densidad && prefs.densidad !== "normal" ? ` densidad-${prefs.densidad}` : "";
  const rejilla = (
    <div className={clases("rejilla", estado) + densidad} data-nodo={nodo.id}>
      {pestanas}
      {formBusqueda}
      <div className="herramientas-rejilla">
        {(busqueda.length > 0 || filtros.length > 0) && (
          <Suspense>
            <BarraRejilla fuente={p.fuente} busqueda={busqueda} filtros={filtros} activos={usuario?.activos ?? []} avisos={usuario?.avisos ?? []} />
          </Suspense>
        )}
        {vistasUsuario && (
          <Suspense>
            <MisVistas
              pagina={ctx.pagina.id}
              nodo={nodo.id}
              mias={vistasUsuario.mias.map((v) => ({ id: v.id, nombre: v.nombre }))}
              compartidas={[
                ...vistasUsuario.compartidas.map((v) => ({ id: v.id, nombre: v.nombre, autor: v.autor === yo ? "" : v.autor, roles: v.roles, mia: v.autor === yo })),
                // Las mías compartidas con roles que no son el mío (para «Dejar de compartir»).
                ...todasCompartidas.filter((v) => v.autor === yo && !vistasUsuario.compartidas.some((x) => x.id === v.id)).map((v) => ({ id: v.id, nombre: v.nombre, autor: "", roles: v.roles, mia: true })),
              ]}
              porDefecto={vistasUsuario.porDefecto}
              puedeCompartir={puedeCompartir(p0 as ConfigPersonalizacion, rol)}
              roles={ctx.app.app.roles.map((r) => ({ id: r.id, nombre: r.nombre }))}
            />
          </Suspense>
        )}
        {exportable && (
          <a className="boton boton-secundario exportar" href={enlaceExportar} download>
            Exportar
          </a>
        )}
        {panelColumnas}
      </div>
      <SeleccionRejilla
        control={nodo.id}
        modo={p0.seleccion ?? "ninguna"}
        variable={p0.variableSeleccion ?? null}
        claves={datos.campoClave ? pagina.registros.map((r) => r[datos.campoClave!] as string | number) : []}
      >
      <div className="rejilla-tabla">
      <table>
        <thead>
          <tr>
            {conSeleccion && (
              <th className="col-seleccion">
                <CasillaTodas />
              </th>
            )}
            {cols.map((c) => {
              const dir = ordenActual === c.campo ? "ascending" : ordenActual === `-${c.campo}` ? "descending" : undefined;
              return (
                <th key={c.campo} data-col={c.campo} style={{ textAlign: alineacion(c.def), ...(c.ancho ? { width: c.ancho, minWidth: c.ancho } : {}) }} aria-sort={dir}>
                  {ordenables.has(c.campo) ? (
                    <Link className="orden" href={enlaceOrden(c.campo)} title="Ordenar" scroll={false}>
                      {c.titulo} <span aria-hidden>{dir === "ascending" ? "▲" : dir === "descending" ? "▼" : "↕"}</span>
                    </Link>
                  ) : (
                    c.titulo
                  )}
                  {filtroDeCabecera.has(c.campo) && (
                    <Suspense>
                      <FiltroCabecera f={filtroDeCabecera.get(c.campo)!} fuente={p.fuente} activo={filtroActivo(c.campo)} />
                    </Suspense>
                  )}
                  {personalizable && <AsaAncho campo={c.campo} />}
                </th>
              );
            })}
            {acciones.length > 0 && <th />}
          </tr>
        </thead>
        <tbody>
          {pagina.registros.length === 0 && (
            <tr>
              <td colSpan={cols.length + 1 + (conSeleccion ? 1 : 0)} className="vacio">
                {usuario?.activos.length ? "Ningún registro cumple los filtros" : "Sin registros"}
              </td>
            </tr>
          )}
          {pagina.registros.map((fila, indiceFila) => {
            const clave = datos.campoClave ? String(fila[datos.campoClave]) : `dir:${fila._dir}`;
            return (
              <tr key={fila._dir} className={claseResaltado(fila)}>
                {conSeleccion && (
                  <td className="col-seleccion">
                    <CasillaFila clave={fila[datos.campoClave!] as string | number} indice={indiceFila} />
                  </td>
                )}
                {cols.map((c) => {
                  const v = fila[c.campo];
                  const esObjeto = c.def?.tipo === "objeto" || c.def?.tipo === "imagen";
                  return (
                    <td key={c.campo} style={{ textAlign: alineacion(c.def) }} className={c.ajustar ? "ajustar" : undefined}>
                      {esObjeto ? (
                        v && datos.campoClave ? (
                          <ObjetoCelda
                            src={`/api/objeto/${datos.tabla}/${encodeURIComponent(clave)}/${c.campo}`}
                            titulo={c.titulo}
                            imagen={c.def?.tipo === "imagen" || (c.def?.tipo === "objeto" && p.miniaturas !== false)}
                          />
                        ) : v ? (
                          "●"
                        ) : (
                          ""
                        )
                      ) : (
                        formatear(v, c.def, c.formato)
                      )}
                    </td>
                  );
                })}
                {acciones.length > 0 && (
                  <td className="acciones">
                    {acciones.map((a) => {
                      const ea = estadoAccionFila(a, estado.roles, { ...ctx.valores, fila });
                      if (!ea.visible) return null;
                      return (
                        <BotonAccion key={a.id} nodo={nodo.id} accion={a.id} fila={fila} texto={a.texto} activo={estado.activo && ea.activo} />
                      );
                    })}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
        {conTotales && pagina.registros.length > 0 && (
          <tfoot>
            <tr>
              {conSeleccion && <td />}
              {cols.map((c, i) => (
                <td key={c.campo} style={{ textAlign: alineacion(c.def) }}>
                  {c.total && c.def?.tipo === "numero"
                    ? formatear(pagina.registros.reduce((a, r) => a + (Number(r[c.campo]) || 0), 0), c.def, c.formato)
                    : i === 0
                      ? "Total de esta página"
                      : ""}
                </td>
              ))}
              {acciones.length > 0 && <td />}
            </tr>
          </tfoot>
        )}
      </table>
      {(prefs?.fijas ?? 0) > 0 && <FijarColumnas n={prefs!.fijas!} conSeleccion={conSeleccion} />}
      </div>
      </SeleccionRejilla>
      <nav className="paginacion">
        <span>
          {pagina.total} registros · página {actual} de {totalPaginas}
        </span>
        {actual > 1 && <Link href={enlace(actual - 1)} scroll={false}>‹ Anterior</Link>}
        {pagina.hayMas && <Link href={enlace(actual + 1)} scroll={false}>Siguiente ›</Link>}
      </nav>
    </div>
  );
  return personalizable ? (
    <Suspense fallback={rejilla}>
      <PersonalizacionRejilla pagina={ctx.pagina.id} nodo={nodo.id} prefs={prefs}>
        {rejilla}
      </PersonalizacionRejilla>
    </Suspense>
  ) : (
    rejilla
  );
}

// ---------------------------------------------------------------- fichas

function Formulario({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = nodo.props as { fuente: string; textoGuardar?: string; permitirEliminar?: boolean; textoEliminar?: string; confirmarEliminar?: string };
  const datos = ctx.datos[p.fuente];
  if (!datos) return <div className="aviso aviso-error">Fuente inexistente: {p.fuente}</div>;
  if (datos.error) {
    return <div className="aviso aviso-error">{/404/.test(datos.error) ? "El registro no existe o se ha eliminado" : datos.error}</div>;
  }
  const registro = datos.registro ?? null;
  const tabla = datos.tabla ? tablaEsquema(ctx.app, datos.tabla) : undefined;
  // Los hijos ven el registro en sus fórmulas (#CAMPO) y saben que están en una ficha.
  const hijo: ContextoRender = { ...ctx, valores: { ...ctx.valores, fila: registro ?? {} }, formulario: { tabla, registro } };
  return (
    <FormularioCliente
      // Al cambiar el registro (tras guardar) se vuelven a montar los controles con los valores nuevos.
      key={JSON.stringify(registro)}
      pagina={ctx.pagina.id}
      nodo={nodo.id}
      camino={ctx.camino}
      alta={registro === null}
      registro={registro}
      tipos={Object.fromEntries((tabla?.campos ?? []).map((c) => [c.id, c.tipo]))}
      textoGuardar={p.textoGuardar ?? "Guardar"}
      eliminar={p.permitirEliminar ? { texto: p.textoEliminar ?? "Eliminar", confirmar: p.confirmarEliminar ?? "¿Seguro?" } : null}
      soloLectura={estado.soloLectura || !estado.activo}
    >
      <Hijos nodo={nodo} ctx={hijo} />
    </FormularioCliente>
  );
}

function Campo({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const f = ctx.formulario;
  if (!f) return <div className="aviso aviso-error">El campo {String(nodo.props?.campo)} no está dentro de un formulario</div>;
  const campo = String(nodo.props?.campo ?? "");
  const def: CampoEsquema | undefined = f.tabla?.campos.find((c) => c.id === campo);
  const etiqueta = (nodo.props?.etiqueta as string | undefined) || def?.nombre || campo;
  const ayuda = nodo.props?.ayuda as string | undefined;
  const valor = f.registro ? f.registro[campo] : undefined;
  const editable = !!def && !def.calculado && TIPOS_EDITABLES.has(def.tipo) && estado.activo && !estado.soloLectura;
  const id = `c-${nodo.id}`;
  const comun = { id, name: `c:${campo}`, required: editable && estado.obligatorio, "aria-describedby": ayuda ? `${id}-ayuda` : undefined };

  let control: React.ReactNode;
  if (!editable) {
    control = (
      <output id={id} className="campo-valor">
        {def?.tipo === "objeto" || def?.tipo === "imagen" ? (valor ? "(contenido)" : "") : formatear(valor, def) || "—"}
      </output>
    );
  } else if (def!.tipo === "booleano") {
    control = (
      <>
        <input type="hidden" name={`p:${campo}`} value="1" />
        <input {...comun} type="checkbox" value="1" defaultChecked={Boolean(valor)} />
      </>
    );
  } else {
    // Números como texto con teclado numérico: así se puede escribir con coma decimal (2,5), como en España.
    const tipoHtml = { fecha: "date", fechaHora: "datetime-local", hora: "time" }[def!.tipo as string] ?? "text";
    const numero = def!.tipo === "numero";
    control = (
      <input
        {...comun}
        type={tipoHtml}
        inputMode={numero ? (def!.velneo.decimales > 0 ? "decimal" : "numeric") : undefined}
        className={numero ? "numero" : undefined}
        maxLength={def!.tipo === "texto" && def!.velneo.longitud > 0 ? def!.velneo.longitud : undefined}
        defaultValue={numero ? String(valorControl(def, valor)).replace(".", ",") : valorControl(def, valor)}
      />
    );
  }
  return (
    <div className={clases(`campo campo-${def?.tipo ?? "desconocido"}`, estado)} data-nodo={nodo.id}>
      <label htmlFor={id}>
        {etiqueta}
        {editable && estado.obligatorio && <span className="obligatorio"> *</span>}
      </label>
      {control}
      {ayuda && (
        <small id={`${id}-ayuda`} className="nota">
          {ayuda}
        </small>
      )}
    </div>
  );
}

function Boton({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = nodo.props as { texto: string; variante?: string; confirmar?: string };
  return (
    <BotonPagina
      nodo={nodo.id}
      texto={p.texto}
      variante={p.variante ?? "principal"}
      {...(p.confirmar ? { confirmar: p.confirmar } : {})}
      activo={estado.activo}
      clases={clases("", estado)}
    />
  );
}

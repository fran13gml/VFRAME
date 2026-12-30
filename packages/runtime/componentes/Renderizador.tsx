/**
 * Renderizado de nodos (Server Components). Cada `tipo` del modelo se asocia a un componente React.
 * Para añadir un componente: declararlo en @velneo-builder/modelo y registrarlo aquí (extensibilidad uniforme).
 */
import { temaDe } from "@/lib/tema";
import { codigoError, mensajeError } from "@/lib/errores";
import Link from "next/link";
import { Suspense, type ReactNode, type CSSProperties } from "react";
import type { CampoEsquema, Registro, TablaEsquema } from "@velneo-builder/conector";
import { clasesLayout, estiloCelda, estiloLayout, type PropsLayout, clavePreferencias, columnasEfectivas, controlPorTipo, cumpleResaltado, PreferenciasRejilla, puedeCompartir, puedeExportar, type ConfigPersonalizacion, estadoAccionFila, estadoNodo, paramRejilla, paramVista, vistaActiva, vistasVisibles, type VistaDecl, type ConfigFiltrosRejilla, type AccionFila, type ContextoValores, type EstadoNodo, type EstadoPadre, type Nodo, type Pagina, type ValorExpresion } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import type { DatosFuente } from "@/lib/datos";
import { tablaEsquema } from "@/lib/velneo";
import { TIPOS_EDITABLES, valorControl } from "@/lib/fichas";
import { BarraRejilla, type FiltroBarra } from "./BarraRejilla";
import { FormularioBusqueda } from "./FormularioBusqueda";
import { BotonAccion } from "./BotonAccion";
import { ObjetoCelda } from "./ObjetoCelda";
import { FocoRejilla } from "./FocoRejilla";
import { CasillaFila, CasillaTodas, SeleccionRejilla } from "./SeleccionRejilla";
import { AsaAncho, PanelColumnas, PersonalizacionRejilla } from "./PersonalizacionRejilla";
import { contextoPersonalizacion, vistasDisponibles } from "@/lib/personalizacion";
import { MisVistas } from "./MisVistas";
import { FijarColumnas } from "./FijarColumnas";
import { FiltroCabecera } from "./FiltroCabecera";
import { BotonPagina } from "./BotonPagina";
import { FormularioCliente } from "./FormularioCliente";
import { BotonNuevoLista, MasOpcionesLista } from "./HerramientasLista";
import { Controlado } from "./eventos/Controlado";
import { alineacion, formatear } from "./formato";
import { rutaMaestro, valoresIniciales, valoresInicialesDeLogica, COMPONENTES_CAMPO, construirRuta, cumpleCondicion, evaluarValor, PLANTILLAS_TARJETA, type ResultadoPanel, ATAJOS_PANEL, controlDeFiltro, ETIQUETAS_ATAJO_PANEL, type FiltroPanel } from "@velneo-builder/modelo";
import { FiltrosPanelCliente, type FiltroCliente } from "./FiltrosPanel";
import { AcordeonCliente, PasosCliente, PilaCliente, type ElementoPilaCliente, type PasoCliente, type SeccionCliente } from "./Contenedores";
import { BarraAccionesCliente, type ElementoBarra } from "./BarraAcciones";
import { IconoVf } from "./IconoVf";
import { AvisoCliente, BotonCopiar, GrupoPlegable, ImagenCliente } from "./TandaA";
import { PestanasCliente, type ElementoPestana } from "./Pestanas";
import { ComboCliente, InterruptorCliente, OpcionesCliente, type OpcionCliente } from "./ControlesFicha";
import { buscarOpciones, dependenciasOpciones, opcionesFijas, propsBuscador, propsOpciones } from "@/lib/opciones";
import { cargarLineas, propsLineas } from "@/lib/lineas";
import { LineasCliente } from "./Lineas";
import { DocumentosCliente, ExploradorDiscoCliente } from "./Ficheros";
import { GraficoCliente } from "./Grafico";
import { EsqueletoComponente } from "./Esqueleto";
import { datosGrafico } from "@/lib/graficos/datos";
import { formateador } from "@/lib/graficos/opcion";
import { valoresKpi } from "@/lib/kpi";
import { Pulsable } from "./Pulsable";
import { Actividad, Arbol, Calendario, Firma, LineaEstados, Propio } from "./NegocioServidor";

export interface ContextoRender {
  app: AppEnEjecucion;
  pagina: Pagina;
  datos: Record<string, DatosFuente>;
  /** Paneles de filtros de la página: chips, avisos y periodo de comparación. */
  panel?: ResultadoPanel;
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
  formulario?: { tabla: TablaEsquema | undefined; registro: Registro | null; clave?: string | number | null; iniciales?: Record<string, unknown> };
  /** Pestaña abierta de cada componente Pestañas (id → id de la pestaña), calculada al cargar los datos. */
  pestanas?: Map<string, string>;
  /** Tipo del layout que contiene al nodo (el espaciador lo necesita para saber en qué dirección ocupa). */
  enLayout?: string;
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
  grupo: Grupo,
  pestanas: Pestanas,
  combo: Combo,
  buscadorMaestro: Combo,
  subrejilla: Subrejilla,
  exploradorDisco: ExploradorDisco,
  documentos: Documentos,
  grafico: Grafico,
  kpi: Kpi,
  tarjetas: Tarjetas,
  filtros: FiltrosPanel,
  subvista: Subvista,
  pila: Pila,
  elementoPila: ContenidoDe,
  acordeon: Acordeon,
  seccionAcordeon: ContenidoDe,
  pasos: Pasos,
  paso: ContenidoDe,
  barraAcciones: BarraAcciones,
  opciones: OpcionesFicha,
  interruptor: InterruptorFicha,
  pestana: Pestana,
  espaciador: Espaciador,
  aviso: Aviso,
  etiquetaValor: EtiquetaValor,
  icono: Icono,
  imagen: Imagen,
  calendario: Calendario,
  lineaEstados: LineaEstados,
  arbol: Arbol,
  actividad: Actividad,
  firma: Firma,
  propio: Propio,
};

/**
 * Pinta un nodo aplicando las propiedades comunes. Sin el rol, el nodo y sus hijos NO se envían al navegador
 * (seguridad, en el servidor). Con visibleSi falso no se pinta; con activoSi falso se pinta inactivo.
 */
/**
 * Componentes que piden datos propios a Velneo al pintarse. Los combos no: van dentro de las fichas y su texto
 * tiene que estar al enviar el formulario.
 */
const DIFERIBLES = new Set(["kpi", "grafico", "subrejilla", "calendario", "arbol", "actividad"]);

export function Renderizar({ nodo: original, ctx }: { nodo: Nodo; ctx: ContextoRender }) {
  let nodo = original;
  const estado = estadoNodo(nodo, ctx.padre, ctx.valores);
  if (!estado.permitido) return null;
  // En el lienzo, lo oculto por «visible si» se puede enseñar (rayado) para poder diseñarlo.
  const oculto = !estado.visible;
  if (oculto && !ctx.diseno?.ocultos) return null;
  const C = componentes[nodo.tipo];
  if (!C) return <div className="aviso aviso-error">Componente sin implementar en el runtime: {nodo.tipo}</div>;
  // Variantes del tema (ESTILOS.md §2): el aspecto por defecto de este tipo; lo que diga el componente manda.
  const porDefecto = temaDe(ctx.app).componentes[nodo.tipo];
  if (porDefecto) nodo = { ...nodo, props: { ...porDefecto, ...(nodo.props ?? {}) } };
  const hijo: ContextoRender = { ...ctx, padre: { roles: estado.roles, activo: estado.activo, soloLectura: estado.soloLectura } };
  if (nodo.tipo !== "espaciador") delete hijo.enLayout;
  const componente = <C nodo={nodo} ctx={hijo} estado={estado} />;
  const contenido = (
    <Controlado id={nodo.id}>
      {/* Lo que pide sus propios datos llega aparte: el resto de la página no lo espera (salvo en el lienzo). */}
      {DIFERIBLES.has(nodo.tipo) && !ctx.diseno ? (
        <Suspense fallback={<EsqueletoComponente tipo={nodo.tipo} alto={typeof nodo.props?.alto === "number" ? nodo.props.alto : undefined} />}>{componente}</Suspense>
      ) : (
        componente
      )}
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
      {(nodo.hijos ?? []).map((h) => {
        // Un espaciador expandible estira su celda (como el de Velneo).
        const expande = h.tipo === "espaciador" && ((h.props ?? {}) as { tipo?: string }).tipo !== "fijo" && (tipo === "horizontal" || tipo === "vertical");
        return (
          <div key={h.id} className="vf-celda" data-celda={h.id} style={expande ? { ...estiloCelda(tipo, h.tamano, h.posicion), flex: "1 1 0", minWidth: 0, minHeight: 0 } : estiloCelda(tipo, h.tamano, h.posicion)}>
            <Renderizar nodo={h} ctx={{ ...ctx, enLayout: tipo }} />
          </div>
        );
      })}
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
  quitarSeleccionadas?: boolean;
  soloSeleccionadas?: boolean;
  modificarEnBloque?: string[];
  rolesModificanEnBloque?: string[];
  columnas: (string | { campo: string; titulo?: string; ancho?: number })[];
  accionesFila?: AccionFila[];
  miniaturas?: boolean;
  busquedaRapida?: ConfigFiltrosRejilla["busquedaRapida"];
  filtrosUsuario?: ConfigFiltrosRejilla["filtrosUsuario"];
  ordenUsuario?: string[];
  textoVistaPrincipal?: string;
  /** Qué carga la rejilla al abrirse, en palabras («Últimos 30 días»). Lo pone la lista reutilizable. */
  mostrando?: string;
  vistas?: VistaDecl[];
  seleccion?: "ninguna" | "una" | "varias";
  variableSeleccion?: string;
  /** Texto del botón principal de la barra («+ Nuevo»); dispara «alNuevo». */
  textoNuevo?: string;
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
  // Columna de un maestro («FAM.NAME»): título «Familia › Nombre» y el tipo del campo final. No se ordena ni se
  // filtra desde la cabecera (la API no ordena por un campo del maestro; HALLAZGOS-API-V38.md §12).
  const defMaestro = (campo: string) => defCampoMaestro(ctx, tabla?.id, campo);
  const tituloDe = (campo: string, titulo?: string) => titulo || tabla?.campos.find((x) => x.id === campo)?.nombre || defMaestro(campo)?.nombre || campo;
  const cols = efectivas.map((c) => {
    const def: CampoEsquema | undefined = tabla?.campos.find((x) => x.id === c.campo) ?? defMaestro(c.campo);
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
  const visiblesFiltrables = esLista && personalizable ? cols.filter((c) => c.def && !c.campo.includes(".") && controlPorTipo(c.def.tipo)).map((c) => c.campo) : [];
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
  // En el móvil cada fila es una tarjeta: su título es el «nombre» (NAME o el primer texto que no sea código).
  const colTitulo = (cols.find((c) => c.campo === "NAME") ?? cols.find((c) => c.def?.tipo === "texto" && !/^(ID|COD|REF)/i.test(c.campo)) ?? cols[0])?.campo;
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
    <div className={clases("rejilla", estado) + densidad + (nodo.props?.rayas === true ? " vf-rejilla-rayas" : "") + (nodo.props?.densa === true ? " vf-rejilla-densa" : "")} data-nodo={nodo.id}>
      {pestanas}
      {formBusqueda}
      <div className="herramientas-rejilla">
        {(busqueda.length > 0 || filtros.length > 0) && (
          <Suspense>
            <BarraRejilla fuente={p.fuente} busqueda={busqueda} filtros={filtros} activos={usuario?.activos ?? []} avisos={usuario?.avisos ?? []} />
          </Suspense>
        )}
        {(vistasUsuario || exportable || panelColumnas) && (
        <MasOpcionesLista>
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
        </MasOpcionesLista>
        )}
        {p.textoNuevo && <BotonNuevoLista nodo={nodo.id} texto={p.textoNuevo} activo={estado.activo && !estado.soloLectura} />}
      </div>
      {(vista.id ? vista.mostrando : p.mostrando) && (
        <p className="vf-mostrando" title="Lo que trae la lista al abrirse; busca o filtra para ver otros registros">
          <span className="vf-mostrando-chip">Mostrando: {vista.id ? vista.mostrando : p.mostrando}</span>
        </p>
      )}
      <SeleccionRejilla
        control={nodo.id}
        modo={p0.seleccion ?? "ninguna"}
        variable={p0.variableSeleccion ?? null}
        sinAviso={barraDeRejilla(ctx.pagina.raiz, nodo.id)}
        claves={datos.campoClave ? pagina.registros.map((r) => r[datos.campoClave!] as string | number) : []}
        acciones={{
          quitar: p0.quitarSeleccionadas === true,
          solo: p0.soloSeleccionadas === true,
          // «Modificar campo…»: solo los campos que existen y no son calculados, y solo para los roles marcados.
          modificar:
            p0.modificarEnBloque?.length && !estado.soloLectura && (!p0.rolesModificanEnBloque?.length || p0.rolesModificanEnBloque.includes(ctx.valores.usuario?.rol ?? ""))
              ? {
                  pagina: ctx.pagina.id,
                  camino: ctx.camino,
                  campos: p0.modificarEnBloque
                    .map((c) => tablaEsquema(ctx.app, datos.tabla ?? "")?.campos.find((x) => x.id === c))
                    .filter((x): x is NonNullable<typeof x> => !!x && !x.calculado && !x.rellenaVelneo)
                    .map((x) => ({ id: x.id, nombre: x.nombre || x.id, tipo: x.tipo })),
                }
              : null,
        }}
      >
      <FocoRejilla control={nodo.id} fuente={p.fuente} filas={pagina.registros as Record<string, unknown>[]} campoClave={datos.campoClave ?? null}>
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
                {datos?.esperando ? "Busca o filtra para ver resultados" : usuario?.activos.length ? "Ningún registro cumple los filtros" : "Sin registros"}
                {/* Estado vacío con una acción (UX §2.4): crear el primero. */}
                {!datos?.esperando && !usuario?.activos.length && p.textoNuevo && <BotonNuevoLista nodo={nodo.id} texto={p.textoNuevo} activo={estado.activo && !estado.soloLectura} vacia />}
              </td>
            </tr>
          )}
          {pagina.registros.map((fila, indiceFila) => {
            const clave = datos.campoClave ? String(fila[datos.campoClave]) : `dir:${fila._dir}`;
            return (
              <tr key={fila._dir} className={claseResaltado(fila)} data-i={indiceFila} data-clave={datos.campoClave ? String(fila[datos.campoClave]) : undefined}>
                {conSeleccion && (
                  <td className="col-seleccion">
                    <CasillaFila clave={fila[datos.campoClave!] as string | number} indice={indiceFila} />
                  </td>
                )}
                {cols.map((c) => {
                  const v = fila[c.campo];
                  const esObjeto = c.def?.tipo === "objeto" || c.def?.tipo === "imagen";
                  return (
                    <td key={c.campo} style={{ textAlign: alineacion(c.def) }} className={[c.ajustar ? "ajustar" : "", c.campo === colTitulo ? "col-titulo" : ""].filter(Boolean).join(" ") || undefined} data-titulo={c.titulo}>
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
      </FocoRejilla>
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

/** ¿Hay algo que escribir en la ficha? */
const conCampos = (n: Nodo): boolean => (n.hijos ?? []).some((h) => COMPONENTES_CAMPO.has(h.tipo) || conCampos(h));
/** ¿Hay unos Pasos en la ficha? (entonces guarda su «Finalizar»). */
const conPasos = (n: Nodo): boolean => (n.hijos ?? []).some((h) => h.tipo === "pasos" || conPasos(h));

function Formulario({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = nodo.props as { fuente: string; textoGuardar?: string; permitirEliminar?: boolean; textoEliminar?: string; confirmarEliminar?: string; disposicion?: "simple" | "erp"; campoTitulo?: string };
  const datos = ctx.datos[p.fuente];
  if (!datos) return <div className="aviso aviso-error">Fuente inexistente: {p.fuente}</div>;
  if (datos.error) {
    return <div className="aviso aviso-error">{datos.codigo === 404 ? "El registro no existe o se ha eliminado" : datos.error}</div>;
  }
  const registro = datos.registro ?? null;
  const tabla = datos.tabla ? tablaEsquema(ctx.app, datos.tabla) : undefined;
  // Los hijos ven el registro en sus fórmulas (#CAMPO) y saben que están en una ficha.
  const clave = registro && datos.campoClave ? (registro[datos.campoClave] as string | number | null) : null;
  // Ficha nueva: los campos empiezan con su contenido inicial de Velneo (p. ej. la fecha de hoy).
  // … y los valores iniciales que pide la lógica de negocio de la app (reglas «valor inicial» de esta tabla).
  const iniciales = registro ? undefined : { ...valoresIniciales(tabla, ctx.valores), ...(tabla ? (valoresInicialesDeLogica(ctx.app.app, tabla.id, ctx.valores.contextosDatos ?? [], (f) => evaluarValor(f, ctx.valores)) as ReturnType<typeof valoresIniciales>) : {}) };
  const hijo: ContextoRender = { ...ctx, valores: { ...ctx.valores, fila: registro ?? iniciales ?? {} }, formulario: { tabla, registro, clave, ...(iniciales ? { iniciales } : {}) } };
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
      // Una ficha sin nada que escribir (p. ej. un formulario reutilizable que solo enseña datos) no lleva «Guardar».
      soloLectura={estado.soloLectura || !estado.activo || !conCampos(nodo)}
      conPasos={conPasos(nodo)}
      {...(p.disposicion === "erp" ? { erp: partesErp(nodo, hijo, registro, p.campoTitulo) } : {})}
    >
      <Hijos nodo={p.disposicion === "erp" ? { ...nodo, hijos: (nodo.hijos ?? []).filter((h) => parteErp(h) === "datos") } : nodo} ctx={hijo} />
    </FormularioCliente>
  );
}

/** Ancho en la rejilla de la ficha ERP según el tipo: corto (código, número, fecha, sí/no), medio o largo (textos largos). */
function anchoCampo(def: CampoEsquema | undefined): "corto" | "medio" | "largo" {
  if (!def) return "medio";
  if (def.tipo === "texto") return def.velneo.longitud > 200 ? "largo" : def.velneo.longitud > 0 && def.velneo.longitud <= 12 ? "corto" : "medio";
  if (def.tipo === "numero" || def.tipo === "fecha" || def.tipo === "hora" || def.tipo === "booleano") return "corto";
  if (def.tipo === "objeto" || def.tipo === "textoLargo" || def.tipo === "textoEnriquecido") return "largo";
  return "medio";
}

/**
 * Ficha ERP (UX-EDITOR-Y-APP.md §2.1): cada hijo va a una parte. La identificación arriba, los botones principales en
 * la barra fija, las líneas, la actividad y los documentos en pestañas, «Más datos» plegado y el resto en el cuerpo.
 */
const PESTANAS_ERP: Record<string, string> = { subrejilla: "Líneas", actividad: "Actividad", documentos: "Documentos" };
type ParteErp = "identificacion" | "acciones" | "datos" | "mas" | "pestana";
function parteErp(h: Nodo): ParteErp {
  if (h.seccion === "identificacion") return "identificacion";
  if (h.seccion === "mas") return "mas";
  if (h.seccion === "importa") return "datos";
  if (h.tipo === "boton" && (h.props as { variante?: string } | undefined)?.variante === "principal") return "acciones";
  if (PESTANAS_ERP[h.tipo]) return "pestana";
  return "datos";
}
function partesErp(nodo: Nodo, ctx: ContextoRender, registro: Registro | null, campoTitulo?: string) {
  const hijos = nodo.hijos ?? [];
  const de = (parte: ParteErp) => hijos.filter((h) => parteErp(h) === parte);
  const solo = (hs: Nodo[]) => (hs.length ? <Hijos nodo={{ ...nodo, hijos: hs }} ctx={ctx} /> : null);
  const valorTitulo = registro && campoTitulo ? registro[campoTitulo] : null;
  return {
    titulo: valorTitulo != null && String(valorTitulo).trim() ? String(valorTitulo) : registro ? (ctx.pagina.titulo ?? "Registro") : "Nuevo registro",
    migas: ctx.pagina.titulo ?? "",
    acciones: solo(de("acciones")),
    identificacion: solo(de("identificacion")),
    mas: solo(de("mas")),
    nMas: de("mas").length,
    pestanas: de("pestana").map((h) => ({
      id: h.id,
      titulo: String((h.props as { titulo?: string } | undefined)?.titulo || PESTANAS_ERP[h.tipo]),
      contenido: solo([h])!,
    })),
  };
}

function Campo({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const f = ctx.formulario;
  if (!f) return <div className="aviso aviso-error">El campo {String(nodo.props?.campo)} no está dentro de un formulario</div>;
  const campo = String(nodo.props?.campo ?? "");
  const def: CampoEsquema | undefined = f.tabla?.campos.find((c) => c.id === campo);
  const etiqueta = (nodo.props?.etiqueta as string | undefined) || def?.nombre || campo;
  const ayuda = nodo.props?.ayuda as string | undefined;
  const valor = f.registro ? f.registro[campo] : f.iniciales?.[campo];
  const editable = !!def && !def.calculado && !def.rellenaVelneo && TIPOS_EDITABLES.has(def.tipo) && estado.activo && !estado.soloLectura;
  const id = `c-${nodo.id}`;
  const comun = { id, name: `c:${campo}`, required: editable && estado.obligatorio, "aria-describedby": ayuda ? `${id}-ayuda` : undefined };

  let control: React.ReactNode;
  if (!editable) {
    control = (
      <output id={id} className="campo-valor" title={def?.rellenaVelneo ? `Lo escribe Velneo: ${def.rellenaVelneo}` : undefined}>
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
    <div className={clases(`campo campo-${def?.tipo ?? "desconocido"} campo-ancho-${anchoCampo(def)}`, estado)} data-nodo={nodo.id}>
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

// ---------------------------------------------------------------- lote v1, tanda C: controles de ficha

/** Lo común de los controles de ficha: campo, etiqueta, si se puede editar, valor actual. */
function baseControl(nodo: Nodo, ctx: ContextoRender, estado: EstadoNodo) {
  const f = ctx.formulario;
  const campo = String(nodo.props?.campo ?? "");
  const def: CampoEsquema | undefined = f?.tabla?.campos.find((c) => c.id === campo);
  const etiqueta = (nodo.props?.etiqueta as string | undefined) || def?.nombre || campo;
  const ayuda = nodo.props?.ayuda as string | undefined;
  const valor = f?.registro ? f.registro[campo] : f?.iniciales?.[campo];
  const editable = !!def && !def.calculado && !def.rellenaVelneo && TIPOS_EDITABLES.has(def.tipo) && estado.activo && !estado.soloLectura;
  return { f, campo, def, etiqueta, ayuda, valor, editable, id: `c-${nodo.id}` };
}

function EnvolturaCampo(p: { nodo: Nodo; tipo: string; estado: EstadoNodo; id: string; etiqueta: string; ayuda?: string | undefined; editable: boolean; children: ReactNode; sinLabel?: boolean }) {
  return (
    <div className={clases(`campo campo-${p.tipo}`, p.estado)} data-nodo={p.nodo.id}>
      {p.sinLabel ? (
        <span className="campo-etiqueta" id={`${p.id}-etq`}>
          {p.etiqueta}
          {p.editable && p.estado.obligatorio && <span className="obligatorio"> *</span>}
        </span>
      ) : (
        <label htmlFor={p.id}>
          {p.etiqueta}
          {p.editable && p.estado.obligatorio && <span className="obligatorio"> *</span>}
        </label>
      )}
      {p.children}
      {p.ayuda && (
        <small id={`${p.id}-ayuda`} className="nota">
          {p.ayuda}
        </small>
      )}
    </div>
  );
}

/** Opciones iniciales (en el servidor) y el texto de lo elegido, aunque no esté entre las primeras. */
async function opcionesIniciales(nodo: Nodo, ctx: ContextoRender, valor: string) {
  const pr = nodo.tipo === "buscadorMaestro" ? propsBuscador(ctx.app, nodo) : propsOpciones(ctx.app, nodo);
  const fila = (ctx.formulario?.registro ?? ctx.formulario?.iniciales ?? {}) as Record<string, unknown>;
  const cx = { ...ctx.valores, fila };
  const fijas = opcionesFijas(ctx.app, pr, ctx.valores.usuario.rol);
  let opciones: OpcionCliente[] = fijas ?? [];
  let hayMas = false;
  let error: string | null = null;
  if (!fijas) {
    try {
      const r = await buscarOpciones(ctx.app, pr, ctx.valores.usuario.rol, cx);
      opciones = r.opciones;
      hayMas = r.hayMas;
    } catch (e) {
      error = mensajeError(e, "No se pudieron cargar las opciones");
    }
  }
  let textoValor = opciones.find((o) => o.valor === valor)?.texto ?? "";
  if (valor && !textoValor && !fijas && !error) {
    try {
      textoValor = (await buscarOpciones(ctx.app, pr, ctx.valores.usuario.rol, cx, { valor })).opciones[0]?.texto ?? "";
    } catch {
      /* se ve el valor */
    }
  }
  return { pr, opciones, hayMas, error, textoValor: textoValor || valor, deDatos: !fijas };
}

const textoDe = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
/** Valor de un campo para un combo: en un número, 0 es «sin elegir» (puntero vacío en Velneo). */
const valorEleccion = (v: unknown, def: CampoEsquema | undefined) => (def?.tipo === "numero" && (v === 0 || v === "0") ? "" : textoDe(v));

async function Combo({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const b = baseControl(nodo, ctx, estado);
  if (!b.f) return <div className="aviso aviso-error">El combo {b.campo} no está dentro de un formulario</div>;
  const valor = valorEleccion(b.valor, b.def);
  const o = await opcionesIniciales(nodo, ctx, valor);
  const p = (nodo.props ?? {}) as { marcador?: string; permitirVacio?: boolean };
  const buscador = nodo.tipo === "buscadorMaestro";
  const tablaM = buscador ? ctx.app.esquema?.tablas.find((t) => t.id === o.pr.tabla) : undefined;
  const cabeceras = buscador ? o.pr.columnas.map((c) => tablaM?.campos.find((x) => x.id === c)?.nombre ?? c) : undefined;
  return (
    <EnvolturaCampo nodo={nodo} tipo={buscador ? "buscador" : "combo"} estado={estado} id={b.id} etiqueta={b.etiqueta} ayuda={b.ayuda} editable={b.editable}>
      {b.editable ? (
        <ComboCliente
          id={b.id}
          pagina={ctx.pagina.id}
          nodo={nodo.id}
          camino={ctx.camino}
          campo={b.campo}
          valor={valor}
          textoValor={o.textoValor}
          opciones={o.opciones}
          hayMas={o.hayMas}
          deDatos={o.deDatos}
          dependencias={dependenciasOpciones(o.pr)}
          obligatorio={estado.obligatorio}
          permitirVacio={p.permitirVacio !== false}
          marcador={p.marcador ?? (buscador ? "Código o nombre…" : "Elige…")}
          {...(cabeceras ? { columnas: cabeceras } : {})}
          {...(b.ayuda ? { describedBy: `${b.id}-ayuda` } : {})}
        />
      ) : (
        <output id={b.id} className="campo-valor">
          {o.textoValor || "—"}
        </output>
      )}
      {o.error && <small className="nota error">{o.error}</small>}
    </EnvolturaCampo>
  );
}

// ---------------------------------------------------------------- panel de filtros y barra de acciones

/** ¿Hay una barra de acciones enlazada a esta rejilla? (entonces la cuenta de filas elegidas va en la barra). */
function barraDeRejilla(n: Nodo, rejilla: string): boolean {
  if (n.tipo === "barraAcciones" && n.props?.rejilla === rejilla) return true;
  return (n.hijos ?? []).some((h) => barraDeRejilla(h, rejilla));
}

/** Panel de filtros: el servidor decide el control de cada filtro y las opciones fijas (con los permisos del rol). */
function FiltrosPanel({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { filtros?: FiltroPanel[]; disposicion?: "barra" | "lateral"; aplicar?: "alMomento" | "boton"; mostrarPeriodo?: boolean; titulo?: string };
  const rol = ctx.valores.usuario.rol;
  const tipoDe = (fu: string, c: string) => {
    const f = ctx.pagina.fuentes[fu];
    return f && f.tipo === "lista" ? tablaEsquema(ctx.app, f.tabla)?.campos.find((x) => x.id === c)?.tipo : undefined;
  };
  const filtros: FiltroCliente[] = [];
  (p.filtros ?? []).forEach((f, posicion) => {
    const control = controlDeFiltro(f, tipoDe);
    if (!control) return;
    const primero = Object.entries(f.aplicaA).map(([fu, c]) => tipoDe(fu, c)).find(Boolean) ?? "texto";
    const de = control === "opciones" ? propsOpciones(ctx.app, { id: nodo.id, tipo: "combo", props: { origen: "lista", ...f } } as Nodo) : null;
    filtros.push({
      id: f.id,
      titulo: f.titulo,
      control,
      tipo: primero,
      defecto: f.defecto ?? null,
      atajos: (f.atajos?.length ? f.atajos : ATAJOS_PANEL).map((a) => ({ valor: a, texto: ETIQUETAS_ATAJO_PANEL[a] })),
      opciones: de ? opcionesFijas(ctx.app, de, rol) : null,
      posicion,
    });
  });
  const mios = ctx.panel?.activos.filter((a) => a.panel === nodo.id) ?? [];
  const fuentes = [...new Set((p.filtros ?? []).flatMap((f) => Object.keys(f.aplicaA)))];
  const periodo = p.mostrarPeriodo !== false && (p.filtros ?? []).some((f) => controlDeFiltro(f, tipoDe) === "fechas" && f.comparacion !== "ninguna") ? (ctx.panel?.periodoAnterior?.texto ?? null) : null;
  return (
    <div className={clases("", estado)} data-nodo={nodo.id}>
      <FiltrosPanelCliente
        pagina={ctx.pagina.id}
        nodo={nodo.id}
        camino={ctx.camino}
        titulo={p.titulo ?? ""}
        disposicion={p.disposicion ?? "barra"}
        aplicar={p.aplicar ?? "alMomento"}
        filtros={filtros}
        activos={mios.map((a) => ({ texto: a.texto, quitar: a.quitar }))}
        avisos={ctx.panel?.avisos ?? []}
        periodo={periodo}
        fuentes={fuentes}
        diseno={!!ctx.diseno}
      />
    </div>
  );
}

/**
 * Barra de acciones: sus botones (y espaciadores) los pinta el servidor como siempre; el cliente decide cuáles
 * caben y manda el resto al menú «Más». Un botón sin el rol ni llega.
 */
function BarraAcciones({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { fijar?: "no" | "arriba" | "abajo"; rejilla?: string; titulo?: string; estilo?: string; tamano?: string };
  const hijoCtx: ContextoRender = { ...ctx, padre: { roles: estado.roles, activo: estado.activo, soloLectura: estado.soloLectura } };
  const elementos: ElementoBarra[] = [];
  for (const h of nodo.hijos ?? []) {
    const e = estadoNodo(h, hijoCtx.padre, ctx.valores);
    if (!e.permitido || (!e.visible && !ctx.diseno?.ocultos)) continue;
    const hp = (h.props ?? {}) as { prioridad?: string; tipo?: string; tamano?: number };
    if (h.tipo === "espaciador") elementos.push({ id: h.id, clase: "espaciador", expandible: hp.tipo !== "fijo", tamano: hp.tamano ?? 16 });
    else elementos.push({ id: h.id, clase: "boton", prioridad: (hp.prioridad as "alta" | "normal" | "baja") ?? "normal", contenido: <Renderizar nodo={h} ctx={hijoCtx} /> });
  }
  return (
    <div className={clases(`vf-barra-acciones ${p.estilo === "caja" ? "caja" : ""} ${p.tamano === "compacta" ? "compacta" : ""} ${p.fijar && p.fijar !== "no" && !ctx.diseno ? `fija-${p.fijar}` : ""}`, estado)} data-nodo={nodo.id}>
      <BarraAccionesCliente titulo={p.titulo ?? ""} rejilla={p.rejilla ?? null} elementos={elementos} />
    </div>
  );
}

// ---------------------------------------------------------------- tarjetas

const VARIANTES_INSIGNIA = new Set(["exito", "aviso", "error", "info", "neutro"]);
const ISO_FECHA = /^\d{4}-\d{2}-\d{2}/;

/** Tarjetas: los registros de una lista o búsqueda, con una plantilla predefinida o diseñadas desde cero. */
function Tarjetas({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const fuente = s("fuente");
  const datos = ctx.datos[fuente];
  if (!datos) return <div className="aviso aviso-error">Fuente inexistente: {fuente}</div>;
  if (datos.error) return <div className="aviso aviso-error">{datos.error}</div>;
  const pagina = datos.pagina;
  if (!pagina) return <div className="aviso aviso-error">{fuente} no es una lista ni una búsqueda</div>;
  const tabla = datos.tabla ? tablaEsquema(ctx.app, datos.tabla) : undefined;
  const libre = s("modo") === "libre";
  const pl = PLANTILLAS_TARJETA.find((x) => x.id === (s("plantilla") || "basica")) ?? PLANTILLAS_TARJETA[0]!;
  const registros = ctx.diseno ? pagina.registros.slice(0, 12) : pagina.registros;
  const zona = ctx.app.app.zonaHoraria;
  const hoy = new Date().toISOString().slice(0, 10);
  const fmtValor = s("formatoValor") === "texto" ? (v: number) => String(v) : formateador(s("formatoValor") || "moneda", 2);
  const destino = s("enlacePagina") ? ctx.app.paginas.find((x) => x.id === s("enlacePagina")) : undefined;
  const conSenal = ctx.pagina.conexiones.some((c) => c.control === nodo.id && c.senal === "alPulsarTarjeta");

  const evaluar = (k: string, reg: Registro): unknown => (s(k) ? evaluarValor(s(k), { ...ctx.valores, fila: reg }) : null);
  const texto = (v: unknown) => (v === null || v === undefined || v === "" ? "" : typeof v === "number" ? v.toLocaleString("es-ES") : String(v));
  const fecha = (v: unknown) => {
    if (typeof v !== "string" || !ISO_FECHA.test(v)) return v ? { texto: texto(v), iso: null } : null;
    const d = new Date(v.length === 10 ? `${v}T12:00:00Z` : v);
    return { texto: d.toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric", timeZone: zona }), iso: v.slice(0, 10), d };
  };

  const tarjeta = (reg: Registro, i: number) => {
    const clave = datos.campoClave ? (reg[datos.campoClave] as string | number | null) : null;
    let contenido: ReactNode;
    if (libre) {
      const hijo: ContextoRender = { ...ctx, valores: { ...ctx.valores, fila: reg }, formulario: { tabla, registro: reg, clave }, padre: { ...ctx.padre, soloLectura: true } };
      contenido = <Hijos nodo={nodo} ctx={hijo} />;
    } else {
      const r = new Set(pl.ranuras);
      const v = (k: string) => (r.has(k as never) ? evaluar(k, reg) : null);
      const titulo = texto(v("titulo"));
      const campoImg = s("imagen");
      const img = r.has("imagen") && campoImg && reg[campoImg] && tabla && clave !== null && clave !== undefined ? `/api/objeto/${tabla.id}/${encodeURIComponent(String(clave))}/${campoImg}` : null;
      const icono = r.has("icono") && s("icono") ? s("icono") : null;
      const insignia = texto(v("insignia"));
      const variante = String(v("varianteInsignia") ?? "");
      const f = fecha(v("fecha"));
      const vencida = !!(pl.vence && f?.iso && f.iso < hoy);
      const prog = v("progreso");
      const progreso = prog === null || prog === "" || Number.isNaN(Number(prog)) ? null : Math.max(0, Math.min(100, Number(prog)));
      const valor = v("valor");
      const textoValor = valor === null || valor === "" ? "" : typeof valor === "number" ? fmtValor(valor) : texto(valor);
      const etq = pl.etiquetas ?? {};
      const insigniaEl = insignia ? <span className={`vf-insignia vf-insignia-${VARIANTES_INSIGNIA.has(variante) ? variante : "neutro"}`}>{insignia}</span> : null;
      const fechaEl = f ? (
        <span className={`vf-tarjeta-fecha ${vencida ? "vencida" : ""}`} title={etq.fecha}>
          <IconoVf nombre="calendar" tamano={13} />
          {etq.fecha && <span className="sr-only">{etq.fecha}: </span>}
          {f.texto}
          {vencida && <span className="sr-only"> (vencida)</span>}
        </span>
      ) : null;
      const lineas = (["linea1", "linea2"] as const).map((k) => [k, texto(v(k))] as const).filter(([, t]) => t);
      const cuerpo = (
        <>
          <div className="vf-tarjeta-cabeza">
            <div className="vf-tarjeta-titulos">
              <strong className="vf-tarjeta-titulo">{titulo || "—"}</strong>
              {texto(v("subtitulo")) && <span className="vf-tarjeta-subtitulo">{texto(v("subtitulo"))}</span>}
            </div>
            {pl.disposicion !== "imagenArriba" && insigniaEl}
          </div>
          {lineas.map(([k, t]) => (
            <span key={k} className="vf-tarjeta-linea">
              {etq[k] && <span className="vf-tarjeta-etq">{etq[k]}</span>}
              {t}
            </span>
          ))}
          {pl.disposicion !== "valor" && textoValor && <span className="vf-tarjeta-valor">{textoValor}</span>}
          {progreso !== null && (
            <div className="vf-tarjeta-progreso">
              <div className="vf-kpi-barra" role="progressbar" aria-valuenow={Math.round(progreso)} aria-valuemin={0} aria-valuemax={100} aria-label={etq.progreso ?? "Progreso"}>
                <span style={{ width: `${progreso}%` }} />
              </div>
              <small>{Math.round(progreso)} %</small>
            </div>
          )}
          {(pl.disposicion === "imagenArriba" ? insigniaEl || fechaEl : fechaEl || texto(v("pie"))) && (
            <div className="vf-tarjeta-pie">
              {pl.disposicion === "imagenArriba" ? insigniaEl : null}
              {pl.disposicion !== "fecha" && fechaEl}
              {texto(v("pie")) && <span className="vf-tarjeta-pie-texto">{texto(v("pie"))}</span>}
            </div>
          )}
        </>
      );
      const iniciales =
        titulo
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((x) => x[0]!.toUpperCase())
          .join("") || "?";
      switch (pl.disposicion) {
        case "imagenArriba":
          contenido = (
            <>
              <div className="vf-tarjeta-foto">{img ? <img src={img} alt="" loading="lazy" /> : <IconoVf nombre={icono ?? "image"} tamano={28} />}</div>
              <div className="vf-tarjeta-texto">{cuerpo}</div>
            </>
          );
          break;
        case "galeria":
          contenido = (
            <div className="vf-tarjeta-galeria">
              {img ? <img src={img} alt={titulo} loading="lazy" /> : <div className="vf-tarjeta-sinfoto"><IconoVf nombre="image" tamano={28} /></div>}
              <div className="vf-tarjeta-velo">
                <strong>{titulo}</strong>
                {texto(v("subtitulo")) && <span>{texto(v("subtitulo"))}</span>}
              </div>
            </div>
          );
          break;
        case "avatar":
          contenido = (
            <div className="vf-tarjeta-fila">
              <div className="vf-tarjeta-avatar" aria-hidden="true">
                {img ? <img src={img} alt="" loading="lazy" /> : icono ? <IconoVf nombre={icono} tamano={20} /> : iniciales}
              </div>
              <div className="vf-tarjeta-texto">{cuerpo}</div>
            </div>
          );
          break;
        case "fecha":
          contenido = (
            <div className="vf-tarjeta-fila">
              <div className={`vf-tarjeta-dia ${f && "d" in f && f.iso && f.iso < hoy ? "pasado" : ""}`} aria-hidden="true">
                {f && "d" in f && f.d ? (
                  <>
                    <span>{f.d.toLocaleDateString("es-ES", { month: "short", timeZone: zona }).replace(".", "")}</span>
                    <strong>{f.d.toLocaleDateString("es-ES", { day: "numeric", timeZone: zona })}</strong>
                  </>
                ) : (
                  <IconoVf nombre="calendar" tamano={20} />
                )}
              </div>
              <div className="vf-tarjeta-texto">
                {f && <span className="sr-only">{f.texto}. </span>}
                {cuerpo}
              </div>
            </div>
          );
          break;
        case "valor":
          contenido = (
            <div className="vf-tarjeta-texto">
              <div className="vf-tarjeta-cabeza">
                <span className="vf-tarjeta-indicador">
                  {icono && <IconoVf nombre={icono} tamano={15} />}
                  {titulo}
                </span>
                {insigniaEl}
              </div>
              <span className="vf-tarjeta-grande">{textoValor || "—"}</span>
              {texto(v("subtitulo")) && <span className="vf-tarjeta-subtitulo">{texto(v("subtitulo"))}</span>}
              {progreso !== null && (
                <div className="vf-kpi-barra" role="progressbar" aria-valuenow={Math.round(progreso)} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso">
                  <span style={{ width: `${progreso}%` }} />
                </div>
              )}
            </div>
          );
          break;
        default:
          contenido = (
            <div className="vf-tarjeta-fila">
              {icono && (
                <div className="vf-tarjeta-avatar icono" aria-hidden="true">
                  <IconoVf nombre={icono} tamano={18} />
                </div>
              )}
              <div className="vf-tarjeta-texto">{cuerpo}</div>
            </div>
          );
      }
    }
    const clase = `vf-tarjeta vf-tarjeta--${libre ? "libre" : pl.disposicion}`;
    const key = String(clave ?? i);
    if (destino && estado.activo) {
      let href = "";
      try {
        href = construirRuta(destino.ruta, Object.fromEntries(Object.entries((p.enlaceParametros as Record<string, ValorExpresion>) ?? {}).map(([k, e]) => [k, String(evaluarValor(e, { ...ctx.valores, fila: reg }) ?? "")])));
      } catch {
        href = "";
      }
      if (href)
        return (
          <li key={key}>
            <Link href={href} className={`${clase} pulsable`}>
              {contenido}
            </Link>
          </li>
        );
    }
    if (conSenal && estado.activo)
      return (
        <li key={key}>
          <Pulsable nodo={nodo.id} senal="alPulsarTarjeta" registro={reg} className={`${clase} pulsable`} etiqueta={libre ? `Tarjeta ${i + 1}` : texto(evaluar("titulo", reg)) || `Tarjeta ${i + 1}`}>
            {contenido}
          </Pulsable>
        </li>
      );
    return (
      <li key={key}>
        <div className={clase}>{contenido}</div>
      </li>
    );
  };

  const ancho = typeof p.anchoMinimo === "number" ? p.anchoMinimo : 240;
  const estilo = { "--ancho-tarjeta": `${ancho}px` } as CSSProperties;
  const lista = (regs: Registro[], etiqueta?: string) => (
    <ul className="vf-tarjetas-rejilla" style={estilo} aria-label={etiqueta}>
      {regs.map((r, i) => tarjeta(r, i))}
    </ul>
  );
  const agrupar = s("agruparPor");
  let cuerpo: ReactNode;
  if (!registros.length) cuerpo = <div className="vf-tarjetas-vacio">{s("vacio") || "No hay registros"}</div>;
  else if (agrupar) {
    const def = tabla?.campos.find((c) => c.id === agrupar);
    const grupos = new Map<string, Registro[]>();
    for (const r of registros) {
      const k = String(r[agrupar] ?? "");
      grupos.set(k, [...(grupos.get(k) ?? []), r]);
    }
    const orden = s("ordenColumnas").split(",").map((x) => x.trim()).filter(Boolean);
    const claves = [...orden.filter((o) => grupos.has(o) || true), ...[...grupos.keys()].filter((k) => !orden.includes(k)).sort()];
    cuerpo = (
      <div className="vf-tarjetas-kanban" style={estilo}>
        {claves.map((k) => {
          const regs = grupos.get(k) ?? [];
          const titulo = k === "" ? "(sin valor)" : formatear(k, def);
          return (
            <section key={k} className="vf-kanban-columna" aria-label={`${titulo}: ${regs.length}`}>
              <header>
                <span>{titulo}</span>
                <span className="vf-kanban-cuenta">{regs.length}</span>
              </header>
              {regs.length ? (
                <ul className="vf-tarjetas-columna">{regs.map((r, i) => tarjeta(r, i))}</ul>
              ) : (
                <div className="vf-kanban-vacia">Nada aquí</div>
              )}
            </section>
          );
        })}
      </div>
    );
  } else cuerpo = lista(registros);

  const limite = pagina.limite || 1;
  const actual = Math.floor(pagina.offset / limite) + 1;
  const enlacePag = (n: number) => {
    const q = new URLSearchParams(ctx.query);
    q.set(`${fuente}.p`, String(n));
    return `?${q.toString()}`;
  };
  return (
    <div className={clases(`vf-tarjetas ${s("densidad") === "compacta" ? "compacta" : ""}`, estado)} data-nodo={nodo.id}>
      {cuerpo}
      {(actual > 1 || pagina.hayMas) && !ctx.diseno && (
        <nav className="paginacion">
          <span>
            {pagina.total} registros · página {actual} de {Math.max(1, Math.ceil(pagina.total / limite))}
          </span>
          {actual > 1 && <Link href={enlacePag(actual - 1)} scroll={false}>‹ Anterior</Link>}
          {pagina.hayMas && <Link href={enlacePag(actual + 1)} scroll={false}>Siguiente ›</Link>}
        </nav>
      )}
    </div>
  );
}

/** Minigráfica en SVG (sin librerías): área o barras, con el último punto marcado. */
function Minigrafica({ valores, tipo, color }: { valores: (number | null)[]; tipo: string; color: string }) {
  const v = valores.map((x) => x ?? 0);
  if (v.length < 2) return null;
  const max = Math.max(...v, 0);
  const min = Math.min(...v, 0);
  const rango = max - min || 1;
  const W = 120;
  const H = 32;
  const x = (i: number) => (i / (v.length - 1)) * W;
  const y = (n: number) => H - 2 - ((n - min) / rango) * (H - 4);
  if (tipo === "barras") {
    const bw = W / v.length;
    return (
      <svg className="vf-kpi-mini" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {v.map((n, i) => (
          <rect key={i} x={i * bw + 1} width={Math.max(1, bw - 2)} y={Math.min(y(n), y(0))} height={Math.max(1, Math.abs(y(0) - y(n)))} rx="1" fill={color} opacity={i === v.length - 1 ? 1 : 0.45} />
        ))}
      </svg>
    );
  }
  const linea = v.map((n, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(" ");
  return (
    <svg className="vf-kpi-mini" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${linea} L${W},${H} L0,${H} Z`} fill={color} opacity="0.12" />
      <path d={linea} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <circle cx={x(v.length - 1)} cy={y(v.at(-1)!)} r="2.2" fill={color} />
    </svg>
  );
}

/** Indicador (KPI): valor, variación frente a la comparación, progreso hacia el objetivo y minigráfica. */
async function Kpi({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as Record<string, unknown>;
  const fila = (ctx.formulario?.registro ?? {}) as Record<string, unknown>;
  const v = await valoresKpi(ctx.app, ctx.pagina, nodo, { ...ctx.valores, fila }, ctx.query, ctx.datos, !!ctx.diseno);
  const fmt = formateador(String(p.formato ?? "numero"), typeof p.decimales === "number" ? p.decimales : 0);
  const sufijo = typeof p.sufijo === "string" && p.sufijo ? ` ${p.sufijo}` : "";
  const masEsMejor = p.masEsMejor !== false;
  const color = temaDe(ctx.app).claro.principal;
  let variacion: ReactNode = null;
  if (v.valor !== null && v.anterior !== null) {
    const dif = v.valor - v.anterior;
    const pct = v.anterior !== 0 ? (dif / Math.abs(v.anterior)) * 100 : null;
    const sube = dif > 0;
    const bien = dif === 0 ? null : sube === masEsMejor;
    const modo = String(p.variacion ?? "porcentaje");
    const textoPct = pct === null ? "" : `${pct > 0 ? "+" : ""}${pct.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`;
    const textoDif = `${dif > 0 ? "+" : ""}${fmt(dif)}${sufijo}`;
    variacion = (
      <div className={`vf-kpi-variacion ${bien === null ? "igual" : bien ? "bien" : "mal"}`}>
        <span className="vf-kpi-flecha" aria-hidden="true">
          {dif === 0 ? "→" : sube ? "▲" : "▼"}
        </span>
        <span>{modo === "diferencia" || pct === null ? textoDif : modo === "ambas" ? `${textoPct} (${textoDif})` : textoPct}</span>
        <span className="vf-kpi-comparacion">{typeof p.textoComparacion === "string" ? p.textoComparacion : "vs periodo anterior"}</span>
        <span className="sr-only">{bien === null ? "sin cambios" : bien ? "mejora" : "empeora"}</span>
      </div>
    );
  }
  const progreso = v.valor !== null && v.objetivo ? Math.max(0, Math.min(100, (v.valor / v.objetivo) * 100)) : null;
  const contenido = (
    <>
      <div className="vf-kpi-cabecera">
        {typeof p.icono === "string" && p.icono && <IconoVf nombre={p.icono} tamano={16} className="vf-kpi-icono" />}
        <span className="vf-kpi-titulo">{String(p.titulo ?? "")}</span>
      </div>
      <div className="vf-kpi-cuerpo">
        <div className="vf-kpi-valor">{v.error ? "—" : v.valor === null ? "—" : `${fmt(v.valor)}${sufijo}`}</div>
        {v.serie && <Minigrafica valores={v.serie.valores} tipo={String(p.tendenciaTipo ?? "area")} color={color} />}
      </div>
      {variacion}
      {progreso !== null && (
        <div className="vf-kpi-objetivo">
          <div className="vf-kpi-barra" role="progressbar" aria-valuenow={Math.round(progreso)} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso hacia el objetivo">
            <span style={{ width: `${progreso}%` }} />
          </div>
          <small>
            {Math.round(progreso)} % del objetivo ({fmt(v.objetivo!)}
            {sufijo})
          </small>
        </div>
      )}
      {v.error && <small className="vf-kpi-error">{v.error}</small>}
    </>
  );
  const clase = clases(`vf-kpi ${progreso !== null && progreso >= 100 ? "cumplido" : ""}`, estado);
  const enlace = typeof p.enlacePagina === "string" && p.enlacePagina ? ctx.app.paginas.find((x) => x.id === p.enlacePagina) : undefined;
  if (enlace && estado.activo) {
    const params = Object.fromEntries(Object.entries((p.enlaceParametros as Record<string, ValorExpresion>) ?? {}).map(([k, e]) => [k, String(evaluarValor(e, { ...ctx.valores, fila }) ?? "")]));
    let href = "";
    try {
      href = construirRuta(enlace.ruta, params);
    } catch {
      href = "";
    }
    if (href)
      return (
        <Link href={href} className={`${clase} pulsable`} data-nodo={nodo.id}>
          {contenido}
        </Link>
      );
  }
  const conSenal = ctx.pagina.conexiones.some((c) => c.control === nodo.id && c.senal === "alPulsar");
  if (conSenal && estado.activo)
    return (
      <div data-nodo={nodo.id}>
        <Pulsable nodo={nodo.id} senal="alPulsar" className={`${clase} pulsable`} etiqueta={String(p.titulo ?? "Indicador")}>
          {contenido}
        </Pulsable>
      </div>
    );
  return (
    <div className={clase} data-nodo={nodo.id}>
      {contenido}
    </div>
  );
}

/** Gráfico: los datos (con la forma de su tipo) se preparan aquí; el dibujo, en el navegador (ECharts). */
async function Grafico({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as Record<string, unknown>;
  const fila = (ctx.formulario?.registro ?? {}) as Record<string, unknown>;
  const resultado = await datosGrafico(ctx.app, ctx.pagina, nodo, { ...ctx.valores, fila }, ctx.query, !!ctx.diseno, ctx.datos);
  let extra: Record<string, unknown> | null = null;
  try {
    extra = typeof p.opcionesExtra === "string" && p.opcionesExtra.trim() ? (JSON.parse(p.opcionesExtra) as Record<string, unknown>) : null;
  } catch {
    extra = null;
  }
  const conClic = ctx.pagina.conexiones.some((c) => c.control === nodo.id && c.senal === "alPulsarPunto");
  return (
    <div className={clases("vf-grafico-caja", estado)} data-nodo={nodo.id}>
      <GraficoCliente
        nodo={nodo.id}
        {...(typeof p.titulo === "string" && p.titulo ? { titulo: p.titulo } : {})}
        {...(typeof p.subtitulo === "string" && p.subtitulo ? { subtitulo: p.subtitulo } : {})}
        alto={typeof p.alto === "number" ? p.alto : 320}
        renderizado={p.renderizado === "svg" ? "svg" : "canvas"}
        apariencia={{
          tipo: String(p.tipoGrafico ?? "barras"),
          leyenda: String(p.leyenda ?? "auto"),
          etiquetas: p.etiquetas === true,
          formato: String(p.formato ?? "numero"),
          decimales: typeof p.decimales === "number" ? p.decimales : 2,
          paleta: String(p.paleta ?? "tema"),
          zoom: p.zoom === true,
          herramientas: p.herramientas !== false && !ctx.diseno,
          animacion: p.animacion !== false && !ctx.diseno,
          maximo: typeof p.maximo === "number" ? p.maximo : 100,
          colorPrincipal: temaDe(ctx.app).claro.principal,
          extra,
        }}
        resultado={resultado}
        desarrollo={process.env.NODE_ENV !== "production" || !!ctx.diseno}
        conClic={conClic}
      />
    </div>
  );
}

/**
 * Líneas (plural de la ficha): se cargan aquí con la cabecera de la ficha y se editan en el navegador; cada cambio
 * va a una acción que lo comprueba todo y graba al momento.
 */
async function Subrejilla({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  if (!ctx.formulario) return <div className="aviso aviso-error">Las líneas van dentro de una ficha</div>;
  const pr = propsLineas(nodo);
  // En el lienzo bastan unas pocas líneas de muestra.
  if (ctx.diseno) pr.maximo = Math.min(pr.maximo, 6);
  const datos = await cargarLineas(ctx.app, ctx.valores.usuario.rol, pr, { ...ctx.valores, fila: (ctx.formulario.registro ?? {}) as Record<string, unknown> });
  const editable = estado.activo && !estado.soloLectura;
  return (
    <section className={clases("vf-lineas", estado)} data-nodo={nodo.id} aria-disabled={!estado.activo || undefined}>
      <LineasCliente
        pagina={ctx.pagina.id}
        nodo={nodo.id}
        camino={ctx.camino}
        titulo={pr.titulo}
        datos={datos}
        permitirAlta={editable && pr.permitirAlta}
        permitirEditar={editable && pr.permitirEditar}
        permitirEliminar={editable && pr.permitirEliminar}
        confirmarEliminar={pr.confirmarEliminar}
        diseno={!!ctx.diseno}
      />
    </section>
  );
}

/** Explorador de disco: lo que puede hacer lo vuelve a decidir el servidor en cada petición (lib/ficheros-peticion.ts). */
function ExploradorDisco({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as Record<string, unknown>;
  const escribe = estado.activo && !estado.soloLectura;
  const doc = ctx.app.app.documentos;
  const destino = doc?.destinos[typeof p.destino === "string" && p.destino ? p.destino : doc.porDefecto];
  const carpeta = destino?.tipo === "disco" && typeof p.carpeta === "string" ? destino.carpetas[p.carpeta] : undefined;
  const rol = ctx.valores.usuario.rol;
  const puede = (l: string[] | undefined) => !!l && (l.includes("*") || l.includes(rol));
  return (
    <div className={clases("vf-bloque-ficheros", estado)} data-nodo={nodo.id} aria-disabled={!estado.activo || undefined}>
      <ExploradorDiscoCliente
        pagina={ctx.pagina.id}
        nodo={nodo.id}
        camino={ctx.camino}
        titulo={typeof p.titulo === "string" ? p.titulo : ""}
        tipos={typeof p.tipos === "string" ? p.tipos : ""}
        diseno={!!ctx.diseno}
        navegar={p.navegar !== false}
        permitirSubir={escribe && p.permitirSubir !== false && puede(carpeta?.escribir)}
        permitirCrearCarpetas={escribe && p.permitirCrearCarpetas !== false && puede(carpeta?.escribir)}
        permitirRenombrar={escribe && p.permitirRenombrar !== false && puede(carpeta?.escribir)}
        permitirEliminar={escribe && p.permitirEliminar === true && puede(carpeta?.borrar)}
        conElegir={ctx.pagina.conexiones.some((c) => c.control === nodo.id && c.senal === "alElegirFichero")}
      />
    </div>
  );
}

/** Documentos de la ficha: se cargan desde el navegador (no retrasan la ficha); en un alta, aún no hay. */
function Documentos({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  if (!ctx.formulario) return <div className="aviso aviso-error">Los documentos van dentro de una ficha</div>;
  const p = (nodo.props ?? {}) as Record<string, unknown>;
  return (
    <div className={clases("vf-bloque-ficheros", estado)} data-nodo={nodo.id} aria-disabled={!estado.activo || undefined}>
      <DocumentosCliente
        pagina={ctx.pagina.id}
        nodo={nodo.id}
        camino={ctx.camino}
        titulo={typeof p.titulo === "string" ? p.titulo : ""}
        tipos={typeof p.tipos === "string" ? p.tipos : ""}
        diseno={!!ctx.diseno}
        alta={!ctx.formulario.registro}
        confirmarEliminar={typeof p.confirmarEliminar === "string" && p.confirmarEliminar ? p.confirmarEliminar : "¿Quitar este documento?"}
      />
    </div>
  );
}

async function OpcionesFicha({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const b = baseControl(nodo, ctx, estado);
  if (!b.f) return <div className="aviso aviso-error">Las opciones {b.campo} no están dentro de un formulario</div>;
  const valor = valorEleccion(b.valor, b.def);
  const o = await opcionesIniciales(nodo, ctx, valor);
  const p = (nodo.props ?? {}) as { estilo?: string; disposicion?: string };
  return (
    <EnvolturaCampo nodo={nodo} tipo="opciones" estado={estado} id={b.id} etiqueta={b.etiqueta} ayuda={b.ayuda} editable={b.editable} sinLabel>
      {b.editable ? (
        <OpcionesCliente
          pagina={ctx.pagina.id}
          nodo={nodo.id}
          camino={ctx.camino}
          campo={b.campo}
          valor={valor}
          opciones={o.opciones}
          dependencias={dependenciasOpciones(o.pr)}
          obligatorio={estado.obligatorio}
          estilo={p.estilo ?? "radio"}
          disposicion={p.disposicion ?? "vertical"}
          etiqueta={b.etiqueta}
          {...(b.ayuda ? { describedBy: `${b.id}-ayuda` } : {})}
        />
      ) : (
        <output className="campo-valor">{o.textoValor || "—"}</output>
      )}
      {o.error && <small className="nota error">{o.error}</small>}
    </EnvolturaCampo>
  );
}

function InterruptorFicha({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const b = baseControl(nodo, ctx, estado);
  if (!b.f) return <div className="aviso aviso-error">El interruptor {b.campo} no está dentro de un formulario</div>;
  const p = (nodo.props ?? {}) as { estilo?: string; textoSi?: string; textoNo?: string };
  const activo = Boolean(b.valor);
  return (
    <EnvolturaCampo nodo={nodo} tipo="interruptor" estado={estado} id={b.id} etiqueta={b.etiqueta} ayuda={b.ayuda} editable={b.editable}>
      {b.editable ? (
        <InterruptorCliente
          id={b.id}
          nodo={nodo.id}
          campo={b.campo}
          valor={activo}
          estilo={p.estilo ?? "interruptor"}
          {...(p.textoSi ? { textoSi: p.textoSi } : {})}
          {...(p.textoNo ? { textoNo: p.textoNo } : {})}
          obligatorio={estado.obligatorio}
          {...(b.ayuda ? { describedBy: `${b.id}-ayuda` } : {})}
        />
      ) : (
        <output id={b.id} className="campo-valor">
          {(activo ? p.textoSi : p.textoNo) || (activo ? "Sí" : "No")}
        </output>
      )}
    </EnvolturaCampo>
  );
}

function Boton({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = nodo.props as { texto: string; variante?: string; confirmar?: string; icono?: string; soloIcono?: boolean; seleccion?: "no" | "una" | "alMenosUna"; atajo?: string };
  return (
    <BotonPagina
      nodo={nodo.id}
      texto={p.texto}
      variante={p.variante ?? "principal"}
      {...(p.confirmar ? { confirmar: p.confirmar } : {})}
      {...(p.icono ? { icono: <IconoVf nombre={p.icono} tamano={16} /> } : {})}
      {...(p.soloIcono && p.icono ? { soloIcono: true } : {})}
      {...(p.seleccion && p.seleccion !== "no" ? { seleccion: p.seleccion } : {})}
      {...(p.atajo ? { atajo: p.atajo } : {})}
      activo={estado.activo}
      clases={clases("", estado)}
    />
  );
}

// ---------------------------------------------------------------- lote v1, tanda A (COMPONENTES-LOTE-V1.md §2)

/** Texto con datos: la fórmula si la hay (F7), si no el texto fijo. Una fórmula rota da el texto fijo. */
function textoConDatos(fijo: unknown, formula: unknown, ctx: ContextoRender): string {
  if (typeof formula === "string" && formula) {
    const v = evaluarValor(formula, ctx.valores);
    if (v !== null) return typeof v === "object" ? JSON.stringify(v) : String(v);
  }
  return typeof fijo === "string" ? fijo : "";
}

/**
 * Pestañas: la abierta la decidió la carga de datos (`ctx.pestanas`). Con carga diferida solo se pinta su
 * contenido (el de las demás ni se pidió); sin ella, se pintan todas y el navegador cambia al instante.
 * Una pestaña sin el rol no sale (ni su contenido llega al navegador).
 */
function Pestanas({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { estilo?: string; cargaDiferida?: boolean; ocupaAlto?: boolean };
  // Dentro de una ficha todas las pestañas son el mismo registro y se guardan juntas: se pintan todas (sin
  // carga diferida), así los campos de las pestañas cerradas también se validan y se envían.
  const diferida = p.cargaDiferida !== false && !ctx.formulario;
  const visibles = (nodo.hijos ?? [])
    .filter((h) => h.tipo === "pestana")
    .map((h) => ({ h, e: estadoNodo(h, ctx.padre, ctx.valores) }))
    .filter((x) => x.e.permitido && (x.e.visible || ctx.diseno?.ocultos));
  const pedida = ctx.pestanas?.get(nodo.id);
  const activa = visibles.find((x) => x.h.id === pedida)?.h.id ?? visibles[0]?.h.id ?? null;
  const elementos: ElementoPestana[] = visibles.map(({ h, e }) => {
    const pp = (h.props ?? {}) as { titulo?: string; tituloDatos?: string; icono?: string; contador?: string; avisoSi?: string };
    let contador: string | null = null;
    if (pp.contador) {
      const v = evaluarValor(pp.contador, ctx.valores);
      if (v !== null && v !== undefined && v !== "") contador = typeof v === "number" ? v.toLocaleString("es-ES") : String(v);
    }
    return {
      id: h.id,
      titulo: textoConDatos(pp.titulo, pp.tituloDatos, ctx),
      icono: pp.icono ? <IconoVf nombre={pp.icono} tamano={15} className="vf-pestana-icono" /> : null,
      contador,
      aviso: pp.avisoSi ? cumpleCondicion(pp.avisoSi, ctx.valores, false) : false,
      activo: e.activo,
      ...(e.visible ? {} : { oculto: true }),
    };
  });
  const paneles: Record<string, ReactNode> = {};
  for (const { h } of visibles) if (!diferida || h.id === activa) paneles[h.id] = <Renderizar nodo={h} ctx={ctx} />;
  return (
    <div data-nodo={nodo.id} aria-disabled={!estado.activo || undefined}>
      <PestanasCliente id={nodo.id} estilo={p.estilo ?? "subrayado"} diferida={diferida} ocupaAlto={p.ocupaAlto === true} elementos={elementos} activa={activa} paneles={paneles} className={clases("vf-pestanas", estado)} />
    </div>
  );
}

// ---------------------------------------------------------------- formularios reutilizables: subvista, pila, acordeón

/** Contenido de un elemento de pila o una sección de acordeón (el panel lo pone su contenedor). */
function ContenidoDe({ nodo, ctx }: { nodo: Nodo; ctx: ContextoRender }) {
  return (
    <div className={`vf-${nodo.tipo}-contenido`} data-nodo={nodo.id}>
      <Hijos nodo={nodo} ctx={ctx} />
    </div>
  );
}

/** Subvista: un formulario reutilizable incrustado (su contenido ya viene expandido en la página). */
function Subvista({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const f = String(nodo.props?.formulario ?? "");
  return (
    <div className={clases("vf-subvista", estado)} data-nodo={nodo.id} data-formulario={f || undefined}>
      {nodo.hijos?.length ? <Hijos nodo={nodo} ctx={ctx} /> : ctx.diseno ? <div className="vf-vacio-diseno">{f ? `El formulario «${f}» no se puede pintar (mira Problemas)` : "Elige un formulario reutilizable"}</div> : null}
    </div>
  );
}

/** Pila: se ve el elemento que dé «Mostrar según» (o el de la URL / el comando). */
function Pila({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { mostrarSegun?: string; cargaDiferida?: boolean };
  const enFicha = !!ctx.formulario;
  const fila = (ctx.formulario?.registro ?? {}) as Record<string, unknown>;
  const conFila = { ...ctx.valores, fila };
  const visibles = (nodo.hijos ?? [])
    .filter((h) => h.tipo === "elementoPila")
    .map((h) => ({ h, e: estadoNodo(h, ctx.padre, ctx.valores) }))
    .filter((x) => x.e.permitido && (x.e.visible || ctx.diseno?.ocultos));
  const valorDe = (h: Nodo) => {
    const f = (h.props as { valor?: string } | undefined)?.valor;
    if (!f) return null;
    try {
      return evaluarValor(f, conFila);
    } catch {
      return null;
    }
  };
  const elementos: ElementoPilaCliente[] = visibles.map(({ h }) => ({ id: h.id, valor: valorDe(h), formula: (h.props as { valor?: string } | undefined)?.valor ?? null, porDefecto: !!(h.props as { porDefecto?: boolean } | undefined)?.porDefecto }));
  let activa = ctx.pestanas?.get(nodo.id);
  if (activa === undefined) {
    // Según datos (o en el lienzo): se decide ahora, con el registro.
    if (p.mostrarSegun && !ctx.diseno) {
      let v: unknown = null;
      try {
        v = evaluarValor(p.mostrarSegun, conFila);
      } catch {
        v = null;
      }
      activa = (elementos.find((e) => e.valor !== null && String(e.valor) === String(v)) ?? elementos.find((e) => e.porDefecto))?.id ?? "";
    } else activa = (ctx.query[`${nodo.id}.t`] && elementos.some((e) => e.id === ctx.query[`${nodo.id}.t`]) ? ctx.query[`${nodo.id}.t`] : elementos[0]?.id) ?? "";
  }
  // Todo pintado (cambio al momento) dentro de una ficha, sin carga diferida y en el lienzo.
  const local = enFicha || p.cargaDiferida === false || !!ctx.diseno;
  const paneles: Record<string, ReactNode> = {};
  for (const { h } of visibles) if (local || h.id === activa) paneles[h.id] = <Renderizar nodo={h} ctx={ctx} />;
  return (
    <div data-nodo={nodo.id}>
      <PilaCliente
        id={nodo.id}
        activa={activa}
        elementos={elementos}
        paneles={paneles}
        local={local}
        segun={enFicha && p.mostrarSegun ? p.mostrarSegun : null}
        valores={enFicha && p.mostrarSegun ? (ctx.valores as ContextoValores) : null}
        className={clases("vf-pila", estado)}
        diseno={!!ctx.diseno}
      />
    </div>
  );
}

/** Acordeón (caja de formularios): secciones plegables; las cerradas no piden datos (fuera de una ficha). */
function Acordeon({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { soloUna?: boolean; cargaDiferida?: boolean; recordar?: boolean; estilo?: string };
  const visibles = (nodo.hijos ?? [])
    .filter((h) => h.tipo === "seccionAcordeon")
    .map((h) => ({ h, e: estadoNodo(h, ctx.padre, ctx.valores) }))
    .filter((x) => x.e.permitido && (x.e.visible || ctx.diseno?.ocultos));
  const abiertas = ctx.diseno ? visibles.map((x) => x.h.id) : (ctx.pestanas?.get(nodo.id) ?? "").split(",").filter(Boolean);
  const secciones: SeccionCliente[] = visibles.map(({ h, e }) => {
    const pp = (h.props ?? {}) as { titulo?: string; tituloDatos?: string; icono?: string; contador?: string; avisoSi?: string };
    let contador: string | null = null;
    if (pp.contador) {
      const v = evaluarValor(pp.contador, ctx.valores);
      if (v !== null && v !== undefined && v !== "") contador = typeof v === "number" ? v.toLocaleString("es-ES") : String(v);
    }
    return {
      id: h.id,
      titulo: textoConDatos(pp.titulo, pp.tituloDatos, ctx),
      icono: pp.icono ? <IconoVf nombre={pp.icono} tamano={16} className="vf-pestana-icono" /> : null,
      contador,
      aviso: pp.avisoSi ? cumpleCondicion(pp.avisoSi, ctx.valores, false) : false,
      activo: e.activo,
      ...(e.visible ? {} : { oculto: true }),
    };
  });
  // Dentro de una ficha, todas pintadas: sus campos se validan y se envían con el mismo «Guardar».
  const local = !!ctx.formulario || p.cargaDiferida === false || !!ctx.diseno;
  const paneles: Record<string, ReactNode> = {};
  for (const { h } of visibles) if (local || abiertas.includes(h.id)) paneles[h.id] = <Renderizar nodo={h} ctx={ctx} />;
  return (
    <div data-nodo={nodo.id} aria-disabled={!estado.activo || undefined}>
      <AcordeonCliente
        pagina={ctx.pagina.id}
        id={nodo.id}
        abiertas={abiertas}
        secciones={secciones}
        paneles={paneles}
        local={local}
        soloUna={!!p.soloUna}
        recordar={!!p.recordar}
        estilo={p.estilo ?? "tarjetas"}
        className={clases("vf-acordeon", estado)}
        diseno={!!ctx.diseno}
      />
    </div>
  );
}

/**
 * Pasos (formulario por pasos): todos pintados (lo escrito no se pierde y, en una ficha, todo se envía junto al
 * finalizar); se ve el de la URL o el primero. «Incluir si» se evalúa aquí con el registro y, en una ficha, se
 * recalcula en el navegador al escribir.
 */
function Pasos({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { indicador?: string; validarAlAvanzar?: boolean; permitirSaltar?: boolean; textoAnterior?: string; textoSiguiente?: string; textoFinalizar?: string };
  const enFicha = !!ctx.formulario;
  const visibles = (nodo.hijos ?? [])
    .filter((h) => h.tipo === "paso")
    .map((h) => ({ h, e: estadoNodo(h, ctx.padre, ctx.valores) }))
    .filter((x) => x.e.permitido && (x.e.visible || ctx.diseno?.ocultos));
  const pasos: PasoCliente[] = visibles.map(({ h, e }) => {
    const pp = (h.props ?? {}) as { titulo?: string; descripcion?: string; icono?: string; incluirSi?: string; resumen?: boolean };
    return {
      id: h.id,
      titulo: pp.titulo ?? h.id,
      descripcion: pp.descripcion ?? null,
      icono: pp.icono ? <IconoVf nombre={pp.icono} tamano={15} className="vf-pestana-icono" /> : null,
      incluirSi: pp.incluirSi && enFicha ? pp.incluirSi : null,
      incluido: !pp.incluirSi || !!ctx.diseno || cumpleCondicion(pp.incluirSi, ctx.valores, true),
      resumen: !!pp.resumen,
      activo: e.activo,
      ...(e.visible ? {} : { oculto: true }),
    };
  });
  const pedida = ctx.pestanas?.get(nodo.id);
  const activa = pasos.find((x) => x.id === pedida && x.incluido)?.id ?? pasos.find((x) => x.incluido)?.id ?? "";
  const paneles: Record<string, ReactNode> = {};
  for (const { h } of visibles) paneles[h.id] = <Renderizar nodo={h} ctx={ctx} />;
  return (
    <div data-nodo={nodo.id} aria-disabled={!estado.activo || undefined}>
      <PasosCliente
        id={nodo.id}
        activa={activa}
        pasos={pasos}
        paneles={paneles}
        enFicha={enFicha}
        valores={enFicha && pasos.some((x) => x.incluirSi) ? (ctx.valores as ContextoValores) : null}
        indicador={p.indicador ?? "numeros"}
        validar={p.validarAlAvanzar !== false}
        permitirSaltar={p.permitirSaltar !== false}
        textos={{ anterior: p.textoAnterior ?? "Anterior", siguiente: p.textoSiguiente ?? "Siguiente", finalizar: p.textoFinalizar ?? "Finalizar" }}
        className={clases("vf-pasos", estado)}
        diseno={!!ctx.diseno}
      />
    </div>
  );
}

/** Contenido de una pestaña (el panel lo pone Pestañas; aquí lo que va dentro, medible en el lienzo). */
function Pestana({ nodo, ctx }: { nodo: Nodo; ctx: ContextoRender }) {
  return (
    <div className="vf-pestana-contenido" data-nodo={nodo.id}>
      <Hijos nodo={nodo} ctx={ctx} />
    </div>
  );
}

function Grupo({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { titulo?: string; tituloDatos?: string; descripcion?: string; icono?: string; estilo?: string; botonesEnCabecera?: boolean; plegable?: boolean; abiertoAlInicio?: boolean; recordar?: boolean };
  const titulo = textoConDatos(p.titulo, p.tituloDatos, ctx);
  const hijos = nodo.hijos ?? [];
  const enCabecera = p.botonesEnCabecera ? hijos.filter((h) => h.tipo === "boton") : [];
  const cuerpo = hijos.filter((h) => !enCabecera.includes(h));
  const clase = `${clases(`vf-grupo vf-grupo-${p.estilo ?? "tarjeta"}`, estado)}`;
  const textos = (titulo || p.descripcion || p.icono) && (
    <span className="vf-grupo-titulos">
      {p.icono && <IconoVf nombre={p.icono} tamano={18} className="vf-grupo-icono" />}
      <span>
        {titulo && <span className="vf-grupo-titulo">{titulo}</span>}
        {p.descripcion && <span className="vf-grupo-descripcion">{p.descripcion}</span>}
      </span>
    </span>
  );
  const botones = enCabecera.length > 0 && (
    <span className="vf-grupo-botones">
      {enCabecera.map((h) => (
        <Renderizar key={h.id} nodo={h} ctx={ctx} />
      ))}
    </span>
  );
  const contenido = cuerpo.map((h) => <Renderizar key={h.id} nodo={h} ctx={ctx} />);
  if (p.plegable) {
    const guardado = (ctx.preferencias?.[`grupo:${ctx.pagina.id}/${nodo.id}`] as { abierto?: unknown } | undefined)?.abierto;
    const abierto = p.recordar !== false && typeof guardado === "boolean" ? guardado : p.abiertoAlInicio !== false;
    return (
      <GrupoPlegable pagina={ctx.pagina.id} nodo={nodo.id} abierto={abierto} recordar={p.recordar !== false} className={clase} idCuerpo={`g-${nodo.id}`} cabecera={<>{textos}</>} botones={botones || undefined}>
        {contenido}
      </GrupoPlegable>
    );
  }
  return (
    <section className={clase} data-nodo={nodo.id} aria-disabled={!estado.activo || undefined}>
      {(textos || botones) && (
        <div className="vf-grupo-cabecera">
          {textos}
          {botones}
        </div>
      )}
      <div className="vf-grupo-cuerpo">{contenido}</div>
    </section>
  );
}

function Espaciador({ nodo, ctx }: { nodo: Nodo; ctx: ContextoRender }) {
  const p = (nodo.props ?? {}) as { tipo?: string; tamano?: number };
  const t = p.tamano ?? 16;
  const horizontal = ctx.enLayout === "horizontal" || ctx.enLayout === "flujo";
  const estilo = p.tipo === "fijo" ? (horizontal ? { width: t, minWidth: t, height: 1 } : { height: t, minHeight: t }) : horizontal ? { minWidth: 0, height: 1 } : { minHeight: 0 };
  return <div className={`vf-espaciador ${p.tipo === "fijo" ? "fijo" : "expandible"}`} data-nodo={nodo.id} style={estilo} aria-hidden="true" />;
}

const ICONO_AVISO: Record<string, string> = { info: "info", exito: "circle-check", aviso: "triangle-alert", error: "circle-x" };

function Aviso({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { variante?: string; titulo?: string; texto?: string; textoDatos?: string; icono?: string; cerrable?: boolean; textoAccion?: string };
  const v = p.variante ?? "info";
  const texto = textoConDatos(p.texto, p.textoDatos, ctx);
  return (
    <AvisoCliente pagina={ctx.pagina.id} nodo={nodo.id} cerrable={!!p.cerrable} textoAccion={p.textoAccion} activo={estado.activo} className={clases(`vf-aviso vf-aviso-${v}`, estado)} rol={v === "error" || v === "aviso" ? "alert" : "status"} diseno={!!ctx.diseno}>
      <IconoVf nombre={p.icono || ICONO_AVISO[v]} tamano={20} className="vf-aviso-icono" />
      <div className="vf-aviso-textos">
        {p.titulo && <strong>{p.titulo}</strong>}
        {texto && <span style={{ whiteSpace: "pre-line" }}>{texto}</span>}
      </div>
    </AvisoCliente>
  );
}

/** Formato de un valor de fórmula (etiqueta y valor). Con «auto» y #CAMPO, el del tipo del campo. */
function formatoValor(v: unknown, formato: string, decimales: number | undefined, def: CampoEsquema | undefined): string {
  if (v === null || v === undefined || v === "") return "";
  const num = (min: number, max: number) => Number(v).toLocaleString("es-ES", { minimumFractionDigits: min, maximumFractionDigits: max });
  switch (formato) {
    case "texto":
      return String(v);
    case "numero":
      return Number.isFinite(Number(v)) ? num(decimales ?? 0, decimales ?? 6) : String(v);
    case "moneda":
      return Number.isFinite(Number(v)) ? Number(v).toLocaleString("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: decimales ?? 2, maximumFractionDigits: decimales ?? 2 }) : String(v);
    case "porcentaje":
      return Number.isFinite(Number(v)) ? `${num(decimales ?? 0, decimales ?? 2)} %` : String(v);
    case "siNo":
      return v === true || v === 1 || v === "1" || v === "true" ? "Sí" : "No";
    case "fecha":
    case "fechaLarga":
    case "fechaHora":
      return formatear(v, { tipo: formato === "fechaHora" ? "fechaHora" : "fecha" } as CampoEsquema, formato === "fechaLarga" ? { fecha: "larga" } : undefined);
    default:
      return def ? formatear(v, def, decimales !== undefined ? { decimales } : undefined) : typeof v === "object" ? JSON.stringify(v) : String(v);
  }
}

/** «FAM.NAME» desde la tabla `tabla`: definición del campo final con el nombre «Familia › Nombre» (modelo › maestros). */
function defCampoMaestro(ctx: ContextoRender, tabla: string | undefined, ruta: string): CampoEsquema | undefined {
  if (!tabla || !ctx.app.esquema || !ruta.includes(".")) return undefined;
  const r = rutaMaestro(ctx.app.esquema, tabla, ruta);
  if (!r.ok) return undefined;
  const nombres = r.pasos.map((x) => tablaEsquema(ctx.app, x.desde)?.campos.find((c) => c.id === x.puntero)?.nombre || x.puntero);
  return { ...(r.campo as CampoEsquema), id: ruta, nombre: [...nombres, r.campo.nombre].join(" › "), calculado: true };
}

function EtiquetaValor({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { etiqueta?: string; valor?: string; formato?: string; decimales?: number; disposicion?: string; destacado?: boolean; copiable?: boolean; enlacePagina?: string; enlaceParametros?: Record<string, unknown> };
  // #CAMPO tal cual: se sabe el campo (etiqueta y formato por defecto).
  // #FAM.NAME: el campo del maestro («Familia › Nombre») con el tipo del campo final.
  const solo = /^#([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*)$/.exec((p.valor ?? "").trim());
  const tabla = ctx.formulario?.tabla ?? undefined;
  const def = solo ? (tabla?.campos.find((c) => c.id === solo[1]) ?? defCampoMaestro(ctx, tabla?.id, solo[1]!)) : undefined;
  const valor = p.valor ? evaluarValor(p.valor, ctx.valores) : null;
  const formato = (p.formato ?? "auto") === "auto" && !def && typeof valor === "number" ? "numero" : (p.formato ?? "auto");
  const texto = formatoValor(valor, formato, p.decimales, def);
  const etiqueta = p.etiqueta || def?.nombre || "";
  let destino: string | null = null;
  const pd = p.enlacePagina ? ctx.app.paginas.find((x) => x.id === p.enlacePagina) : undefined;
  if (pd && !ctx.diseno) {
    const params = Object.fromEntries(Object.entries(p.enlaceParametros ?? {}).map(([k, f]) => [k, String(evaluarValor(f as string, ctx.valores) ?? "")]));
    destino = construirRuta(pd.ruta, params);
  }
  const alin = def ? alineacion(def) : typeof valor === "number" ? "right" : "left";
  const id = `ev-${nodo.id}`;
  return (
    <div className={clases(`vf-etiqueta-valor vf-ev-${p.disposicion ?? "arriba"}${p.destacado ? " destacado" : ""}`, estado)} data-nodo={nodo.id}>
      {etiqueta && (
        <span className="vf-ev-etiqueta" id={id}>
          {etiqueta}
        </span>
      )}
      <span className="vf-ev-valor" aria-labelledby={etiqueta ? id : undefined} style={{ textAlign: p.disposicion === "izquierda" ? alin : undefined }}>
        {destino && texto ? <Link href={destino}>{texto}</Link> : texto || <span className="vf-ev-vacio">—</span>}
        {p.copiable && texto && <BotonCopiar texto={texto} />}
      </span>
    </div>
  );
}

function Icono({ nodo, estado }: { nodo: Nodo; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { nombre?: string; tamano?: number; color?: string; ayuda?: string };
  // «Estilo si» (semáforo) manda sobre el color fijo.
  const color = estado.variante ?? p.color ?? "normal";
  return (
    <span className={`vf-icono vf-color-${color}${estado.activo ? "" : " inactivo"}`} data-nodo={nodo.id} title={p.ayuda}>
      <IconoVf nombre={p.nombre} tamano={p.tamano ?? 20} titulo={p.ayuda} />
    </span>
  );
}

function Imagen({ nodo, ctx, estado }: { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo }) {
  const p = (nodo.props ?? {}) as { origen?: string; campo?: string; recurso?: string; alternativo?: string; ajuste?: string; alto?: number; redondeo?: string; ampliar?: boolean; vacio?: string };
  const vacio = p.vacio || "Sin imagen";
  const comun = { alt: p.alternativo ?? "", ajuste: p.ajuste ?? "contener", alto: p.alto ?? 160, redondeo: p.redondeo ?? "suave", ampliar: p.ampliar !== false, vacio, nodo: nodo.id, clases: clases("", estado) };
  let src: string | null = null;
  if ((p.origen ?? "campo") === "recurso") {
    if (p.recurso && /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(png|jpe?g|gif|webp|svg|avif)$/i.test(p.recurso)) src = `/api/recurso/${p.recurso}`;
  } else {
    const f = ctx.formulario;
    // Por el servidor de la app, con los permisos del rol (como las miniaturas de la rejilla). Nunca con la clave en el navegador.
    if (f?.tabla && f.registro && p.campo && f.registro[p.campo] && f.clave !== null && f.clave !== undefined) src = `/api/objeto/${f.tabla.id}/${encodeURIComponent(String(f.clave))}/${p.campo}`;
  }
  if (!src) {
    return (
      <div className={`vf-imagen vf-imagen-${comun.redondeo} vf-imagen-vacia ${comun.clases}`} data-nodo={nodo.id} style={{ height: comun.alto, width: comun.redondeo === "circulo" ? comun.alto : undefined }}>
        {vacio}
      </div>
    );
  }
  return <ImagenCliente src={src} {...comun} />;
}

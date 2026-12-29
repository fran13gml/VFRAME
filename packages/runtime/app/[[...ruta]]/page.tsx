/** Página única del runtime: resuelve la ruta contra las páginas de la app y la pinta. */
import { origenesEditor } from "@/lib/origen-editor";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { construirRuta, CSS_MAQUETACION, inicioDe, cumpleCondicion, esFormulario, evaluarValor, fuentesDiferidas, pestanasActivas, manejadoresParaRol, RAIZ, rolPermitido, type Problema, type ContextoValores, type Pagina, contextosDePagina } from "@velneo-builder/modelo";
import { EsqueletoPagina } from "@/componentes/Esqueleto";
import type { AppEnEjecucion } from "@/lib/app";
import { AnfitrionEventos } from "@/componentes/eventos/Anfitrion";
import { Renderizar } from "@/componentes/Renderizador";
import { buscarPagina, cargarApp } from "@/lib/app";
import { cargarFuentes, filtrosUsuarioDePagina, panelDePagina, valoresDeFuentes } from "@/lib/datos";
import { Marco } from "@/componentes/Marco";
import { temaDe } from "@/lib/tema";
import { apuntarReciente, datosNavegacion, textoDePagina } from "@/lib/navegacion";
import { sesionActual } from "@/lib/sesion";
import { camposExtraDePagina, consultaConVistaPorDefecto, limitesDePagina, USUARIO_COMPARTIDAS } from "@/lib/personalizacion";
import { almacenPreferencias } from "@/lib/preferencias";
import { leerPaso, variablesDeEntrada, variablesIncluidas } from "@/lib/objetos";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ ruta?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PaginaApp({ params, searchParams }: Props) {
  const carga = cargarApp();
  if (!carga.ok) return <Problemas dir={carga.dir} problemas={carga.problemas} />;
  const app = carga.app;

  const { ruta = [] } = await params;
  const camino = `/${ruta.map(encodeURIComponent).join("/")}`;
  const sesion = await sesionActual(app);
  if (!sesion) redirect(camino === "/" ? "/entrar" : `/entrar?volver=${encodeURIComponent(camino)}`);
  const rol = app.app.roles.find((r) => r.id === sesion.usuario.rol)!;
  // «/»: el inicio del rol (navegacion.inicioPorRol) o el de la app.
  const paginaInicio = app.paginas.find((p) => p.id === inicioDe(app.app, rol.id, app.paginas))!;
  const hrefInicio = construirRuta(paginaInicio.ruta, {});
  if (camino === "/") redirect(hrefInicio);
  const encontrada = buscarPagina(app, camino);
  if (!encontrada) notFound();
  const { pagina, param } = encontrada;
  const objeto = typeof (await searchParams)._o === "string";
  // Recientes: solo páginas de verdad (no formularios abiertos como objeto) que el rol puede ver.
  if (!objeto && !esFormulario(pagina) && rolPermitido(pagina.roles, rol.id)) apuntarReciente(app, sesion.usuario.id, { href: camino, texto: textoDePagina(app, pagina.id, param) });
  const marco = {
    nombre: app.app.nombre,
    color: undefined,
    logo: temaDe(app).logo,
    actual: camino,
    navegacion: datosNavegacion(app, rol.id, sesion.usuario.id, hrefInicio),
    rol: rol.nombre,
    usuario: sesion.conLogin ? sesion.usuario.nombre : null,
    ...(sesion.empresas ? { empresas: sesion.empresas, ...(sesion.empresa !== undefined ? { empresa: sesion.empresa } : {}) } : {}),
  };
  // Seguridad: una página con roles no se muestra (ni se piden sus datos) a otros roles.
  if (!rolPermitido(pagina.roles, rol.id)) {
    return (
      <Marco {...marco}>
        <div className="aviso aviso-error">No tienes permiso para ver esta página.</div>
      </Marco>
    );
  }

  // Preferencias del usuario (rejillas personalizadas): una lectura por página.
  const preferencias = almacenPreferencias().leerTodas(app.dir, sesion.usuario.id);
  const sp = await searchParams;
  // Un formulario reutilizable no es una página: solo se abre como objeto (en una ventana, con su token).
  if (esFormulario(pagina) && typeof sp._o !== "string") notFound();
  const query = Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string" && !e[0].startsWith("_")));
  // Vista por defecto del usuario en sus rejillas: se aplica a la URL (así se ve, se comparte y «atrás» funciona).
  const compartidas = almacenPreferencias().leerTodas(app.dir, USUARIO_COMPARTIDAS);
  const conDefecto = consultaConVistaPorDefecto(app, pagina, query, rol.id, preferencias, compartidas);
  if (conDefecto) redirect(`${camino}?${new URLSearchParams({ ...conDefecto, ...Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string" && e[0].startsWith("_"))) }).toString()}`);
  const valores: ContextoValores & { usuario: { rol: string } } = {
    param,
    usuario: { rol: rol.id, id: sesion.usuario.id, nombre: sesion.usuario.nombre },
    sesion: sesion.variables,
    zonaHoraria: app.app.zonaHoraria,
    contextosDatos: contextosDePagina(app.app, pagina),
  };
  // Abierta como objeto (OBJETOS-Y-VENTANAS.md): `_o` trae sus entradas (guardadas en el servidor, de este usuario y
  // esta página) y `_v` el id de su ventana. Un token caducado o ajeno se ignora: la página se abre sin entradas.
  const token = typeof sp._o === "string" ? sp._o : "";
  const idVentana = typeof sp._v === "string" && /^[a-z0-9]{6,40}$/.test(sp._v) ? sp._v : "";
  const entradas = token ? leerPaso(token, sesion.usuario.id, pagina.id) : null;
  const ventana = idVentana ? { id: idVentana, token } : null;
  // Las variables de ENTRADA se ven en las fórmulas del servidor (fuentes, condiciones, textos).
  const deEntrada = variablesDeEntrada(pagina, valores, entradas);
  if (deEntrada) valores.variables = deEntrada;
  // Formularios reutilizables usados en la página: sus entradas, con lo que dé cada uso.
  const incluidas = variablesIncluidas(app, pagina, valores);
  if (Object.keys(incluidas).length) valores.variables = { ...(valores.variables ?? {}), ...incluidas };
  // Pestañas (pestanas.ts): la abierta de cada una, una sola vez para los datos y el dibujo; con carga
  // diferida, lo de las cerradas no se pide (y de sus contadores, solo el total).
  const pestanas = pestanasActivas(pagina, query, rol.id, (n) => cumpleCondicion(n.visibleSi, valores, true), {
    evaluar: (f) => {
      try {
        return evaluarValor(f, valores);
      } catch {
        return undefined;
      }
    },
    recordado: (id) => (preferencias[`acordeon:${pagina.id}/${id}`] as { abiertas?: string[] } | undefined)?.abiertas,
  });
  const diferidas = fuentesDiferidas(pagina, query, rol.id, pestanas);
  // Paneles de filtros: sus valores se ven en las fórmulas (filtros.fecha.desde) antes de pedir las fuentes.
  const panel = panelDePagina(app, pagina, query, rol.id);
  valores.filtros = panel.valores as Record<string, unknown>;
  valores.filtrosAnteriores = panel.valoresAnterior as Record<string, unknown>;
  // Lo de arriba es rápido (sin Velneo): el marco y el menú salen ya. El contenido, en cuanto llegan sus datos
  // (AUDITORIA-PROPUESTAS §1); mientras, un esqueleto que solo se ve si tarda (no parpadea en las páginas rápidas).
  const cuerpo = (
    <Suspense fallback={<EsqueletoPagina />}>
      <Contenido
        app={app}
        pagina={pagina}
        valores={valores}
        query={query}
        preferencias={preferencias}
        compartidas={compartidas}
        pestanas={pestanas}
        diferidas={diferidas}
        panel={panel}
        rol={rol.id}
        camino={camino}
        ventana={ventana}
        entradas={{ ...incluidas, ...(entradas ?? {}) }}
      />
    </Suspense>
  );
  // En una ventana, la página va sola: el título y el × los pone la ventana que la aloja.
  if (ventana) return <main className="vf-ventana-pagina">{cuerpo}</main>;
  const avisos = app.problemas.filter((p) => p.nivel === "aviso");
  return (
    <Marco {...marco}>
      {avisos.length > 0 && process.env.NODE_ENV !== "production" && (
        <details className="aviso aviso-aviso">
          <summary>{avisos.length} avisos de la definición</summary>
          <ul>
            {avisos.map((a, i) => (
              <li key={i}>
                <code>{a.donde}</code>: {a.mensaje}
              </li>
            ))}
          </ul>
        </details>
      )}
      {cuerpo}
    </Marco>
  );
}

/** Datos de la página (todas sus fuentes a la vez) y su dibujo. */
async function Contenido(p: {
  app: AppEnEjecucion;
  pagina: Pagina;
  valores: ContextoValores & { usuario: { rol: string } };
  query: Record<string, string>;
  preferencias: Record<string, unknown>;
  compartidas: Record<string, unknown>;
  pestanas: ReturnType<typeof pestanasActivas>;
  diferidas: ReturnType<typeof fuentesDiferidas>;
  panel: ReturnType<typeof panelDePagina>;
  rol: string;
  camino: string;
  ventana: { id: string; token: string } | null;
  entradas: Record<string, unknown>;
}) {
  const { app, pagina, query, preferencias, compartidas, pestanas, diferidas, panel, rol, camino } = p;
  const valores = { ...p.valores };
  const datos = await cargarFuentes(
    app,
    pagina,
    valores,
    (fuente) => Math.max(1, Number.parseInt(query[`${fuente}.p`] ?? "1", 10) || 1),
    filtrosUsuarioDePagina(app, pagina, query, rol, preferencias),
    diferidas.omitir,
    query,
    camposExtraDePagina(app, pagina, query, rol, preferencias),
    limitesDePagina(app, pagina, query, rol, preferencias),
    diferidas.soloTotal,
    panel,
  );
  // Los componentes ven las fuentes en sus fórmulas: fuentes.lista.total, fuentes.pedido.NUM.
  valores.fuentes = valoresDeFuentes(datos);
  // Al navegador solo van los manejadores que este rol puede disparar.
  const eventos = manejadoresParaRol(pagina, rol);
  const rutas = Object.fromEntries(app.paginas.map((x) => [x.id, x.ruta]));
  return (
    <AnfitrionEventos
      key={camino}
      pagina={pagina.id}
      manejadores={eventos.manejadores}
      conexiones={eventos.conexiones}
      variables={pagina.variables}
      rutas={rutas}
      valores={valores}
      origenesEditor={process.env.NODE_ENV !== "production" ? origenesEditor(process.env.VFRAME_EDITOR_ORIGIN) : []}
      ventana={p.ventana}
      entradas={p.entradas}
    >
      <style>{CSS_MAQUETACION}</style>
      <div className="vf-pagina">
        <Renderizar nodo={pagina.raiz} ctx={{ app, pagina, datos, query, valores, pestanas, panel, padre: { ...RAIZ, roles: pagina.roles }, camino, preferencias: preferencias, compartidas: compartidas }} />
      </div>
    </AnfitrionEventos>
  );
}

function Problemas({ dir, problemas }: { dir: string | null; problemas: Problema[] }) {
  return (
    <main className="problemas">
      <h1>La app tiene errores de definición</h1>
      {dir && (
        <p>
          Carpeta: <code>{dir}</code>
        </p>
      )}
      <ul>
        {problemas.map((p, i) => (
          <li key={i} className={p.nivel}>
            <code>{p.donde}</code>
            <span>{p.mensaje}</span>
          </li>
        ))}
      </ul>
      <p className="nota">Corrige los ficheros JSON y recarga la página.</p>
    </main>
  );
}

/** Página única del runtime: resuelve la ruta contra las páginas de la app y la pinta. */
import { notFound, redirect } from "next/navigation";
import { construirRuta, CSS_MAQUETACION, fuentesNoCargadas, manejadoresParaRol, RAIZ, rolPermitido, type Problema } from "@velneo-builder/modelo";
import { AnfitrionEventos } from "@/componentes/eventos/Anfitrion";
import { Renderizar } from "@/componentes/Renderizador";
import { buscarPagina, cargarApp } from "@/lib/app";
import { cargarFuentes, filtrosUsuarioDePagina } from "@/lib/datos";
import { salir } from "@/app/entrar/acciones";
import { sesionActual } from "@/lib/sesion";
import { camposExtraDePagina, consultaConVistaPorDefecto, limitesDePagina, USUARIO_COMPARTIDAS } from "@/lib/personalizacion";
import { almacenPreferencias } from "@/lib/preferencias";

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
  if (camino === "/") {
    const inicio = app.paginas.find((p) => p.id === app.app.inicio)!;
    redirect(construirRuta(inicio.ruta, {}));
  }
  const encontrada = buscarPagina(app, camino);
  if (!encontrada) notFound();
  const { pagina, param } = encontrada;

  const sesion = await sesionActual(app);
  if (!sesion) redirect(`/entrar?volver=${encodeURIComponent(camino)}`);
  const rol = app.app.roles.find((r) => r.id === sesion.usuario.rol)!;
  const menu = (app.app.navegacion?.menu ?? []).filter((m) => rolPermitido(m.roles ?? app.paginas.find((x) => x.id === m.pagina)?.roles, rol.id));
  const marco = {
    nombre: app.app.nombre,
    menu,
    paginas: app.paginas,
    actual: pagina.id,
    rol: rol.nombre,
    usuario: sesion.conLogin ? sesion.usuario.nombre : null,
    color: app.app.tema?.colorPrincipal,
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
  const query = Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string" && !e[0].startsWith("_")));
  // Vista por defecto del usuario en sus rejillas: se aplica a la URL (así se ve, se comparte y «atrás» funciona).
  const compartidas = almacenPreferencias().leerTodas(app.dir, USUARIO_COMPARTIDAS);
  const conDefecto = consultaConVistaPorDefecto(app, pagina, query, rol.id, preferencias, compartidas);
  if (conDefecto) redirect(`${camino}?${new URLSearchParams({ ...conDefecto, ...Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string" && e[0].startsWith("_"))) }).toString()}`);
  const valores = {
    param,
    usuario: { rol: rol.id, id: sesion.usuario.id, nombre: sesion.usuario.nombre },
    sesion: sesion.variables,
    zonaHoraria: app.app.zonaHoraria,
  };
  const datos = await cargarFuentes(
    app,
    pagina,
    valores,
    (fuente) => Math.max(1, Number.parseInt(query[`${fuente}.p`] ?? "1", 10) || 1),
    filtrosUsuarioDePagina(app, pagina, query, rol.id, preferencias),
    fuentesNoCargadas(pagina, query, rol.id),
    query,
    camposExtraDePagina(app, pagina, query, rol.id, preferencias),
    limitesDePagina(app, pagina, query, rol.id, preferencias),
  );

  const avisos = app.problemas.filter((p) => p.nivel === "aviso");
  // Al navegador solo van los manejadores que este rol puede disparar.
  const eventos = manejadoresParaRol(pagina, rol.id);
  const rutas = Object.fromEntries(app.paginas.map((p) => [p.id, p.ruta]));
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
      <AnfitrionEventos
        key={camino}
        pagina={pagina.id}
        manejadores={eventos.manejadores}
        conexiones={eventos.conexiones}
        variables={pagina.variables}
        rutas={rutas}
        valores={valores}
        origenEditor={process.env.NODE_ENV !== "production" ? (process.env.VFRAME_EDITOR_ORIGIN ?? null) : null}
      >
        <style>{CSS_MAQUETACION}</style>
        <div className="vf-pagina">
        <Renderizar nodo={pagina.raiz} ctx={{ app, pagina, datos, query, valores, padre: { ...RAIZ, roles: pagina.roles }, camino, preferencias, compartidas }} />
        </div>
      </AnfitrionEventos>
    </Marco>
  );
}

function Marco(props: {
  nombre: string;
  menu: { id: string; texto: string; pagina: string }[];
  paginas: { id: string; ruta: string }[];
  actual: string;
  rol: string;
  usuario: string | null;
  color: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="marco" style={props.color ? ({ "--principal": props.color } as React.CSSProperties) : undefined}>
      <header className="cabecera">
        <strong>{props.nombre}</strong>
        <nav>
          {props.menu.map((m) => {
            const p = props.paginas.find((x) => x.id === m.pagina);
            return p ? (
              <a key={m.id} href={p.ruta} className={m.pagina === props.actual ? "activo" : undefined}>
                {m.texto}
              </a>
            ) : null;
          })}
        </nav>
      </header>
      <main>{props.children}</main>
      <footer className="pie">
        {props.usuario ? (
          <>
            {props.usuario} · {props.rol} ·{" "}
            <form action={salir}>
              <button type="submit" className="enlace">
                Salir
              </button>
            </form>
          </>
        ) : (
          <>VFRAME · rol: {props.rol} (sin login: modo desarrollo)</>
        )}
      </footer>
    </div>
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

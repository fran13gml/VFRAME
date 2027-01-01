/**
 * Marco de la app (ENTRADA-Y-NAVEGACION.md §4): cabecera con el buscador (Ctrl+K), la empresa y el usuario; menú
 * lateral con grupos (plegable, cajón en el móvil) y, arriba, favoritos y recientes. Se pinta en el servidor: los
 * grupos son <details> (abrir y cerrar no necesita JavaScript) y los iconos no viajan al navegador. Solo el
 * buscador, la estrella de favorito, plegar el menú y cambiar de empresa son de cliente.
 */
import { cambiarEmpresa, salir, salirDeTodo } from "@/app/entrar/acciones";
import type { DatosNavegacion, GrupoMarco } from "@/lib/navegacion";
import { BotonAspecto, BotonFavorito, BotonMenu, Buscador, SelectorEmpresa } from "./MarcoCliente";
import { IconoVf } from "./IconoVf";

export interface PropsMarco {
  nombre: string;
  color: string | undefined;
  /** Enlace de la página actual (para marcar el menú y la estrella). Sin él (lienzo de diseño) no hay favorito. */
  actual: string | null;
  navegacion: DatosNavegacion;
  rol: string;
  usuario: string | null;
  empresas?: { id: string; nombre: string }[];
  empresa?: string;
  /** Lienzo del editor: sin buscador ni acciones de sesión. */
  diseno?: boolean;
  /** Logo del tema (fichero de recursos/). */
  logo?: string;
  children: React.ReactNode;
}

const contiene = (g: GrupoMarco, href: string | null): boolean => !!href && (g.elementos.some((e) => e.href === href) || g.grupos.some((h) => contiene(h, href)));

function Grupo({ g, actual, nivel }: { g: GrupoMarco; actual: string | null; nivel: number }) {
  const lista = (
    <ul className="vf-menu-lista">
      {g.elementos.map((e) => (
        <li key={e.id}>
          <a href={e.href} className={`vf-menu-item${e.href === actual ? " activo" : ""}`} aria-current={e.href === actual ? "page" : undefined} title={e.texto}>
            <IconoVf nombre={e.icono ?? "file-text"} tamano={17} />
            <span>{e.texto}</span>
          </a>
        </li>
      ))}
      {g.grupos.map((h) => (
        <li key={h.ruta}>
          <Grupo g={h} actual={actual} nivel={nivel + 1} />
        </li>
      ))}
    </ul>
  );
  if (nivel === 0) return lista;
  return (
    <details className="vf-menu-grupo" open={contiene(g, actual) || undefined} data-grupo={g.ruta}>
      <summary title={g.nombre}>
        <IconoVf nombre="folder" tamano={17} />
        <span>{g.nombre}</span>
      </summary>
      {lista}
    </details>
  );
}

export function Marco(p: PropsMarco) {
  const n = p.navegacion;
  const empresaActual = p.empresas?.find((e) => e.id === p.empresa);
  const esFavorito = !!p.actual && n.favoritos.some((f) => f.href === p.actual);
  const conMenu = n.arbol.elementos.length > 0 || n.arbol.grupos.length > 0 || n.favoritos.length > 0;
  return (
    <div className={`marco vf-marco${conMenu ? "" : " sin-menu"}`} style={p.color ? ({ "--principal": p.color } as React.CSSProperties) : undefined}>
      <header className="cabecera vf-cabecera">
        {conMenu && <BotonMenu app={p.nombre} />}
        <a href={n.inicio} className="vf-marca">
          {p.logo ? <img src={`/api/recurso/${p.logo}`} alt={p.nombre} className="vf-logo" /> : p.nombre}
        </a>
        {!p.diseno && <Buscador paginas={n.paginas} acciones={n.acciones} tablas={n.tablas} recientes={n.recientes} favoritos={n.favoritos} />}
        <div className="vf-cabecera-derecha">
          {!p.diseno && <BotonAspecto />}
          {p.actual && !p.diseno && <BotonFavorito href={p.actual} inicial={esFavorito} />}
          {p.empresas && p.empresas.length > 1 && !p.diseno ? (
            <SelectorEmpresa empresas={p.empresas} actual={p.empresa} accion={cambiarEmpresa} />
          ) : empresaActual ? (
            <span className="vf-empresa" title="Empresa">
              <IconoVf nombre="building-2" tamano={16} /> {empresaActual.nombre}
            </span>
          ) : null}
          {p.usuario ? (
            <details className="vf-usuario">
              <summary>
                <IconoVf nombre="circle-user" tamano={18} /> <span>{p.usuario}</span>
              </summary>
              <div className="vf-usuario-menu">
                <div className="vf-usuario-rol">{p.rol}</div>
                <form action={salir}>
                  <button type="submit">Salir</button>
                </form>
                <form action={salirDeTodo}>
                  <button type="submit" title="Cierra tu sesión también en los demás ordenadores y móviles">
                    Salir en todos los dispositivos
                  </button>
                </form>
              </div>
            </details>
          ) : (
            <span className="vf-usuario-dev">rol: {p.rol}</span>
          )}
        </div>
        {/* En el móvil (< 720 px) la cabecera es compacta: menú, título y búsqueda; lo demás, en «⋮». */}
        <details className="vf-cabecera-movil">
          <summary aria-label="Más: aspecto, favorito, empresa y usuario">⋮</summary>
          <div className="vf-cabecera-movil-menu">
          {!p.diseno && <BotonAspecto />}
          {p.actual && !p.diseno && <BotonFavorito href={p.actual} inicial={esFavorito} />}
          {p.empresas && p.empresas.length > 1 && !p.diseno ? (
            <SelectorEmpresa empresas={p.empresas} actual={p.empresa} accion={cambiarEmpresa} />
          ) : empresaActual ? (
            <span className="vf-empresa" title="Empresa">
              <IconoVf nombre="building-2" tamano={16} /> {empresaActual.nombre}
            </span>
          ) : null}
          {p.usuario ? (
            <details className="vf-usuario" open>
              <summary>
                <IconoVf nombre="circle-user" tamano={18} /> <span>{p.usuario}</span>
              </summary>
              <div className="vf-usuario-menu">
                <div className="vf-usuario-rol">{p.rol}</div>
                <form action={salir}>
                  <button type="submit">Salir</button>
                </form>
                <form action={salirDeTodo}>
                  <button type="submit" title="Cierra tu sesión también en los demás ordenadores y móviles">
                    Salir en todos los dispositivos
                  </button>
                </form>
              </div>
            </details>
          ) : (
            <span className="vf-usuario-dev">rol: {p.rol}</span>
          )}
                  </div>
        </details>
      </header>
      {conMenu && (
        <nav className="vf-lateral" aria-label="Menú">
          {n.favoritos.length > 0 && (
            <details className="vf-menu-grupo vf-favoritos" open>
              <summary>
                <IconoVf nombre="star" tamano={17} />
                <span>Favoritos</span>
              </summary>
              <ul className="vf-menu-lista">
                {n.favoritos.map((f) => (
                  <li key={f.href}>
                    <a href={f.href} className={`vf-menu-item${f.href === p.actual ? " activo" : ""}`} title={f.texto}>
                      <IconoVf nombre="star" tamano={15} />
                      <span>{f.texto}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <Grupo g={n.arbol} actual={p.actual} nivel={0} />
        </nav>
      )}
      <main className="vf-contenido">{p.children}</main>
      {p.usuario === null && !p.diseno && <footer className="pie">Velella · rol: {p.rol} (sin login: modo desarrollo)</footer>}
    </div>
  );
}

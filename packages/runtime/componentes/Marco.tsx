/** Marco de la app: cabecera con el menú, contenido y pie con la sesión. */
import { salir, salirDeTodo } from "@/app/entrar/acciones";

export function Marco(props: {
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
            {" · "}
            <form action={salirDeTodo}>
              <button type="submit" className="enlace" title="Cierra tu sesión también en los demás ordenadores y móviles">
                Salir en todos los dispositivos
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

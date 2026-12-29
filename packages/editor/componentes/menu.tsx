"use client";
/**
 * Pestaña «Menú»: el menú lateral de la app tal como se verá, para editarlo a mano.
 * - Grupos (anidados con «/», como «Ventas/Clientes»), en el orden de la app.
 * - Arrastrar una opción sobre otra la coloca delante y en su grupo; también se mueve con ↑ ↓.
 * - Cada opción: icono (selector), texto, grupo, página y roles que la ven (sin roles: los de la página).
 * - «Ver como»: atenúa lo que no ve ese rol.
 * - Las páginas que no están en el menú se añaden con un clic.
 * Todo es app.json › navegacion › menu (cambiarApp): se deshace con Ctrl+Z.
 */
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useEditor } from "./estado";
import { Icono } from "./iconos";
import { SelectorIcono } from "./selector-icono";
import { SelectorRoles } from "./controles";

type Item = NonNullable<NonNullable<ReturnType<typeof useEditor>["app"]["app"]["navegacion"]>["menu"]>[number];

const idLibre = (base: string, usados: Set<string>) => {
  let id = `m_${base}`.replace(/[^a-zA-Z0-9_]/g, "_");
  for (let i = 2; usados.has(id); i++) id = `m_${base}_${i}`;
  return id;
};

export function VistaMenu() {
  const ed = useEditor();
  const { app, hacer } = ed;
  const menu: Item[] = app.app.navegacion?.menu ?? [];
  const paginas = app.paginas.filter((p) => p.tipo !== "formulario");
  const [sel, setSel] = useState<string | null>(menu[0]?.id ?? null);
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const rol = ed.rolVista || app.app.roles[0]?.id || "";

  const cambiar = (l: Item[], que: string) => hacer({ op: "cambiarApp", ruta: ["navegacion", "menu"], valor: l }, `Menú: ${que}`);
  const cambiarItem = (id: string, cambio: Partial<Item>, que: string) =>
    cambiar(
      menu.map((m) => {
        if (m.id !== id) return m;
        const n = { ...m, ...cambio } as Record<string, unknown>;
        for (const k of Object.keys(n)) if (n[k] === undefined || n[k] === "" || (Array.isArray(n[k]) && !(n[k] as unknown[]).length)) delete n[k];
        return n as Item;
      }),
      que,
    );

  // Grupos en orden de aparición; sin grupo, arriba.
  const grupos = useMemo(() => {
    const orden: string[] = [];
    for (const m of menu) if (!orden.includes(m.grupo ?? "")) orden.push(m.grupo ?? "");
    return orden.sort((a, b) => (a === "" ? -1 : b === "" ? 1 : 0));
  }, [menu]);
  const nombresGrupo = useMemo(() => [...new Set([...menu.map((m) => m.grupo).filter(Boolean), ...(app.app.carpetas ?? [])])] as string[], [menu, app.app.carpetas]);

  const ve = (m: Item) => {
    if (!rol) return true;
    if (m.roles) return m.roles.includes(rol);
    const p = paginas.find((x) => x.id === m.pagina);
    return !p?.roles || p.roles.includes(rol);
  };

  const soltar = (destino: string) => {
    if (!arrastrando || arrastrando === destino) return;
    const mov = menu.find((m) => m.id === arrastrando)!;
    const dest = menu.find((m) => m.id === destino)!;
    const sin = menu.filter((m) => m.id !== arrastrando);
    const i = sin.findIndex((m) => m.id === destino);
    const nuevo = { ...mov, ...(dest.grupo ? { grupo: dest.grupo } : {}) } as Item;
    if (!dest.grupo) delete (nuevo as { grupo?: string }).grupo;
    sin.splice(i, 0, nuevo);
    cambiar(sin, `mover ${mov.texto}`);
    setArrastrando(null);
  };
  const mover = (id: string, d: -1 | 1) => {
    const i = menu.findIndex((m) => m.id === id);
    const j = i + d;
    if (j < 0 || j >= menu.length) return;
    const l = [...menu];
    [l[i], l[j]] = [l[j]!, l[i]!];
    cambiar(l, "orden");
  };
  const fuera = paginas.filter((p) => !menu.some((m) => m.pagina === p.id) && !/:\w+(?!\?)/.test(p.ruta.replace(/:\w+\?/g, "")));
  const anadir = (pid: string) => {
    const p = paginas.find((x) => x.id === pid)!;
    const id = idLibre(pid, new Set(menu.map((m) => m.id)));
    const grupo = (p as { carpeta?: string }).carpeta;
    cambiar([...menu, { id, texto: p.titulo ?? p.id, pagina: p.id, ...(grupo ? { grupo } : {}) } as Item], `añadir ${p.titulo ?? p.id}`);
    setSel(id);
  };
  const renombrarGrupo = (de: string, a: string) => cambiar(menu.map((m) => (m.grupo === de ? ({ ...m, grupo: a } as Item) : m)), `grupo ${a}`);
  const actual = menu.find((m) => m.id === sel) ?? null;

  return (
    <section className="propios menu-vista" aria-label="Menú de la app">
      <aside className="propios-lista">
        <div className="propios-cabecera">
          <strong>Menú</strong>
          <label className="lz-estado" title="Atenúa lo que no ve este rol">
            <span>Ver como</span>
            <select aria-label="Ver el menú como el rol" value={rol} onChange={(e) => ed.setRolVista(e.target.value)}>
              {app.app.roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>
        <nav className="menu-previa" aria-label="Así se verá el menú">
          {grupos.map((g) => (
            <div key={g || "_"} className="menu-grupo">
              {g && (
                <input
                  className="menu-grupo-nombre"
                  aria-label={`Nombre del grupo ${g}`}
                  defaultValue={g}
                  onBlur={(e) => {
                    const v = e.target.value.trim().replace(/\s*\/\s*/g, "/");
                    if (v && v !== g) renombrarGrupo(g, v);
                    else e.target.value = g;
                  }}
                  title="Cambia el nombre del grupo (anidados con /)"
                />
              )}
              {menu
                .filter((m) => (m.grupo ?? "") === g)
                .map((m) => (
                  <div
                    key={m.id}
                    data-menu={m.id}
                    className={`menu-opcion ${sel === m.id ? "activo" : ""} ${ve(m) ? "" : "oculta"} ${arrastrando === m.id ? "arrastrando" : ""}`}
                    draggable
                    onDragStart={() => setArrastrando(m.id)}
                    onDragEnd={() => setArrastrando(null)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      soltar(m.id);
                    }}
                    onClick={() => setSel(m.id)}
                    title={ve(m) ? undefined : "Este rol no la ve"}
                  >
                    <GripVertical size={13} className="menu-asa" aria-hidden />
                    <Icono nombre={m.icono ?? "circle"} size={15} />
                    <span>{m.texto}</span>
                  </div>
                ))}
            </div>
          ))}
          {!menu.length && <p className="prop-ayuda">El menú está vacío: añade páginas abajo.</p>}
        </nav>
        {fuera.length > 0 && (
          <>
            <div className="propios-cabecera">
              <strong>Páginas fuera del menú</strong>
            </div>
            {fuera.map((p) => (
              <button key={p.id} type="button" className="propios-item" onClick={() => anadir(p.id)} title="Añadir al menú">
                <Plus size={13} />
                <span>{p.titulo ?? p.id}</span>
              </button>
            ))}
          </>
        )}
      </aside>
      <div className="propios-detalle">
        {actual ? (
          <div className="menu-detalle">
            <div className="propios-editor-cabecera">
              <strong>{actual.texto}</strong>
              <button type="button" className="boton-icono" aria-label="Subir" onClick={() => mover(actual.id, -1)}>
                <ArrowUp size={14} />
              </button>
              <button type="button" className="boton-icono" aria-label="Bajar" onClick={() => mover(actual.id, 1)}>
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                className="boton-icono"
                aria-label="Quitar del menú"
                title="Quitar del menú (la página sigue existiendo)"
                onClick={() => {
                  cambiar(
                    menu.filter((m) => m.id !== actual.id),
                    `quitar ${actual.texto}`,
                  );
                  setSel(null);
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
            <label className="plan-campo">
              <span>Texto</span>
              <input className="entrada" aria-label="Texto de la opción" value={actual.texto} onChange={(e) => e.target.value && cambiarItem(actual.id, { texto: e.target.value }, "texto")} />
            </label>
            <label className="plan-campo">
              <span>Grupo (anidados con «/», p. ej. Ventas/Clientes; vacío = arriba del todo)</span>
              <input className="entrada" list="menu-grupos" aria-label="Grupo de la opción" defaultValue={actual.grupo ?? ""} key={`${actual.id}-${actual.grupo ?? ""}`} onBlur={(e) => cambiarItem(actual.id, { grupo: e.target.value.trim().replace(/\s*\/\s*/g, "/") || undefined }, "grupo")} />
              <datalist id="menu-grupos">
                {nombresGrupo.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </label>
            <div className="plan-campo">
              <span>Icono</span>
              <SelectorIcono valor={actual.icono} alCambiar={(v) => cambiarItem(actual.id, { icono: v || undefined }, "icono")} />
            </div>
            <label className="plan-campo">
              <span>Página que abre</span>
              <select className="entrada" aria-label="Página de la opción" value={actual.pagina} onChange={(e) => cambiarItem(actual.id, { pagina: e.target.value }, "página")}>
                {paginas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.titulo ?? p.id}
                  </option>
                ))}
              </select>
            </label>
            <div className="plan-campo">
              <span>Roles que la ven (ninguno marcado = los que ven la página)</span>
              <SelectorRoles valor={actual.roles} alCambiar={(r) => cambiarItem(actual.id, { roles: r.length ? r : undefined }, "roles")} />
            </div>
          </div>
        ) : (
          <p className="prop-ayuda">Elige una opción del menú a la izquierda, arrástrala para ordenarla o añade una página.</p>
        )}
      </div>
    </section>
  );
}

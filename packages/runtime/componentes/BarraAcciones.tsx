"use client";
/**
 * Barra de acciones (toolbar). Los botones los pinta el servidor; aquí se decide cuáles caben: los que no, van al
 * menú «Más», primero los de prioridad baja y después los normales (de derecha a izquierda). Los de prioridad
 * alta no se esconden; en el móvil solo se quedan ellos. Enlazada a una rejilla, enseña las filas elegidas y sus
 * botones saben cuántas hay (BarraCtx).
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { busSeleccion, useSeleccion } from "./busSeleccion";

export type ElementoBarra =
  | { id: string; clase: "boton"; prioridad: "alta" | "normal" | "baja"; contenido: ReactNode }
  | { id: string; clase: "espaciador"; expandible: boolean; tamano: number };

/** Filas elegidas en la rejilla de la barra (null = la barra no está enlazada a ninguna). */
export const BarraCtx = createContext<{ seleccion: number | null }>({ seleccion: null });
export const useBarra = () => useContext(BarraCtx);

const MOVIL = 480;
const ANCHO_MAS = 48;
const HUECO = 8;

export function BarraAccionesCliente(p: { titulo: string; rejilla: string | null; elementos: ElementoBarra[] }) {
  const claves = useSeleccion(p.rejilla);
  const caja = useRef<HTMLDivElement>(null);
  const anchos = useRef(new Map<string, number>());
  const fijo = useRef(0);
  const [fuera, setFuera] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState(false);
  const zonaMenu = useRef<HTMLDivElement>(null);

  // Mide cada botón una vez (al principio están todos en la barra) y recalcula con el ancho de la barra.
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => {
      for (const n of el.querySelectorAll<HTMLElement>("[data-elemento]")) {
        const id = n.dataset.elemento!;
        if (!anchos.current.has(id) && n.offsetWidth) anchos.current.set(id, n.offsetWidth);
      }
      fijo.current = [...el.querySelectorAll<HTMLElement>("[data-fijo]")].reduce((s, n) => s + n.offsetWidth + HUECO, 0);
    };
    const calcular = () => {
      medir();
      const disponible = el.clientWidth - fijo.current;
      const botones = p.elementos.filter((e): e is Extract<ElementoBarra, { clase: "boton" }> => e.clase === "boton");
      const espacios = p.elementos.reduce((s, e) => s + (e.clase === "espaciador" && !e.expandible ? e.tamano : 0), 0);
      const ancho = (ids: Set<string>) => botones.filter((b) => !ids.has(b.id)).reduce((s, b) => s + (anchos.current.get(b.id) ?? 100) + HUECO, 0) + espacios;
      const nuevo = new Set<string>();
      if (el.clientWidth < MOVIL) for (const b of botones) if (b.prioridad !== "alta") nuevo.add(b.id);
      const candidatos = [...botones.filter((b) => b.prioridad === "baja").reverse(), ...botones.filter((b) => b.prioridad === "normal").reverse()];
      for (const b of candidatos) {
        if (ancho(nuevo) + (nuevo.size ? ANCHO_MAS : 0) <= disponible) break;
        nuevo.add(b.id);
      }
      setFuera((v) => (v.size === nuevo.size && [...v].every((x) => nuevo.has(x)) ? v : nuevo));
    };
    calcular();
    const ro = new ResizeObserver(calcular);
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.elementos]);

  // El menú «Más» se cierra con Esc o pulsando fuera.
  useEffect(() => {
    if (!menu) return;
    const fueraDe = (e: PointerEvent) => {
      if (!zonaMenu.current?.contains(e.target as Node)) setMenu(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        zonaMenu.current?.querySelector<HTMLButtonElement>(".vf-barra-mas")?.focus();
      }
    };
    document.addEventListener("pointerdown", fueraDe);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fueraDe);
      document.removeEventListener("keydown", tecla);
    };
  }, [menu]);

  const n = claves.length;
  const escondidos = p.elementos.filter((e) => e.clase === "boton" && fuera.has(e.id)) as Extract<ElementoBarra, { clase: "boton" }>[];
  return (
    <BarraCtx.Provider value={{ seleccion: p.rejilla ? n : null }}>
      <div className="vf-barra" ref={caja} role="toolbar" aria-label={p.titulo || "Acciones"}>
        {p.titulo && (
          <strong className="vf-barra-titulo" data-fijo>
            {p.titulo}
          </strong>
        )}
        {p.rejilla && n > 0 && (
          <span className="vf-barra-seleccion" data-fijo role="status">
            <strong>{n === 1 ? "1 seleccionada" : `${n} seleccionadas`}</strong>
            <button type="button" className="enlace" onClick={() => busSeleccion.quitar(p.rejilla!)}>
              Quitar selección
            </button>
          </span>
        )}
        {p.elementos.map((e) =>
          e.clase === "espaciador" ? (
            <span key={e.id} className={`vf-barra-espacio ${e.expandible ? "expandible" : ""}`} style={e.expandible ? undefined : { width: e.tamano }} data-nodo={e.id} aria-hidden="true" />
          ) : fuera.has(e.id) ? null : (
            <span key={e.id} className="vf-barra-elemento" data-elemento={e.id}>
              {e.contenido}
            </span>
          ),
        )}
        {escondidos.length > 0 && (
          <div className="vf-barra-menu" ref={zonaMenu} data-fijo>
            <button type="button" className="boton boton-secundario vf-barra-mas" aria-haspopup="true" aria-expanded={menu} aria-label={`Más acciones (${escondidos.length})`} onClick={() => setMenu((x) => !x)}>
              ⋯
            </button>
            {menu && (
              <div className="vf-barra-desplegable" onClick={(ev) => (ev.target as HTMLElement).closest("button") && setTimeout(() => setMenu(false), 0)}>
                {escondidos.map((e) => (
                  <div key={e.id} className="vf-barra-opcion">
                    {e.contenido}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </BarraCtx.Provider>
  );
}

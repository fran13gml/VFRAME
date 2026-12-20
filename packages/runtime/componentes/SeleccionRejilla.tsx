"use client";
/**
 * Selección de filas de una rejilla (FILTROS-REJILLA §3): casillas (varias) o botones de opción (una),
 * Mayús+clic para un tramo, «seleccionar la página» en la cabecera.
 *
 * - Se guardan CLAVES de registro, nunca el _dir. La selección se conserva al cambiar de página, de filtro o de
 *   vista (como una cesta pequeña); «Quitar selección» la vacía.
 * - Si la rejilla declara una variable de selección (Lista de la página), recibe las claves; después se dispara la
 *   señal «Al cambiar la selección».
 */
import { useRouter } from "next/navigation";
import { modificarEnBloque } from "@/app/acciones";
import { useNotificar } from "./eventos/Notificaciones";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useEventos } from "./eventos/Anfitrion";
import { busSeleccion } from "./busSeleccion";

type Clave = string | number;
interface Api {
  modo: "una" | "varias";
  marcada(c: Clave): boolean;
  alternar(c: Clave, indice: number, tramo: boolean): void;
  todasMarcadas: boolean;
  algunaMarcada: boolean;
  alternarPagina(): void;
}
const Ctx = createContext<Api | null>(null);

/** Lo que el usuario puede hacer con las seleccionadas (como el menú de lista de vClient). */
export interface AccionesSeleccion {
  quitar: boolean;
  solo: boolean;
  modificar: { pagina: string; camino: string; campos: { id: string; nombre: string; tipo: string }[] } | null;
}

export function SeleccionRejilla(p: {
  control: string;
  modo: "ninguna" | "una" | "varias";
  variable: string | null;
  claves: Clave[];
  children: ReactNode;
  /** Una barra de acciones enseña la cuenta. */
  sinAviso?: boolean;
  acciones?: AccionesSeleccion;
}) {
  const ev = useEventos();
  const router = useRouter();
  const notificar = useNotificar();
  const [sel, setSel] = useState<Map<string, Clave>>(new Map());
  /** Apartadas con «Quitar de la lista» (hasta refrescar) y «Ver solo las seleccionadas». */
  const [quitadas, setQuitadas] = useState<Set<string>>(new Set());
  const [solo, setSolo] = useState(false);
  const [editar, setEditar] = useState<{ campo: string; valor: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const ultimo = useRef<number | null>(null);

  const aplicar = useCallback(
    (nueva: Map<string, Clave>) => {
      setSel(nueva);
      busSeleccion.publicar(p.control, [...nueva.values()]);
      if (!ev) return;
      if (p.variable) ev.ponerVariable(p.variable, [...nueva.values()]);
      const senal = { control: p.control, senal: "alCambiarSeleccion" };
      if (ev.tiene(senal)) void ev.disparar(senal, null);
    },
    [ev, p.control, p.variable],
  );

  // La barra de acciones enlazada puede pedir «Quitar selección».
  const aplicarRef = useRef(aplicar);
  aplicarRef.current = aplicar;
  useEffect(() => busSeleccion.alQuitar(p.control, () => aplicarRef.current(new Map())), [p.control]);
  // Un manejador pone la selección: con «una», solo la última clave.
  const modoRef = useRef(p.modo);
  modoRef.current = p.modo;
  useEffect(
    () =>
      busSeleccion.alPoner(p.control, (claves) => {
        if (modoRef.current === "ninguna") return;
        const lista = modoRef.current === "una" ? claves.slice(-1) : claves;
        aplicarRef.current(new Map(lista.map((c) => [String(c), c])));
      }),
    [p.control],
  );

  // Las filas apartadas vuelven al cambiar de página de datos (otras claves).
  const clavesTexto = p.claves.map(String).join("|");
  useEffect(() => setQuitadas(new Set()), [clavesTexto]);

  if (p.modo === "ninguna") return <>{p.children}</>;
  const modo = p.modo;
  const enPagina = p.claves.filter((c) => sel.has(String(c))).length;
  const api: Api = {
    modo,
    marcada: (c) => sel.has(String(c)),
    alternar(c, indice, tramo) {
      if (modo === "una") {
        aplicar(sel.has(String(c)) ? new Map() : new Map([[String(c), c]]));
        return;
      }
      const nueva = new Map(sel);
      const marcar = !sel.has(String(c));
      const desde = tramo && ultimo.current !== null ? Math.min(ultimo.current, indice) : indice;
      const hasta = tramo && ultimo.current !== null ? Math.max(ultimo.current, indice) : indice;
      for (const k of p.claves.slice(desde, hasta + 1)) {
        if (marcar) nueva.set(String(k), k);
        else nueva.delete(String(k));
      }
      ultimo.current = indice;
      aplicar(nueva);
    },
    todasMarcadas: p.claves.length > 0 && enPagina === p.claves.length,
    algunaMarcada: enPagina > 0,
    alternarPagina() {
      const nueva = new Map(sel);
      if (enPagina === p.claves.length) for (const k of p.claves) nueva.delete(String(k));
      else for (const k of p.claves) nueva.set(String(k), k);
      aplicar(nueva);
    },
  };
  const ac = p.acciones;
  const hayAcciones = !!ac && (ac.quitar || ac.solo || !!ac.modificar?.campos.length);
  const campoEditar = ac?.modificar?.campos.find((c) => c.id === editar?.campo);
  const aplicarEdicion = async () => {
    if (!ac?.modificar || !editar) return;
    setOcupado(true);
    try {
      const r = await modificarEnBloque({ pagina: ac.modificar.pagina, nodo: p.control, camino: ac.modificar.camino, campo: editar.campo, valor: editar.valor, claves: [...sel.values()] });
      if (!r.ok) return notificar(r.mensaje, "error");
      notificar(r.hechas === 1 ? "1 fila modificada" : `${r.hechas} filas modificadas`, "exito");
      setEditar(null);
      router.refresh();
    } finally {
      setOcupado(false);
    }
  };
  // Filas apartadas u ocultas: por CSS sobre las filas de esta rejilla (data-clave), sin tocar el HTML del servidor.
  const css = [
    ...[...quitadas].map((k) => `[data-sel="${CSS.escape(p.control)}"] tr[data-clave="${CSS.escape(k)}"]{display:none}`),
    solo && sel.size ? `[data-sel="${CSS.escape(p.control)}"] tbody tr[data-clave]${[...sel.keys()].map((k) => `:not([data-clave="${CSS.escape(k)}"])`).join("")}{display:none}` : "",
  ].join("");
  return (
    <Ctx.Provider value={api}>
      {sel.size > 0 && (!p.sinAviso || hayAcciones) && (
        <div className="barra-seleccion" role="status">
          {!p.sinAviso && (
            <>
              <strong>{sel.size === 1 ? "1 seleccionada" : `${sel.size} seleccionadas`}</strong>
              {sel.size > enPagina && <span> ({sel.size - enPagina} en otras páginas o vistas)</span>}
            </>
          )}
          {ac?.modificar && ac.modificar.campos.length > 0 && !editar && (
            <button type="button" className="enlace" onClick={() => setEditar({ campo: ac.modificar!.campos[0]!.id, valor: "" })}>
              Modificar campo…
            </button>
          )}
          {ac?.quitar && (
            <button
              type="button"
              className="enlace"
              onClick={() => {
                setQuitadas((q) => new Set([...q, ...[...sel.keys()]]));
                aplicar(new Map());
              }}
            >
              Quitar de la lista
            </button>
          )}
          {ac?.solo && (
            <button type="button" className="enlace" aria-pressed={solo} onClick={() => setSolo((x) => !x)}>
              {solo ? "Ver todas" : "Ver solo las seleccionadas"}
            </button>
          )}
          {!p.sinAviso && (
            <button type="button" className="enlace" onClick={() => aplicar(new Map())}>
              Quitar selección
            </button>
          )}
          {editar && ac?.modificar && (
            <span className="modificar-bloque">
              <select aria-label="Campo" value={editar.campo} onChange={(e) => setEditar({ campo: e.target.value, valor: "" })}>
                {ac.modificar.campos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              {campoEditar?.tipo === "booleano" ? (
                <select aria-label="Valor nuevo" value={editar.valor} onChange={(e) => setEditar({ ...editar, valor: e.target.value })}>
                  <option value="">No</option>
                  <option value="1">Sí</option>
                </select>
              ) : (
                <input
                  aria-label="Valor nuevo"
                  type={campoEditar?.tipo === "fecha" ? "date" : "text"}
                  inputMode={campoEditar?.tipo === "numero" ? "decimal" : undefined}
                  value={editar.valor}
                  onChange={(e) => setEditar({ ...editar, valor: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && void aplicarEdicion()}
                />
              )}
              <button type="button" className="boton" disabled={ocupado} onClick={() => void aplicarEdicion()}>
                {ocupado ? "Modificando…" : `Poner en ${sel.size}`}
              </button>
              <button type="button" className="enlace" onClick={() => setEditar(null)}>
                Cancelar
              </button>
            </span>
          )}
        </div>
      )}
      {css && <style>{css}</style>}
      <div data-sel={p.control} style={{ display: "contents" }}>
        {p.children}
      </div>
    </Ctx.Provider>
  );
}

export function CasillaFila({ clave, indice }: { clave: Clave; indice: number }) {
  const api = useContext(Ctx);
  if (!api) return null;
  return (
    <input
      type={api.modo === "una" ? "radio" : "checkbox"}
      className="casilla-fila"
      checked={api.marcada(clave)}
      aria-label="Seleccionar fila"
      onChange={() => {}}
      onClick={(e) => api.alternar(clave, indice, e.shiftKey)}
    />
  );
}

export function CasillaTodas() {
  const api = useContext(Ctx);
  if (!api || api.modo === "una") return null;
  return (
    <input
      type="checkbox"
      aria-label="Seleccionar las filas de esta página"
      checked={api.todasMarcadas}
      ref={(el) => {
        if (el) el.indeterminate = api.algunaMarcada && !api.todasMarcadas;
      }}
      onChange={() => api.alternarPagina()}
    />
  );
}

"use client";
/**
 * Personalización de una rejilla por el usuario (PERSONALIZACION-REJILLA.md), tanda A:
 * panel «Columnas» (mostrar / ocultar, ordenar arrastrando, añadir campos, restablecer) y ancho arrastrando el
 * borde de la cabecera. Se guarda en el servidor (que lo limpia contra los permisos del rol) y se vuelve a pintar.
 * Si no hay conexión, se queda pendiente en el navegador y se reintenta (respaldo sin conexión).
 */
import { useRouter, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { NivelPersonalizacion, PreferenciasRejilla } from "@velneo-builder/modelo";
import { guardarPreferenciasRejilla } from "@/app/preferencias";

interface Api {
  prefs: PreferenciasRejilla;
  guardar(p: PreferenciasRejilla | null): void;
  pendiente: boolean;
}
const Ctx = createContext<Api | null>(null);
const clavePendiente = (pagina: string, nodo: string) => `vframe:preferencias-pendientes:${pagina}/${nodo}`;

export function PersonalizacionRejilla(p: { pagina: string; nodo: string; prefs: PreferenciasRejilla | null; children: ReactNode }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [prefs, setPrefs] = useState<PreferenciasRejilla>(p.prefs ?? { version: 1 });
  const [pendiente, iniciar] = useTransition();
  useEffect(() => setPrefs(p.prefs ?? { version: 1 }), [p.prefs]);

  const enviar = useCallback(
    async (valor: PreferenciasRejilla | null) => {
      const k = clavePendiente(p.pagina, p.nodo);
      try {
        const r = await guardarPreferenciasRejilla({ pagina: p.pagina, nodo: p.nodo, preferencias: valor, query: Object.fromEntries(sp.entries()) });
        try {
          localStorage.removeItem(k);
        } catch {}
        if (r.ok) iniciar(() => router.refresh());
      } catch {
        // Sin conexión: queda pendiente en este navegador y se reintenta al volver.
        try {
          localStorage.setItem(k, JSON.stringify(valor));
        } catch {}
      }
    },
    [p.pagina, p.nodo, router, sp],
  );
  const reintentado = useRef(false);
  useEffect(() => {
    if (reintentado.current) return;
    reintentado.current = true;
    try {
      const v = localStorage.getItem(clavePendiente(p.pagina, p.nodo));
      if (v !== null) void enviar(JSON.parse(v) as PreferenciasRejilla | null);
    } catch {}
  }, [enviar, p.pagina, p.nodo]);

  const api: Api = {
    prefs,
    pendiente,
    guardar(valor) {
      setPrefs(valor ?? { version: 1 });
      void enviar(valor);
    },
  };
  return <Ctx.Provider value={api}>{p.children}</Ctx.Provider>;
}

export interface ColumnaPanel {
  campo: string;
  titulo: string;
  /** Viene de la definición (si no, la añadió el usuario). */
  declarada: boolean;
}

/** Botón y panel «Columnas». */
export function PanelColumnas(p: { visibles: ColumnaPanel[]; ocultas: ColumnaPanel[]; anadibles: { campo: string; titulo: string }[]; nivel: NivelPersonalizacion }) {
  const api = useContext(Ctx);
  const [abierto, setAbierto] = useState(false);
  const [arrastrada, setArrastrada] = useState<number | null>(null);
  // Estado local optimista: el panel cambia al momento; el servidor confirma al volver a pintar.
  const firma = JSON.stringify(p.visibles);
  const [visibles, setVisibles] = useState(p.visibles);
  useEffect(() => setVisibles(JSON.parse(firma) as ColumnaPanel[]), [firma]);
  const todasDeclaradas = [...p.visibles, ...p.ocultas].filter((c, i, a) => c.declarada && a.findIndex((x) => x.campo === c.campo) === i);
  const ocultas = todasDeclaradas.filter((c) => !visibles.some((v) => v.campo === c.campo));
  if (!api) return null;
  const guardarVisibles = (vis: ColumnaPanel[]) => {
    setVisibles(vis);
    const enVista = new Set(vis.map((c) => c.campo));
    api.guardar({
      ...api.prefs,
      version: 1,
      orden: vis.map((c) => c.campo),
      ocultas: todasDeclaradas.filter((c) => !enVista.has(c.campo)).map((c) => c.campo),
      anadidas: vis.filter((c) => !c.declarada).map((c) => c.campo),
    });
  };
  const mover = (desde: number, hasta: number) => {
    if (hasta < 0 || hasta >= visibles.length || desde === hasta) return;
    const v = [...visibles];
    const [x] = v.splice(desde, 1);
    v.splice(hasta, 0, x!);
    guardarVisibles(v);
  };
  return (
    <div className="personalizar">
      <button type="button" className={`boton boton-secundario ${abierto ? "activo" : ""}`} aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>
        Columnas{api.pendiente ? "…" : ""}
      </button>
      {abierto && (
        <div className="panel-columnas" role="dialog" aria-label="Columnas">
          <ul>
            {visibles.map((c, i) => (
              <li
                key={c.campo}
                draggable
                className={arrastrada === i ? "arrastrando" : undefined}
                onDragStart={() => setArrastrada(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (arrastrada !== null) mover(arrastrada, i);
                  setArrastrada(null);
                }}
                onDragEnd={() => setArrastrada(null)}
              >
                <span className="asa-arrastre" aria-hidden>
                  ⠿
                </span>
                <label>
                  <input
                    type="checkbox"
                    checked
                    disabled={visibles.length === 1}
                    onChange={() => guardarVisibles(visibles.filter((x) => x.campo !== c.campo))}
                  />
                  {c.titulo}
                  {!c.declarada && <small> · añadida</small>}
                </label>
                <span className="mover">
                  <button type="button" aria-label={`Subir ${c.titulo}`} disabled={i === 0} onClick={() => mover(i, i - 1)}>
                    ↑
                  </button>
                  <button type="button" aria-label={`Bajar ${c.titulo}`} disabled={i === visibles.length - 1} onClick={() => mover(i, i + 1)}>
                    ↓
                  </button>
                </span>
              </li>
            ))}
            {ocultas.map((c) => (
              <li key={c.campo} className="oculta">
                <span className="asa-arrastre" aria-hidden />
                <label>
                  <input type="checkbox" checked={false} onChange={() => guardarVisibles([...visibles, c])} />
                  {c.titulo}
                </label>
              </li>
            ))}
          </ul>
          {p.nivel === "campos" && p.anadibles.some((a) => !visibles.some((v) => v.campo === a.campo)) && (
            <select
              className="entrada-filtro"
              value=""
              aria-label="Añadir campo"
              onChange={(e) => {
                const a = p.anadibles.find((x) => x.campo === e.target.value);
                if (a) guardarVisibles([...visibles, { ...a, declarada: false }]);
              }}
            >
              <option value="">+ Añadir campo de la tabla…</option>
              {p.anadibles.filter((a) => !visibles.some((v) => v.campo === a.campo)).map((a) => (
                <option key={a.campo} value={a.campo}>
                  {a.titulo}
                </option>
              ))}
            </select>
          )}
          <div className="filtro-acciones">
            <button type="button" className="enlace" onClick={() => api.guardar(null)}>
              Restablecer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Asa para cambiar el ancho de una columna arrastrando el borde de su cabecera. */
export function AsaAncho({ campo }: { campo: string }) {
  const api = useContext(Ctx);
  if (!api) return null;
  return (
    <span
      className="asa-ancho"
      role="separator"
      aria-label="Cambiar el ancho"
      onPointerDown={(e) => {
        e.preventDefault();
        const th = (e.currentTarget as HTMLElement).closest("th")!;
        const x0 = e.clientX;
        const w0 = th.getBoundingClientRect().width;
        const mover = (ev: PointerEvent) => {
          th.style.width = `${Math.max(40, Math.min(1200, Math.round(w0 + ev.clientX - x0)))}px`;
          th.style.minWidth = th.style.width;
        };
        const soltar = () => {
          window.removeEventListener("pointermove", mover);
          window.removeEventListener("pointerup", soltar);
          const w = Math.round(th.getBoundingClientRect().width);
          if (Math.abs(w - w0) > 2) api.guardar({ ...api.prefs, version: 1, anchos: { ...(api.prefs.anchos ?? {}), [campo]: Math.max(40, Math.min(1200, w)) } });
        };
        window.addEventListener("pointermove", mover);
        window.addEventListener("pointerup", soltar);
      }}
      onDoubleClick={() => {
        const anchos = { ...(api.prefs.anchos ?? {}) };
        delete anchos[campo];
        api.guardar({ ...api.prefs, version: 1, anchos });
      }}
    />
  );
}

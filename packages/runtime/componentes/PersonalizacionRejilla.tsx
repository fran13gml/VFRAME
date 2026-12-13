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
  /** Tipo semántico (para ofrecer formato, total, ajustar). */
  tipo?: string | undefined;
}

const OPERADORES: Record<string, string> = { eq: "es", ne: "no es", gt: ">", gte: "≥", lt: "<", lte: "≤", contains: "contiene", empty: "está vacío", notEmpty: "no está vacío" };
const COLORES: Record<string, string> = { rojo: "Rojo", ambar: "Ámbar", verde: "Verde", azul: "Azul", gris: "Gris" };

/** Botón y panel «Columnas». */
export function PanelColumnas(p: { visibles: ColumnaPanel[]; ocultas: ColumnaPanel[]; anadibles: { campo: string; titulo: string }[]; nivel: NivelPersonalizacion }) {
  const api = useContext(Ctx);
  const [abierto, setAbierto] = useState(false);
  const [pestana, setPestana] = useState<"columnas" | "aspecto" | "resaltar">("columnas");
  const [detalle, setDetalle] = useState<string | null>(null);
  const [regla, setRegla] = useState<{ campo: string; op: string; valor: string; color: string }>({ campo: "", op: "gt", valor: "", color: "rojo" });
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
  const prefs = api.prefs;
  // Las reglas se aplican a campos con valor comparable (no a imágenes ni objetos).
  const paraReglas = visibles.filter((v) => v.tipo !== "objeto" && v.tipo !== "imagen");
  const cambiar = (c: Partial<PreferenciasRejilla>) => {
    const n: Record<string, unknown> = { ...prefs, ...c, version: 1 };
    for (const [k, v] of Object.entries(c)) if (v === undefined || (Array.isArray(v) && !v.length) || (v && typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length)) delete n[k];
    api.guardar(n as PreferenciasRejilla);
  };
  const alternar = (k: "ajustar" | "totales", campo: string, si: boolean) => cambiar({ [k]: si ? [...(prefs[k] ?? []), campo] : (prefs[k] ?? []).filter((x) => x !== campo) });
  const ponerMapa = <K extends "titulos" | "formatos">(k: K, campo: string, v: NonNullable<PreferenciasRejilla[K]>[string] | undefined) => {
    const m = { ...(prefs[k] ?? {}) } as Record<string, unknown>;
    if (v === undefined) delete m[campo];
    else m[campo] = v;
    cambiar({ [k]: m } as Partial<PreferenciasRejilla>);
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
          <div className="pestanas-panel" role="tablist">
            {(
              [
                ["columnas", "Columnas"],
                ["aspecto", "Aspecto"],
                ["resaltar", "Resaltar filas"],
              ] as const
            ).map(([k, t]) => (
              <button key={k} type="button" role="tab" aria-selected={pestana === k} className={pestana === k ? "activa" : undefined} onClick={() => setPestana(k)}>
                {t}
              </button>
            ))}
          </div>
          {pestana === "aspecto" && (
            <div className="aspecto">
              <label>
                Densidad
                <select className="entrada-filtro" value={prefs.densidad ?? "normal"} onChange={(e) => cambiar({ densidad: e.target.value === "normal" ? undefined : (e.target.value as "compacta" | "comoda") })}>
                  <option value="compacta">Compacta</option>
                  <option value="normal">Normal</option>
                  <option value="comoda">Cómoda</option>
                </select>
              </label>
              <label>
                Filas por página
                <select className="entrada-filtro" value={String(prefs.porPagina ?? "")} onChange={(e) => cambiar({ porPagina: e.target.value ? Number(e.target.value) : undefined })}>
                  <option value="">La de la app</option>
                  {[10, 20, 50, 100, 200, 500].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Columnas fijas a la izquierda
                <select className="entrada-filtro" value={String(prefs.fijas ?? 0)} onChange={(e) => cambiar({ fijas: Number(e.target.value) || undefined })}>
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? "Ninguna" : n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {pestana === "resaltar" && (
            <div className="resaltar">
              {(prefs.resaltados ?? []).length === 0 && <small>Sin reglas. Ejemplo: Precio &gt; 100 en rojo.</small>}
              <ul>
                {(prefs.resaltados ?? []).map((r, i) => (
                  <li key={i} className={`regla resaltado-${r.color}`}>
                    <span>
                      {visibles.find((v) => v.campo === r.campo)?.titulo ?? r.campo} {OPERADORES[r.op]} {r.op === "empty" || r.op === "notEmpty" ? "" : `«${r.valor ?? ""}»`} → {COLORES[r.color]}
                    </span>
                    <button type="button" aria-label="Quitar la regla" onClick={() => cambiar({ resaltados: (prefs.resaltados ?? []).filter((_, j) => j !== i) })}>
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
              <form
                className="nueva-regla"
                onSubmit={(e) => {
                  e.preventDefault();
                  const campo = regla.campo || paraReglas[0]?.campo;
                  if (!campo) return;
                  const nueva = { campo, op: regla.op, color: regla.color, ...(regla.op === "empty" || regla.op === "notEmpty" ? {} : { valor: regla.valor }) } as NonNullable<PreferenciasRejilla["resaltados"]>[number];
                  cambiar({ resaltados: [...(prefs.resaltados ?? []), nueva].slice(0, 10) });
                  setRegla({ ...regla, valor: "" });
                }}
              >
                <select className="entrada-filtro" aria-label="Campo de la regla" value={regla.campo || paraReglas[0]?.campo} onChange={(e) => setRegla({ ...regla, campo: e.target.value })}>
                  {paraReglas.map((v) => (
                    <option key={v.campo} value={v.campo}>
                      {v.titulo}
                    </option>
                  ))}
                </select>
                <select className="entrada-filtro" aria-label="Operador de la regla" value={regla.op} onChange={(e) => setRegla({ ...regla, op: e.target.value })}>
                  {Object.entries(OPERADORES).map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
                {regla.op !== "empty" && regla.op !== "notEmpty" && <input className="entrada-filtro" aria-label="Valor de la regla" value={regla.valor} onChange={(e) => setRegla({ ...regla, valor: e.target.value })} />}
                <select className="entrada-filtro" aria-label="Color de la regla" value={regla.color} onChange={(e) => setRegla({ ...regla, color: e.target.value })}>
                  {Object.entries(COLORES).map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
                <button type="submit" className="boton boton-secundario">
                  Añadir regla
                </button>
              </form>
            </div>
          )}
          {pestana === "columnas" && (<>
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
                <button type="button" className="ajustes-columna" aria-label={`Opciones de ${c.titulo}`} aria-expanded={detalle === c.campo} onClick={() => setDetalle(detalle === c.campo ? null : c.campo)}>
                  ⚙
                </button>
                <span className="mover">
                  <button type="button" aria-label={`Subir ${c.titulo}`} disabled={i === 0} onClick={() => mover(i, i - 1)}>
                    ↑
                  </button>
                  <button type="button" aria-label={`Bajar ${c.titulo}`} disabled={i === visibles.length - 1} onClick={() => mover(i, i + 1)}>
                    ↓
                  </button>
                </span>
                {detalle === c.campo && (
                  <div className="detalle-columna" onClick={(e) => e.stopPropagation()}>
                    <label>
                      Título
                      <input className="entrada-filtro" defaultValue={prefs.titulos?.[c.campo] ?? ""} placeholder={c.titulo} onBlur={(e) => ponerMapa("titulos", c.campo, e.target.value.trim() || undefined)} />
                    </label>
                    {c.tipo === "numero" && (
                      <>
                        <label>
                          Decimales
                          <select className="entrada-filtro" value={String(prefs.formatos?.[c.campo]?.decimales ?? "")} onChange={(e) => ponerMapa("formatos", c.campo, e.target.value === "" ? undefined : { ...(prefs.formatos?.[c.campo] ?? {}), decimales: Number(e.target.value) })}>
                            <option value="">Los del campo</option>
                            {[0, 1, 2, 3, 4].map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="casilla">
                          <input type="checkbox" checked={!!prefs.totales?.includes(c.campo)} onChange={(e) => alternar("totales", c.campo, e.target.checked)} />
                          Total al pie (de la página)
                        </label>
                      </>
                    )}
                    {(c.tipo === "fecha" || c.tipo === "fechaHora") && (
                      <label>
                        Formato
                        <select className="entrada-filtro" value={prefs.formatos?.[c.campo]?.fecha ?? ""} onChange={(e) => ponerMapa("formatos", c.campo, e.target.value === "" ? undefined : { ...(prefs.formatos?.[c.campo] ?? {}), fecha: e.target.value as "corta" | "larga" | "iso" })}>
                          <option value="">31/12/2026</option>
                          <option value="larga">31 dic 2026</option>
                          <option value="iso">2026-12-31</option>
                        </select>
                      </label>
                    )}
                    {(c.tipo === "texto" || c.tipo === "formula" || !c.tipo) && (
                      <label className="casilla">
                        <input type="checkbox" checked={!!prefs.ajustar?.includes(c.campo)} onChange={(e) => alternar("ajustar", c.campo, e.target.checked)} />
                        Ajustar el texto en varias líneas
                      </label>
                    )}
                  </div>
                )}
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
          </>)}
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

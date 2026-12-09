"use client";
/**
 * Barra de una rejilla: búsqueda rápida, filtros por columna y chips de filtros activos (FILTROS-REJILLA §3).
 * Todo el estado vive en la URL (`art.q`, `art.f.PVP.d`…): se puede compartir, «atrás» funciona y el servidor
 * vuelve a pintar la rejilla con los datos ya filtrados. Al cambiar un filtro se vuelve a la página 1.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ATAJOS_FECHA, OPERADORES_TEXTO, paramRejilla, type ControlFiltro, type FiltroActivo } from "@velneo-builder/modelo";

export interface FiltroBarra {
  campo: string;
  titulo: string;
  control: ControlFiltro;
  /** fechaHora / fecha / hora / numero: afina el tipo de las entradas. */
  tipo: string;
}

export function BarraRejilla(p: {
  fuente: string;
  busqueda: { campo: string; titulo: string }[];
  filtros: FiltroBarra[];
  activos: FiltroActivo[];
  avisos: string[];
}) {
  const router = useRouter();
  const ruta = usePathname();
  const sp = useSearchParams();
  const [pendiente, iniciar] = useTransition();
  const [abierto, setAbierto] = useState(false);

  /** Cambia parámetros de la URL (null = quitar) y vuelve a la página 1. */
  const ir = (cambios: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(cambios)) {
      if (v === null || v === "") q.delete(k);
      else q.set(k, v);
    }
    q.delete(paramRejilla.pagina(p.fuente));
    const s = q.toString();
    iniciar(() => router.push(s ? `${ruta}?${s}` : ruta, { scroll: false }));
  };

  // ---- búsqueda rápida (al dejar de escribir)
  const kq = paramRejilla.busqueda(p.fuente);
  const ken = paramRejilla.buscarEn(p.fuente);
  const [texto, setTexto] = useState(sp.get(kq) ?? "");
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setTexto(sp.get(kq) ?? ""), [sp, kq]);
  const escribir = (t: string) => {
    setTexto(t);
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => ir({ [kq]: t.trim() || null }), 450);
  };

  // ---- panel de filtros: se edita una copia y se aplica de una vez
  const [borrador, setBorrador] = useState<Record<string, string>>({});
  const abrir = () => {
    const b: Record<string, string> = {};
    sp.forEach((v, k) => {
      if (k.startsWith(`${p.fuente}.f.`)) b[k] = v;
    });
    setBorrador(b);
    setAbierto((x) => !x);
  };
  const poner = (k: string, v: string) => setBorrador((b) => ({ ...b, [k]: v }));
  const aplicar = () => {
    const cambios: Record<string, string | null> = {};
    for (const f of p.filtros) for (const parte of [undefined, "op", "d", "h"] as const) {
      const k = paramRejilla.filtro(p.fuente, f.campo, parte);
      cambios[k] = borrador[k] ?? null;
    }
    ir(cambios);
    setAbierto(false);
  };
  const limpiarTodo = () => {
    const cambios: Record<string, string | null> = { [kq]: null };
    sp.forEach((_, k) => {
      if (k.startsWith(`${p.fuente}.f.`)) cambios[k] = null;
    });
    setTexto("");
    ir(cambios);
  };

  return (
    <div className="barra-rejilla" aria-busy={pendiente || undefined}>
      <div className="barra-fila">
        {p.busqueda.length > 0 && (
          <div className="buscar-rejilla">
            <input
              type="search"
              className="entrada-filtro"
              placeholder={`Buscar en ${p.busqueda.find((b) => b.campo === sp.get(ken))?.titulo ?? p.busqueda[0]!.titulo}…`}
              value={texto}
              aria-label="Búsqueda rápida"
              onChange={(e) => escribir(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (temporizador.current) clearTimeout(temporizador.current);
                  ir({ [kq]: texto.trim() || null });
                }
              }}
            />
            {p.busqueda.length > 1 && (
              <select className="entrada-filtro" aria-label="Buscar en" value={sp.get(ken) ?? p.busqueda[0]!.campo} onChange={(e) => ir({ [ken]: e.target.value })}>
                {p.busqueda.map((b) => (
                  <option key={b.campo} value={b.campo}>
                    {b.titulo}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        {p.filtros.length > 0 && (
          <button type="button" className={`boton boton-secundario ${abierto ? "activo" : ""}`} aria-expanded={abierto} onClick={abrir}>
            Filtros{p.activos.length ? ` (${p.activos.length})` : ""}
          </button>
        )}
        {pendiente && <span className="cargando-rejilla">Cargando…</span>}
      </div>

      {abierto && (
        <div className="panel-filtros" role="dialog" aria-label="Filtros">
          {p.filtros.map((f) => {
            const k = (parte?: "op" | "d" | "h") => paramRejilla.filtro(p.fuente, f.campo, parte);
            const v = (parte?: "op" | "d" | "h") => borrador[k(parte)] ?? "";
            return (
              <div className="filtro-campo" key={f.campo}>
                <label>{f.titulo}</label>
                {f.control === "texto" && (
                  <div className="filtro-controles">
                    <select className="entrada-filtro" value={v("op") || "contains"} onChange={(e) => poner(k("op"), e.target.value === "contains" ? "" : e.target.value)}>
                      {Object.entries(OPERADORES_TEXTO).map(([op, t]) => (
                        <option key={op} value={op}>
                          {t}
                        </option>
                      ))}
                    </select>
                    {v("op") !== "empty" && <input className="entrada-filtro" value={v()} onChange={(e) => poner(k(), e.target.value)} />}
                    {v("op") === "eq" && <small>Distingue mayúsculas</small>}
                  </div>
                )}
                {f.control === "rango" && (
                  <div className="filtro-controles">
                    <input className="entrada-filtro" inputMode={f.tipo === "hora" ? "text" : "decimal"} placeholder={f.tipo === "hora" ? "hh:mm" : "Desde"} value={v("d")} onChange={(e) => poner(k("d"), e.target.value)} />
                    <span>–</span>
                    <input className="entrada-filtro" inputMode={f.tipo === "hora" ? "text" : "decimal"} placeholder={f.tipo === "hora" ? "hh:mm" : "Hasta"} value={v("h")} onChange={(e) => poner(k("h"), e.target.value)} />
                  </div>
                )}
                {f.control === "fechas" && (
                  <div className="filtro-controles">
                    <select className="entrada-filtro" value={v()} onChange={(e) => setBorrador((b) => ({ ...b, [k()]: e.target.value, [k("d")]: "", [k("h")]: "" }))}>
                      <option value="">Entre fechas…</option>
                      {Object.entries(ATAJOS_FECHA).map(([a, t]) => (
                        <option key={a} value={a}>
                          {t}
                        </option>
                      ))}
                    </select>
                    {!v() && (
                      <>
                        <input type="date" className="entrada-filtro" aria-label={`${f.titulo} desde`} value={v("d")} onChange={(e) => poner(k("d"), e.target.value)} />
                        <span>–</span>
                        <input type="date" className="entrada-filtro" aria-label={`${f.titulo} hasta`} value={v("h")} onChange={(e) => poner(k("h"), e.target.value)} />
                      </>
                    )}
                  </div>
                )}
                {f.control === "sino" && (
                  <div className="filtro-controles segmentos">
                    {[
                      ["", "Todos"],
                      ["si", "Sí"],
                      ["no", "No"],
                    ].map(([valor, t]) => (
                      <button key={valor} type="button" className={v() === valor ? "activo" : ""} aria-pressed={v() === valor} onClick={() => poner(k(), valor!)}>
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <div className="filtro-acciones">
            <button type="button" className="boton boton-secundario" onClick={() => setBorrador({})}>
              Vaciar
            </button>
            <button type="button" className="boton boton-primario" onClick={aplicar}>
              Aplicar
            </button>
          </div>
        </div>
      )}

      {(p.activos.length > 0 || p.avisos.length > 0) && (
        <div className="chips-filtros">
          {p.activos.map((a) => (
            <span className="chip" key={a.texto}>
              {a.texto}
              <button type="button" aria-label={`Quitar ${a.texto}`} onClick={() => ir(Object.fromEntries(a.quitar.map((k) => [k, null])))}>
                ✕
              </button>
            </span>
          ))}
          {p.activos.length > 1 && (
            <button type="button" className="enlace" onClick={limpiarTodo}>
              Limpiar
            </button>
          )}
          {p.avisos.map((a) => (
            <span className="chip chip-aviso" key={a}>
              {a}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

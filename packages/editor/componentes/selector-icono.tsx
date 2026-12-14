"use client";
/**
 * Selector de icono: el actual con su nombre y un buscador con todo el catálogo (Lucide, el mismo del runtime).
 * El catálogo completo solo se descarga al abrir el buscador (import dinámico).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { LucideProps } from "lucide-react";

type Catalogo = Record<string, React.ComponentType<LucideProps>>;
let cache: Catalogo | null = null;
const cargar = async () => (cache ??= (await import("lucide-react")).icons as unknown as Catalogo);
const kebab = (n: string) => n.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Za-z])([0-9])/g, "$1-$2").toLowerCase();
const pascal = (n: string) => n.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase());

/** Sugerencias en español → nombres del catálogo, para que «camión» encuentre truck. */
const SINONIMOS: Record<string, string[]> = {
  aviso: ["triangle-alert", "circle-alert", "bell"], alerta: ["triangle-alert", "bell", "siren"], error: ["circle-x", "octagon-x"], ok: ["circle-check", "check"],
  cliente: ["user", "users", "contact"], usuario: ["user", "circle-user"], proveedor: ["truck", "factory", "handshake"], articulo: ["package", "box", "boxes"],
  almacen: ["warehouse", "boxes", "package-open"], pedido: ["shopping-cart", "clipboard-list", "receipt"], factura: ["receipt", "file-text", "badge-euro"],
  dinero: ["euro", "banknote", "wallet", "coins"], precio: ["euro", "tag", "badge-percent"], fecha: ["calendar", "calendar-days", "clock"], hora: ["clock"],
  camion: ["truck"], envio: ["truck", "send", "package"], informe: ["file-chart-column", "chart-bar", "file-text"], grafico: ["chart-bar", "chart-line", "chart-pie"],
  buscar: ["search"], filtro: ["filter", "funnel"], ajustes: ["settings", "sliders-horizontal"], borrar: ["trash-2"], editar: ["pencil", "square-pen"],
  guardar: ["save"], imprimir: ["printer"], correo: ["mail"], telefono: ["phone"], casa: ["house"], empresa: ["building-2", "factory"], mantenimiento: ["wrench", "hammer"],
  estrella: ["star"], favorito: ["star", "heart"], candado: ["lock"], seguridad: ["shield", "shield-check"], documento: ["file", "file-text", "folder"], nota: ["sticky-note", "notebook-pen"],
};

export function SelectorIcono({ valor, alCambiar }: { valor: string | undefined; alCambiar: (v: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [catalogo, setCatalogo] = useState<Catalogo | null>(cache);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (valor && !catalogo) void cargar().then(setCatalogo);
  }, [valor, catalogo]);
  useEffect(() => {
    if (!abierto) return;
    void cargar().then(setCatalogo);
    const fuera = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAbierto(false);
    addEventListener("mousedown", fuera);
    return () => removeEventListener("mousedown", fuera);
  }, [abierto]);
  const lista = useMemo(() => {
    if (!catalogo) return [];
    const f = q.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const nombres = Object.keys(catalogo).map(kebab);
    if (!f) return nombres.slice(0, 120);
    const sin = Object.entries(SINONIMOS).filter(([k]) => k.startsWith(f) || f.startsWith(k)).flatMap(([, v]) => v);
    return [...new Set([...sin, ...nombres.filter((n) => n.includes(f))])].slice(0, 160);
  }, [catalogo, q]);
  const Actual = valor && catalogo ? catalogo[pascal(valor)] : undefined;
  return (
    <div className="selector-icono" ref={ref}>
      <button type="button" className="entrada selector-icono-boton" aria-haspopup="dialog" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        {Actual ? <Actual size={16} /> : <span className="selector-icono-vacio" />}
        <span>{valor || "Elige un icono…"}</span>
      </button>
      {valor && (
        <button type="button" className="selector-icono-quitar" aria-label="Quitar el icono" onClick={() => alCambiar("")}>
          ×
        </button>
      )}
      {abierto && (
        <div className="selector-icono-panel" role="dialog" aria-label="Elegir icono">
          <input className="entrada" autoFocus placeholder="Buscar (en español o inglés): camión, factura, user…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar icono" />
          {!catalogo ? (
            <div className="selector-icono-cargando">Cargando iconos…</div>
          ) : (
            <div className="selector-icono-rejilla" role="listbox">
              {lista.map((n) => {
                const I = catalogo[pascal(n)];
                return I ? (
                  <button
                    key={n}
                    type="button"
                    role="option"
                    aria-selected={n === valor}
                    className={n === valor ? "activo" : ""}
                    title={n}
                    onClick={() => {
                      alCambiar(n);
                      setAbierto(false);
                    }}
                  >
                    <I size={18} />
                  </button>
                ) : null;
              })}
              {!lista.length && <div className="selector-icono-cargando">Nada con «{q}»</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

"use client";
/** Filtro rápido desde la cabecera de una columna (PERSONALIZACION-REJILLA §3, tanda B). Va a la URL como los demás. */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type MouseEvent as EventoRaton } from "react";
import { paramRejilla } from "@velneo-builder/modelo";
import { ControlesFiltro, type FiltroBarra } from "./BarraRejilla";

export function FiltroCabecera({ f, fuente, activo }: { f: FiltroBarra; fuente: string; activo: boolean }) {
  const router = useRouter();
  const ruta = usePathname();
  const sp = useSearchParams();
  const [abierto, setAbierto] = useState(false);
  const [, iniciar] = useTransition();
  const [borrador, setBorrador] = useState<Record<string, string>>({});
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const caja = useRef<HTMLSpanElement>(null);
  const partes = [undefined, "op", "d", "h"] as const;
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false);
    };
    const cerrar = () => setAbierto(false);
    document.addEventListener("mousedown", fuera);
    window.addEventListener("scroll", cerrar, true);
    return () => {
      document.removeEventListener("mousedown", fuera);
      window.removeEventListener("scroll", cerrar, true);
    };
  }, [abierto]);
  const abrir = (e: EventoRaton<HTMLButtonElement>) => {
    // Posición fija: el popover no se recorta con el desplazamiento horizontal de la rejilla.
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ top: r.bottom + 6, left: Math.max(8, Math.min(window.innerWidth - 296, r.left - 8)) });
    setBorrador(Object.fromEntries(partes.map((pt) => paramRejilla.filtro(fuente, f.campo, pt)).flatMap((k) => (sp.get(k) !== null ? [[k, sp.get(k)!]] : []))));
    setAbierto((x) => !x);
  };
  const ir = (b: Record<string, string>) => {
    const q = new URLSearchParams(sp.toString());
    for (const pt of partes) {
      const k = paramRejilla.filtro(fuente, f.campo, pt);
      if (b[k]) q.set(k, b[k]!);
      else q.delete(k);
    }
    q.delete(paramRejilla.pagina(fuente));
    const s = q.toString();
    iniciar(() => router.push(s ? `${ruta}?${s}` : ruta, { scroll: false }));
    setAbierto(false);
  };
  return (
    <span className="filtro-cabecera" ref={caja}>
      <button type="button" className={`embudo ${activo ? "activo" : ""}`} aria-label={`Filtrar ${f.titulo}`} aria-expanded={abierto} onClick={abrir}>
        <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden>
          <path d="M1.5 2h13l-5 6.2V13l-3 1.5V8.2z" fill="currentColor" />
        </svg>
      </button>
      {abierto && (
        <div className="popover-filtro" style={pos} role="dialog" aria-label={`Filtro de ${f.titulo}`} onKeyDown={(e) => e.key === "Enter" && ir(borrador)}>
          <strong>{f.titulo}</strong>
          <ControlesFiltro f={f} fuente={fuente} borrador={borrador} setBorrador={setBorrador} />
          <div className="filtro-acciones">
            {activo && (
              <button type="button" className="boton boton-secundario" onClick={() => ir({})}>
                Quitar
              </button>
            )}
            <button type="button" className="boton boton-primario" onClick={() => ir(borrador)}>
              Aplicar
            </button>
          </div>
        </div>
      )}
    </span>
  );
}

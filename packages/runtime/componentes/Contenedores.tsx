"use client";
/**
 * Pila y acordeón en el navegador (COMPONENTES-LOTE-V1.md §2 septies). Mismas reglas que las pestañas:
 *   · lo abierto va en la URL (`?<id>.t=`): el elemento de la pila o las secciones del acordeón (`a,b`; `-` = ninguna);
 *   · con carga diferida, abrir lo que no está pintado pide la página al servidor (solo trae sus datos);
 *   · sin ella (o dentro de una ficha) todo está pintado y el cambio es instantáneo;
 *   · lo ya visto se queda pintado (oculto): lo escrito en una ficha no se pierde;
 *   · «Activar subcontrol» desde un manejador (`vframe:abrir-pestana`).
 * Pila dentro de una ficha con «Mostrar según» de sus campos: se vuelve a decidir al escribir (mismo registro).
 */
import { evaluarValor, type ContextoValores } from "@velneo-builder/modelo";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { guardarPreferenciaAcordeon } from "@/app/preferencias";
import { useEventos } from "./eventos/Anfitrion";
import { useFicha } from "./eventos/Ficha";

const igual = (a: unknown, b: unknown) => a === b || (a !== null && b !== null && a !== undefined && b !== undefined && String(a) === String(b));

function useParam(id: string) {
  const router = useRouter();
  const ruta = usePathname();
  const sp = useSearchParams();
  const [pidiendo, iniciar] = useTransition();
  const ir = useCallback(
    (valor: string | null, servidor: boolean) => {
      const q = new URLSearchParams(sp.toString());
      if (valor === null) q.delete(`${id}.t`);
      else q.set(`${id}.t`, valor);
      const url = `${ruta}${q.size ? `?${q.toString()}` : ""}`;
      if (servidor) iniciar(() => router.push(url, { scroll: false }));
      else window.history.replaceState(null, "", url);
    },
    [sp, ruta, id, router],
  );
  return { ir, pidiendo };
}

/** Escucha «Activar subcontrol» para este contenedor. */
function useActivar(id: string, f: (hijo: string) => void) {
  const ref = useRef(f);
  ref.current = f;
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ control: string; pestana: string }>).detail;
      if (d.control === id) ref.current(d.pestana);
    };
    window.addEventListener("vframe:abrir-pestana", h);
    return () => window.removeEventListener("vframe:abrir-pestana", h);
  }, [id]);
}

// ---------------------------------------------------------------- pila

export interface ElementoPilaCliente {
  id: string;
  /** Valor ya calculado con el que se ve (si no depende de la ficha). */
  valor: unknown;
  /** Fórmula del valor (para recalcular en la ficha). */
  formula: string | null;
  porDefecto: boolean;
}

export function PilaCliente(p: {
  id: string;
  activa: string;
  elementos: ElementoPilaCliente[];
  paneles: Record<string, ReactNode>;
  /** Todo pintado: cambio al momento (ficha, sin carga diferida, lienzo). */
  local: boolean;
  /** «Mostrar según» para recalcular con lo que se escribe en la ficha. */
  segun: string | null;
  valores: ContextoValores | null;
  className: string;
  diseno: boolean;
}) {
  const ev = useEventos();
  const ficha = useFicha();
  const raiz = useRef<HTMLDivElement>(null);
  const [activa, setActiva] = useState(p.activa);
  const { ir, pidiendo } = useParam(p.id);
  const vistos = useRef<Record<string, ReactNode>>({});
  vistos.current = { ...vistos.current, ...p.paneles };
  useEffect(() => setActiva(p.activa), [p.activa]);

  const cambiar = useCallback(
    (id: string, url: boolean) => {
      if (id === activa) return;
      setActiva(id);
      if (url && !p.diseno) ir(id, !p.local && !(id in vistos.current));
      const s = { control: p.id, senal: "alCambiar" };
      if (ev?.tiene(s)) void ev.disparar(s, null);
    },
    [activa, ir, p.local, p.id, p.diseno, ev],
  );
  useActivar(p.id, (hijo) => p.elementos.some((e) => e.id === hijo) && cambiar(hijo, true));

  // Dentro de una ficha: «Mostrar según #TIPO» cambia al escribir en el campo (mismo registro).
  useEffect(() => {
    if (!p.segun || !ficha || !p.valores || !p.local) return;
    const el = raiz.current?.closest("form") ?? document;
    const recalcular = () => {
      const fila = ficha.leer() ?? {};
      const ctx = { ...p.valores!, fila } as ContextoValores;
      let v: unknown;
      try {
        v = evaluarValor(p.segun!, ctx);
      } catch {
        return;
      }
      const valorDe = (e: ElementoPilaCliente) => {
        if (!e.formula) return e.valor;
        try {
          return evaluarValor(e.formula, ctx);
        } catch {
          return e.valor;
        }
      };
      const e = p.elementos.find((x) => igual(valorDe(x), v)) ?? p.elementos.find((x) => x.porDefecto);
      cambiar(e?.id ?? "", false);
    };
    el.addEventListener("input", recalcular);
    el.addEventListener("change", recalcular);
    return () => {
      el.removeEventListener("input", recalcular);
      el.removeEventListener("change", recalcular);
    };
  }, [p.segun, p.valores, p.local, p.elementos, ficha, cambiar]);

  return (
    <div ref={raiz} className={`${p.className} ${pidiendo ? "cargando" : ""}`} aria-busy={pidiendo || undefined}>
      {p.elementos.map((e) => {
        const contenido = p.paneles[e.id] ?? vistos.current[e.id];
        const sel = e.id === activa;
        if (!contenido && !sel) return null;
        return (
          <div key={e.id} className="vf-pila-elemento" data-panel-de={p.id} hidden={!sel}>
            {contenido ?? <div className="vf-pestana-cargando" aria-live="polite">Cargando…</div>}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- acordeón

export interface SeccionCliente {
  id: string;
  titulo: string;
  icono: ReactNode;
  contador: string | null;
  aviso: boolean;
  activo: boolean;
  oculto?: boolean;
}

export function AcordeonCliente(p: {
  pagina: string;
  id: string;
  abiertas: string[];
  secciones: SeccionCliente[];
  paneles: Record<string, ReactNode>;
  local: boolean;
  soloUna: boolean;
  recordar: boolean;
  estilo: string;
  className: string;
  diseno: boolean;
}) {
  const ev = useEventos();
  const raiz = useRef<HTMLDivElement>(null);
  const base = useId();
  const [abiertas, setAbiertas] = useState<string[]>(p.abiertas);
  const [errores, setErrores] = useState<Set<string>>(new Set());
  const { ir, pidiendo } = useParam(p.id);
  const vistos = useRef<Record<string, ReactNode>>({});
  vistos.current = { ...vistos.current, ...p.paneles };
  useEffect(() => setAbiertas(p.abiertas), [p.abiertas]);

  const poner = useCallback(
    (nuevas: string[]) => {
      setAbiertas(nuevas);
      if (p.diseno) return;
      const faltan = nuevas.some((x) => !(x in vistos.current));
      ir(nuevas.length ? nuevas.join(",") : "-", !p.local && faltan);
      if (p.recordar) void guardarPreferenciaAcordeon({ pagina: p.pagina, nodo: p.id, abiertas: nuevas }).catch(() => {});
      const s = { control: p.id, senal: "alCambiar" };
      if (ev?.tiene(s)) void ev.disparar(s, null);
    },
    [ir, p.local, p.diseno, p.recordar, p.pagina, p.id, ev],
  );
  const alternar = (id: string, abrir?: boolean) => {
    const esta = abiertas.includes(id);
    const quiere = abrir ?? !esta;
    if (quiere === esta) return;
    poner(quiere ? (p.soloUna ? [id] : [...abiertas, id]) : abiertas.filter((x) => x !== id));
  };
  useActivar(p.id, (hijo) => p.secciones.some((s) => s.id === hijo) && alternar(hijo, true));

  // Errores de campos dentro de una sección (ficha): punto en la cabecera y, si el navegador rechaza el envío por
  // un campo de una sección cerrada, se abre.
  const alternarRef = useRef(alternar);
  alternarRef.current = alternar;
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const revisar = () => {
      const n = new Set<string>();
      for (const panel of el.querySelectorAll<HTMLElement>(`[data-panel-de="${p.id}"]`)) if (panel.querySelector('[aria-invalid="true"]')) n.add(panel.dataset.seccion!);
      setErrores((v) => (v.size === n.size && [...n].every((x) => v.has(x)) ? v : n));
    };
    const invalido = (e: Event) => {
      const panel = (e.target as HTMLElement).closest<HTMLElement>(`[data-panel-de="${p.id}"]`);
      if (panel?.hidden) alternarRef.current(panel.dataset.seccion!, true);
    };
    const mo = new MutationObserver(revisar);
    mo.observe(el, { subtree: true, attributes: true, attributeFilter: ["aria-invalid"] });
    el.addEventListener("invalid", invalido, true);
    revisar();
    return () => {
      mo.disconnect();
      el.removeEventListener("invalid", invalido, true);
    };
  }, [p.id]);

  return (
    <div ref={raiz} className={`${p.className} vf-acordeon-${p.estilo} ${pidiendo ? "cargando" : ""}`}>
      {p.secciones.map((s) => {
        const abierta = abiertas.includes(s.id);
        const contenido = p.paneles[s.id] ?? vistos.current[s.id];
        const idc = `${base}-${s.id}`;
        return (
          <section key={s.id} className={`vf-acordeon-seccion ${abierta ? "abierta" : ""} ${s.oculto ? "vf-oculto-diseno" : ""}`} data-seccion-cabecera={s.id}>
            <h3 className="vf-acordeon-titulo">
              <button type="button" id={`${idc}-b`} aria-expanded={abierta} aria-controls={`${idc}-p`} aria-disabled={!s.activo || undefined} onClick={() => s.activo && alternar(s.id)} data-seccion={s.id}>
                <span className="vf-acordeon-flecha" aria-hidden="true">
                  ›
                </span>
                {s.icono}
                <span className="vf-acordeon-texto">{s.titulo}</span>
                {s.contador !== null && <span className={`vf-pestana-contador ${s.contador === "0" ? "cero" : ""}`}>{s.contador}</span>}
                {(s.aviso || errores.has(s.id)) && <span className="vf-pestana-aviso" role="img" aria-label={errores.has(s.id) ? "Hay campos con errores" : "Aviso"} />}
              </button>
            </h3>
            <div id={`${idc}-p`} role="region" aria-labelledby={`${idc}-b`} className="vf-acordeon-panel" data-panel-de={p.id} data-seccion={s.id} hidden={!abierta}>
              {contenido ?? (abierta ? <div className="vf-pestana-cargando" aria-live="polite">Cargando…</div> : null)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

"use client";
/**
 * Pestañas en el navegador (patrón «tabs» de WAI-ARIA). La abierta va en la URL (`?<id>.t=<pestaña>`).
 *   · Con carga diferida, cambiar de pestaña pide la página al servidor con la nueva pestaña (solo trae sus
 *     datos); mientras llega, la pestaña elegida se marca como cargando.
 *   · Sin carga diferida, todas están ya pintadas: el cambio es instantáneo y solo se apunta en la URL.
 * Teclado: ← → Inicio Fin mueven el foco; sin carga diferida, también la abren; con ella, Intro o Espacio.
 * Punto de aviso: el de su fórmula, o solo si dentro hay campos con errores. Si el navegador rechaza un envío
 * por un campo de una pestaña cerrada, se abre esa pestaña para que se vea el campo.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { useEventos } from "./eventos/Anfitrion";

export interface ElementoPestana {
  id: string;
  titulo: string;
  icono: ReactNode;
  contador: string | null;
  aviso: boolean;
  activo: boolean;
  /** Solo en el lienzo: pestaña oculta por «visible si», enseñada para poder diseñarla. */
  oculto?: boolean;
}

export function PestanasCliente(p: { id: string; estilo: string; diferida: boolean; ocupaAlto: boolean; elementos: ElementoPestana[]; activa: string | null; paneles: Record<string, ReactNode>; className: string }) {
  const router = useRouter();
  const ruta = usePathname();
  const sp = useSearchParams();
  const ev = useEventos();
  const [activa, setActiva] = useState(p.activa);
  const [pidiendo, iniciar] = useTransition();
  const [errores, setErrores] = useState<Set<string>>(new Set());
  const [altoMin, setAltoMin] = useState(0);
  const lista = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const param = `${p.id}.t`;
  // Las pestañas ya vistas se quedan pintadas (ocultas): lo que el usuario haya escrito en una ficha no se pierde al
  // cambiar de pestaña, aunque la carga sea diferida. Es el mismo registro: al volver, el servidor manda los datos
  // al día y los campos que no se han tocado se actualizan; los escritos se conservan hasta guardar.
  const vistos = useRef<Record<string, ReactNode>>({});
  vistos.current = { ...vistos.current, ...p.paneles };

  // Lo que diga el servidor manda (p. ej. «atrás»).
  useEffect(() => setActiva(p.activa), [p.activa]);

  const abrir = useCallback(
    (id: string, origen: "usuario" | "comando" = "usuario") => {
      if (id === activa && origen === "usuario") return;
      const q = new URLSearchParams(sp.toString());
      if (id === p.elementos[0]?.id) q.delete(param);
      else q.set(param, id);
      const url = `${ruta}${q.size ? `?${q.toString()}` : ""}`;
      setActiva(id);
      if (p.diferida) iniciar(() => router.push(url, { scroll: false }));
      else window.history.pushState(null, "", url);
      void ev?.disparar({ control: p.id, senal: "alCambiar" }, null);
    },
    [activa, sp, param, ruta, p.diferida, p.elementos, p.id, router, ev],
  );

  const abrirRef = useRef(abrir);
  abrirRef.current = abrir;
  const tocadasRef = useRef(new Set<string>());

  // «Abrir pestaña» desde un manejador.
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ control: string; pestana: string }>).detail;
      if (d.control === p.id && p.elementos.some((x) => x.id === d.pestana)) abrir(d.pestana, "comando");
    };
    window.addEventListener("vframe:abrir-pestana", h);
    return () => window.removeEventListener("vframe:abrir-pestana", h);
  }, [abrir, p.id, p.elementos]);

  // En el móvil, la abierta a la vista.
  useEffect(() => {
    lista.current?.querySelector<HTMLElement>(`[data-pestana="${activa}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activa]);

  // Campos con errores dentro de cada pestaña → punto. Cuenta desde el primer intento de guardar (antes, un
  // obligatorio vacío no es un error) y se va al corregirlos. Si el navegador rechaza el envío por un campo de
  // una pestaña cerrada, se abre esa pestaña para que el campo se vea.
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const tocadas = tocadasRef.current;
    const panelDe = (t: EventTarget | null) => {
      const panel = (t as HTMLElement | null)?.closest?.<HTMLElement>("[data-panel-de]");
      return panel?.dataset.panelDe === p.id ? panel : null;
    };
    const revisar = () => {
      const n = new Set<string>();
      for (const panel of el.querySelectorAll<HTMLElement>(`[data-panel-de="${p.id}"]`)) {
        const t = panel.dataset.pestanaPanel!;
        const mal = panel.querySelector('[aria-invalid="true"]') || (tocadas.has(t) && panel.querySelector("input:invalid, select:invalid, textarea:invalid"));
        if (mal) n.add(t);
      }
      setErrores((v) => (v.size === n.size && [...n].every((x) => v.has(x)) ? v : n));
    };
    const invalido = (e: Event) => {
      const panel = panelDe(e.target);
      if (!panel?.dataset.pestanaPanel) return;
      tocadas.add(panel.dataset.pestanaPanel);
      // El primero que falla, en una pestaña cerrada: se abre.
      if (panel.hidden && !el.querySelector(`[data-panel-de="${p.id}"]:not([hidden]) :invalid`)) abrirRef.current(panel.dataset.pestanaPanel);
      revisar();
    };
    const mo = new MutationObserver(revisar);
    mo.observe(el, { subtree: true, attributes: true, attributeFilter: ["aria-invalid"] });
    el.addEventListener("invalid", invalido, true);
    el.addEventListener("input", revisar, true);
    el.addEventListener("change", revisar, true);
    revisar();
    return () => {
      mo.disconnect();
      el.removeEventListener("invalid", invalido, true);
      el.removeEventListener("input", revisar, true);
      el.removeEventListener("change", revisar, true);
    };
  }, [p.id]);

  // «Mismo alto en todas»: no salta al cambiar.
  useEffect(() => {
    if (!p.ocupaAlto) return;
    const panel = raiz.current?.querySelector<HTMLElement>(`[data-panel-de="${p.id}"]:not([hidden])`);
    if (!panel) return;
    const ro = new ResizeObserver(() => setAltoMin((h) => Math.max(h, panel.offsetHeight)));
    ro.observe(panel);
    return () => ro.disconnect();
  }, [activa, p.ocupaAlto, p.id]);

  const teclas = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = p.elementos.length;
    const destino = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (destino >= 0) {
      e.preventDefault();
      const el = p.elementos[destino]!;
      lista.current?.querySelector<HTMLElement>(`[data-pestana="${el.id}"]`)?.focus();
      if (!p.diferida && el.activo) abrir(el.id);
    }
  };

  return (
    <div ref={raiz} className={`${p.className} vf-pestanas-${p.estilo} ${pidiendo ? "cargando" : ""}`}>
      <div ref={lista} className="vf-pestanas-lista" role="tablist">
        {p.elementos.map((t, i) => {
          const sel = t.id === activa;
          const aviso = t.aviso || errores.has(t.id);
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`vf-tb-${t.id}`}
              data-pestana={t.id}
              aria-selected={sel}
              aria-controls={`vf-tp-${t.id}`}
              aria-disabled={!t.activo || undefined}
              aria-busy={(sel && pidiendo) || undefined}
              tabIndex={sel ? 0 : -1}
              className={`vf-pestana-boton ${sel ? "activa" : ""} ${t.oculto ? "vf-oculto-diseno" : ""}`}
              onClick={() => t.activo && abrir(t.id)}
              onKeyDown={(e) => teclas(e, i)}
            >
              {t.icono}
              <span className="vf-pestana-titulo">{t.titulo}</span>
              {t.contador !== null && <span className={`vf-pestana-contador ${t.contador === "0" ? "cero" : ""}`}>{t.contador}</span>}
              {aviso && <span className="vf-pestana-aviso" role="img" aria-label={errores.has(t.id) ? "Hay campos con errores" : "Aviso"} />}
            </button>
          );
        })}
      </div>
      {p.elementos.map((t) => {
        const sel = t.id === activa;
        const contenido = p.paneles[t.id] ?? vistos.current[t.id];
        return (
          <div
            key={t.id}
            role="tabpanel"
            id={`vf-tp-${t.id}`}
            aria-labelledby={`vf-tb-${t.id}`}
            data-panel-de={p.id}
            data-pestana-panel={t.id}
            className="vf-pestana-panel"
            hidden={!sel}
            style={sel && altoMin ? { minHeight: altoMin } : undefined}
            tabIndex={0}
          >
            {contenido ?? (sel ? <div className="vf-pestana-cargando" aria-live="polite">Cargando…</div> : null)}
          </div>
        );
      })}
    </div>
  );
}

"use client";
/**
 * Puente del lienzo (modo diseño). Cuenta al editor dónde queda cada componente (`data-nodo`), cada celda de
 * layout (`data-celda`) y cada columna de rejilla (`data-col`), y el alto de la página. Escucha «refrescar»
 * (el borrador ha cambiado) y vuelve a pedir la página al servidor sin recargarla, y «capturar» (D3): se
 * captura a sí misma (con sus datos de muestra) en WebP, con un marco sobre un componente si se pide.
 * La página no responde al ratón ni al teclado: encima está la capa de edición del editor.
 */
import { useRouter } from "next/navigation";
import { useEffect } from "react";

type Caja = [number, number, number, number];
const caja = (el: Element): Caja => {
  const r = el.getBoundingClientRect();
  return [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)];
};

/** Alto máximo de una captura (px): lo de más abajo no cabe en una guía. */
const ALTO_CAPTURA = 2400;

/** La página en WebP (modern-screenshot, solo se carga aquí, en modo diseño). Con `nodo`, un marco naranja encima. */
async function capturarPagina(nodo: string | null): Promise<string> {
  const { domToWebp } = await import("modern-screenshot");
  let marco: HTMLDivElement | null = null;
  if (nodo) {
    const el = document.querySelector(`[data-nodo="${CSS.escape(nodo)}"]`);
    if (!el) throw new Error(`No se ve el componente ${nodo} en la página`);
    const [x, y, w, h] = caja(el);
    marco = document.createElement("div");
    marco.setAttribute("data-vf-marco-captura", "");
    marco.style.cssText = `position:absolute;left:${x - 5}px;top:${y - 5}px;width:${w + 10}px;height:${h + 10}px;border:3px solid #f59e0b;border-radius:8px;box-shadow:0 0 0 9999px rgba(15,23,42,.10);pointer-events:none;z-index:2147483000;box-sizing:border-box`;
    document.body.appendChild(marco);
  }
  try {
    await document.fonts?.ready;
    const alto = Math.min(Math.max(document.documentElement.scrollHeight, innerHeight), ALTO_CAPTURA);
    const fondo = getComputedStyle(document.body).backgroundColor;
    return await domToWebp(document.documentElement, { width: innerWidth, height: alto, scale: 1, quality: 0.82,
      // El botón flotante de «Ayuda» no es parte de la pantalla que se explica.
      filter: (n) => !(n instanceof Element && n.classList.contains("vf-ayuda-boton")),
      backgroundColor: fondo && fondo !== "rgba(0, 0, 0, 0)" ? fondo : "#ffffff" });
  } finally {
    marco?.remove();
  }
}

/** `origenes`: los del editor (VFRAME_EDITOR_ORIGIN, con 127.0.0.1 y localhost). Las medidas solo se mandan a ellos; sin configurar, a quien contenga el lienzo. */
export function PuenteDiseno({ origenes }: { origenes: string[] }) {
  const enviar = (m: unknown) => (origenes.length ? origenes : ["*"]).forEach((o) => parent.postMessage(m, o));
  const router = useRouter();
  useEffect(() => {
    document.documentElement.classList.add("vf-modo-diseno");
    let pendiente = 0;
    let version = 0;
    const medir = () => {
      pendiente = 0;
      const nodos: Record<string, Caja & { 4?: unknown }> = {};
      const estilos: Record<string, { fs: number; fw: string; ff: string; ta: string; c: string }> = {};
      const ocultos: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>("[data-nodo]")) {
        const id = el.dataset.nodo!;
        if (nodos[id]) continue;
        nodos[id] = caja(el);
        const s = getComputedStyle(el);
        estilos[id] = { fs: parseFloat(s.fontSize), fw: s.fontWeight, ff: s.fontFamily, ta: s.textAlign, c: s.color };
        if (el.closest(".vf-oculto-diseno")) ocultos.push(id);
      }
      const celdas: Record<string, Caja> = {};
      for (const el of document.querySelectorAll<HTMLElement>("[data-celda]")) celdas[el.dataset.celda!] ??= caja(el);
      const columnas: Record<string, [string, ...Caja][]> = {};
      for (const el of document.querySelectorAll<HTMLElement>("[data-nodo] th[data-col]")) {
        const r = el.closest<HTMLElement>("[data-nodo]")!.dataset.nodo!;
        (columnas[r] ??= []).push([el.dataset.col!, ...caja(el)]);
      }
      // Botones de pestaña: el lienzo los usa para elegir (y abrir) una pestaña cerrada.
      const pestanas: Record<string, Caja> = {};
      for (const el of document.querySelectorAll<HTMLElement>("[data-pestana]")) pestanas[el.dataset.pestana!] ??= caja(el);
      const alto = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
      enviar({ vf: "medidas", version, nodos, celdas, columnas, estilos, ocultos, pestanas, alto, ancho: innerWidth });
    };
    const pedir = () => {
      if (!pendiente) pendiente = requestAnimationFrame(medir);
    };
    const ro = new ResizeObserver(pedir);
    ro.observe(document.body);
    const mo = new MutationObserver(() => {
      for (const el of document.querySelectorAll("[data-nodo], [data-celda]")) ro.observe(el);
      pedir();
    });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    for (const el of document.querySelectorAll("[data-nodo], [data-celda]")) ro.observe(el);
    void document.fonts?.ready.then(pedir);
    const alMensaje = (e: MessageEvent) => {
      // Solo el editor que contiene este lienzo (la ventana padre).
      if (e.source !== parent || (origenes.length > 0 && !origenes.includes(e.origin)) || !e.data || typeof e.data !== "object") return;
      if (e.data.vf === "refrescar") {
        version = Number(e.data.version) || version + 1;
        router.refresh();
      } else if (e.data.vf === "medir") pedir();
      else if (e.data.vf === "capturar" && typeof e.data.id === "string") {
        const id = e.data.id.slice(0, 80);
        const nodo = typeof e.data.nodo === "string" && /^[a-z][a-zA-Z0-9_]*$/.test(e.data.nodo) ? e.data.nodo : null;
        enviar({ vf: "captura", id, empezada: true });
        capturarPagina(nodo).then(
          (datos) => enviar({ vf: "captura", id, datos }),
          (err: unknown) => enviar({ vf: "captura", id, error: err instanceof Error ? err.message : "No se ha podido capturar" }),
        );
      }
      else if (e.data.vf === "pestanas" && e.data.activas && typeof e.data.activas === "object") {
        // El lienzo abre la pestaña de lo elegido: cambia `<id>.t` en la URL (sin recargar el lienzo).
        const q = new URLSearchParams(location.search);
        for (const k of [...q.keys()]) if (k.endsWith(".t")) q.delete(k);
        for (const [k, v] of Object.entries(e.data.activas as Record<string, unknown>)) if (/^[a-z][a-zA-Z0-9_]*$/.test(k) && typeof v === "string" && /^[a-z][a-zA-Z0-9_]*$/.test(v)) q.set(`${k}.t`, v);
        const url = `${location.pathname}?${q.toString()}`;
        if (url !== `${location.pathname}${location.search}`) router.replace(url, { scroll: false });
      }
    };
    addEventListener("message", alMensaje);
    // Nada responde: ni enlaces, ni envíos, ni teclado (por si el foco llegara aquí).
    const parar = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    for (const t of ["click", "submit", "keydown", "dblclick", "auxclick"]) addEventListener(t, parar, true);
    enviar({ vf: "listo" });
    pedir();
    return () => {
      ro.disconnect();
      mo.disconnect();
      removeEventListener("message", alMensaje);
      for (const t of ["click", "submit", "keydown", "dblclick", "auxclick"]) removeEventListener(t, parar, true);
    };
  }, [router, origenes.join(" ")]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

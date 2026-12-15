"use client";
/**
 * Gráfico en el navegador con ECharts (se carga solo en las páginas que tienen gráficos). Se redimensiona con su
 * caja; al pulsar un punto dispara «Al pulsar un punto» con #CATEGORIA, #SERIE y #VALOR. Si los datos no tienen la
 * forma del tipo, enseña qué se esperaba (con un ejemplo) en desarrollo y un aviso sencillo en producción.
 */
import { useEffect, useRef, useState } from "react";
import { construirOpcion, type Apariencia } from "@/lib/graficos/opcion";
import { useEventos } from "./eventos/Anfitrion";

type Resultado = { ok: true; datos: unknown; objetivo: number | null; avisos: string[] } | { ok: false; mensaje: string; ejemplo: unknown; vacio?: boolean };

export function GraficoCliente(p: { nodo: string; titulo?: string; subtitulo?: string; alto: number; renderizado: "canvas" | "svg"; apariencia: Omit<Apariencia, "objetivo">; resultado: Resultado; desarrollo: boolean; conClic: boolean }) {
  const caja = useRef<HTMLDivElement>(null);
  const ev = useEventos();
  const [listo, setListo] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const r = p.resultado;
  const clave = JSON.stringify([r.ok ? r.datos : null, p.apariencia, p.renderizado]);

  useEffect(() => {
    if (!r.ok || !caja.current) return;
    let vivo = true;
    let grafico: { setOption: (o: unknown, n?: boolean) => void; resize: () => void; dispose: () => void; on: (e: string, f: (x: unknown) => void) => void } | null = null;
    let ro: ResizeObserver | null = null;
    // ECharts y su idioma (meses, «Restablecer»…) solo se descargan donde hay gráficos.
    void Promise.all([import("echarts"), import("echarts/i18n/langES-obj.js")]).then(([echarts, es]) => {
      echarts.registerLocale("ES", (es as { default: object }).default as never);
      if (!vivo || !caja.current) return;
      try {
        grafico = echarts.init(caja.current, null, { renderer: p.renderizado, locale: "ES" }) as unknown as typeof grafico;
        grafico!.setOption(construirOpcion(r.datos, { ...p.apariencia, objetivo: r.objetivo }), true);
        grafico!.on("click", (x: unknown) => {
          if (!p.conClic) return;
          const e = x as { name?: string; seriesName?: string; value?: unknown };
          const valor = Array.isArray(e.value) ? e.value[e.value.length - 1] : e.value;
          void ev?.disparar({ control: p.nodo, senal: "alPulsarPunto" }, { CATEGORIA: e.name ?? "", SERIE: e.seriesName ?? "", VALOR: valor ?? null });
        });
        ro = new ResizeObserver(() => grafico?.resize());
        ro.observe(caja.current);
        setListo(true);
        setFallo(null);
      } catch (e) {
        setFallo(e instanceof Error ? e.message : "No se pudo dibujar el gráfico");
      }
    });
    return () => {
      vivo = false;
      ro?.disconnect();
      grafico?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  return (
    <figure className="vf-grafico" aria-label={p.titulo || "Gráfico"}>
      {(p.titulo || p.subtitulo) && (
        <figcaption className="vf-grafico-cabecera">
          {p.titulo && <span className="vf-grafico-titulo">{p.titulo}</span>}
          {p.subtitulo && <span className="vf-grafico-subtitulo">{p.subtitulo}</span>}
        </figcaption>
      )}
      {r.ok && !fallo ? (
        <div className="vf-grafico-lienzo" style={{ height: p.alto }}>
          <div ref={caja} className={`vf-grafico-echarts ${listo ? "listo" : ""}`} style={{ height: p.alto }} />
          {!listo && <div className="vf-grafico-cargando" aria-hidden="true" />}
        </div>
      ) : (
        <div className={`vf-grafico-vacio ${!r.ok && r.vacio ? "" : "error"}`} style={{ minHeight: Math.min(p.alto, 200) }} role={!r.ok && !r.vacio ? "alert" : undefined}>
          {fallo ? (
            <span>No se pudo dibujar: {fallo}</span>
          ) : !r.ok && r.vacio ? (
            <span>{r.mensaje === "Sin datos" ? "Sin datos para este gráfico" : r.mensaje}</span>
          ) : !r.ok && p.desarrollo ? (
            <>
              <strong>{r.mensaje}</strong>
              <span>Forma esperada:</span>
              <pre>{JSON.stringify(r.ejemplo, null, 2)}</pre>
            </>
          ) : (
            <span>No se pudo cargar el gráfico</span>
          )}
        </div>
      )}
      {r.ok && r.avisos.length > 0 && <small className="vf-grafico-nota">{r.avisos.join(" · ")}</small>}
    </figure>
  );
}

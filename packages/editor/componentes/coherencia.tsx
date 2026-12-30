"use client";
/**
 * El «director de orquesta» en el editor (COHERENCIA-APP.md): la nota de coherencia de la app como un todo y la
 * lista de lo que hay que arreglar, con «Arreglar» cuando el arreglo es claro (operaciones normales, con deshacer).
 */
import { Music2, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { coherenciaApp, ficheroDe, validarEstructura } from "@velneo-builder/modelo";
import { useEditor } from "./estado";

export function Coherencia() {
  const { app, esquema, hacer, seleccionar, setCentro } = useEditor();
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const c = useMemo(() => {
    const cargada = validarEstructura(app.app, app.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p }))).cargada;
    return cargada ? coherenciaApp(cargada, esquema) : null;
  }, [app, esquema]);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (ev: PointerEvent) => ref.current && !ref.current.contains(ev.target as Node) && setAbierto(false);
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierto]);
  if (!c) return null;
  const clase = c.nota >= 95 ? "bien" : c.nota >= 80 ? "regular" : "mal";
  return (
    <div className="problemas-boton coherencia" ref={ref}>
      <button type="button" className={`estado-coherencia ${clase}`} aria-label={`Coherencia de la app: ${c.nota} %`} title="Coherencia de la app como un todo: el contexto viaja entre páginas y la lógica de negocio se cumple en todas partes" onClick={() => setAbierto((x) => !x)}>
        <Music2 size={14} /> {c.nota} %
      </button>
      {abierto && (
        <div className="problemas-lista coherencia-lista" role="dialog" aria-label="Coherencia de la app">
          <div className="problemas-cabecera">
            <strong>Coherencia {c.nota} %</strong> <span className="prop-ayuda">{c.problemas.length ? `${c.problemas.length} cosa${c.problemas.length === 1 ? "" : "s"} por arreglar` : "Todo encaja"}</span>
          </div>
          {!c.problemas.length && <p className="prop-ayuda">El contexto viaja bien entre las páginas y la lógica de negocio se cumple en todas.</p>}
          <ul>
            {c.problemas.map((x, i) => (
              <li key={i} className={x.nivel}>
                <button type="button" className="boton-texto" onClick={() => x.pagina && (seleccionar({ tipo: "pagina", pagina: x.pagina }), setCentro("diseno"), setAbierto(false))} disabled={!x.pagina}>
                  {x.mensaje}
                </button>
                <small className="prop-ayuda">{x.donde}</small>
                {x.arreglo && (
                  <button type="button" className="boton-secundario" onClick={() => hacer(x.arreglo!.operaciones, x.arreglo!.texto)}>
                    <Wrench size={12} /> {x.arreglo.texto}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

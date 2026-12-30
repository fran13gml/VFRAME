"use client";
/**
 * Salud de la app (UX-EDITOR-Y-APP.md §1.2, paso U2): un solo botón en la barra, «● Salud N %», con el color del
 * peor nivel. Al abrirlo, los problemas agrupados por causa en tres niveles (bloquea publicar, conviene arreglar,
 * sugerencias), con «Ir», «Arreglar» y «Arreglar todo» para lo que tenga arreglo claro (operaciones normales, con
 * deshacer). Sustituye a «Coherencia N %» y a «Sin errores · N avisos».
 */
import { ChevronDown, ChevronRight, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { coherenciaApp, ficheroDe, saludApp, validarEstructura, type NivelSalud, type Operacion } from "@velneo-builder/modelo";
import type { ProblemaUbicado } from "@/lib/contexto";
import { useEditor } from "./estado";

const TITULO: Record<NivelSalud, string> = { bloquea: "Bloquea publicar", conviene: "Conviene arreglar", sugerencia: "Sugerencias" };

/** Última nota de la Salud calculada (para el diario al guardar). */
export let notaSaludActual: number | null = null;

export function Salud() {
  const { app, esquema, problemas, validando, hacer, seleccionar, setCentro, centro } = useEditor();
  const [abierto, setAbierto] = useState(false);
  const [verSugerencias, setVerSugerencias] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const arreglos = useMemo(() => {
    const cargada = validarEstructura(app.app, app.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p }))).cargada;
    return cargada ? coherenciaApp(cargada, esquema).problemas : [];
  }, [app, esquema]);
  const s = useMemo(() => saludApp<ProblemaUbicado>(problemas, arreglos), [problemas, arreglos]);
  // La nota va al diario al guardar (EQUIPO-Y-NEGOCIO: Salud de cada sesión).
  notaSaludActual = s.nota;

  // Si aparecen errores nuevos, el botón destella; NO se abre solo: mientras se edita (un «If» recién puesto, sin
  // condición todavía) taparía lo que se está haciendo.
  const antes = useRef(s.cuentas.bloquea);
  const [nuevo, setNuevo] = useState(false);
  useEffect(() => {
    if (s.cuentas.bloquea > antes.current) {
      setNuevo(true);
      const t = setTimeout(() => setNuevo(false), 2600);
      antes.current = s.cuentas.bloquea;
      return () => clearTimeout(t);
    }
    antes.current = s.cuentas.bloquea;
  }, [s.cuentas.bloquea]);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (ev: PointerEvent) => ref.current && !ref.current.contains(ev.target as Node) && setAbierto(false);
    const esc = (ev: KeyboardEvent) => ev.key === "Escape" && setAbierto(false);
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", esc);
    };
  }, [abierto]);

  const ir = (x: ProblemaUbicado) => {
    if (x.pagina && x.nodo) seleccionar({ tipo: "nodo", pagina: x.pagina, nodo: x.nodo });
    else if (x.pagina) seleccionar({ tipo: "pagina", pagina: x.pagina });
    else seleccionar({ tipo: "app" });
    if (centro === "mapa") setCentro("diseno");
    setAbierto(false);
  };
  const arreglarTodo = () => hacer(s.arreglables.flatMap((a) => a.operaciones as Operacion[]), `Arreglar todo (${s.arreglables.length})`);
  const resumen = s.cuentas.bloquea
    ? `No se puede publicar: ${s.cuentas.bloquea} ${s.cuentas.bloquea === 1 ? "error" : "errores"}.`
    : s.cuentas.conviene
      ? `Se puede publicar. ${s.cuentas.conviene} ${s.cuentas.conviene === 1 ? "cosa conviene" : "cosas conviene"} arreglar.`
      : "Todo en orden: se puede publicar.";

  const nivel = (n: NivelSalud) => {
    const grupos = s.grupos.filter((g) => g.nivel === n);
    const plegado = n === "sugerencia" && !verSugerencias;
    return (
      <div className={`salud-nivel salud-${n}`} key={n}>
        <button type="button" className="salud-nivel-titulo" aria-expanded={!plegado} onClick={() => n === "sugerencia" && setVerSugerencias((v) => !v)} disabled={n !== "sugerencia"}>
          {n === "sugerencia" ? plegado ? <ChevronRight size={13} /> : <ChevronDown size={13} /> : <span className="salud-cuadro" aria-hidden />}
          <strong>{TITULO[n]}</strong>
          {n === "sugerencia" && <span className="prop-ayuda">no cuentan en la nota</span>}
          <span className="salud-cuenta">{s.cuentas[n]}</span>
        </button>
        {!plegado && !grupos.length && n !== "sugerencia" && <p className="prop-ayuda salud-vacio">{n === "bloquea" ? "Nada que bloquee." : "Nada pendiente."}</p>}
        {!plegado &&
          grupos.map((g) => (
            <section className="salud-grupo" key={g.causa} aria-label={g.causa}>
              <div className="salud-causa">
                {g.causa} · {g.entradas.length}
              </div>
              <ul>
                {g.entradas.slice(0, 12).map((e, i) => (
                  <li key={i}>
                    <span className="salud-mensaje">{e.problema.mensaje}</span>
                    <small className="salud-donde">{e.problema.donde}</small>
                    <span className="salud-acciones">
                      {e.arreglo && (
                        <button type="button" className="boton-secundario boton-pequeno salud-arreglar" onClick={() => hacer(e.arreglo!.operaciones as Operacion[], e.arreglo!.texto)}>
                          <Wrench size={12} /> {e.arreglo.texto}
                        </button>
                      )}
                      <button type="button" className="boton-secundario boton-pequeno" onClick={() => ir(e.problema)}>
                        Ir
                      </button>
                    </span>
                  </li>
                ))}
                {g.entradas.length > 12 && <li className="prop-ayuda">y {g.entradas.length - 12} más</li>}
              </ul>
            </section>
          ))}
      </div>
    );
  };

  return (
    <div className="problemas-boton salud" ref={ref}>
      <button
        type="button"
        className={`estado-validacion estado-salud salud-${s.peor} ${validando ? "validando" : ""} ${nuevo ? "salud-destella" : ""}`}
        aria-label={`Salud de la app: ${s.nota} %`}
        aria-expanded={abierto}
        aria-busy={validando}
        data-validando={validando ? "1" : undefined}
        data-errores={s.cuentas.bloquea}
        title="Salud de la app: errores que bloquean publicar, lo que conviene arreglar y sugerencias"
        onClick={() => setAbierto((x) => !x)}
      >
        <span className="salud-punto" aria-hidden /> Salud {s.nota} %
      </button>
      {abierto && (
        <section className="salud-pop" role="dialog" aria-label="Salud de la app">
          <header className="salud-cabecera">
            <span className={`salud-anillo salud-${s.peor}`}>{s.nota}</span>
            <span className="salud-titulos">
              <strong>Salud de la app: {s.nota} %</strong>
              <span className="prop-ayuda">{resumen}</span>
            </span>
            {s.arreglables.length > 0 && (
              <button type="button" className="boton" onClick={arreglarTodo}>
                Arreglar todo ({s.arreglables.length})
              </button>
            )}
          </header>
          <div className="salud-cuerpo">{(["bloquea", "conviene", "sugerencia"] as NivelSalud[]).map(nivel)}</div>
        </section>
      )}
    </div>
  );
}

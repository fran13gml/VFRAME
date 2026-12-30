"use client";
/**
 * Parte de navegador de la ficha: el <form> con Guardar y Eliminar. Los campos los pinta el servidor dentro.
 * Señales: antesDeGuardar (se puede cancelar) → graba en el servidor → alGuardar; igual con eliminar.
 */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { eliminarFormulario, guardarFormulario, type Aviso, type ConflictoFicha } from "@/app/acciones";
import { useEventos } from "./eventos/Anfitrion";
import { FichaCtx, leerFicha } from "./eventos/Ficha";
import { useNotificar } from "./eventos/Notificaciones";

interface Props {
  pagina: string;
  nodo: string;
  camino: string;
  alta: boolean;
  registro: Record<string, unknown> | null;
  tipos: Record<string, string>;
  textoGuardar: string;
  eliminar: { texto: string; confirmar: string } | null;
  soloLectura: boolean;
  /** Con unos Pasos dentro: «Finalizar» del último paso es el que guarda (no se pinta «Guardar»). */
  conPasos?: boolean;
  /** Ficha ERP (UX-EDITOR-Y-APP.md §2.1): las partes que no van en el cuerpo. Sin esto, la ficha simple de siempre. */
  erp?: {
    titulo: string;
    migas: string;
    acciones: ReactNode;
    identificacion: ReactNode;
    mas: ReactNode;
    nMas: number;
    pestanas: { id: string; titulo: string; contenido: ReactNode }[];
  };
  children: ReactNode;
}

export function FormularioCliente(p: Props) {
  const ev = useEventos();
  const notificar = useNotificar();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [ocupado, setOcupado] = useState<"guardar" | "eliminar" | null>(null);
  /** Campos que otra persona cambió mientras se editaba (concurrencia optimista). */
  const [conflictos, setConflictos] = useState<ConflictoFicha[]>([]);
  /** Ficha ERP: hay cambios sin guardar (se escribió algo desde que se abrió o se guardó). */
  const [sucio, setSucio] = useState(false);
  const [pestana, setPestana] = useState("datos");
  const [menu, setMenu] = useState(false);
  const [lineas, setLineas] = useState<Record<string, number>>({});

  // Errores junto a cada campo: el servidor dice de qué nodo es cada uno. Se marca el campo (aria-invalid y el
  // mensaje debajo) y se quita en cuanto se vuelve a escribir en él.
  useEffect(() => {
    const f = form.current;
    if (!f) return;
    f.querySelectorAll("[data-error-campo]").forEach((el) => {
      el.removeAttribute("data-error-campo");
      el.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
    });
    for (const a of avisos) {
      if (!a.nodo) continue;
      const el = f.querySelector(`[data-nodo="${CSS.escape(a.nodo)}"]`);
      if (!el) continue;
      el.setAttribute("data-error-campo", a.mensaje ?? a.texto);
      el.querySelectorAll("input, select, textarea").forEach((x) => x.setAttribute("aria-invalid", "true"));
    }
    const limpiar = (e: Event) => {
      const el = (e.target as HTMLElement).closest("[data-error-campo]");
      if (!el) return;
      el.removeAttribute("data-error-campo");
      el.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
    };
    f.addEventListener("input", limpiar);
    return () => f.removeEventListener("input", limpiar);
  }, [avisos]);

  // Ficha ERP: cuántas líneas tiene cada pestaña (las líneas lo dicen en data-lineas, también al añadir o borrar).
  useEffect(() => {
    const f = form.current;
    if (!p.erp || !p.erp.pestanas.length || !f) return;
    const contar = () => {
      const n: Record<string, number> = {};
      for (const t of p.erp!.pestanas) {
        const el = f.querySelector(`#pnl-${CSS.escape(p.nodo)}-${CSS.escape(t.id)} [data-lineas]`);
        if (el) n[t.id] = Number(el.getAttribute("data-lineas")) || 0;
      }
      setLineas((antes) => (JSON.stringify(antes) === JSON.stringify(n) ? antes : n));
    };
    contar();
    const o = new MutationObserver(contar);
    o.observe(f, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-lineas"] });
    return () => o.disconnect();
  }, [p.erp, p.nodo]);

  // Ficha ERP: Esc vuelve atrás; si hay cambios sin guardar, pregunta antes. No si hay una ventana o menú abiertos
  // encima, ni dentro de una ventana (ahí Esc la cierra la propia ventana).
  useEffect(() => {
    if (!p.erp || ev?.ventana) return;
    const h = async (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector("[role=dialog], [role=alertdialog], .vf-ventana") || menu) return;
      e.preventDefault();
      if (sucio && !p.soloLectura) {
        const salir = ev ? await ev.preguntar("Hay cambios sin guardar. ¿Salir sin guardarlos?", "Salir sin guardar", "Seguir editando") : window.confirm("Hay cambios sin guardar. ¿Salir sin guardarlos?");
        if (!salir) return;
      }
      if (window.history.length > 1) router.back();
    };
    const oyente = (e: KeyboardEvent) => void h(e);
    window.addEventListener("keydown", oyente);
    return () => window.removeEventListener("keydown", oyente);
  }, [p.erp, p.soloLectura, ev, sucio, menu, router]);
  // Ficha ERP: Ctrl+S guarda (como en vClient), esté donde esté el foco.
  useEffect(() => {
    if (!p.erp || p.soloLectura) return;
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        form.current?.requestSubmit();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [p.erp, p.soloLectura]);
  const senal = (s: string) => ({ control: p.nodo, senal: s });
  const ficha = useMemo(() => ({ leer: () => (form.current ? leerFicha(form.current, p.registro, p.tipos) : { ...(p.registro ?? {}) }), ocupado: ocupado !== null }), [p.registro, p.tipos, ocupado]);

  const datos = (forzar: string[] = []) => {
    const d = new FormData(form.current!);
    d.set("pagina", p.pagina);
    d.set("nodo", p.nodo);
    d.set("camino", p.camino);
    // Lo que se vio al abrir: el servidor solo graba lo que el usuario cambió y avisa si otra persona lo cambió también.
    if (p.registro) d.set("__original", JSON.stringify(p.registro));
    if (forzar.length) d.set("__forzar", forzar.join(","));
    return d;
  };

  /** Antes → servidor → después. `defecto` es el aviso si no hay manejador «después». */
  async function correr(tipo: "guardar" | "eliminar", forzar: string[] = []) {
    const [antes, despues, defecto] = tipo === "guardar" ? ["antesDeGuardar", "alGuardar", "Guardado"] : ["antesDeEliminar", "alEliminar", "Eliminado"];
    setOcupado(tipo);
    try {
      if (ev?.tiene(senal(antes!))) {
        const r = await ev.disparar(senal(antes!), ficha.leer());
        if (!r || r.cancelado || r.error) return;
      }
      const r = await (tipo === "guardar" ? guardarFormulario : eliminarFormulario)(datos(forzar));
      if (!r.ok) {
        setConflictos(r.conflictos ?? []);
        return setAvisos(r.avisos);
      }
      setAvisos([]);
      setConflictos([]);
      setSucio(false);
      if (r.sinCambios) return notificar("No hay cambios que guardar", "info");
      router.refresh();
      if (ev?.tiene(senal(despues!))) await ev.disparar(senal(despues!), r.registro);
      // Abierta como ventana o panel («Abrir ficha de la rejilla», «Abrir objeto») y sin «después» propio:
      // guardar (o eliminar) acepta la ventana con el registro, como el formulario de Velneo.
      else if (ev?.ventana) ev.ventana.aceptar({ ...(r.registro ?? {}) });
      else notificar(defecto!, "exito");
    } catch (e) {
      setAvisos([{ tipo: "error", texto: e instanceof Error ? e.message : String(e) }]);
    } finally {
      setOcupado(null);
    }
  }

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void correr("guardar");
  };

  const mensajes = (
    <>
          {avisos.some((a) => a.nodo) && (
            <div className="aviso aviso-error ficha-errores" role="alert">
              <strong>No se ha guardado:</strong> {avisos.filter((a) => a.nodo).length === 1 ? "revisa este dato" : `revisa estos ${avisos.filter((a) => a.nodo).length} datos`}.
              <ul>
                {avisos
                  .filter((a) => a.nodo)
                  .map((a, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        className="enlace"
                        onClick={() => {
                          const el = form.current?.querySelector<HTMLElement>(`[data-nodo="${CSS.escape(a.nodo!)}"] :is(input, select, textarea, button)`);
                          el?.focus();
                          el?.scrollIntoView({ block: "center" });
                        }}
                      >
                        {a.texto}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          {avisos
            .filter((a) => !a.nodo)
            .map((a, i) => (
              <div key={i} className={`aviso aviso-${a.tipo}`} role={a.tipo === "error" ? "alert" : "status"}>
                {a.texto}
              </div>
            ))}
          {conflictos.length > 0 && (
            <div className="ficha-conflicto" role="alert">
              <table>
                <caption>Cambios de otra persona</caption>
                <thead>
                  <tr>
                    <th scope="col">Campo</th>
                    <th scope="col">Antes</th>
                    <th scope="col">Ahora (otra persona)</th>
                    <th scope="col">Lo tuyo</th>
                  </tr>
                </thead>
                <tbody>
                  {conflictos.map((c) => (
                    <tr key={c.campo}>
                      <th scope="row">{c.etiqueta}</th>
                      <td>{c.antes}</td>
                      <td>{c.suyo}</td>
                      <td>{c.tuyo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="ficha-conflicto-botones">
                <button type="button" className="boton" disabled={ocupado !== null} onClick={() => void correr("guardar", conflictos.map((c) => c.campo))}>
                  Guardar lo mío
                </button>
                <button
                  type="button"
                  className="boton boton-secundario"
                  disabled={ocupado !== null}
                  onClick={() => {
                    // Se vuelve a cargar la ficha con los datos de ahora: se pierde lo escrito sin guardar.
                    setConflictos([]);
                    setAvisos([]);
                    router.refresh();
                  }}
                >
                  Quedarme con lo suyo (recargar)
                </button>
              </div>
            </div>
          )}
    </>
  );
  const eliminar = async () => {
    const seguro = ev ? await ev.preguntar(p.eliminar!.confirmar, p.eliminar!.texto, "Cancelar") : window.confirm(p.eliminar!.confirmar);
    if (seguro) void correr("eliminar");
  };

  if (p.erp) {
    const e = p.erp;
    const conPestanas = e.pestanas.length > 0;
    return (
      <FichaCtx.Provider value={ficha}>
        <div className="ficha ficha-erp" data-nodo={p.nodo}>
          {/* noValidate: los obligatorios y formatos los dice el servidor, junto a cada campo y en el resumen (no el globo del navegador). */}
          <form ref={form} onSubmit={enviar} noValidate className="ficha-form" aria-busy={ocupado !== null || undefined} onInput={() => setSucio(true)} onChange={() => setSucio(true)}>
            <header className="ficha-erp-cabecera">
              {e.migas && <div className="ficha-erp-migas">{e.migas}</div>}
              <div className="ficha-erp-fila">
                <h2 className="ficha-erp-titulo">{e.titulo}</h2>
                {p.alta && <span className="ficha-erp-chip ficha-erp-nuevo">Nuevo</span>}
                {sucio && !p.soloLectura && (
                  <span className="ficha-erp-chip ficha-erp-sucio" role="status">
                    Cambios sin guardar
                  </span>
                )}
                <div className="ficha-erp-acciones">
                  {e.acciones}
                  {!p.soloLectura && !p.conPasos && (
                    <button type="submit" className="boton" disabled={ocupado !== null} title="Guardar (Ctrl+S)">
                      {ocupado === "guardar" ? "Guardando…" : p.textoGuardar} <kbd>Ctrl S</kbd>
                    </button>
                  )}
                  {p.eliminar && !p.alta && !p.soloLectura && (
                    <div className="ficha-erp-mas-acciones">
                      <button type="button" className="boton boton-secundario" aria-label="Más acciones" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
                        ⋯
                      </button>
                      {menu && (
                        <div className="ficha-erp-menu" role="menu" onKeyDown={(ev) => ev.key === "Escape" && setMenu(false)}>
                          <button
                            type="button"
                            role="menuitem"
                            className="ficha-erp-menu-peligro"
                            disabled={ocupado !== null}
                            onClick={() => {
                              setMenu(false);
                              void eliminar();
                            }}
                          >
                            {ocupado === "eliminar" ? "Eliminando…" : p.eliminar.texto}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </header>
            {mensajes}
            {e.identificacion && <div className="ficha-erp-identificacion">{e.identificacion}</div>}
            {conPestanas && (
              <div className="ficha-erp-pestanas" role="tablist" aria-label="Secciones de la ficha">
                {[{ id: "datos", titulo: "Datos" }, ...e.pestanas].map((t) => (
                  <button key={t.id} type="button" role="tab" id={`pst-${p.nodo}-${t.id}`} aria-selected={pestana === t.id} aria-controls={`pnl-${p.nodo}-${t.id}`} className={pestana === t.id ? "activa" : ""} onClick={() => setPestana(t.id)}>
                    {t.titulo}
                    {lineas[t.id] !== undefined && <span className="ficha-erp-cuenta-pestana">{lineas[t.id]}</span>}
                  </button>
                ))}
              </div>
            )}
            {/* Todas las pestañas siguen montadas (ocultas): lo escrito en cualquiera se guarda con el mismo «Guardar». */}
            <div className="ficha-erp-panel" role={conPestanas ? "tabpanel" : undefined} id={`pnl-${p.nodo}-datos`} aria-labelledby={conPestanas ? `pst-${p.nodo}-datos` : undefined} hidden={pestana !== "datos"}>
              <section className="ficha-erp-seccion" aria-label="Lo que importa">
                <div className="ficha-campos ficha-erp-rejilla">{p.children}</div>
              </section>
              {e.mas && (
                <details className="ficha-erp-seccion ficha-erp-plegable">
                  <summary>
                    Más datos <span className="ficha-erp-cuenta">{e.nMas} campos</span>
                  </summary>
                  <div className="ficha-campos ficha-erp-rejilla">{e.mas}</div>
                </details>
              )}
            </div>
            {e.pestanas.map((t) => (
              <div key={t.id} className="ficha-erp-panel" role="tabpanel" id={`pnl-${p.nodo}-${t.id}`} aria-labelledby={`pst-${p.nodo}-${t.id}`} hidden={pestana !== t.id}>
                {t.contenido}
              </div>
            ))}
          </form>
        </div>
      </FichaCtx.Provider>
    );
  }

  return (
    <FichaCtx.Provider value={ficha}>
      <div className="ficha" data-nodo={p.nodo}>
        <form ref={form} onSubmit={enviar} className="ficha-form" aria-busy={ocupado !== null || undefined}>
          <div className="ficha-campos">{p.children}</div>
          {mensajes}
          <div className="ficha-botones">
            {!p.soloLectura && !p.conPasos && (
              <button type="submit" className="boton" disabled={ocupado !== null}>
                {ocupado === "guardar" ? "Guardando…" : p.alta ? `${p.textoGuardar} (alta)` : p.textoGuardar}
              </button>
            )}
            {p.eliminar && !p.alta && !p.soloLectura && (
              <button
                type="button"
                className="boton boton-peligro"
                disabled={ocupado !== null}
                onClick={() => void eliminar()}
              >
                {ocupado === "eliminar" ? "Eliminando…" : p.eliminar.texto}
              </button>
            )}
          </div>
        </form>
      </div>
    </FichaCtx.Provider>
  );
}

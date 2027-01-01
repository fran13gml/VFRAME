"use client";
/**
 * Revisión del conjunto (P3): la app entera, sin IA (modelo › revision). Lo que falla, lo que mejoraría según las
 * buenas prácticas de hoy (con la petición para la IA en un clic) y TODO lo que hay que hacer en Velneo, con los
 * ficheros JS para bajar juntos en un .zip.
 */
import { ficheroDe, revisarApp, tareasComoTexto, validarEstructura, type EstadoTarea, type GrupoRevision, type Hallazgo, type NivelHallazgo } from "@velneo-builder/modelo";
import { AlertTriangle, CheckCircle2, Circle, Download, Hand, Info, Lightbulb, ScanSearch, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { descargarTexto } from "@/lib/descargar";
import { crearZip } from "@/lib/zip";
import { useEditor } from "./estado";
import { pedirIA } from "./ia";
import { Ventana } from "./ventana";

const GRUPOS: Record<GrupoRevision, string> = { validador: "Validador", estructura: "Estructura y navegación", practicas: "Buenas prácticas", plan: "Plan", propios: "Componentes y comandos propios" };
const ICONO: Record<NivelHallazgo, React.ReactNode> = {
  error: <AlertTriangle size={14} className="rev-error" aria-label="Error" />,
  mejora: <Lightbulb size={14} className="rev-mejora" aria-label="Mejora" />,
  info: <Info size={14} className="rev-info" aria-label="Información" />,
};
const ESTADO: Record<EstadoTarea, React.ReactNode> = {
  hecha: <CheckCircle2 size={15} className="tarea-hecha" aria-label="Hecho" />,
  pendiente: <Circle size={15} className="tarea-pendiente" aria-label="Pendiente" />,
  aMano: <Hand size={15} className="tarea-amano" aria-label="Compruébalo tú" />,
};

export function BotonRevisar() {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" className="boton-secundario" onClick={() => setAbierto(true)} title="Revisa la app entera: errores, mejoras y lo que falta en Velneo">
        <ScanSearch size={14} /> Revisar la app
      </button>
      {abierto && <VentanaRevision alCerrar={() => setAbierto(false)} />}
    </>
  );
}

function VentanaRevision({ alCerrar }: { alCerrar: () => void }) {
  const { app, esquema, seleccionar } = useEditor();
  // El editor trabaja con la definición tal cual; la revisión, con la app cargada (valores por defecto incluidos).
  const r = useMemo(() => {
    const cargada = validarEstructura(app.app, app.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p }))).cargada;
    return revisarApp(cargada ?? app, esquema);
  }, [app, esquema]);
  const [filtro, setFiltro] = useState<NivelHallazgo | "todo">("todo");
  const grupos = useMemo(() => {
    const m = new Map<GrupoRevision, Hallazgo[]>();
    for (const x of r.hallazgos) if (filtro === "todo" || x.nivel === filtro) m.set(x.grupo, [...(m.get(x.grupo) ?? []), x]);
    return [...m.entries()];
  }, [r, filtro]);
  const ficheros = r.tareas.flatMap((t) => (t.fichero ? [t.fichero] : []));
  const bajarTodo = () => {
    const unicos = [...new Map(ficheros.map((f) => [f.nombre, f])).values()];
    const guia = `# Tareas de Velneo de ${app.app.nombre}\n\nGenerado por Velella el ${new Date().toLocaleString("es-ES")}. Hazlas en orden; al terminar, «Actualizar esquema» en Velella.\n\n${tareasComoTexto(r.tareas)}\n`;
    const zip = crearZip([{ nombre: "TAREAS-VELNEO.md", contenido: guia }, ...unicos.map((f) => ({ nombre: f.nombre, contenido: f.contenido }))]);
    const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `velneo-${app.app.id}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  return (
    <Ventana titulo="Revisión de la app" sub={`${r.resumen.paginas} páginas · ${r.resumen.errores} errores · ${r.resumen.mejoras} mejoras · ${r.resumen.tareasPendientes} tareas de Velneo pendientes`} alCerrar={alCerrar} ancho={1100} pie={<span className="prop-ayuda">Sin IA: sale de la definición y del esquema. Las mejoras siguen lo habitual en un ERP web y WCAG 2.2 AA.</span>}>
      <div className="rev">
        <section className="rev-hallazgos" aria-label="Hallazgos">
          <div className="chat-chips" role="radiogroup" aria-label="Qué enseñar">
            {(["todo", "error", "mejora", "info"] as const).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={filtro === n} className={`chip ${filtro === n ? "chip-activo" : ""}`} onClick={() => setFiltro(n)}>
                {{ todo: `Todo (${r.hallazgos.length})`, error: `Errores (${r.resumen.errores})`, mejora: `Mejoras (${r.resumen.mejoras})`, info: `Información (${r.resumen.info})` }[n]}
              </button>
            ))}
          </div>
          {!grupos.length && <p className="prop-ayuda">Nada que señalar aquí.</p>}
          {grupos.map(([g, lista]) => (
            <div key={g} className="rev-grupo">
              <h3>
                {GRUPOS[g]} <small>{lista.length}</small>
              </h3>
              <ul>
                {lista.map((x) => (
                  <li key={x.clave} className={`rev-${x.nivel}`} data-hallazgo={x.clave}>
                    {ICONO[x.nivel]}
                    <div>
                      <div>{x.texto}</div>
                      {x.sugerencia && x.grupo !== "validador" && <div className="prop-ayuda">{x.sugerencia}</div>}
                      <div className="rev-acciones">
                        {x.pagina && app.paginas.some((p) => p.id === x.pagina) && (
                          <button
                            type="button"
                            className="enlace"
                            onClick={() => {
                              seleccionar(x.nodo ? { tipo: "nodo", pagina: x.pagina!, nodo: x.nodo } : { tipo: "pagina", pagina: x.pagina! });
                              alCerrar();
                            }}
                          >
                            Ir a {x.pagina}
                          </button>
                        )}
                        {x.peticionIA && (
                          <button
                            type="button"
                            className="enlace"
                            onClick={() => {
                              alCerrar();
                              pedirIA(x.peticionIA!);
                            }}
                          >
                            <Sparkles size={12} /> Pedírselo a la IA
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        <section className="rev-velneo" aria-label="Tareas de Velneo de toda la app">
          <div className="rev-velneo-cabecera">
            <h3>Qué hacer en Velneo</h3>
            <button type="button" className="boton" disabled={!r.tareas.length} onClick={bajarTodo} title="TAREAS-VELNEO.md con los pasos y los .js para pegar">
              <Download size={14} /> Descargar todo (.zip)
            </button>
          </div>
          {!r.tareas.length ? (
            <p className="prop-ayuda">Nada pendiente en Velneo.</p>
          ) : (
            <ol className="ia-tareas">
              {r.tareas.map((t) => (
                <li key={t.clave} data-tarea={t.clave}>
                  <details>
                    <summary>
                      {ESTADO[r.estados.get(t.clave) ?? "pendiente"]} {t.titulo}
                    </summary>
                    {t.porque && <p className="prop-ayuda">{t.porque}</p>}
                    <ol>
                      {t.pasos.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ol>
                    {t.fichero && (
                      <button type="button" className="boton boton-secundario" onClick={() => descargarTexto(t.fichero!.nombre, t.fichero!.contenido)}>
                        <Download size={13} /> {t.fichero.nombre}
                      </button>
                    )}
                  </details>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </Ventana>
  );
}

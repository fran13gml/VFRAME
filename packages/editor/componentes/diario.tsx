"use client";
/**
 * Diario del equipo (EQUIPO-Y-NEGOCIO.md, paso E1): quién cambió qué y cuándo, agrupado en sesiones de trabajo,
 * con el tiempo aproximado, la Salud antes y después y el gasto de la IA por persona y día. También el
 * «¿Quién tocó esto?» del panel y de los eventos.
 *
 * Regla: no es un vigilante. Solo se cuentan guardados (nunca teclado, ratón ni tiempo con la ventana abierta) y no
 * hay clasificaciones entre personas. Con cuentas en la nube, cada persona verá lo suyo y el propietario, el equipo.
 */
import { Clock, History, LayoutDashboard, RotateCcw, Sparkles, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { agruparSesiones, declaradoDeApp, euros, nombreDocumento, operacionesHacia, ultimoCambioDe, type AppCargada, type SesionDiario } from "@velneo-builder/modelo";
import { accionAppEn, accionDatosPublicacion, accionDeshacerSesion, accionDiario, enviarBorrador } from "@/app/acciones";
import { useEditor } from "./estado";
import { notaSaludActual } from "./salud";

/** Se lanza tras guardar: el diario se vuelve a leer. */
export const EVENTO_GUARDADO = "vframe:guardado";

type DatosDiario = Awaited<ReturnType<typeof accionDiario>>;

const cache = new Map<string, DatosDiario>();
const pendientes = new Map<string, Promise<DatosDiario>>();
function cargar(appId: string, forzar = false): Promise<DatosDiario> {
  if (!forzar && pendientes.has(appId)) return pendientes.get(appId)!;
  const p = accionDiario(appId).then((d) => {
    cache.set(appId, d);
    return d;
  });
  pendientes.set(appId, p);
  return p;
}

/** El diario de la app, que se recarga solo al guardar. */
export function useDiario(): DatosDiario | null {
  const { appId } = useEditor();
  const [d, setD] = useState<DatosDiario | null>(() => cache.get(appId) ?? null);
  useEffect(() => {
    let vivo = true;
    void cargar(appId).then((x) => vivo && setD(x));
    const recargar = () => void cargar(appId, true).then((x) => vivo && setD(x));
    window.addEventListener(EVENTO_GUARDADO, recargar);
    return () => {
      vivo = false;
      window.removeEventListener(EVENTO_GUARDADO, recargar);
    };
  }, [appId]);
  return d;
}

const tiempo = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`);
const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
const diaLocal = (iso: string) => new Date(iso).toLocaleDateString("sv-SE"); // AAAA-MM-DD en la hora local
const fecha = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
const hace = (iso: string) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
  if (min < 60) return rtf.format(-min, "minute");
  if (min < 60 * 24) return rtf.format(-Math.round(min / 60), "hour");
  return rtf.format(-Math.round(min / 1440), "day");
};

/** «¿Quién tocó esto?»: el último cambio de un componente o de un evento. */
export function QuienTocoEsto(p: { pagina: string; nodo?: string; manejador?: string }) {
  const d = useDiario();
  const u = d ? ultimoCambioDe(d.entradas, p) : null;
  if (!u) return null;
  const ia = (u.entrada.etiquetas ?? []).some((x) => x.startsWith("IA:"));
  return (
    <p className="quien-toco" data-quien-toco title={u.cambio.texto}>
      <History size={12} aria-hidden /> Último cambio: <strong>{u.entrada.autor}</strong> · {hace(u.entrada.cuando)}
      {ia && (
        <span className="chip chip-ia">
          <Sparkles size={10} aria-hidden /> con IA
        </span>
      )}
    </p>
  );
}

export function VistaDiario() {
  const ed = useEditor();
  const d = useDiario();
  const [persona, setPersona] = useState("");
  const [pagina, setPagina] = useState("");
  const [soloIA, setSoloIA] = useState(false);
  const [dias, setDias] = useState(30);
  const [pestana, setPestana] = useState<"sesiones" | "tablero">("sesiones");
  const [maquina, setMaquina] = useState<{ cuando: string; titulo: string } | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [deshaciendo, setDeshaciendo] = useState(false);

  const desde = useMemo(() => new Date(Date.now() - (dias - 1) * 86_400_000).toLocaleDateString("sv-SE"), [dias]);
  const entradas = useMemo(
    () =>
      (d?.entradas ?? []).filter(
        (e) => diaLocal(e.cuando) >= desde && (!persona || e.autor === persona) && (!pagina || e.cambios.some((c) => c.pagina === pagina)) && (!soloIA || (e.etiquetas ?? []).some((x) => x.startsWith("IA:"))),
      ),
    [d, desde, persona, pagina, soloIA],
  );
  const sesiones = useMemo(() => agruparSesiones(entradas), [entradas]);
  const personas = useMemo(() => [...new Set([...(d?.entradas ?? []).map((e) => e.autor), ...(d?.ia ?? []).map((x) => x.autor)])].sort(), [d]);
  const titulo = (id: string) => ed.app.paginas.find((x) => x.id === id)?.titulo ?? id;

  // Por persona y día: sesiones, tiempo, cambios y gasto de IA.
  const porDia = useMemo(() => {
    const m = new Map<string, { dia: string; autor: string; sesiones: number; minutos: number; cambios: number; ia: number; peticiones: number }>();
    const fila = (dia: string, autor: string) => {
      const k = `${dia}|${autor}`;
      if (!m.has(k)) m.set(k, { dia, autor, sesiones: 0, minutos: 0, cambios: 0, ia: 0, peticiones: 0 });
      return m.get(k)!;
    };
    for (const s of sesiones) {
      const f = fila(diaLocal(s.desde), s.autor);
      f.sesiones++;
      f.minutos += s.minutos;
      f.cambios += s.cambios;
    }
    for (const x of d?.ia ?? []) {
      const dia = diaLocal(x.cuando);
      if (dia < desde || (persona && x.autor !== persona)) continue;
      const f = fila(dia, x.autor);
      f.ia += x.costeUSD;
      f.peticiones++;
    }
    return [...m.values()].sort((a, b) => b.dia.localeCompare(a.dia) || a.autor.localeCompare(b.autor));
  }, [sesiones, d, desde, persona]);

  const deshacer = async (s: SesionDiario) => {
    setDeshaciendo(true);
    try {
      const r = await accionDeshacerSesion(ed.appId, s.autor, s.desde, s.hasta);
      if (!r.ok) return ed.avisar({ tipo: "error", texto: r.mensaje });
      const ops = operacionesHacia(ed.app, r.app);
      if (!ops.length) return ed.avisar({ tipo: "info", texto: r.conflictos?.length ? "No se ha deshecho nada: lo que tocó esa sesión se ha cambiado después" : "No hay nada que deshacer" });
      ed.hacer(ops, `Deshacer la sesión de ${s.autor} (${fecha(diaLocal(s.desde))}, ${hora(s.desde)})`);
      const nombre = (doc: string) => nombreDocumento(doc, titulo);
      ed.avisar({
        tipo: r.conflictos?.length ? "error" : "info",
        texto: `${r.revertidos?.length ? `Deshecho: ${r.revertidos.map(nombre).join(", ")}. ` : ""}${r.conflictos?.length ? `No se ha tocado, porque se cambió después: ${r.conflictos.map(nombre).join(", ")}. ` : ""}Guarda para que quede.`,
      });
    } finally {
      setDeshaciendo(false);
      setConfirmar(null);
    }
  };

  if (!d) return <div className="vista-diario prop-ayuda">Cargando el diario…</div>;
  return (
    <div className="vista-diario">
      <header className="vista-cabecera">
        <p className="prop-ayuda">
          Qué cambió cada persona al guardar, agrupado en sesiones de trabajo (una pausa de más de 15 minutos sin guardar
          cierra la sesión). El tiempo es aproximado: se cuenta por guardados, nunca por el teclado ni el ratón. Se
          guarda junto a la app (<code>.vframe/diario</code>) y viaja con git.
          {!d.activo && <strong> El diario está desactivado en este editor (VFRAME_DIARIO=0).</strong>}
        </p>
      </header>

      <div className="diario-pestanas" role="tablist" aria-label="Diario o tablero">
        <button type="button" role="tab" aria-selected={pestana === "sesiones"} className={pestana === "sesiones" ? "activa" : ""} onClick={() => setPestana("sesiones")}>
          <History size={14} /> Sesiones
        </button>
        <button type="button" role="tab" aria-selected={pestana === "tablero"} className={pestana === "tablero" ? "activa" : ""} onClick={() => setPestana("tablero")}>
          <LayoutDashboard size={14} /> Tablero del equipo
        </button>
      </div>
      {pestana === "tablero" && <Tablero d={d} />}
      {pestana === "sesiones" && (
        <>
      <div className="diario-filtros" role="group" aria-label="Filtros del diario">
        <label>
          Persona
          <select className="entrada" value={persona} onChange={(e) => setPersona(e.target.value)} aria-label="Persona">
            <option value="">Todas</option>
            {personas.map((x) => (
              <option key={x} value={x}>
                {x}
                {x === d.yo ? " (tú)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Página
          <select className="entrada" value={pagina} onChange={(e) => setPagina(e.target.value)} aria-label="Página">
            <option value="">Todas</option>
            {ed.app.paginas.map((x) => (
              <option key={x.id} value={x.id}>
                {x.titulo ?? x.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          Periodo
          <select className="entrada" value={dias} onChange={(e) => setDias(Number(e.target.value))} aria-label="Periodo">
            <option value={1}>Hoy</option>
            <option value={7}>7 días</option>
            <option value={30}>30 días</option>
            <option value={90}>90 días</option>
          </select>
        </label>
        <label className="diario-check">
          <input type="checkbox" checked={soloIA} onChange={(e) => setSoloIA(e.target.checked)} /> Solo con IA
        </label>
      </div>

      <section aria-label="Por persona y día">
        <h3>Por persona y día</h3>
        {porDia.length === 0 ? (
          <p className="prop-ayuda">Sin actividad en este periodo.</p>
        ) : (
          <table className="tabla-diario">
            <thead>
              <tr>
                <th>Día</th>
                <th>Persona</th>
                <th>Sesiones</th>
                <th>Tiempo aprox.</th>
                <th>Cambios</th>
                <th>IA</th>
              </tr>
            </thead>
            <tbody>
              {porDia.map((f) => (
                <tr key={`${f.dia}|${f.autor}`} data-dia-persona={`${f.dia}|${f.autor}`}>
                  <td>{fecha(f.dia)}</td>
                  <td>{f.autor}</td>
                  <td>{f.sesiones || "—"}</td>
                  <td>{f.minutos ? tiempo(f.minutos) : "—"}</td>
                  <td>{f.cambios || "—"}</td>
                  <td title={f.peticiones ? `${f.peticiones} peticiones` : undefined}>{f.peticiones ? euros(f.ia) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-label="Sesiones">
        <h3>Sesiones</h3>
        {sesiones.length === 0 && <p className="prop-ayuda">Todavía no hay cambios guardados en este periodo.</p>}
        <ol className="diario-sesiones">
          {sesiones.map((s) => {
            const cambios = s.entradas.flatMap((e) => e.cambios);
            return (
              <li key={`${s.autor}|${s.desde}`} className="diario-sesion" data-sesion={s.autor}>
                <div className="diario-sesion-cabecera">
                  <strong>{s.autor}</strong>
                  <span>
                    {fecha(diaLocal(s.desde))} · {hora(s.desde)}
                    {s.hasta !== s.desde ? `–${hora(s.hasta)}` : ""} · ~{tiempo(s.minutos)}
                  </span>
                  {s.paginas.slice(0, 4).map((p) => (
                    <span key={p} className="chip">
                      {titulo(p)}
                    </span>
                  ))}
                  {s.entradas.some((e) => e.propuesta) && (
                    <span className="chip" title="Guardado en una propuesta de cambio: no tocó la app">
                      en propuesta
                    </span>
                  )}
                  {s.deIA > 0 && (
                    <span className="chip chip-ia">
                      <Sparkles size={10} aria-hidden /> {s.deIA} con IA
                    </span>
                  )}
                  {s.saludDespues !== undefined && (
                    <span className={`diario-salud ${s.saludAntes !== undefined && s.saludDespues < s.saludAntes ? "baja" : ""}`} title="Salud de la app al empezar y al acabar la sesión">
                      Salud {s.saludAntes !== undefined ? `${s.saludAntes} → ` : ""}
                      {s.saludDespues}
                    </span>
                  )}
                </div>
                <ul className="diario-cambios">
                  {cambios.slice(0, 8).map((c, i) => (
                    <li key={i} className={`diario-cambio a-${c.accion}`}>
                      {c.texto}
                    </li>
                  ))}
                  {cambios.length > 8 && <li className="prop-ayuda">… y {cambios.length - 8} cambios más</li>}
                </ul>
                <div className="diario-sesion-acciones">
                  <button type="button" className="boton boton-secundario boton-chico" onClick={() => setMaquina({ cuando: s.hasta, titulo: `Así quedó la app tras la sesión de ${s.autor} (${fecha(diaLocal(s.hasta))}, ${hora(s.hasta)})` })}>
                    <Clock size={13} /> Ver la app así
                  </button>
                  {confirmar === clave(s) ? (
                    <span className="diario-confirmar" role="group" aria-label="Confirmar deshacer la sesión">
                      ¿Deshacer los {s.cambios} cambios de esta sesión?
                      <button type="button" className="boton boton-chico" disabled={deshaciendo} onClick={() => void deshacer(s)}>
                        Sí, deshacer
                      </button>
                      <button type="button" className="boton boton-secundario boton-chico" onClick={() => setConfirmar(null)}>
                        No
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="boton boton-secundario boton-chico"
                      disabled={ed.cambios > 0}
                      title={ed.cambios > 0 ? "Guarda antes: se deshace sobre lo guardado" : "Lo que tocó esta sesión vuelve a como estaba antes (un paso de deshacer)"}
                      onClick={() => setConfirmar(clave(s))}
                    >
                      <Undo2 size={13} /> Deshacer esta sesión
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
        </>
      )}
      {maquina && <MaquinaDelTiempo cuando={maquina.cuando} titulo={maquina.titulo} alCerrar={() => setMaquina(null)} />}
    </div>
  );
}

const clave = (s: SesionDiario) => `${s.autor}|${s.desde}`;

// ---------------------------------------------------------------- máquina del tiempo

/** La app como estaba en un momento, en la vista previa (datos de muestra), y «Volver la app a este punto». */
function MaquinaDelTiempo(p: { cuando: string; titulo: string; alCerrar: () => void }) {
  const ed = useEditor();
  const [estado, setEstado] = useState<{ app: AppCargada; token: string; aproximado: boolean } | { error: string } | null>(null);
  const [pagina, setPagina] = useState<string>("");
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const r = await accionAppEn(ed.appId, p.cuando);
      if (!vivo) return;
      if (!r.ok) return setEstado({ error: r.mensaje });
      const b = await enviarBorrador(ed.appId, null, r.app.app as unknown as Record<string, unknown>, r.app.paginas as unknown as Record<string, unknown>[]);
      if (!vivo) return;
      if (!b.ok) return setEstado({ error: b.mensaje });
      setEstado({ app: r.app, token: b.token, aproximado: r.aproximado });
      setPagina((x) => x || (r.app.app.inicio && r.app.paginas.some((q) => q.id === r.app.app.inicio) ? r.app.app.inicio : (r.app.paginas[0]?.id ?? "")));
    })();
    return () => {
      vivo = false;
    };
  }, [ed.appId, p.cuando]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && p.alCerrar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [p]);
  const listo = estado && "app" in estado ? estado : null;
  const ops = listo ? operacionesHacia(ed.app, listo.app) : [];
  const rol = listo?.app.app.roles[0]?.id;
  const volver = () => {
    if (!listo || !ops.length) return;
    ed.hacer(ops, `Volver la app a ${new Date(p.cuando).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}`);
    ed.avisar({ tipo: "info", texto: "App vuelta a ese punto: guarda para que quede (se puede deshacer con Ctrl+Z)" });
    p.alCerrar();
  };
  return (
    <div className="ventana-fondo" onMouseDown={(e) => e.target === e.currentTarget && p.alCerrar()}>
      <div className="ventana maquina-tiempo" role="dialog" aria-label="Máquina del tiempo">
        <div className="ventana-cabecera">
          <Clock size={16} aria-hidden />
          <strong>{p.titulo}</strong>
          <button type="button" className="boton-icono" aria-label="Cerrar" onClick={p.alCerrar}>
            <X size={16} />
          </button>
        </div>
        {!estado && <p className="prop-ayuda maquina-estado">Reconstruyendo la app…</p>}
        {estado && "error" in estado && (
          <p className="maquina-estado tarjeta-ia-mal" role="alert">
            {estado.error}
          </p>
        )}
        {listo && (
          <>
            <div className="maquina-barra">
              <label>
                Página
                <select className="entrada" value={pagina} onChange={(e) => setPagina(e.target.value)} aria-label="Página de la máquina del tiempo">
                  {listo.app.paginas.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.titulo ?? q.id}
                    </option>
                  ))}
                </select>
              </label>
              <span className="prop-ayuda">
                Con datos de muestra. {ops.length ? `Respecto a ahora: ${ops.length} cambio${ops.length === 1 ? "" : "s"}.` : "Igual que ahora."}
                {listo.aproximado && " Aproximado: el historial empieza después de ese momento."}
              </span>
              <button type="button" className="boton" disabled={!ops.length} onClick={volver}>
                <RotateCcw size={14} /> Volver la app a este punto
              </button>
            </div>
            {pagina && <iframe className="maquina-marco" title={`La app en ${p.cuando}`} src={`${ed.runtimeUrl}/vf-diseno/${listo.token}/${encodeURIComponent(pagina)}?datos=muestra${rol ? `&rol=${encodeURIComponent(rol)}` : ""}`} />}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- tablero del equipo

type DatosPublicacion = Awaited<ReturnType<typeof accionDatosPublicacion>>;

/** El tablero del propietario: Salud, tareas de Velneo, publicaciones, gasto de IA frente a los límites y el equipo. */
function Tablero(p: { d: DatosDiario }) {
  const ed = useEditor();
  const { d } = p;
  const [destinos, setDestinos] = useState<DatosPublicacion | "cargando" | null>(null);
  const cambio = d.limites.cambio;
  const hoy = new Date().toLocaleDateString("sv-SE");
  const mes = hoy.slice(0, 7);
  const iaHoy = d.ia.filter((x) => diaLocal(x.cuando) === hoy);
  const iaMes = d.ia.filter((x) => diaLocal(x.cuando).startsWith(mes));
  const suma = (l: { costeUSD: number }[]) => l.reduce((t, x) => t + x.costeUSD, 0);
  const pendientes = declaradoDeApp(ed.app.app);
  const errores = ed.problemas.filter((x) => x.nivel === "error").length;
  const versiones = [...d.versiones].sort((a, b) => b.version - a.version);
  const ultima = versiones[0];
  const desde30 = new Date(Date.now() - 29 * 86_400_000).toLocaleDateString("sv-SE");
  const sesiones30 = agruparSesiones(d.entradas.filter((e) => diaLocal(e.cuando) >= desde30));
  const personas = [...new Set([...sesiones30.map((s) => s.autor), ...d.ia.filter((x) => diaLocal(x.cuando) >= desde30).map((x) => x.autor), ...versiones.filter((v) => v.publicada.slice(0, 10) >= desde30).map((v) => v.por)])].sort();
  const porPersonaHoy = [...new Set(iaHoy.map((x) => x.autor))].map((a) => ({ autor: a, usd: suma(iaHoy.filter((x) => x.autor === a)) }));
  const barra = (usd: number, topeEUR: number) => Math.min(100, Math.round(((usd * cambio) / topeEUR) * 100));
  return (
    <div className="equipo-tablero">
      <div className="equipo-tarjetas">
        <section className="equipo-tarjeta" aria-label="Salud">
          <h4>Salud de la app</h4>
          <strong className="equipo-cifra">{notaSaludActual ?? "—"}</strong>
          <span className="prop-ayuda">{errores ? `${errores} problema${errores === 1 ? "" : "s"} que bloquean publicar` : "Nada bloquea publicar"}</span>
        </section>
        <section className="equipo-tarjeta" aria-label="Tareas en Velneo">
          <h4>Tareas en Velneo</h4>
          <strong className="equipo-cifra">{pendientes.procesos.length + pendientes.cambios.length}</strong>
          <span className="prop-ayuda">
            {pendientes.procesos.length} procesos y {pendientes.cambios.length} cambios de esquema pendientes
          </span>
        </section>
        <section className="equipo-tarjeta" aria-label="Última publicación">
          <h4>Última publicación</h4>
          {ultima ? (
            <>
              <strong className="equipo-cifra">v{ultima.version}</strong>
              <span className="prop-ayuda">
                {hace(ultima.publicada)} · {ultima.por}
                {ultima.nota ? ` · «${ultima.nota.slice(0, 60)}»` : ""}
              </span>
            </>
          ) : (
            <span className="prop-ayuda">Todavía no se ha publicado</span>
          )}
        </section>
        <section className="equipo-tarjeta" aria-label="Gasto de IA">
          <h4>Gasto de IA</h4>
          <strong className="equipo-cifra">{euros(suma(iaHoy), cambio)}</strong>
          <span className="prop-ayuda">
            hoy en esta app (tope {euros(d.limites.diarioEUR / cambio, cambio)}) · {euros(suma(iaMes), cambio)} este mes
          </span>
          <div className="equipo-medidor" role="meter" aria-label="Gasto de hoy frente al tope diario de la app" aria-valuenow={barra(suma(iaHoy), d.limites.diarioEUR)} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${barra(suma(iaHoy), d.limites.diarioEUR)}%` }} />
          </div>
        </section>
      </div>

      <section aria-label="Presupuesto de IA por persona">
        <h3>Presupuesto de IA por persona (hoy)</h3>
        <p className="prop-ayuda">Tope de {euros(d.limites.personaEUR / cambio, cambio)} por persona y día, sumando todas sus apps (VFRAME_IA_PERSONA_EUR). Aquí, lo gastado en esta app.</p>
        {porPersonaHoy.length === 0 ? (
          <p className="prop-ayuda">Nadie ha usado la IA hoy en esta app.</p>
        ) : (
          <ul className="equipo-personas">
            {porPersonaHoy.map((x) => (
              <li key={x.autor} data-presupuesto={x.autor}>
                <span>{x.autor}</span>
                <div className={`equipo-medidor ${barra(x.usd, d.limites.personaEUR) >= 80 ? "cerca" : ""}`} role="meter" aria-label={`Gasto de ${x.autor} frente a su tope`} aria-valuenow={barra(x.usd, d.limites.personaEUR)} aria-valuemin={0} aria-valuemax={100}>
                  <i style={{ width: `${barra(x.usd, d.limites.personaEUR)}%` }} />
                </div>
                <span>{euros(x.usd, cambio)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="El equipo en 30 días">
        <h3>El equipo en los últimos 30 días</h3>
        <table className="tabla-diario">
          <thead>
            <tr>
              <th>Persona</th>
              <th>Sesiones</th>
              <th>Tiempo aprox.</th>
              <th>Cambios</th>
              <th>Con IA</th>
              <th>IA</th>
              <th>Publicaciones</th>
            </tr>
          </thead>
          <tbody>
            {personas.map((a) => {
              const s = sesiones30.filter((x) => x.autor === a);
              const ia = d.ia.filter((x) => x.autor === a && diaLocal(x.cuando) >= desde30);
              return (
                <tr key={a} data-equipo={a}>
                  <td>
                    {a}
                    {a === d.yo ? " (tú)" : ""}
                  </td>
                  <td>{s.length || "—"}</td>
                  <td>{s.length ? tiempo(s.reduce((t, x) => t + x.minutos, 0)) : "—"}</td>
                  <td>{s.reduce((t, x) => t + x.cambios, 0) || "—"}</td>
                  <td>{s.reduce((t, x) => t + x.deIA, 0) || "—"}</td>
                  <td>{ia.length ? euros(suma(ia), cambio) : "—"}</td>
                  <td>{versiones.filter((v) => v.por === a && v.publicada.slice(0, 10) >= desde30).length || "—"}</td>
                </tr>
              );
            })}
            {personas.length === 0 && (
              <tr>
                <td colSpan={7} className="prop-ayuda">
                  Sin actividad en los últimos 30 días.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section aria-label="Destinos">
        <h3>Destinos (servidores de producción)</h3>
        {destinos === null && (
          <button
            type="button"
            className="boton boton-secundario"
            onClick={() => {
              setDestinos("cargando");
              void accionDatosPublicacion(ed.appId).then(setDestinos);
            }}
          >
            Comprobar destinos
          </button>
        )}
        {destinos === "cargando" && <p className="prop-ayuda">Preguntando a los destinos…</p>}
        {destinos && destinos !== "cargando" && (
          <ul className="equipo-destinos">
            {destinos.destinos.length === 0 && <li className="prop-ayuda">Esta app no tiene destinos (se añaden en Publicar).</li>}
            {destinos.destinos.map((x) => (
              <li key={x.id} className={x.estado.ok ? "bien" : "mal"}>
                <strong>{x.nombre}</strong>
                {x.estado.ok ? (
                  <span>
                    en marcha v{x.estado.actual ?? "—"}
                    {ultima && x.estado.actual !== ultima.version ? ` · la última es v${ultima.version}` : ""}
                  </span>
                ) : (
                  <span>no responde: {x.estado.mensaje}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}


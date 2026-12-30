"use client";
/**
 * Diario del equipo (EQUIPO-Y-NEGOCIO.md, paso E1): quién cambió qué y cuándo, agrupado en sesiones de trabajo,
 * con el tiempo aproximado, la Salud antes y después y el gasto de la IA por persona y día. También el
 * «¿Quién tocó esto?» del panel y de los eventos.
 *
 * Regla: no es un vigilante. Solo se cuentan guardados (nunca teclado, ratón ni tiempo con la ventana abierta) y no
 * hay clasificaciones entre personas. Con cuentas en la nube, cada persona verá lo suyo y el propietario, el equipo.
 */
import { History, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { agruparSesiones, euros, ultimoCambioDe } from "@velneo-builder/modelo";
import { accionDiario } from "@/app/acciones";
import { useEditor } from "./estado";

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
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}


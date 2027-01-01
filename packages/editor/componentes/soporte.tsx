"use client";
/**
 * Tablero de soporte (E4, NUBE-MINIMA.md §10): las incidencias que llegan desde el botón «Ayuda» de las apps
 * publicadas, en columnas (arrastrar o con el selector), con su ficha: conversación con el cliente, notas internas,
 * contexto técnico, clasificación, asignación y la propuesta de cambio que la resuelve. Mide el servicio, no a las
 * personas: no hay clasificaciones entre miembros.
 */
import { GitPullRequest, LifeBuoy, Lock, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  accionCambiarIncidencia,
  accionIncidencia,
  accionPropuestaDesdeIncidencia,
  accionResponderIncidencia,
  accionTableroSoporte,
} from "@/app/acciones-soporte";
import type { Incidencia, Mensaje } from "@/lib/soporte/almacen";
import { ESTADOS, NOMBRE_ESTADO, NOMBRE_TIPO, TIPOS, type EstadoIncidencia, type Metricas, type TipoIncidencia } from "@/lib/soporte/reglas";

type Tablero = { incidencias: Incidencia[]; miembros: { id: string; nombre: string }[]; metricas: Metricas; yo: string };
const fecha = (iso: string) => new Date(iso).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
const cifra = (v: number | null, u: string) => (v === null ? "—" : `${Math.round(v * 10) / 10} ${u}`);

export function TableroSoporte({ puedeEditar, abrir }: { puedeEditar: boolean; abrir?: number }) {
  const [t, setT] = useState<Tablero | null>(null);
  const [mal, setMal] = useState("");
  // Desde el enlace de un aviso por correo: /soporte?incidencia=N abre su ficha.
  const [abierta, setAbierta] = useState<number | null>(abrir ?? null);
  const [app, setApp] = useState("");
  const [quien, setQuien] = useState("");
  const [tipo, setTipo] = useState("");
  const [arrastrando, setArrastrando] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    const r = await accionTableroSoporte();
    if (r.ok) {
      setT(r);
      setMal("");
    } else setMal(r.mensaje);
  }, []);
  useEffect(() => {
    void cargar();
    const i = setInterval(() => void cargar(), 30_000);
    return () => clearInterval(i);
  }, [cargar]);

  const apps = useMemo(() => [...new Set((t?.incidencias ?? []).map((i) => i.app))].sort(), [t]);
  const visibles = (t?.incidencias ?? []).filter(
    (i) => (!app || i.app === app) && (!tipo || i.tipo === tipo) && (!quien || (quien === "nadie" ? !i.asignado : i.asignado?.id === (quien === "yo" ? t?.yo : quien))),
  );

  async function mover(numero: number, estado: EstadoIncidencia) {
    const r = await accionCambiarIncidencia(numero, { estado });
    if (!r.ok) setMal(r.mensaje);
    await cargar();
  }

  if (!t) return <p className="soporte-nota">{mal || "Cargando…"}</p>;
  const m = t.metricas;
  return (
    <>
      <section className="soporte-metricas" aria-label="Cómo va el servicio (últimos 90 días)">
        <div>
          <strong>{m.abiertas}</strong>
          <span>abiertas</span>
        </div>
        <div>
          <strong>{cifra(m.primeraRespuestaHoras, "h")}</strong>
          <span>hasta la primera respuesta (mediana)</span>
        </div>
        <div>
          <strong>{cifra(m.resolucionDias, "días")}</strong>
          <span>hasta publicarse la solución (mediana)</span>
        </div>
        <div>
          <strong>{m.reaperturas}</strong>
          <span>reaperturas</span>
        </div>
        <div className="soporte-metricas-tipos">
          {Object.entries(m.porTipo).map(([k, v]) => (
            <span key={k} className="chip">
              {NOMBRE_TIPO[k as TipoIncidencia] ?? k}: {v}
            </span>
          ))}
        </div>
      </section>

      <div className="soporte-filtros">
        <select aria-label="App" value={app} onChange={(e) => setApp(e.target.value)}>
          <option value="">Todas las apps</option>
          {apps.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select aria-label="Asignada a" value={quien} onChange={(e) => setQuien(e.target.value)}>
          <option value="">Cualquiera</option>
          <option value="yo">Mías</option>
          <option value="nadie">Sin asignar</option>
          {t.miembros.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </select>
        <select aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos los tipos</option>
          {TIPOS.map((x) => (
            <option key={x} value={x}>
              {NOMBRE_TIPO[x]}
            </option>
          ))}
        </select>
        <button type="button" className="boton-secundario boton-pequeno" onClick={() => void cargar()}>
          <RefreshCw size={13} /> Actualizar
        </button>
        {mal && (
          <span className="mensaje-error" role="alert">
            {mal}
          </span>
        )}
      </div>

      {t.incidencias.length === 0 ? (
        <p className="soporte-nota">
          <LifeBuoy size={16} aria-hidden /> Aún no ha llegado ninguna incidencia. Llegan desde el botón «Ayuda» de las apps publicadas desde la nube.
        </p>
      ) : (
        <div className="soporte-columnas">
          {ESTADOS.map((e) => {
            const lista = visibles.filter((i) => i.estado === e);
            return (
              <section
                key={e}
                className="soporte-columna"
                data-columna={e}
                aria-label={NOMBRE_ESTADO[e]}
                onDragOver={(ev) => puedeEditar && arrastrando !== null && ev.preventDefault()}
                onDrop={(ev) => {
                  ev.preventDefault();
                  if (arrastrando !== null) void mover(arrastrando, e);
                  setArrastrando(null);
                }}
              >
                <h2>
                  {NOMBRE_ESTADO[e]} <span>{lista.length}</span>
                </h2>
                {lista.map((i) => (
                  <button
                    key={i.numero}
                    type="button"
                    className={`soporte-tarjeta${i.pendiente ? " pendiente" : ""}`}
                    data-incidencia={i.numero}
                    draggable={puedeEditar}
                    onDragStart={() => setArrastrando(i.numero)}
                    onDragEnd={() => setArrastrando(null)}
                    onClick={() => setAbierta(i.numero)}
                  >
                    <span className="soporte-tarjeta-num">INC-{i.numero}</span>
                    <span className="soporte-tarjeta-titulo">{i.titulo}</span>
                    <span className="soporte-tarjeta-pie">
                      <span className="chip">{i.app}</span>
                      <span className="chip">{NOMBRE_TIPO[i.tipo]}</span>
                      {i.propuesta && <GitPullRequest size={12} aria-label="Con propuesta" />}
                      {i.asignado && <span title={i.asignado.nombre}>{i.asignado.nombre.slice(0, 1).toUpperCase()}</span>}
                      {i.pendiente && <span className="soporte-punto" aria-label="El cliente espera respuesta" />}
                    </span>
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      )}

      {abierta !== null && <FichaIncidencia numero={abierta} miembros={t.miembros} puedeEditar={puedeEditar} alCerrar={() => setAbierta(null)} alCambiar={cargar} />}
    </>
  );
}

function FichaIncidencia(p: { numero: number; miembros: { id: string; nombre: string }[]; puedeEditar: boolean; alCerrar: () => void; alCambiar: () => Promise<void> }) {
  const [d, setD] = useState<{ incidencia: Incidencia; mensajes: Mensaje[] } | null>(null);
  const [mal, setMal] = useState("");
  const [texto, setTexto] = useState("");
  const [interno, setInterno] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const r = await accionIncidencia(p.numero);
    if (r.ok) setD(r);
    else setMal(r.mensaje);
  }, [p.numero]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function hecho(r: { ok: true } | { ok: false; mensaje: string }) {
    if (!r.ok) setMal(r.mensaje);
    else setMal("");
    await Promise.all([cargar(), p.alCambiar()]);
  }
  const cambiar = async (c: { estado?: EstadoIncidencia; tipo?: TipoIncidencia; asignado?: string | null }) => hecho(await accionCambiarIncidencia(p.numero, c));
  async function enviar() {
    if (!texto.trim()) return;
    setOcupado(true);
    const r = await accionResponderIncidencia(p.numero, texto, interno);
    setOcupado(false);
    if (r.ok) setTexto("");
    await hecho(r);
  }
  async function crearPropuesta() {
    setOcupado(true);
    const r = await accionPropuestaDesdeIncidencia(p.numero);
    setOcupado(false);
    if (!r.ok) return setMal(r.mensaje);
    window.location.href = `/app/${encodeURIComponent(r.app)}?propuesta=${encodeURIComponent(r.propuesta)}`;
  }

  const i = d?.incidencia;
  const ctx = (i?.contexto ?? {}) as { pagina?: string; version?: number | null; errores?: string[]; pantalla?: string };
  return (
    <div className="dialogo-fondo" onClick={(e) => e.target === e.currentTarget && p.alCerrar()}>
      <aside className="soporte-ficha" role="dialog" aria-label={`Incidencia ${p.numero}`}>
        <header>
          <strong>
            INC-{p.numero}
            {i ? ` · ${i.titulo}` : ""}
          </strong>
          <button type="button" className="boton-icono" aria-label="Cerrar" onClick={p.alCerrar}>
            <X size={16} />
          </button>
        </header>
        {mal && (
          <p className="mensaje-error" role="alert">
            {mal}
          </p>
        )}
        {i && (
          <>
            <div className="soporte-ficha-campos">
              <label>
                Columna
                <select aria-label="Columna" disabled={!p.puedeEditar} value={i.estado} onChange={(e) => void cambiar({ estado: e.target.value as EstadoIncidencia })}>
                  {ESTADOS.map((e) => (
                    <option key={e} value={e}>
                      {NOMBRE_ESTADO[e]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tipo
                <select aria-label="Tipo de incidencia" disabled={!p.puedeEditar} value={i.tipo} onChange={(e) => void cambiar({ tipo: e.target.value as TipoIncidencia })}>
                  {TIPOS.map((x) => (
                    <option key={x} value={x}>
                      {NOMBRE_TIPO[x]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Asignada a
                <select aria-label="Asignada a" disabled={!p.puedeEditar} value={i.asignado?.id ?? ""} onChange={(e) => void cambiar({ asignado: e.target.value || null })}>
                  <option value="">Nadie</option>
                  {p.miembros.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <dl className="soporte-contexto">
              <dt>App</dt>
              <dd>
                {i.app}
                {i.destino ? ` · ${i.destino}` : ""}
                {typeof ctx.version === "number" ? ` · versión ${ctx.version}` : ""}
              </dd>
              <dt>Quién</dt>
              <dd>
                {i.usuario.nombre || i.usuario.id} · rol {i.rol || "—"}
              </dd>
              {ctx.pagina && (
                <>
                  <dt>Página</dt>
                  <dd>
                    <code>{ctx.pagina}</code>
                  </dd>
                </>
              )}
              {ctx.errores?.length ? (
                <>
                  <dt>Errores</dt>
                  <dd>
                    <ul className="soporte-errores">
                      {ctx.errores.map((e, k) => (
                        <li key={k}>
                          <code>{e}</code>
                        </li>
                      ))}
                    </ul>
                  </dd>
                </>
              ) : null}
              <dt>Creada</dt>
              <dd>
                {fecha(i.creada)}
                {i.reaperturas ? ` · reabierta ${i.reaperturas} ${i.reaperturas === 1 ? "vez" : "veces"}` : ""}
              </dd>
            </dl>
            <div className="soporte-ficha-botones">
              {i.propuesta ? (
                <a className="boton-secundario boton-pequeno" href={`/app/${encodeURIComponent(i.app)}?propuesta=${encodeURIComponent(i.propuesta)}`}>
                  <GitPullRequest size={13} /> Abrir la propuesta
                </a>
              ) : (
                p.puedeEditar && (
                  <button type="button" className="boton boton-pequeno" disabled={ocupado} onClick={crearPropuesta}>
                    <GitPullRequest size={13} /> Crear propuesta
                  </button>
                )
              )}
              <a className="boton-secundario boton-pequeno" href={`/app/${encodeURIComponent(i.app)}`}>
                Abrir en el editor
              </a>
            </div>
            <ol className="soporte-hilo">
              {d!.mensajes.map((m) => (
                <li key={m.n} className={`soporte-msg soporte-${m.autor}${m.interno ? " interno" : ""}`}>
                  <small>
                    {m.interno && <Lock size={11} aria-label="Nota interna" />} {m.autor === "cliente" ? m.nombre || "Cliente" : m.autor === "sistema" ? "Sistema" : m.nombre} · {fecha(m.cuando)}
                  </small>
                  <p>{m.texto}</p>
                </li>
              ))}
            </ol>
            {p.puedeEditar && (
              <div className="soporte-responder">
                <textarea aria-label="Respuesta" rows={3} maxLength={5000} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={interno ? "Nota interna (el cliente no la ve)" : "Respuesta al cliente"} />
                <div>
                  <label>
                    <input type="checkbox" checked={interno} onChange={(e) => setInterno(e.target.checked)} /> Nota interna
                  </label>
                  <button type="button" className="boton boton-pequeno" disabled={ocupado || !texto.trim()} onClick={enviar}>
                    {interno ? "Guardar nota" : "Responder"}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </aside>
    </div>
  );
}

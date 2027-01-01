"use client";
/**
 * Publicar (PUBLICAR-Y-DESPLEGAR.md): congelar la versión guardada, firmarla y ponerla en marcha en los servidores
 * de producción (destinos); ver qué versión tiene cada uno y volver atrás. Producción solo cambia al publicar.
 */
import { AlertTriangle, CheckCircle2, Copy, KeyRound, Loader2, Plus, RotateCcw, Rocket, Server, Trash2, XCircle } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import type { Problema } from "@velneo-builder/modelo";
import { accionActivarEnAgente, accionActivarVersion, accionDatosPublicacion, accionGuardarDestino, accionPublicar, accionQuitarDestino, type DatosPublicacion } from "@/app/acciones";
import { accionPonerDespliegue, accionQuitarDespliegue } from "@/app/acciones-agentes";
import { useEditor } from "./estado";
import { Ventana } from "./ventana";

export function BotonPublicar() {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" className="boton boton-secundario" onClick={() => setAbierto(true)} title="Poner una versión en producción">
        <Rocket size={15} /> Publicar
      </button>
      {abierto && <VentanaPublicar alCerrar={() => setAbierto(false)} />}
    </>
  );
}

function fecha(iso: string) {
  try {
    return new Date(iso).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso;
  }
}

function VentanaPublicar({ alCerrar }: { alCerrar: () => void }) {
  const ed = useEditor();
  const [datos, setDatos] = useState<DatosPublicacion | null>(null);
  const [cargando, iniciar] = useTransition();
  const [nota, setNota] = useState("");
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [resultado, setResultado] = useState<{ ok: boolean; mensaje: string; problemas?: Problema[] } | null>(null);
  const [nuevo, setNuevo] = useState<{ id: string; nombre: string; url: string; token: string } | null>(null);
  const [verClave, setVerClave] = useState(false);
  const [enAgente, setEnAgente] = useState<{ agente: string; host: string } | null>(null);

  const recargar = () =>
    iniciar(async () => {
      const d = await accionDatosPublicacion(ed.appId);
      setDatos(d);
      setElegidos((e) => (e.length ? e : d.destinos.filter((x) => x.estado.ok).map((x) => x.id)));
    });
  useEffect(recargar, []); // eslint-disable-line react-hooks/exhaustive-deps

  const errores = ed.problemas.filter((p) => p.nivel === "error").length;
  const sinGuardar = ed.cambios > 0;
  const siguiente = datos ? Math.max(0, ...datos.versiones.map((v) => v.version), ...datos.destinos.flatMap((d) => [d.estado.actual ?? 0, ...(d.estado.guardadas ?? [])])) + 1 : null;
  const despliegues = datos?.agentes?.despliegues ?? [];

  const activarAgente = (agente: string, nombre: string, version: number) =>
    iniciar(async () => {
      const r = await accionActivarEnAgente(ed.appId, agente, version);
      setResultado({ ok: r.ok, mensaje: r.ok ? r.mensaje : `${nombre}: ${r.mensaje}` });
      setDatos(await accionDatosPublicacion(ed.appId));
    });
  const guardarEnAgente = () =>
    enAgente &&
    iniciar(async () => {
      const r = await accionPonerDespliegue(ed.appId, enAgente.agente, enAgente.host);
      if (!r.ok) return setResultado({ ok: false, mensaje: r.mensaje });
      setEnAgente(null);
      setResultado(null);
      setDatos(await accionDatosPublicacion(ed.appId));
    });

  const publicarYa = () =>
    iniciar(async () => {
      setResultado(null);
      const r = await accionPublicar(ed.appId, nota, elegidos);
      setResultado({ ok: r.ok, mensaje: r.mensaje, ...(r.problemas ? { problemas: r.problemas } : {}), ...(r.envios.some((e) => e.problemas) ? { problemas: r.envios.flatMap((e) => e.problemas ?? []) } : {}) });
      if (r.ok) setNota("");
      setDatos(await accionDatosPublicacion(ed.appId));
    });

  const activar = (destino: string, version: number) =>
    iniciar(async () => {
      const r = await accionActivarVersion(ed.appId, destino, version);
      setResultado({ ok: r.ok, mensaje: `${destino}: ${r.mensaje}`, ...(r.problemas ? { problemas: r.problemas } : {}) });
      setDatos(await accionDatosPublicacion(ed.appId));
    });

  const guardarNuevo = () =>
    nuevo &&
    iniciar(async () => {
      const r = await accionGuardarDestino(ed.appId, nuevo);
      if (!r.ok) {
        setResultado({ ok: false, mensaje: r.mensaje });
        return;
      }
      setNuevo(null);
      setResultado(null);
      const d = await accionDatosPublicacion(ed.appId);
      setDatos(d);
      setElegidos(d.destinos.filter((x) => x.estado.ok).map((x) => x.id));
    });

  const pie = (
    <>
      <span className="prop-ayuda">Producción solo cambia al publicar. Se publica lo guardado; las claves de Velneo se quedan en el servidor.</span>
      <button type="button" className="boton boton-secundario" onClick={alCerrar}>
        Cerrar
      </button>
      <button type="button" className="boton" disabled={cargando || sinGuardar || errores > 0 || !nota.trim() || (!elegidos.length && !despliegues.length)} onClick={publicarYa}>
        {cargando ? <Loader2 size={15} className="gira" /> : <Rocket size={15} />} Publicar{siguiente ? ` versión ${siguiente}` : ""}
      </button>
    </>
  );

  return (
    <Ventana titulo="Publicar" sub={`${ed.app.app.nombre} · versión congelada, firmada y validada`} alCerrar={alCerrar} pie={pie} ancho={860}>
      <div className="pub-cuerpo">
        {(sinGuardar || errores > 0) && (
          <div className="ia-aviso" role="alert">
            <AlertTriangle size={15} /> {sinGuardar ? "Hay cambios sin guardar: guarda (Ctrl+S) antes de publicar." : `La app tiene ${errores} ${errores === 1 ? "error" : "errores"}: corrígelos antes de publicar.`}
          </div>
        )}

        <section>
          <div className="arbol-subtitulo">Destinos (servidores de producción)</div>
          {!datos && <Loader2 size={16} className="gira" />}
          {datos?.destinos.length === 0 && !nuevo && <p className="prop-ayuda">Todavía no hay ninguno. Añade el servidor donde está instalado el runtime de producción.</p>}
          <ul className="pub-destinos">
            {datos?.destinos.map((d) => (
              <li key={d.id} data-destino={d.id}>
                <label className="casilla">
                  <input type="checkbox" checked={elegidos.includes(d.id)} disabled={!d.estado.ok} onChange={(e) => setElegidos(e.target.checked ? [...elegidos, d.id] : elegidos.filter((x) => x !== d.id))} />
                  <Server size={14} /> <strong>{d.nombre}</strong> <code>{d.url}</code>
                </label>
                <span className={d.estado.ok ? "pub-ok" : "pub-error"}>
                  {d.estado.ok ? (
                    <>
                      <CheckCircle2 size={13} /> {d.estado.actual ? `versión ${d.estado.actual} en marcha` : "sin ninguna versión"} · runtime {d.estado.runtime}
                    </>
                  ) : (
                    <>
                      <XCircle size={13} /> {d.estado.mensaje}
                    </>
                  )}
                </span>
                <button type="button" className="boton-icono" title="Quitar el destino" onClick={() => iniciar(async () => (await accionQuitarDestino(ed.appId, d.id), setDatos(await accionDatosPublicacion(ed.appId))))}>
                  <Trash2 size={13} />
                </button>
              </li>
            ))}
          </ul>
          {nuevo ? (
            <div className="pub-nuevo">
              <input className="entrada" placeholder="id (produccion)" aria-label="Identificador del destino" value={nuevo.id} onChange={(e) => setNuevo({ ...nuevo, id: e.target.value })} />
              <input className="entrada" placeholder="Nombre (Producción)" aria-label="Nombre del destino" value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} />
              <input className="entrada" placeholder="https://app.midominio.es" aria-label="Dirección del destino" value={nuevo.url} onChange={(e) => setNuevo({ ...nuevo, url: e.target.value })} />
              <input className="entrada" type="password" placeholder="Token de publicación del servidor" aria-label="Token del destino" value={nuevo.token} onChange={(e) => setNuevo({ ...nuevo, token: e.target.value })} autoComplete="off" />
              <button type="button" className="boton" onClick={guardarNuevo} disabled={cargando}>
                Guardar
              </button>
              <button type="button" className="boton boton-secundario" onClick={() => setNuevo(null)}>
                Cancelar
              </button>
              <p className="prop-ayuda">El token se guarda en el .env de la app (nunca en git ni en el navegador).</p>
            </div>
          ) : (
            <button type="button" className="enlace" onClick={() => setNuevo({ id: "produccion", nombre: "Producción", url: "", token: "" })}>
              <Plus size={13} /> Añadir destino
            </button>
          )}
          <button type="button" className="enlace pub-clave" onClick={() => setVerClave(!verClave)}>
            <KeyRound size={13} /> Clave pública para el servidor
          </button>
          {verClave && datos && (
            <div className="pub-clave-caja">
              <p className="prop-ayuda">El servidor solo acepta versiones firmadas con la clave de este espacio de trabajo. Pon esto en su configuración (huella {datos.clave.huella}):</p>
              <code className="pub-clave-texto">VFRAME_CLAVE_PUBLICA={datos.clave.publica}</code>
              <button type="button" className="enlace" onClick={() => void navigator.clipboard?.writeText(`VFRAME_CLAVE_PUBLICA=${datos.clave.publica}`)}>
                <Copy size={12} /> Copiar
              </button>
            </div>
          )}
        </section>

        {datos?.agentes && (
          <section aria-label="En agentes">
            <div className="arbol-subtitulo">En agentes (junto al vServer de cada cliente)</div>
            {despliegues.length === 0 && !enAgente && (
              <p className="prop-ayuda">{datos.agentes.disponibles.length ? "Esta app no está en ningún agente." : "Todavía no hay agentes en el espacio: añádelos en «Agentes» (menú de tu cuenta)."}</p>
            )}
            <ul className="pub-destinos">
              {despliegues.map((x) => (
                <li key={x.agente} data-despliegue-agente={x.nombre}>
                  <span className="casilla">
                    <Server size={14} /> <strong>{x.nombre}</strong> <code>{x.host}</code>
                  </span>
                  <span className={x.error || x.sinEnv ? "pub-error" : "pub-ok"}>
                    {x.version ? (x.actual === x.version ? `versión ${x.actual} en marcha` : `debe tener la ${x.version}${x.actual ? ` (tiene la ${x.actual})` : " (aún no la tiene)"}`) : "se publicará aquí"}
                    {x.sinEnv ? " · falta su .env de producción en el servidor" : ""}
                    {x.error ? ` · ${x.error}` : ""}
                  </span>
                  <button
                    type="button"
                    className="boton-icono"
                    title="Dejar de servir la app en este agente"
                    onClick={() => iniciar(async () => (await accionQuitarDespliegue(ed.appId, x.agente), setDatos(await accionDatosPublicacion(ed.appId))))}
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
            {enAgente ? (
              <div className="pub-nuevo">
                <select className="entrada" aria-label="Agente" value={enAgente.agente} onChange={(e) => setEnAgente({ ...enAgente, agente: e.target.value })}>
                  {datos.agentes.disponibles.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                    </option>
                  ))}
                </select>
                <input className="entrada" placeholder="pedidos.cliente.es" aria-label="Subdominio de la app" value={enAgente.host} onChange={(e) => setEnAgente({ ...enAgente, host: e.target.value })} />
                <button type="button" className="boton" onClick={guardarEnAgente} disabled={cargando}>
                  Guardar
                </button>
                <button type="button" className="boton boton-secundario" onClick={() => setEnAgente(null)}>
                  Cancelar
                </button>
                <p className="prop-ayuda">
                  El subdominio tiene que apuntar al servidor del agente. Sus claves de Velneo de producción van en su servidor, en <code>apps/{ed.appId}/.env</code>: nunca pasan por la nube.
                </p>
              </div>
            ) : (
              datos.agentes.disponibles.length > 0 && (
                <button type="button" className="enlace" onClick={() => setEnAgente({ agente: datos.agentes!.disponibles[0]!.id, host: "" })}>
                  <Plus size={13} /> Servir en un agente
                </button>
              )
            )}
          </section>
        )}

        <section>
          <div className="arbol-subtitulo">Nueva versión</div>
          <textarea className="entrada" rows={2} maxLength={500} placeholder="Qué cambia en esta versión (la verán quienes vuelvan atrás)" aria-label="Nota de la versión" value={nota} onChange={(e) => setNota(e.target.value)} />
          {resultado && (
            <div className={resultado.ok ? "pub-resultado-ok" : "ia-aviso"} role="status">
              {resultado.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />} {resultado.mensaje}
              {resultado.problemas?.length ? (
                <ul>
                  {resultado.problemas.slice(0, 12).map((p, i) => (
                    <li key={i}>
                      {p.donde}: {p.mensaje}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}
        </section>

        <section>
          <div className="arbol-subtitulo">Versiones publicadas</div>
          {datos?.versiones.length === 0 && <p className="prop-ayuda">Ninguna todavía.</p>}
          <table className="pub-versiones">
            <tbody>
              {datos?.versiones.map((v) => (
                <tr key={v.version} data-version={v.version}>
                  <td>
                    <strong>{v.version}</strong>
                  </td>
                  <td>{v.nota}</td>
                  <td className="prop-ayuda">
                    {fecha(v.publicada)} · {v.por}
                  </td>
                  <td>
                    {datos.destinos
                      .filter((d) => d.estado.ok)
                      .map((d) =>
                        d.estado.actual === v.version ? (
                          <span key={d.id} className="chip-mini chip-nueva">
                            en marcha en {d.nombre}
                          </span>
                        ) : (
                          <button key={d.id} type="button" className="enlace" disabled={cargando} onClick={() => activar(d.id, v.version)} title={`Poner la versión ${v.version} en ${d.nombre}`}>
                            <RotateCcw size={12} /> Poner en {d.nombre}
                          </button>
                        ),
                      )}
                    {despliegues.map((x) =>
                      x.version === v.version ? (
                        <span key={x.agente} className="chip-mini chip-nueva">
                          {x.actual === v.version ? "en marcha" : "pendiente"} en {x.nombre}
                        </span>
                      ) : (
                        <button key={x.agente} type="button" className="enlace" disabled={cargando} onClick={() => activarAgente(x.agente, x.nombre, v.version)} title={`Poner la versión ${v.version} en ${x.nombre}`}>
                          <RotateCcw size={12} /> Poner en {x.nombre}
                        </button>
                      ),
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </Ventana>
  );
}

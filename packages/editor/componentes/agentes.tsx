"use client";
/** Lista de agentes del espacio, con «Añadir un agente» (código de un solo uso y los pasos de instalación). */
import { Copy, Loader2, Plus, Server, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { accionAgentes, accionNuevoAgente, accionQuitarAgente } from "@/app/acciones-agentes";
import type { Agente } from "@/lib/agentes/almacen";

const hace = (iso: string | null) => {
  if (!iso) return "nunca";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  return s < 90 ? "ahora mismo" : s < 3600 ? `hace ${Math.round(s / 60)} min` : s < 86400 ? `hace ${Math.round(s / 3600)} h` : `hace ${Math.round(s / 86400)} días`;
};
/** Conectado si ha dado señales en los últimos 2 minutos (vuelve cada 30 s). */
/** El tipo del último error de los correos, en palabras (el agente no manda más: ni textos ni direcciones). */
const TEXTO_ERROR_CORREO: Record<string, string> = {
  plantilla: "la plantilla no existe en la versión en marcha",
  direcciones: "direcciones mal escritas",
  formula: "una fórmula de la plantilla",
  datos: "DATOS no es JSON",
  registro: "el registro no existe",
  informe: "el informe adjunto",
  servidor: "el servidor de correo",
  velneo: "Velneo no responde",
};

const conectado = (iso: string | null) => !!iso && Date.now() - new Date(iso).getTime() < 120_000;

function Comando({ texto }: { texto: string }) {
  return (
    <div className="agente-comando">
      <code>{texto}</code>
      <button type="button" className="boton-icono" aria-label="Copiar" onClick={() => void navigator.clipboard?.writeText(texto)}>
        <Copy size={13} />
      </button>
    </div>
  );
}

export function ListaAgentes() {
  const [d, setD] = useState<{ agentes: Agente[]; propietario: boolean; nube: string } | null>(null);
  const [mal, setMal] = useState("");
  const [nombre, setNombre] = useState("");
  const [codigo, setCodigo] = useState<{ codigo: string; minutos: number; nube: string; nombre: string } | null>(null);
  const cargar = useCallback(async () => {
    const r = await accionAgentes();
    if (r.ok) setD(r);
    else setMal(r.mensaje);
  }, []);
  useEffect(() => {
    void cargar();
    const i = setInterval(() => void cargar(), 15_000);
    return () => clearInterval(i);
  }, [cargar]);

  if (!d) return <p className="prop-ayuda">{mal || <Loader2 size={16} className="gira" />}</p>;
  return (
    <>
      {mal && (
        <p className="acceso-error" role="alert">
          {mal}
        </p>
      )}
      {d.propietario && (
        <section className="acceso-seccion" aria-label="Añadir un agente">
          <h2>
            <Plus size={16} /> Añadir un agente
          </h2>
          <form
            className="acceso-fila"
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await accionNuevoAgente(nombre);
              if (!r.ok) return setMal(r.mensaje);
              setMal("");
              setCodigo({ ...r, nombre });
              setNombre("");
            }}
          >
            <label className="crece">
              Nombre
              <input className="entrada" maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="p. ej. Granja Navarro · servidor" aria-label="Nombre del agente" />
            </label>
            <button type="submit" className="boton">
              Crear código
            </button>
          </form>
          {codigo && (
            <div className="agente-codigo" role="status">
              <p>
                Código para <strong>{codigo.nombre}</strong> (un solo uso, caduca en {codigo.minutos} minutos):
              </p>
              <p className="agente-codigo-texto" data-codigo-agente={codigo.codigo}>
                {codigo.codigo}
              </p>
              <p className="prop-ayuda">En el servidor del cliente, junto al vServer (guía completa en despliegue/agente/README.md):</p>
              <ol className="piezas-pasos">
                <li>
                  Descarga la configuración del agente en <code>/opt/velella-agente</code> y pon en su <code>.env</code> la nube y el correo de los certificados:
                  <Comando texto={`NUBE=${codigo.nube}`} />
                </li>
                <li>
                  Empareja el agente con este código:
                  <Comando texto={`docker compose run --rm agente emparejar ${codigo.codigo}`} />
                </li>
                <li>
                  Arráncalo: <Comando texto="docker compose up -d" />
                </li>
                <li>Después, al publicar una app, elige este agente y el subdominio donde la verán sus usuarios.</li>
              </ol>
            </div>
          )}
        </section>
      )}
      <section className="acceso-seccion" aria-label="Agentes">
        <h2>
          <Server size={16} /> Agentes ({d.agentes.length})
        </h2>
        {d.agentes.length === 0 ? (
          <p className="prop-ayuda">Todavía no hay ninguno.</p>
        ) : (
          <ul className="agentes-lista">
            {d.agentes.map((a) => (
              <li key={a.id} data-agente={a.nombre}>
                <div className="agente-cabeza">
                  <span className={`agente-punto ${conectado(a.visto) ? "si" : ""}`} aria-label={conectado(a.visto) ? "Conectado" : "Sin conexión"} />
                  <strong>{a.nombre}</strong>
                  <span className="prop-ayuda">
                    visto {hace(a.visto)}
                    {a.runtime ? ` · runtime ${a.runtime}` : ""}
                  </span>
                  {d.propietario && (
                    <button
                      type="button"
                      className="boton-icono"
                      aria-label={`Quitar ${a.nombre}`}
                      onClick={async () => {
                        if (!confirm(`¿Quitar el agente «${a.nombre}»? Deja de recibir versiones; lo que ya sirve sigue hasta que lo apaguen allí.`)) return;
                        const r = await accionQuitarAgente(a.id);
                        if (!r.ok) setMal(r.mensaje);
                        void cargar();
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
                {a.despliegues.length === 0 ? (
                  <p className="prop-ayuda">No sirve ninguna app: elígelo al publicar.</p>
                ) : (
                  <table className="agente-apps">
                    <tbody>
                      {a.despliegues.map((x) => {
                        const inf = a.informe.find((i) => i.app === x.app);
                        return (
                          <tr key={x.app} data-despliegue={x.app}>
                            <td>
                              <code>{x.app}</code>
                            </td>
                            <td>{x.host}</td>
                            <td>
                              {x.version ? (inf?.actual === x.version ? `versión ${x.version} en marcha` : `debe tener la ${x.version}${inf?.actual ? ` (tiene la ${inf.actual})` : ""}`) : "sin publicar"}
                              {inf?.sinEnv ? " · falta su .env de producción" : ""}
                              {inf?.error ? ` · ${inf.error}` : ""}
                              {inf?.correos && (
                                <span className="agente-correos" data-correos>
                                  {" · correos: "}
                                  {inf.correos.sinServidor ? "sin servidor de correo en su .env" : `${inf.correos.enviados} enviados${inf.correos.reintentos ? `, ${inf.correos.reintentos} reintentos` : ""}${inf.correos.errores ? `, ${inf.correos.errores} en error (el último: ${TEXTO_ERROR_CORREO[inf.correos.ultimoError ?? ""] ?? "otro"})` : ""}`}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

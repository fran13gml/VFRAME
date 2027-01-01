"use client";
/**
 * «Probar conexión» (AUDITORIA-PROPUESTAS §10): la conexión de la app paso a paso, con qué falla y qué hacer;
 * después, cada rol (su clave y los permisos que ha perdido) y el login. Las claves no llegan al navegador.
 */
import { useEditor } from "./estado";
import type { PasoDiagnostico } from "@velneo-builder/conector";
import { AlertTriangle, CheckCircle2, CircleDashed, Database, KeyRound, Loader2, PlugZap, RotateCw, XCircle, ListChecks } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { accionActualizarEsquema, accionDiagnosticarApp, accionGuardarConexion, accionLeerConexion } from "@/app/acciones";
import { useRouter } from "next/navigation";
import type { CambioConexion, ConexionVisible, DiagnosticoApp } from "@/lib/conexion";
import { Ventana } from "./ventana";
import { PiezasVelneo } from "./piezas-velneo";

type Estado = "ok" | "aviso" | "error" | "omitido";

function IconoEstado({ estado }: { estado: Estado }) {
  if (estado === "ok") return <CheckCircle2 size={16} className="diag-i-ok" aria-label="Correcto" />;
  if (estado === "aviso") return <AlertTriangle size={16} className="diag-i-aviso" aria-label="Aviso" />;
  if (estado === "error") return <XCircle size={16} className="diag-i-error" aria-label="Falla" />;
  return <CircleDashed size={16} className="diag-i-omitido" aria-label="Sin probar" />;
}

/** Lista de pasos (también en el asistente de nueva app). */
export function PasosConexion({ pasos }: { pasos: PasoDiagnostico[] }) {
  return (
    <ol className="diag-pasos">
      {pasos.map((p) => (
        <li key={p.id} className={`diag-paso diag-${p.estado}`} data-paso={p.id}>
          <IconoEstado estado={p.estado} />
          <div>
            <div className="diag-titulo">
              {p.titulo}
              {p.ms !== undefined && p.estado !== "omitido" && <span className="diag-ms">{p.ms} ms</span>}
            </div>
            <div className="diag-mensaje">{p.mensaje}</div>
            {p.detalle && (
              <details className="diag-detalle">
                <summary>Detalle técnico</summary>
                <code>{p.detalle}</code>
              </details>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function BotonProbarConexion({ appId }: { appId: string }) {
  const [abierta, setAbierta] = useState(false);
  const ed = useEditor();
  return (
    <>
      <div className="botones-conexion">
        <button type="button" className="boton-secundario boton-probar-conexion" onClick={() => setAbierta(true)} title="Comprueba la conexión de desarrollo de esta app paso a paso">
          <PlugZap size={14} /> Probar conexión
        </button>
        <button type="button" className="boton-secundario" onClick={() => ed.setCentro("velneo")} title="Todo lo que tu solución Velneo necesita para esta app, con los pasos y los scripts">
          <ListChecks size={14} /> Preparar Velneo
        </button>
      </div>
      {abierta && (
        <ProbarConexion
          appId={appId}
          alCerrar={() => setAbierta(false)}
          alPreparar={() => {
            setAbierta(false);
            ed.setCentro("velneo");
          }}
        />
      )}
    </>
  );
}

function ProbarConexion({ appId, alCerrar, alPreparar }: { appId: string; alCerrar: () => void; alPreparar?: () => void }) {
  const [r, setR] = useState<DiagnosticoApp | null>(null);
  const [cambiar, setCambiar] = useState(false);
  const [probando, iniciar] = useTransition();
  const [actualizando, iniciarEsquema] = useTransition();
  const [cambios, setCambios] = useState<{ ok: boolean; texto: string } | null>(null);
  const router = useRouter();
  const actualizar = () =>
    iniciarEsquema(async () => {
      const x = await accionActualizarEsquema(appId);
      setCambios(x.ok ? { ok: true, texto: `Esquema actualizado en ${x.segundos.toLocaleString("es-ES")} s: ${x.cambios.join(" · ")}` } : { ok: false, texto: x.mensaje });
      if (x.ok) {
        router.refresh();
        setR(await accionDiagnosticarApp(appId));
      }
    });
  const probar = () =>
    iniciar(async () => {
      setR(null);
      setR(await accionDiagnosticarApp(appId));
    });
  useEffect(probar, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pie = (
    <>
      {r && !probando && <span className={`prop-ayuda diag-resumen ${r.ok ? "diag-i-ok" : "diag-i-error"}`}>{r.ok ? "Todo correcto" : "Hay algo que revisar"}</span>}
      <button type="button" className="boton-secundario" disabled={actualizando || probando} onClick={actualizar} title="Vuelve a leer de Velneo tablas, procesos, búsquedas y permisos de cada rol (tras cambiar algo en vDevelop o vAdmin)">
        {actualizando ? <Loader2 size={14} className="gira" /> : <Database size={14} />} Actualizar esquema
      </button>
      <button type="button" className="boton-secundario" disabled={probando} onClick={probar}>
        <RotateCw size={14} /> Probar otra vez
      </button>
      {!cambiar && (
        <button type="button" className="boton-secundario" onClick={() => setCambiar(true)} title="Dirección del vServer, claves de cada rol y certificado">
          <KeyRound size={14} /> Cambiar la conexión
        </button>
      )}
      {alPreparar && (
        <button type="button" className="boton-secundario" onClick={alPreparar} title="Los pasos para preparar tu Velneo, con los scripts">
          <ListChecks size={14} /> Preparar Velneo
        </button>
      )}
      <button type="button" className="boton" onClick={alCerrar}>
        Cerrar
      </button>
    </>
  );
  return (
    <Ventana titulo="Probar conexión" sub="Conexión de desarrollo de esta app (su .env)" alCerrar={alCerrar} pie={pie} ancho={620}>
      {cambios && (
        <div className={`diag-nota ${cambios.ok ? "" : "diag-i-error"}`} role="status">
          {cambios.texto}
        </div>
      )}
      {cambiar && (
        <CambiarConexion
          appId={appId}
          alTerminar={(guardada) => {
            setCambiar(false);
            if (guardada) probar();
          }}
        />
      )}
      {probando && (
        <div className="diag-probando">
          <Loader2 size={16} className="gira" /> Probando… (leer los permisos de una instancia grande puede tardar unos segundos)
        </div>
      )}
      {r?.sinEmpezar && (
        <div className="diag-paso diag-error">
          <XCircle size={16} className="diag-i-error" />
          <div className="diag-mensaje">{r.sinEmpezar}</div>
        </div>
      )}
      {r?.conexion && <PasosConexion pasos={r.conexion.pasos} />}
      {r?.certificadoSinComprobar && (
        <div className="diag-nota">
          <AlertTriangle size={14} className="diag-i-aviso" /> La conexión no comprueba el certificado del vServer (VELNEO_CERTIFICADO=sin-comprobar): vale para pruebas, nunca para producción. Mejor: indica su certificado con VELNEO_CA.
        </div>
      )}
      {r && r.roles.length > 0 && (
        <>
          <div className="arbol-subtitulo">Roles de la app</div>
          <ul className="diag-pasos">
            {r.roles.map((x) => (
              <li key={x.id} className={`diag-paso diag-${x.estado}`} data-rol={x.id}>
                <IconoEstado estado={x.estado} />
                <div>
                  <div className="diag-titulo">
                    {x.nombre} <code>{x.id}</code>
                  </div>
                  <div className="diag-mensaje">{x.mensaje}</div>
                  {x.perdidos.length > 0 && (
                    <ul className="diag-perdidos">
                      {x.perdidos.slice(0, 12).map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                      {x.perdidos.length > 12 && <li>… y {x.perdidos.length - 12} más</li>}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <PiezasVelneo />
      {r?.login && (
        <>
          <div className="arbol-subtitulo">Login</div>
          <div className={`diag-paso diag-${r.login.estado}`} data-paso="login">
            <IconoEstado estado={r.login.estado} />
            <div className="diag-mensaje">{r.login.mensaje}</div>
          </div>
        </>
      )}
    </Ventana>
  );
}

/**
 * Cambiar la conexión de desarrollo (N1.4): en la nube no hay .env que editar. Las claves van del navegador al
 * servidor y se guardan cifradas; nunca vuelven: aquí solo se ve si están puestas.
 */
function CambiarConexion({ appId, alTerminar }: { appId: string; alTerminar: (guardada: boolean) => void }) {
  const [actual, setActual] = useState<ConexionVisible | null>(null);
  const [url, setUrl] = useState("");
  const [claves, setClaves] = useState<Record<string, string>>({});
  const [cert, setCert] = useState<CambioConexion["certificado"]>("normal");
  const [ca, setCa] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  useEffect(() => {
    void accionLeerConexion(appId).then((c) => {
      setActual(c);
      setUrl(c.url);
      setCert(c.certificado);
    });
  }, [appId]);
  if (!actual)
    return (
      <div className="diag-probando">
        <Loader2 size={16} className="gira" /> Leyendo la conexión…
      </div>
    );
  const guardar = () =>
    iniciar(async () => {
      setError(null);
      const r = await accionGuardarConexion(appId, { url, claves, certificado: cert, ...(ca.trim() ? { ca } : {}) });
      if (!r.ok) return setError(r.mensaje);
      alTerminar(true);
    });
  return (
    <section className="conexion-cambiar" aria-label="Cambiar la conexión">
      <div className="arbol-subtitulo">Conexión de desarrollo</div>
      <label className="campo-form">
        <span>Dirección de la API de instancia</span>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://host.docker.internal:4443/fwk_api" spellCheck={false} />
        <small>En la nube, con el vServer en la misma máquina: https://host.docker.internal:4443/… (el puerto interno).</small>
      </label>
      {actual.claves.map((k) => (
        <label key={k.env} className="campo-form">
          <span>
            {k.env} <small>· {k.para}</small>
          </span>
          <input type="password" autoComplete="new-password" value={claves[k.env] ?? ""} onChange={(e) => setClaves({ ...claves, [k.env]: e.target.value })} placeholder={k.puesta ? "Puesta · déjala vacía para no cambiarla" : "Falta"} />
        </label>
      ))}
      <fieldset className="conexion-cert">
        <legend>Certificado del vServer</legend>
        <label>
          <input type="radio" name="cert" checked={cert === "normal"} onChange={() => setCert("normal")} /> Comprobarlo como siempre (un certificado válido)
        </label>
        <label>
          <input type="radio" name="cert" checked={cert === "autoridad"} onChange={() => setCert("autoridad")} /> Confiar en el certificado propio del vServer (recomendado con el de Velneo)
        </label>
        {cert === "autoridad" && (
          <label className="campo-form">
            <span>Certificado (PEM)</span>
            <textarea rows={4} value={ca} onChange={(e) => setCa(e.target.value)} placeholder={actual.certificado === "autoridad" ? "Ya hay uno puesto · pega otro solo para cambiarlo" : "-----BEGIN CERTIFICATE-----"} spellCheck={false} />
          </label>
        )}
        <label>
          <input type="radio" name="cert" checked={cert === "sin-comprobar"} onChange={() => setCert("sin-comprobar")} /> No comprobarlo (solo pruebas)
        </label>
      </fieldset>
      {error && (
        <div className="diag-nota diag-i-error" role="alert">
          {error}
        </div>
      )}
      <div className="conexion-acciones">
        <button type="button" className="boton-secundario" onClick={() => alTerminar(false)}>
          Cancelar
        </button>
        <button type="button" className="boton" disabled={guardando} onClick={guardar}>
          {guardando ? <Loader2 size={14} className="gira" /> : null} Guardar la conexión
        </button>
      </div>
    </section>
  );
}

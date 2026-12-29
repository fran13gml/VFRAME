"use client";
/**
 * «Probar conexión» (AUDITORIA-PROPUESTAS §10): la conexión de la app paso a paso, con qué falla y qué hacer;
 * después, cada rol (su clave y los permisos que ha perdido) y el login. Las claves no llegan al navegador.
 */
import type { PasoDiagnostico } from "@velneo-builder/conector";
import { AlertTriangle, CheckCircle2, CircleDashed, Database, Loader2, PlugZap, RotateCw, XCircle } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { accionActualizarEsquema, accionDiagnosticarApp } from "@/app/acciones";
import { useRouter } from "next/navigation";
import type { DiagnosticoApp } from "@/lib/conexion";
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
  return (
    <>
      <button type="button" className="boton-secundario boton-probar-conexion" onClick={() => setAbierta(true)} title="Comprueba la conexión de desarrollo de esta app paso a paso">
        <PlugZap size={14} /> Probar conexión
      </button>
      {abierta && <ProbarConexion appId={appId} alCerrar={() => setAbierta(false)} />}
    </>
  );
}

function ProbarConexion({ appId, alCerrar }: { appId: string; alCerrar: () => void }) {
  const [r, setR] = useState<DiagnosticoApp | null>(null);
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
          <AlertTriangle size={14} className="diag-i-aviso" /> El .env no comprueba el certificado del vServer (NODE_TLS_REJECT_UNAUTHORIZED=0): vale para pruebas, nunca para producción.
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

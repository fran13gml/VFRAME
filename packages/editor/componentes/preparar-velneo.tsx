"use client";
/**
 * «Preparar Velneo» (NUBE-MINIMA.md §12): lo que la solución Velneo necesita para esta app, en pasos ordenados y
 * comprobados ahora mismo. Cada paso que falta dice cómo hacerlo, con los campos bien definidos y el fichero JS para
 * pegar en vDevelop (con la configuración de la app ya escrita).
 */
import { AlertTriangle, CheckCircle2, CircleDashed, Database, Download, Loader2, RotateCw, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { accionActualizarEsquema, accionPrepararVelneo } from "@/app/acciones";
import { descargarTexto } from "@/lib/descargar";
import type { EstadoPaso, PasoPreparar, Preparacion } from "@/lib/preparar-velneo";
import { useEditor } from "./estado";

function Icono({ estado }: { estado: EstadoPaso }) {
  if (estado === "ok") return <CheckCircle2 size={18} className="diag-i-ok" aria-label="Hecho" />;
  if (estado === "error") return <XCircle size={18} className="diag-i-error" aria-label="Hay que arreglarlo" />;
  if (estado === "aviso") return <AlertTriangle size={18} className="diag-i-aviso" aria-label="Revisar" />;
  return <CircleDashed size={18} className="diag-i-aviso" aria-label="Por hacer" />;
}

function Paso({ p, n }: { p: PasoPreparar; n: number }) {
  const abierto = p.estado !== "ok";
  return (
    <li className={`pv-paso diag-${p.estado === "pendiente" ? "aviso" : p.estado}`} data-paso-velneo={p.id} data-estado={p.estado}>
      <span className="pv-num">{n}</span>
      <Icono estado={p.estado} />
      <div className="pv-cuerpo">
        <div className="diag-titulo">{p.titulo}</div>
        <div className="diag-mensaje">{p.mensaje}</div>
        {(p.pasos?.length || p.campos?.length || p.ficheros?.length) && (
          <details open={abierto} className="pv-detalle">
            <summary>Cómo se hace</summary>
            {p.pasos && (
              <ol className="piezas-pasos">
                {p.pasos.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ol>
            )}
            {p.campos && (
              <table className="pv-campos" aria-label={`Campos de ${p.titulo}`}>
                <thead>
                  <tr>
                    <th>Campo</th>
                    <th>Nombre</th>
                    <th>Tipo</th>
                    <th>Notas</th>
                  </tr>
                </thead>
                <tbody>
                  {p.campos.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <code>{c.id}</code>
                      </td>
                      <td>{c.nombre}</td>
                      <td>{c.tipo}</td>
                      <td>{c.notas ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {p.ficheros && (
              <div className="pv-ficheros">
                {p.ficheros.map((f) => (
                  <button key={f.nombre} type="button" className="boton-secundario" onClick={() => descargarTexto(f.nombre, f.contenido)}>
                    <Download size={13} /> Descargar {f.nombre}
                  </button>
                ))}
              </div>
            )}
          </details>
        )}
      </div>
    </li>
  );
}

export function PrepararVelneo() {
  const ed = useEditor();
  const router = useRouter();
  const [r, setR] = useState<Preparacion | null>(null);
  const [mal, setMal] = useState("");
  const [nota, setNota] = useState("");
  const [comprobando, comprobar] = useTransition();
  const [actualizando, actualizar] = useTransition();
  const cargar = useCallback(
    () =>
      comprobar(async () => {
        const x = await accionPrepararVelneo(ed.appId);
        if ("error" in x) setMal(x.error);
        else {
          setR(x);
          setMal("");
        }
      }),
    [ed.appId],
  );
  useEffect(cargar, [cargar]);

  const grupos = r ? [...new Set(r.pasos.map((p) => p.grupo))] : [];
  let n = 0;
  return (
    <div className="vista-propuestas pv">
      <header className="vista-cabecera pv-cabecera">
        <div>
          <p className="prop-ayuda">
            Lo que tu solución Velneo necesita para esta app, comprobado ahora mismo contra tu instancia: cada paso que falta trae cómo hacerlo y el
            fichero JS para pegar en vDevelop. Tras cambiar algo en vDevelop o vAdmin, «Actualizar esquema».
          </p>
          {r && (
            <p className="pv-resumen" role="status">
              <strong>
                {r.listos} de {r.total}
              </strong>{" "}
              {r.listos === r.total ? "listos: tu Velneo está preparado para esta app." : "listos."}
              {r.esquemaDe ? ` Esquema leído el ${new Date(r.esquemaDe).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}.` : " Aún no se ha leído el esquema."}
            </p>
          )}
        </div>
        <div className="pc-acciones">
          <button
            type="button"
            className="boton-secundario"
            disabled={actualizando || comprobando}
            onClick={() =>
              actualizar(async () => {
                // Con permiso de solo lectura, el servidor no deja actualizar: se dice en vez de romper.
                const x = await accionActualizarEsquema(ed.appId).catch((e: unknown) => ({ ok: false as const, mensaje: e instanceof Error ? e.message : String(e) }));
                setNota(x.ok ? (x.sinCambios ? "El esquema ya estaba al día." : `Esquema actualizado: ${x.cambios.join(" · ")}`) : x.mensaje);
                if (x.ok) {
                  router.refresh();
                  cargar();
                }
              })
            }
          >
            {actualizando ? <Loader2 size={14} className="gira" /> : <Database size={14} />} Actualizar esquema
          </button>
          <button type="button" className="boton-secundario" disabled={comprobando} onClick={cargar}>
            {comprobando ? <Loader2 size={14} className="gira" /> : <RotateCw size={14} />} Comprobar otra vez
          </button>
        </div>
      </header>
      {nota && (
        <p className="diag-nota" role="status">
          {nota}
        </p>
      )}
      {mal && (
        <p className="diag-paso diag-error" role="alert">
          {mal}
        </p>
      )}
      {!r && !mal && (
        <p className="diag-probando">
          <Loader2 size={16} className="gira" /> Comprobando tu Velneo… (leer los permisos de una instancia grande puede tardar unos segundos)
        </p>
      )}
      {r &&
        grupos.map((g) => (
          <section key={g} className="pv-grupo" aria-label={g}>
            <h3>{g}</h3>
            <ol className="pv-pasos">
              {r.pasos
                .filter((p) => p.grupo === g)
                .map((p) => (
                  <Paso key={p.id} p={p} n={++n} />
                ))}
            </ol>
          </section>
        ))}
    </div>
  );
}

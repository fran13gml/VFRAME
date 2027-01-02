/**
 * Un informe de la app (INFORMES-DISENO.md §8): /vf-informe/<id>?<parámetros>. Sesión obligatoria; el rol tiene que
 * poder imprimirlo; los parámetros se validan por su tipo y, si falta alguno obligatorio, se preguntan. Los datos se
 * leen aquí (clave del rol y reglas de datos) y se montan los documentos lógicos; el navegador los pagina y pinta.
 * Un parámetro con varios valores es un lote (un documento por valor).
 * El impresor entra con un pase de un solo uso (?_vf_impresion=…) en lugar de la cookie: ve la página sin barra y
 * avisa con window.vfInformeListo cuando el paginador ha terminado.
 */
import { notFound, redirect } from "next/navigation";
import { informesDeApp, rolPermitido } from "@velneo-builder/modelo";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { sesionActual } from "@/lib/sesion";
import { documentosDeInforme } from "@/lib/informes";
import { informeDelUsuario, panelPersonalizar } from "@/lib/informes-personalizar";
import { consultaDe, usarPase } from "@/lib/impresion";
import { impresorConfigurado } from "@/lib/impresor";
import { usarPlazoDeInforme } from "@/lib/velneo";
import { VisorInforme } from "@/componentes/VisorInforme";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const TIPO_CONTROL = { texto: "text", numero: "number", fecha: "date", booleano: "checkbox" } as const;

export default async function PaginaInforme({ params, searchParams }: Props) {
  usarPlazoDeInforme();
  const carga = await appDeLaPeticion();
  if (!carga.ok) notFound();
  const app = carga.app;
  const { id } = await params;
  const sp = await searchParams;
  const camino = `/vf-informe/${encodeURIComponent(id)}`;
  const pase = typeof sp._vf_impresion === "string" ? sp._vf_impresion : null;
  const consulta = consultaDe(sp);
  const sesion = pase ? usarPase(pase, app.dir, id, consulta) : await sesionActual(app);
  if (!sesion) {
    if (pase) return <div className="aviso aviso-error">El pase de impresión no vale (caducado, gastado o para otro informe).</div>;
    redirect(`/entrar?volver=${encodeURIComponent(`${camino}${consulta ? `?${consulta}` : ""}`)}`);
  }
  const informe = informesDeApp(app.app)[id];
  if (!informe) notFound();
  if (!rolPermitido(informe.roles, sesion.usuario.rol)) return <div className="aviso aviso-error">No tienes permiso para ver este informe.</div>;

  const volver = typeof sp._volver === "string" && sp._volver.startsWith("/") && !sp._volver.startsWith("//") ? sp._volver : null;
  // La versión del usuario (o la compartida para su rol): también la usa el impresor, que entra con su sesión.
  const du = informeDelUsuario(app, id, informe, sesion);
  const r = await documentosDeInforme(app, du.informe, sesion, sp);

  if (!r.ok) {
    const prm = r.parametros;
    return (
      <main className="vf-informe-parametros" style={{ maxWidth: "32rem", margin: "2rem auto", padding: "0 1rem" }}>
        <h1>{informe.nombre}</h1>
        {r.error && <div className="aviso aviso-error">{r.error}</div>}
        <form method="get" action={camino} className="formulario">
          {Object.entries(informe.parametros).map(([k, p]) => {
            const v = prm.valores[k];
            return (
              <label key={k} className="campo" style={{ display: "block", marginBottom: ".75rem" }}>
                <span>
                  {p.etiqueta ?? k}
                  {p.obligatorio ? " *" : ""}
                </span>
                {p.tipo === "booleano" ? (
                  <input type="checkbox" name={k} value="1" defaultChecked={v === true} />
                ) : (
                  <input className="entrada" type={TIPO_CONTROL[p.tipo]} name={k} defaultValue={v === null || v === undefined ? "" : String(v)} required={p.obligatorio} />
                )}
                {prm.errores[k] && <small className="aviso aviso-error">{prm.errores[k]}</small>}
              </label>
            );
          })}
          {volver && <input type="hidden" name="_volver" value={volver} />}
          <button type="submit" className="boton boton-primario">
            Ver informe
          </button>
        </form>
      </main>
    );
  }
  const descarga = `/api/vf-informe/${encodeURIComponent(id)}?${consulta ? `${consulta}&` : ""}descargar=1&formato=`;
  return (
    <VisorInforme
      titulo={informe.nombre}
      documentos={r.documentos}
      imprimir={sp._imprimir === "1"}
      volver={volver}
      impresion={!!pase}
      descargas={{ pdf: impresorConfigurado() ? `${descarga}pdf` : null, excel: `${descarga}xlsx`, csv: `${descarga}csv` }}
      personalizar={pase ? null : panelPersonalizar(app, id, informe, du, sesion.usuario.rol)}
    />
  );
}

/**
 * Un informe de la app (INFORMES-DISENO.md §8): /vf-informe/<id>?<parámetros>. Sesión obligatoria; el rol tiene que
 * poder imprimirlo; los parámetros se validan por su tipo y, si falta alguno obligatorio, se preguntan. Los datos se
 * leen aquí (clave del rol y reglas de datos) y se monta el documento lógico; el navegador lo pagina y lo pinta.
 */
import { notFound, redirect } from "next/navigation";
import { construirDocumento, informesDeApp, rolPermitido, type ContextoValores } from "@velneo-builder/modelo";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { sesionActual } from "@/lib/sesion";
import { temaDe } from "@/lib/tema";
import { datosDeInforme, parametrosDe } from "@/lib/informes";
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
  const sesion = await sesionActual(app);
  if (!sesion) redirect(`/entrar?volver=${encodeURIComponent(camino)}`);
  const informe = informesDeApp(app.app)[id];
  if (!informe) notFound();
  const rol = sesion.usuario.rol;
  if (!rolPermitido(informe.roles, rol)) return <div className="aviso aviso-error">No tienes permiso para ver este informe.</div>;

  const query = Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string" && !e[0].startsWith("_")));
  const usuario = { rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre };
  const base: ContextoValores & { usuario: { rol: string } } = { usuario, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria };
  const prm = parametrosDe(informe, query, base);
  const volver = typeof sp._volver === "string" && sp._volver.startsWith("/") && !sp._volver.startsWith("//") ? sp._volver : null;

  if (prm.faltan.length || Object.keys(prm.errores).length) {
    return (
      <main className="vf-informe-parametros" style={{ maxWidth: "32rem", margin: "2rem auto", padding: "0 1rem" }}>
        <h1>{informe.nombre}</h1>
        <form method="get" action={camino} className="formulario">
          {Object.entries(informe.parametros).map(([k, p]) => {
            const v = prm.valores[k];
            return (
              <label key={k} className="campo" style={{ display: "block", marginBottom: ".75rem" }}>
                <span>{p.etiqueta ?? k}{p.obligatorio ? " *" : ""}</span>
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

  const ctx = { ...base, param: prm.valores };
  const datos = await datosDeInforme(app, informe, ctx);
  const logo = temaDe(app).logo;
  const documento = construirDocumento(informe, datos, {
    parametros: prm.valores,
    sesion: sesion.variables,
    usuario,
    zonaHoraria: app.app.zonaHoraria,
    logo: logo ? `/api/recurso/${logo}` : null,
  });
  return <VisorInforme titulo={informe.nombre} documento={documento} imprimir={sp._imprimir === "1"} volver={volver} />;
}

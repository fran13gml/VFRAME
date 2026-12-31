/** Editor de una app: carga su definición, la marca como activa (la vista previa la sigue) y monta el editor. */
import { abrirVista, urlVista, vistaEnNube } from "@/lib/vistas";
import { appConPropuesta, type AppCargada } from "@velneo-builder/modelo";
import { accionLeerPropuesta } from "@/app/acciones-propuestas";
import Link from "next/link";
import { Editor } from "@/componentes/editor";
import { almacenes } from "@/lib/almacenes";
import { exigirPagina, infoSesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ propuesta?: string }> };

/** En la nube, sin sesión no se abre (lib/sesion.ts). */
export default async function PaginaEditor(props: Props) {
  return exigirPagina("lectura", async (ctx) => cuerpo(props, await infoSesion(ctx)));
}

async function cuerpo({ params, searchParams }: Props, sesion: Awaited<ReturnType<typeof infoSesion>>) {
  const { id } = await params;
  const { propuesta: pid } = await searchParams;
  let d;
  try {
    d = await almacenes().app(id).definicion.cargar();
    await almacenes().apps.marcarActiva(id);
  } catch (e) {
    return (
      <main className="error-carga">
        <h1>No se puede abrir la app</h1>
        <p>{e instanceof Error ? e.message : String(e)}</p>
        <p>
          <Link href="/">Volver a la lista de apps</Link>
        </p>
      </main>
    );
  }
  let definicion = { app: d.app, paginas: d.paginas };
  // Modo propuesta (EQUIPO-Y-NEGOCIO.md §10.2): la app principal con los documentos de la propuesta encima.
  let propuesta: { id: string; titulo: string; autor: string } | null = null;
  const avisos = [...d.avisos];
  if (pid) {
    const r = await accionLeerPropuesta(id, pid);
    if (!r.ok) avisos.push(`No se abre la propuesta: ${r.mensaje}. Estás en la app principal.`);
    else if (r.propuesta.estado !== "abierta") avisos.push(`La propuesta «${r.propuesta.titulo}» está ${r.propuesta.estado}: estás en la app principal.`);
    else {
      definicion = appConPropuesta(definicion, r.propuesta);
      propuesta = { id: r.propuesta.id, titulo: r.propuesta.titulo, autor: r.propuesta.autor };
    }
  }
  const { proteger } = await almacenes().app(id).equipo.leer();
  const app = definicion as unknown as AppCargada;
  // En la nube, cada sesión tiene su vista previa (lib/vistas.ts); si no, la de la carpeta activa.
  const enLaNube = vistaEnNube();
  const runtimeUrl = enLaNube ? urlVista() : (process.env.VFRAME_RUNTIME_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const entradaVista = enLaNube ? abrirVista(id).entrada : null;
  // Las revisiones solo cuentan al guardar la app principal (en una propuesta se guarda en ella).
  const revisiones = propuesta ? undefined : d.revisiones;
  return <Editor key={propuesta?.id ?? "principal"} appId={id} app={app} esquema={d.esquema} runtimeUrl={runtimeUrl} origen={d.origen} avisos={avisos} propuesta={propuesta} proteger={proteger} sesion={sesion} entradaVista={entradaVista} {...(revisiones ? { revisiones } : {})} />;
}

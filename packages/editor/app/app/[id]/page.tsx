/** Editor de una app: carga su definición, la marca como activa (la vista previa la sigue) y monta el editor. */
import type { AppCargada } from "@velneo-builder/modelo";
import Link from "next/link";
import { Editor } from "@/componentes/editor";
import { almacen } from "@/lib/almacen";
import { marcarActiva } from "@/lib/apps";

export const dynamic = "force-dynamic";

export default async function PaginaEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let d;
  try {
    d = await almacen(id).cargar();
    marcarActiva(id);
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
  const app = { app: d.app, paginas: d.paginas } as unknown as AppCargada;
  const runtimeUrl = (process.env.VFRAME_RUNTIME_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return <Editor appId={id} app={app} esquema={d.esquema} runtimeUrl={runtimeUrl} origen={d.origen} avisos={d.avisos} />;
}

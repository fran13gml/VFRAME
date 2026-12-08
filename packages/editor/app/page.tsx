/** Entrada del editor: carga la definición del almacén y monta el editor (todo lo demás pasa en el navegador). */
import type { AppCargada } from "@velneo-builder/modelo";
import { Editor } from "@/componentes/editor";
import { almacen } from "@/lib/almacen";

export const dynamic = "force-dynamic";

export default async function Pagina() {
  let d;
  try {
    d = await almacen().cargar();
  } catch (e) {
    return (
      <main className="error-carga">
        <h1>No se puede abrir la app</h1>
        <p>{e instanceof Error ? e.message : String(e)}</p>
        <p>Arranca el editor con <code>npm run editor</code> desde la raíz del repo, con <code>VFRAME_APP</code> apuntando a la carpeta de la app.</p>
      </main>
    );
  }
  const app = { app: d.app, paginas: d.paginas } as unknown as AppCargada;
  const runtimeUrl = (process.env.VFRAME_RUNTIME_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return <Editor app={app} esquema={d.esquema} runtimeUrl={runtimeUrl} origen={d.origen} avisos={d.avisos} />;
}

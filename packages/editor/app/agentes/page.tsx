/** Agentes del espacio (N2, NUBE-MINIMA.md §13): añadir, ver su estado y quitarlos. Solo en la nube. */
import { redirect } from "next/navigation";
import { MenuCuenta } from "@/componentes/acceso";
import { ListaAgentes } from "@/componentes/agentes";
import { enNube, exigirPagina, infoSesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agentes · Velella" };

export default async function PaginaAgentes() {
  if (!enNube()) redirect("/");
  return exigirPagina("lectura", async (ctx) => {
    const sesion = await infoSesion(ctx);
    return (
      <div className="acceso acceso-ancho">
        <main className="acceso-tarjeta">
          <header className="registro-cabecera">
            <a href="/" className="boton-enlace">
              ← Tus apps
            </a>
            <MenuCuenta sesion={sesion} />
          </header>
          <h1>Agentes de «{ctx.espacio!.nombre}»</h1>
          <p className="prop-ayuda">
            Un agente es Velella instalado junto al vServer de un cliente: sirve allí sus apps publicadas, con las claves de Velneo que solo tiene ese servidor. Se
            conecta él a la nube (el cliente no abre puertos) y, si la nube cae, las apps siguen funcionando.
          </p>
          <ListaAgentes />
        </main>
      </div>
    );
  });
}

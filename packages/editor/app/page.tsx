/** Pantalla de inicio del editor: las apps de la carpeta de trabajo, «Nueva app» y «Añadir una app existente». */
import { Inicio } from "@/componentes/inicio";
import { almacenes } from "@/lib/almacenes";
import { exigirPagina } from "@/lib/sesion";

export const dynamic = "force-dynamic";

export default async function PaginaInicio() {
  return exigirPagina("lectura", async () => {
    const a = almacenes();
    return <Inicio apps={await a.apps.listar()} carpeta={a.origen} />;
  });
}

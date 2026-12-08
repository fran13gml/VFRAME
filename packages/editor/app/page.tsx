/** Pantalla de inicio del editor: las apps de la carpeta de trabajo, «Nueva app» y «Añadir una app existente». */
import { Inicio } from "@/componentes/inicio";
import { carpetaApps, listarApps } from "@/lib/apps";

export const dynamic = "force-dynamic";

export default function PaginaInicio() {
  return <Inicio apps={listarApps()} carpeta={carpetaApps()} />;
}

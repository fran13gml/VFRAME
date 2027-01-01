/** Soporte (E4, NUBE-MINIMA.md §10): el tablero de incidencias del espacio. Solo en la nube. */
import { redirect } from "next/navigation";
import { MenuCuenta } from "@/componentes/acceso";
import { TableroSoporte } from "@/componentes/soporte";
import { enNube, exigirPagina, infoSesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";
export const metadata = { title: "Soporte · Velella" };

export default async function PaginaSoporte({ searchParams }: { searchParams: Promise<{ incidencia?: string }> }) {
  const n = Number((await searchParams).incidencia);
  if (!enNube()) redirect("/");
  return exigirPagina("lectura", async (ctx) => {
    const sesion = await infoSesion(ctx);
    return (
      <div className="soporte">
        <header className="soporte-cabecera">
          <a href="/" className="boton-enlace">
            ← Tus apps
          </a>
          <h1>Soporte de «{ctx.espacio!.nombre}»</h1>
          <MenuCuenta sesion={sesion} />
        </header>
        <TableroSoporte puedeEditar={ctx.permiso !== "lectura"} {...(Number.isInteger(n) && n > 0 ? { abrir: n } : {})} />
      </div>
    );
  });
}

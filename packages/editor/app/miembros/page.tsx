/** Miembros del espacio (NUBE-MINIMA.md §8.5): solo el propietario. */
import { redirect } from "next/navigation";
import { Miembros } from "@/componentes/acceso";
import { correoActivo } from "@/lib/correo/correo";
import { enNube, exigirPagina } from "@/lib/sesion";

export const dynamic = "force-dynamic";
export const metadata = { title: "Miembros · Velella" };

export default async function PaginaMiembros() {
  if (!enNube()) redirect("/");
  return exigirPagina("propietario", async (ctx) => <Miembros espacio={ctx.espacio!.nombre} conCorreo={correoActivo()} />);
}

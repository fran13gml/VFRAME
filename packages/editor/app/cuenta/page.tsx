/** «Mi cuenta» (NUBE-MINIMA.md §8.5): contraseña, segundo factor y sesiones. */
import { redirect } from "next/navigation";
import { MiCuenta } from "@/componentes/acceso";
import { enNube, exigirPagina } from "@/lib/sesion";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi cuenta · Velella" };

export default async function PaginaCuenta() {
  if (!enNube()) redirect("/");
  return exigirPagina("cuenta", async (ctx) => <MiCuenta nombre={ctx.cuenta!.nombre} email={ctx.cuenta!.email} totpActivo={ctx.cuenta!.totpActivo} espacio={ctx.espacio?.nombre ?? null} />);
}

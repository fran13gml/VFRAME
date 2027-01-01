/** «Mi cuenta» (NUBE-MINIMA.md §8.5): contraseña, segundo factor y sesiones. */
import { redirect } from "next/navigation";
import { MiCuenta } from "@/componentes/acceso";
import { avisosSoporte } from "@/lib/auth/cuentas";
import { correoActivo } from "@/lib/correo/correo";
import { enNube, exigirPagina } from "@/lib/sesion";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi cuenta · Velella" };

export default async function PaginaCuenta() {
  if (!enNube()) redirect("/");
  return exigirPagina("cuenta", async (ctx) => <MiCuenta nombre={ctx.cuenta!.nombre} email={ctx.cuenta!.email} totpActivo={ctx.cuenta!.totpActivo} espacio={ctx.espacio?.nombre ?? null} avisosSoporte={correoActivo() ? await avisosSoporte(ctx.cuenta!.id) : null} />);
}

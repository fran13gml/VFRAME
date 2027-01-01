/** Aceptar una invitación (NUBE-MINIMA.md §8.5). Pública: el testigo del enlace es la llave. */
import { redirect } from "next/navigation";
import { accionLeerInvitacion } from "@/app/acciones-cuenta";
import { AceptarInvitacion } from "@/componentes/acceso";
import { enNube } from "@/lib/sesion";

export const dynamic = "force-dynamic";
// El testigo va en la dirección: que no salga a otras webs en la cabecera Referer.
export const metadata = { title: "Invitación · Velella", referrer: "no-referrer" as const };

export default async function PaginaInvitacion({ params }: { params: Promise<{ testigo: string }> }) {
  if (!enNube()) redirect("/");
  const { testigo } = await params;
  return <AceptarInvitacion testigo={testigo} datos={await accionLeerInvitacion(testigo)} />;
}

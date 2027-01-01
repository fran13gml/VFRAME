/** Poner una contraseña nueva con un enlace de un solo uso (NUBE-MINIMA.md §8.5). Pública. */
import { redirect } from "next/navigation";
import { accionLeerEnlaceClave } from "@/app/acciones-cuenta";
import { Restablecer } from "@/componentes/acceso";
import { enNube } from "@/lib/sesion";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contraseña nueva · Velella", referrer: "no-referrer" as const };

export default async function PaginaRestablecer({ params }: { params: Promise<{ testigo: string }> }) {
  if (!enNube()) redirect("/");
  const { testigo } = await params;
  return <Restablecer testigo={testigo} datos={await accionLeerEnlaceClave(testigo)} />;
}

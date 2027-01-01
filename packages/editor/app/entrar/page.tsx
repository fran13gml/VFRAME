/** Entrar (NUBE-MINIMA.md §8.5). Pública. En modo ficheros no hay cuentas: va directo a las apps. */
import { redirect } from "next/navigation";
import { Entrar } from "@/componentes/acceso";
import { correoActivo } from "@/lib/correo/correo";
import { enNube } from "@/lib/sesion";

export const dynamic = "force-dynamic";
export const metadata = { title: "Entrar · Velella", referrer: "no-referrer" as const };

export default async function PaginaEntrar({ searchParams }: { searchParams: Promise<{ paso?: string }> }) {
  if (!enNube()) redirect("/");
  return <Entrar paso={(await searchParams).paso} conCorreo={correoActivo()} />;
}

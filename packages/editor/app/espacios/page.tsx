/** Elegir espacio de trabajo (NUBE-MINIMA.md §8.5). Basta con haber entrado. */
import { redirect } from "next/navigation";
import { ElegirEspacio } from "@/componentes/acceso";
import { espaciosDe } from "@/lib/auth/cuentas";
import { enNube, exigirPagina } from "@/lib/sesion";

export const dynamic = "force-dynamic";

export default async function PaginaEspacios() {
  if (!enNube()) redirect("/");
  return exigirPagina("cuenta", async (ctx) => <ElegirEspacio nombre={ctx.cuenta!.nombre} espacios={await espaciosDe(ctx.cuenta!.id)} actual={ctx.espacio?.id ?? null} />);
}

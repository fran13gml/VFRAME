/** Pantalla de entrada (solo en apps con `login` en app.json). */
import { redirect } from "next/navigation";
import { FormularioEntrada } from "@/componentes/FormularioEntrada";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { sesionActual } from "@/lib/sesion";

export const dynamic = "force-dynamic";

export default async function Entrar({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const carga = await appDeLaPeticion();
  if (!carga.ok || !carga.app.app.login) redirect("/");
  const app = carga.app;
  const volver = (await searchParams).volver;
  if (await sesionActual(app)) redirect(typeof volver === "string" && volver.startsWith("/") && !volver.startsWith("//") ? volver : "/");

  return (
    <main className="entrada" style={app.app.tema?.colorPrincipal ? ({ "--principal": app.app.tema.colorPrincipal } as React.CSSProperties) : undefined}>
      <div className="entrada-caja">
        <h1>{app.app.nombre}</h1>
        <FormularioEntrada volver={typeof volver === "string" ? volver : ""} app={app.app.id} />
      </div>
    </main>
  );
}

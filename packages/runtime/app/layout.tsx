import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Notificaciones } from "@/componentes/eventos/Notificaciones";
import { Ayuda } from "@/componentes/Ayuda";
import { EstiloTema } from "@/componentes/EstiloTema";
import { resolverTema } from "@velneo-builder/modelo";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { aspectoValido, COOKIE_ASPECTO, temaDe } from "@/lib/tema";

export async function generateMetadata(): Promise<Metadata> {
  const c = await appDeLaPeticion();
  if (!c.ok) return { title: "Velella" };
  const t = temaDe(c.app);
  return {
    title: c.app.app.nombre,
    description: "App generada con Velella sobre Velneo",
    ...(t.favicon ? { icons: { icon: `/api/recurso/${t.favicon}` } } : {}),
  };
}

export default async function Layout({ children }: { children: React.ReactNode }) {
  const c = await appDeLaPeticion();
  const tema = c.ok ? temaDe(c.app) : resolverTema(undefined).tema;
  // Lo que eligió el usuario (cookie) o, si no eligió, el modo del tema: el servidor ya pinta el correcto.
  const aspecto = aspectoValido((await cookies()).get(COOKIE_ASPECTO)?.value) ?? tema.modo;
  return (
    <html lang="es" data-aspecto={aspecto} suppressHydrationWarning>
      <head>
        <EstiloTema tema={tema} />
      </head>
      <body>
        <Notificaciones>
          {children}
          <Ayuda />
        </Notificaciones>
      </body>
    </html>
  );
}

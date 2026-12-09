import type { Metadata } from "next";
import "./globals.css";
import { Notificaciones } from "@/componentes/eventos/Notificaciones";

export const metadata: Metadata = {
  title: "VFRAME",
  description: "App generada con VFRAME sobre Velneo",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <Notificaciones>{children}</Notificaciones>
      </body>
    </html>
  );
}

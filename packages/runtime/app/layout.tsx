import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VFRAME",
  description: "App generada con VFRAME sobre Velneo",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}

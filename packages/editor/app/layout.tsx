import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VFRAME · Editor",
  description: "Editor de apps web para Velneo",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}

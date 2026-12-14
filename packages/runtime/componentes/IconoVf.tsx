/** Icono del catálogo (Lucide) por nombre en kebab-case. Se pinta en el servidor: el navegador no descarga el catálogo. */
import { icons, CircleHelp } from "lucide-react";

const pascal = (n: string) => n.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase());

export function IconoVf({ nombre, tamano = 18, titulo, className }: { nombre: string | undefined; tamano?: number; titulo?: string; className?: string }) {
  const I = (nombre && (icons as Record<string, typeof CircleHelp>)[pascal(nombre)]) || CircleHelp;
  return <I size={tamano} className={className} aria-hidden={titulo ? undefined : true} aria-label={titulo} role={titulo ? "img" : undefined} />;
}

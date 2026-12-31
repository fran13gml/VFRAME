/**
 * Ficheros de la app (carpeta recursos/): logos e imágenes del diseño, no datos de negocio.
 * Solo imágenes, sin salir de la carpeta, con tipo fijo y sin que un SVG pueda ejecutar nada.
 */
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { NextResponse } from "next/server";
import { baseDeLaPeticion } from "@/lib/app-peticion";

const TIPOS: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml" };
const RE = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(png|jpe?g|gif|webp|svg|avif)$/i;
const MAXIMO = 10 * 1024 * 1024;

export async function GET(_req: Request, { params }: { params: Promise<{ ruta: string[] }> }) {
  const { ruta } = await params;
  const rel = ruta.join("/");
  const base = await baseDeLaPeticion();
  if (!base.ok || !RE.test(rel)) return new NextResponse(null, { status: 404 });
  const dir = join(base.dir, "recursos");
  const fichero = join(dir, rel);
  if (!existsSync(fichero)) return new NextResponse(null, { status: 404 });
  // Sin salir de recursos/ ni por enlaces simbólicos.
  const real = realpathSync(fichero);
  if (!real.startsWith(realpathSync(dir) + sep) || !statSync(real).isFile() || statSync(real).size > MAXIMO) return new NextResponse(null, { status: 404 });
  const ext = rel.split(".").pop()!.toLowerCase();
  return new NextResponse(readFileSync(real), {
    headers: {
      "content-type": TIPOS[ext]!,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "cache-control": "private, max-age=300",
    },
  });
}

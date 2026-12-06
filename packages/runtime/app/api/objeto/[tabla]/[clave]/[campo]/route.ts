/**
 * Proxy de campos objeto (imágenes, textos largos, binarios).
 * Velneo exige Bearer en estas URLs (sondeo 3): el navegador pide aquí y el BFF añade la credencial.
 * Solo sirve tablas y campos objeto que existen en el esquema y que el rol puede leer.
 */
import { VelneoError } from "@velneo-builder/conector";
import { cargarApp } from "@/lib/app";
import { campoClave, clienteVelneo, rolActual, tablaEsquema } from "@/lib/velneo";

export const dynamic = "force-dynamic";

const TIPOS_OBJETO = new Set(["objeto", "imagen", "textoLargo", "textoEnriquecido", "binario"]);

export async function GET(_req: Request, { params }: { params: Promise<{ tabla: string; clave: string; campo: string }> }) {
  const { tabla, clave, campo } = await params;
  const carga = cargarApp();
  if (!carga.ok) return new Response("App con errores", { status: 503 });
  const app = carga.app;

  const t = tablaEsquema(app, tabla);
  const def = t?.campos.find((c) => c.id === campo);
  const permisos = app.esquema?.roles[rolActual(app).id] ?? app.esquema?.roles.diseno;
  if (!t || !def || !TIPOS_OBJETO.has(def.tipo) || !permisos?.tablas[tabla]?.includes("GET")) {
    return new Response("No encontrado", { status: 404 });
  }
  const campoId = campoClave(t);
  const valor = decodeURIComponent(clave);
  const claveRegistro = valor.startsWith("dir:") ? { dir: Number(valor.slice(4)) } : campoId ? { partes: { [campoId]: valor } } : null;
  if (!claveRegistro) return new Response("No encontrado", { status: 404 });

  try {
    const obj = await clienteVelneo(app).objetos.descargar(tabla, claveRegistro, campo);
    if (!obj) return new Response(null, { status: 404 });
    const cabeceras = new Headers({
      "content-type": obj.contentType,
      // Velneo responde no-store y sin ETag: caché corta y privada en el navegador (deuda: caché del BFF).
      "cache-control": "private, max-age=60",
      "x-content-type-options": "nosniff",
    });
    if (obj.longitud !== undefined) cabeceras.set("content-length", String(obj.longitud));
    return new Response(obj.cuerpo, { status: 200, headers: cabeceras });
  } catch (e) {
    const status = e instanceof VelneoError && e.status >= 400 && e.status < 500 ? 404 : 502;
    return new Response(null, { status });
  }
}

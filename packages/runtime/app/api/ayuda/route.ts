/**
 * Soporte (E4) desde el navegador de la app publicada. Solo con sesión: el usuario que va a la nube es el de la
 * sesión, nunca el que diga el navegador. El contexto que se adjunta es estructura: página, versión y
 * errores recientes ya limpios de datos.
 */
import { appDeLaPeticion } from "@/lib/app-peticion";
import { basePublicadas, versionActual } from "@/lib/publicadas-carpeta";
import { sesionActual } from "@/lib/sesion";
import { leerSoporte, llamarNube, sinDatos } from "@/lib/soporte";

export const dynamic = "force-dynamic";

/**
 * Quién pide ayuda: el usuario de Velneo de la sesión (login contra USR_M, VELNEO-LOGIN-PROCESOS.md). Una app sin
 * login es modo desarrollo: no tiene «Ayuda».
 */
async function quien() {
  const conf = leerSoporte();
  if (!conf?.activo || !basePublicadas()) return null;
  const carga = await appDeLaPeticion();
  if (!carga.ok || !carga.app.app.login) return null;
  const s = await sesionActual(carga.app);
  if (!s?.conLogin || !s.usuario.id) return null;
  return { conf, usuario: { id: s.usuario.id, nombre: s.usuario.nombre }, rol: s.usuario.rol };
}

export async function GET() {
  return Response.json({ activo: !!(await quien()) }, { headers: { "cache-control": "no-store" } });
}

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function POST(req: Request) {
  const q = await quien();
  if (!q) return Response.json({ ok: false, error: "La ayuda no está disponible" }, { status: 404 });
  const c = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const base = { usuario: q.usuario };
  let cuerpo: Record<string, unknown>;
  switch (c.op) {
    case "crear": {
      const errores = Array.isArray(c.errores) ? c.errores.slice(-10).map((e) => sinDatos(String(e))) : [];
      const b = basePublicadas();
      const contexto = {
        pagina: sinDatos(texto(c.pagina, 200), 200),
        version: b ? versionActual(b) : null,
        errores,
        pantalla: texto(c.pantalla, 20).replace(/[^\dx]/g, ""),
      };
      cuerpo = { ...base, op: "crear", motivo: c.motivo, texto: texto(c.texto, 5000), rol: q.rol, contexto };
      break;
    }
    case "mias":
      cuerpo = { ...base, op: "mias" };
      break;
    case "ver":
      cuerpo = { ...base, op: "ver", numero: c.numero };
      break;
    case "escribir":
      cuerpo = { ...base, op: "escribir", numero: c.numero, texto: texto(c.texto, 5000), respuesta: c.respuesta };
      break;
    default:
      return Response.json({ ok: false, error: "Operación desconocida" }, { status: 400 });
  }
  const r = await llamarNube(q.conf, cuerpo);
  return Response.json(r.datos, { status: r.status });
}

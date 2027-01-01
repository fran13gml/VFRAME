/**
 * Soporte (E4) desde el navegador de la app publicada. El usuario que va a la nube lo decide este servidor (la sesión,
 * o la cookie del navegador en apps sin login), nunca lo que diga el navegador. El contexto que se adjunta es estructura: página, versión y
 * errores recientes ya limpios de datos.
 */
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { basePublicadas, versionActual } from "@/lib/publicadas-carpeta";
import { sesionActual } from "@/lib/sesion";
import { leerSoporte, llamarNube, sinDatos } from "@/lib/soporte";

export const dynamic = "force-dynamic";

const COOKIE_ANONIMO = "vf_ayuda";

/**
 * Quién pide ayuda. Con login, el usuario de Velneo de la sesión. Sin login (todos entran con el primer rol), cada
 * navegador tiene un identificador al azar en una cookie: así cada persona ve solo sus consultas.
 */
async function quien(crear = false) {
  const conf = leerSoporte();
  if (!conf?.activo || !basePublicadas()) return null;
  const carga = await appDeLaPeticion();
  if (!carga.ok) return null;
  const s = await sesionActual(carga.app);
  if (!s) return null;
  if (s.conLogin) return s.usuario.id ? { conf, usuario: { id: s.usuario.id, nombre: s.usuario.nombre }, rol: s.usuario.rol } : null;
  const c = await cookies();
  let id = c.get(COOKIE_ANONIMO)?.value ?? "";
  if (!/^[A-Za-z0-9_-]{22}$/.test(id)) {
    if (!crear) return null;
    id = randomBytes(16).toString("base64url");
    c.set(COOKIE_ANONIMO, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 24 * 3600 });
  }
  return { conf, usuario: { id: `navegador:${id}`, nombre: "" }, rol: s.usuario.rol };
}

export async function GET() {
  return Response.json({ activo: !!(await quien(true)) }, { headers: { "cache-control": "no-store" } });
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

/**
 * Soporte (E4) desde el navegador de la app publicada. Solo con sesión: el usuario que va a la nube es el de la
 * sesión, nunca el que diga el navegador. El contexto que se adjunta es estructura: página, versión y
 * errores recientes ya limpios de datos.
 */
import { modoAgente } from "@/lib/agente";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { basePublicadas, versionActual } from "@/lib/publicadas-carpeta";
import { sesionActual } from "@/lib/sesion";
import { buscarPagina } from "@/lib/app";
import { impresorConfigurado } from "@/lib/impresor";
import { bloquesAyudaPagina, guiasDeRol, rolPermitido } from "@velneo-builder/modelo";
import { leerSoporte, llamarNube, sinDatos } from "@/lib/soporte";

export const dynamic = "force-dynamic";

/**
 * Quién pide ayuda: el usuario de Velneo de la sesión (login contra USR_M, VELNEO-LOGIN-PROCESOS.md). Una app sin
 * login es modo desarrollo: no tiene «Ayuda».
 */
async function quien() {
  const carga = await appDeLaPeticion();
  if (!carga.ok || !carga.app.app.login) return null;
  // Runtime de una app: su soporte.json; agente: el de la carpeta de esta app.
  const base = modoAgente() ? carga.app.dir : basePublicadas();
  const conf = modoAgente() ? leerSoporte(carga.app.dir) : base ? leerSoporte() : null;
  if (!conf?.activo || !base) return null;
  const s = await sesionActual(carga.app);
  if (!s?.conLogin || !s.usuario.id) return null;
  return { conf, base, usuario: { id: s.usuario.id, nombre: s.usuario.nombre }, rol: s.usuario.rol };
}

/**
 * GET ?ruta=/la/ruta → { activo (soporte), guia }. La guía (D2) es la ayuda de la página en la que está el usuario y
 * las guías de su rol, y SOLO lo revisado: lo que aún es borrador de la IA no llega al usuario final. Se calcula con
 * la sesión (su rol), nunca con lo que diga el navegador.
 */
export async function GET(req: Request) {
  const activo = !!(await quien());
  return Response.json({ activo, guia: await guiaPara(new URL(req.url).searchParams.get("ruta") ?? "/") }, { headers: { "cache-control": "no-store" } });
}

async function guiaPara(ruta: string) {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return null;
  const app = carga.app;
  const s = await sesionActual(app);
  if (!s) return null;
  const rol = s.usuario.rol;
  const encontrada = buscarPagina(app, ruta.slice(0, 500));
  const p = encontrada && encontrada.pagina.tipo !== "formulario" && rolPermitido(encontrada.pagina.roles, rol) ? encontrada.pagina : null;
  const bloques = p ? bloquesAyudaPagina(p, true) : null;
  const tituloDe = (id: string) => app.paginas.find((x) => x.id === id);
  const guias = guiasDeRol(app, rol, true).map(([id, g]) => ({
    id,
    titulo: g.titulo,
    resumen: g.resumen ?? null,
    pasos: g.pasos.map((x) => {
      const pg = x.pagina ? tituloDe(x.pagina) : undefined;
      // Solo se enlaza una página que el rol ve y que no pide parámetros obligatorios.
      const enlace = pg && pg.tipo !== "formulario" && rolPermitido(pg.roles, rol) && !/:[a-zA-Z_]+(?!\?)(\/|$)/.test(pg.ruta ?? "") ? pg.ruta : null;
      return { texto: x.texto, pagina: pg ? { titulo: pg.titulo ?? pg.id, ruta: enlace } : null, captura: x.captura ?? null };
    }),
  }));
  if (!bloques && !guias.length) return null;
  return { pagina: bloques ? { titulo: p!.titulo ?? p!.id, bloques } : null, guias, pdf: impresorConfigurado() };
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
      const contexto = {
        pagina: sinDatos(texto(c.pagina, 200), 200),
        version: versionActual(q.base),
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

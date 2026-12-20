/**
 * Cabeceras de seguridad de cada página (AUDITORIA-PROPUESTAS §5).
 *
 * CSP con nonce por petición: solo se ejecutan los scripts de la app (Next pone el nonce en los suyos).
 *   · Estilos: 'unsafe-inline' (React pone anchos y colores en `style`; un estilo no ejecuta código).
 *   · Imágenes: la app, data: y blob: (miniaturas y objetos de Velneo van por /api/objeto, mismo origen).
 *   · Marcos: la propia app (ventanas, paneles) y el editor (VFRAME_EDITOR_ORIGIN), nadie más (clickjacking).
 *   · En desarrollo, 'unsafe-eval' (React lo usa para depurar).
 *   · Solo si la petición llega por https (directa o con x-forwarded-proto): upgrade-insecure-requests y HSTS.
 *     El agente puede servirse por http en la red del cliente y eso no debe romperse.
 * El resto de cabeceras (nosniff, Referrer-Policy, Permissions-Policy) van en next.config para todas las rutas.
 */
import { NextResponse, type NextRequest } from "next/server";

/** Solo un origen http(s) válido entra en la cabecera (un valor mal escrito no puede abrir ni romper la CSP). */
function origen(v: string | undefined): string | null {
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

/** El editor en el propio equipo se abre igual con 127.0.0.1 que con localhost: se admiten los dos. */
function origenesEditor(editor: string | null): string[] {
  if (!editor) return [];
  const u = new URL(editor);
  if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") return [editor];
  const otro = new URL(editor);
  otro.hostname = u.hostname === "localhost" ? "127.0.0.1" : "localhost";
  return [editor, otro.origin];
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const editor = origen(process.env.VFRAME_EDITOR_ORIGIN);
  // ¿Llega por https? (directo o detrás del proxy del cliente). Por http en la red local no se fuerza https.
  const https = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
  const csp = [
    "default-src 'self'",
    // 'wasm-unsafe-eval': solo compilar WebAssembly (el lector de códigos, servido desde la propia app); no permite eval.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    // blob:: la vista previa de los informes PDF (se generan en el navegador desde el base64 del proceso).
    "frame-src 'self' blob:",
    // Los motores de OCR corren en un worker servido por la app.
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ["frame-ancestors 'self'", ...origenesEditor(editor)].join(" "),
    ...(https && !dev ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const cabeceras = new Headers(request.headers);
  cabeceras.set("x-nonce", nonce);
  cabeceras.set("Content-Security-Policy", csp);
  const respuesta = NextResponse.next({ request: { headers: cabeceras } });
  respuesta.headers.set("Content-Security-Policy", csp);
  if (https && !dev) respuesta.headers.set("Strict-Transport-Security", "max-age=31536000");
  return respuesta;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};

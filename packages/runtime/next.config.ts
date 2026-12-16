import type { NextConfig } from "next";

/** Orígenes extra desde los que se aceptan acciones del servidor (proxy que no reenvía x-forwarded-host). */
const origenes = (process.env.VFRAME_ORIGENES_PERMITIDOS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const config: NextConfig = {
  // Carpeta de compilación propia para las pruebas de punta a punta (pueden correr junto al servidor de desarrollo).
  distDir: process.env.VFRAME_DIST_DIR ?? ".next",
  poweredByHeader: false,
  // El runtime lee la app (JSON) en tiempo de ejecución desde VFRAME_APP: nada de la app se empaqueta.
  experimental: {
    serverActions: {
      // Lo más grande que manda el navegador es una ficha (con lo que se vio al abrirla): 1 MB sobra.
      bodySizeLimit: "1mb",
      ...(origenes.length ? { allowedOrigins: origenes } : {}),
    },
  },
  // Cabeceras de seguridad de todas las rutas (la CSP, con nonce, la pone proxy.ts en las páginas).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default config;

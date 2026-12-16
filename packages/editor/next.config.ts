import type { NextConfig } from "next";

const config: NextConfig = {
  // Carpeta de compilación propia para las pruebas de punta a punta (pueden correr junto al servidor de desarrollo).
  distDir: process.env.VFRAME_DIST_DIR ?? ".next",
  poweredByHeader: false,
  // El editor lee y escribe la app de VFRAME_APP a través del almacén (lib/almacen.ts). Solo escucha en 127.0.0.1.
};

export default config;

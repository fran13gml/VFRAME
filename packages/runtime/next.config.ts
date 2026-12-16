import type { NextConfig } from "next";

const config: NextConfig = {
  // Carpeta de compilación propia para las pruebas de punta a punta (pueden correr junto al servidor de desarrollo).
  distDir: process.env.VFRAME_DIST_DIR ?? ".next",
  poweredByHeader: false,
  // El runtime lee la app (JSON) en tiempo de ejecución desde VFRAME_APP: nada de la app se empaqueta.
};

export default config;

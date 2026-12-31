import type { NextConfig } from "next";

const config: NextConfig = {
  // Carpeta de compilación propia para las pruebas de punta a punta (pueden correr junto al servidor de desarrollo).
  distDir: process.env.VFRAME_DIST_DIR ?? ".next",
  poweredByHeader: false,
  // Todo lo que guarda el editor pasa por lib/almacenes.ts (ficheros o PostgreSQL). En modo ficheros solo escucha en 127.0.0.1.
  // El driver de PostgreSQL se carga tal cual desde node_modules (no se empaqueta: tiene partes opcionales nativas).
  serverExternalPackages: ["pg"],
};

export default config;

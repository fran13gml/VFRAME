import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // El editor lee y escribe la app de VFRAME_APP a través del almacén (lib/almacen.ts). Solo escucha en 127.0.0.1.
};

export default config;

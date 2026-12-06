import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // El runtime lee la app (JSON) en tiempo de ejecución desde VFRAME_APP: nada de la app se empaqueta.
};

export default config;

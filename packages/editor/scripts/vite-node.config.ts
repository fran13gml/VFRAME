import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/** Para las herramientas de línea de comandos (scripts/nube.ts): los mismos módulos que el editor, fuera de Next. */
export default defineConfig({
  resolve: {
    alias: {
      "server-only": fileURLToPath(new URL("./sin-server-only.ts", import.meta.url)),
      "@": fileURLToPath(new URL("..", import.meta.url)),
    },
  },
});

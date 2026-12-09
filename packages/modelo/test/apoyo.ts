import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { traducirTabla, type EsquemaLock, type EsquemaTablaVelneo } from "@velneo-builder/conector";

export const leer = (ruta: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8"));
const schemaArt = leer("../../conector/test/fixtures/schema-art-m.json") as EsquemaTablaVelneo;

export /** Esquema con la ART_M REAL (sondeo 1) y el proceso de prueba. */
function esquema(): EsquemaLock {
  return {
    formato: "1.0",
    generado: "2026-12-06T22:00:00.000Z",
    huella: "sha256:x",
    origen: { url: "https://77.216.204.2/fwk_api/", titulo: null, version: "38.0" },
    tablas: [traducirTabla(schemaArt, "Artículos")],
    tablasEstaticas: [],
    procesos: [{ id: "FWK_PRUEBA", variables: [{ id: "NUM", tipo: "integer" }, { id: "TXT", tipo: "string" }] }],
    busquedas: [],
    roles: {
      diseno: { etag: null, tablas: { ART_M: ["GET", "HEAD", "POST", "PATCH", "DELETE"] }, procesos: ["FWK_PRUEBA"], busquedas: [], tablasEstaticas: [] },
      admin: { etag: null, tablas: { ART_M: ["GET", "HEAD", "POST", "PATCH", "DELETE"] }, procesos: ["FWK_PRUEBA"], busquedas: [], tablasEstaticas: [] },
    },
    avisos: [],
  };
}

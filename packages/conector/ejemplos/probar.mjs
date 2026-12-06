// Prueba rápida del conector contra una instancia real.
// Uso (PowerShell, desde la raíz del repo, tras "npm run build"):
//   $env:VELNEO_URL = "https://77.216.204.2/fwk_api"
//   $env:VELNEO_KEY = "TU_CLAVE"
//   node packages/conector/ejemplos/probar.mjs
import { crearCliente, VelneoError } from "../dist/index.js";

const url = process.env.VELNEO_URL;
const credencial = process.env.VELNEO_KEY;
if (!url || !credencial) {
  console.error("Define VELNEO_URL y VELNEO_KEY");
  process.exit(1);
}

const velneo = crearCliente({
  url,
  credencial,
  alPeticion: (t) => console.log(`  ${t.metodo} ${t.ruta} -> ${t.status} (${t.ms} ms)`),
});

async function paso(nombre, fn) {
  console.log(`\n# ${nombre}`);
  try {
    const r = await fn();
    console.log(JSON.stringify(r, null, 2).slice(0, 800));
  } catch (e) {
    if (e instanceof VelneoError) console.log(`  ERROR ${e.status}: ${e.mensaje}`);
    else console.log(`  ERROR: ${e?.message ?? e}${e?.cause ? ` (${e.cause.code ?? e.cause.message})` : ""}`);
  }
}

await paso("Tablas (5 primeras)", async () => (await velneo.tablas.catalogo()).slice(0, 5));
await paso("Esquema ART_M (resumen)", async () => {
  const s = await velneo.tablas.esquema("ART_M");
  return { campos: s.numFields, indices: s.numIndices, listIndex: s.listIndex };
});
await paso("Artículos (3)", async () => (await velneo.tablas.listar("ART_M", { campos: ["ID", "NAME", "FAM"], limite: 3 })));
await paso("Artículo ID=2 por clave durable", async () => velneo.tablas.leer("ART_M", { partes: { ID: 2 } }, { campos: ["ID", "NAME"] }));
await paso("Imagen del artículo 2", async () => {
  const o = await velneo.objetos.descargar("ART_M", { partes: { ID: 2 } }, "IMG");
  if (o) await o.cuerpo?.cancel();
  return o && { contentType: o.contentType, longitud: o.longitud };
});
await paso("Proceso FWK_PRUEBA", async () => velneo.procesos.ejecutar("FWK_PRUEBA", { TXT: "hola", NUM: 3 }));
await paso("Error controlado (campo inexistente)", async () => velneo.tablas.listar("ART_M", { orden: ["NO_EXISTE"] }));

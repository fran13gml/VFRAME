/**
 * Herramientas de la nube de Velella (NUBE-MINIMA.md N1.2 y N1.4). Uso:
 *
 *   npm run nube -w @velneo-builder/editor -- migrar                    (VFRAME_BD_URL_DUENO)
 *   npm run nube -w @velneo-builder/editor -- espacio "Mi empresa"      → imprime el id del espacio
 *   npm run nube -w @velneo-builder/editor -- importar <espacio> <app>… (de VFRAME_APPS; VFRAME_BD_URL, VFRAME_CLAVE_MAESTRA)
 *   npm run nube -w @velneo-builder/editor -- importar <espacio> --todas
 *   npm run nube -w @velneo-builder/editor -- propietario <email> "<nombre>" <espacio>   → enlace para poner la contraseña
 *   npm run nube -w @velneo-builder/editor -- restablecer <email>                        → enlace para una contraseña nueva
 *   npm run nube -w @velneo-builder/editor -- clave-publica <espacio>                    → VFRAME_CLAVE_PUBLICA del runtime de producción
 *
 * Los enlaces usan VFRAME_URL_PUBLICA (p. ej. https://vframe.tudominio.es); caducan en una hora y valen una vez.
 */
import { randomUUID } from "node:crypto";
import { publicaDe } from "@velneo-builder/modelo/servidor";
import { almacenesFicheros } from "../lib/ficheros";
import { importarApp, importarTemas } from "../lib/importar";
import { almacenesPostgres, crearEspacio } from "../lib/postgres/almacenes-postgres";
import { buscarCuenta, crearEnlaceClave, crearPropietario, MINUTOS_ENLACE } from "../lib/auth/cuentas";
import { cerrarBd } from "../lib/postgres/bd";
import { migrar } from "../lib/postgres/migrar";

async function principal(args: string[]) {
  const [orden, ...resto] = args;
  if (orden === "migrar") {
    const url = process.env.VFRAME_BD_URL_DUENO;
    if (!url) throw new Error("Falta VFRAME_BD_URL_DUENO (la conexión del papel dueño de la base de datos)");
    const hechas = await migrar(url);
    console.log(hechas.length ? `Aplicadas: ${hechas.join(", ")}` : "La base de datos ya estaba al día");
    return;
  }
  if (orden === "espacio") {
    const nombre = resto.join(" ").trim();
    if (!nombre) throw new Error('Uso: espacio "Nombre del espacio"');
    const id = randomUUID();
    await crearEspacio(id, nombre);
    console.log(id);
    return;
  }
  if (orden === "importar") {
    const [espacio, ...apps] = resto;
    if (!espacio || !apps.length) throw new Error("Uso: importar <espacio> <app>… | importar <espacio> --todas");
    const origen = almacenesFicheros();
    const destino = almacenesPostgres(espacio);
    const ids = apps[0] === "--todas" ? (await origen.apps.listar()).map((a) => a.id) : apps;
    console.log(`Sistemas de diseño: ${await importarTemas(origen, destino)}`);
    for (const id of ids) {
      const r = await importarApp(origen, destino, id);
      console.log(`${id}: ${r.paginas} páginas, ${r.versiones} versiones, ${r.recursos} imágenes, ${r.diario} del diario, ${r.historial} del historial, ${r.propuestas} propuestas`);
    }
    return;
  }
  const enlace = (testigo: string) => `${(process.env.VFRAME_URL_PUBLICA ?? "http://localhost:3001").replace(/\/$/, "")}/restablecer/${testigo}`;
  if (orden === "propietario") {
    const [email, nombre, espacio] = resto;
    if (!email || !nombre || !espacio) throw new Error('Uso: propietario <email> "<nombre>" <espacio>');
    const { testigo } = await crearPropietario(email, nombre, espacio);
    console.log(`Propietario listo. Enlace para poner la contraseña (caduca en ${MINUTOS_ENLACE} minutos, un solo uso):\n${enlace(testigo)}`);
    return;
  }
  if (orden === "restablecer") {
    const [email] = resto;
    const c = email ? await buscarCuenta(email) : null;
    if (!c) throw new Error("No hay ninguna cuenta activa con ese email");
    console.log(`Enlace para una contraseña nueva (caduca en ${MINUTOS_ENLACE} minutos, un solo uso):\n${enlace(await crearEnlaceClave(c.id, null))}`);
    return;
  }
  if (orden === "clave-publica") {
    // La clave con la que el runtime de producción comprueba las versiones del espacio (se crea si aún no hay).
    const [espacio] = resto;
    if (!espacio) throw new Error("Uso: clave-publica <espacio>");
    console.log(publicaDe(await almacenesPostgres(espacio).clavePrivada()));
    return;
  }
  throw new Error("Órdenes: clave-publica <espacio> · migrar · espacio <nombre> · importar <espacio> <app>…|--todas · propietario <email> <nombre> <espacio> · restablecer <email>");
}

principal(process.argv.slice(2))
  .then(() => cerrarBd())
  .catch(async (e) => {
    console.error(e instanceof Error ? e.message : String(e));
    await cerrarBd();
    process.exit(1);
  });

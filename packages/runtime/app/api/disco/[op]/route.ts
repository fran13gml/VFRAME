/**
 * Disco del servidor (DISCO-VIRTUAL.md): comandos de disco de los manejadores y el explorador de disco.
 *   POST /api/disco/subir            cuerpo = el fichero (bytes); cabecera x-vframe-ficheros = JSON (origen, ruta, nombre…)
 *   POST /api/disco/bajar            JSON → el fichero en streaming
 *   POST /api/disco/{listar|atributos|mover|borrar|crearDirectorio}  JSON → JSON
 * El fichero sube como bytes (no base64 en JSON): menos memoria y menos trabajo en el navegador y aquí.
 * Quién puede qué: lib/ficheros-peticion.ts. Cómo se habla con Velneo: lib/disco.ts.
 */
import { rutaDentroDe, sanearNombreFichero } from "@velneo-builder/modelo";
import { cargarApp } from "@/lib/app";
import * as disco from "@/lib/disco";
import { cabecerasFichero, no, respuestaError } from "@/lib/disco-respuestas";
import { autorizarPorComando, autorizarPorExplorador, esFallo, type OperacionFicheros, type OrigenFicheros } from "@/lib/ficheros-peticion";
import { limites, textoEspera } from "@/lib/limites";
import { json, leerCuerpoLimitado, origenValido } from "@/lib/origen";

export const dynamic = "force-dynamic";

const OPERACIONES = new Set<OperacionFicheros>(["subir", "bajar", "listar", "atributos", "mover", "borrar", "crearDirectorio"]);
const ESCRIBEN = new Set<OperacionFicheros>(["subir", "mover", "borrar", "crearDirectorio"]);
const MAX_JSON = 64 * 1024;


export async function POST(req: Request, { params }: { params: Promise<{ op: string }> }) {
  const op = (await params).op as OperacionFicheros;
  if (!OPERACIONES.has(op)) return no("Operación desconocida", "valor", 404);
  if (!origenValido(req)) return no("Origen no permitido", "permiso", 403);

  // Petición: en «subir», los datos van en una cabecera y el cuerpo es el fichero.
  let entrada: OrigenFicheros & { ruta?: unknown; rutaFichero?: unknown; nueva?: unknown; nombre?: unknown; sobrescribir?: unknown; maximo?: unknown };
  let bytes: Uint8Array | null = null;
  try {
    if (op === "subir") {
      const carga = cargarApp();
      const max = carga.ok && carga.app.app.documentos ? carga.app.app.documentos.maximoMB * 1024 * 1024 : 0;
      entrada = JSON.parse(decodeURIComponent(req.headers.get("x-vframe-ficheros") ?? "{}"));
      bytes = await leerCuerpoLimitado(req, max);
      if (bytes === null) return no(`El fichero pasa del máximo (${carga.ok ? carga.app.app.documentos?.maximoMB : "?"} MB)`, "tamano", 413);
    } else {
      if (!(req.headers.get("content-type") ?? "").includes("application/json")) return no("Se espera JSON", "valor", 415);
      const b = await leerCuerpoLimitado(req, MAX_JSON);
      if (b === null) return no("Petición demasiado grande", "valor", 413);
      entrada = JSON.parse(new TextDecoder().decode(b) || "{}");
    }
  } catch {
    return no("Petición no válida", "valor");
  }

  const a = entrada.nodo ? await autorizarPorExplorador(entrada, op) : await autorizarPorComando(entrada, op);
  if (esFallo(a)) return no(a.mensaje, a.codigo, a.status);

  // Ruta dentro de la base: nunca fuera de ella. `rutaFichero` (la del fichero) y `ruta` (la de la instrucción) no se mezclan.
  const r = rutaDentroDe(a.base, entrada.rutaFichero, { permitirVacia: op === "listar" });
  if (!r.ok) return no(r.motivo, "valor");
  const quitarBase = (x: string) => (a.base && x.startsWith(`${a.base}/`) ? x.slice(a.base.length + 1) : x === a.base ? "" : x);

  if (ESCRIBEN.has(op)) {
    const permiso = limites.escrituras.intentar(`${a.app.app.id}|${a.sesion.usuario.id || `rol:${a.rol}`}`);
    if (!permiso.ok) return no(`Demasiadas grabaciones seguidas. Espera ${textoEspera(permiso.esperaSegundos)}`, "limite", 429);
  }
  if (op === "subir" || op === "bajar") disco.purgarTemporal(a.velneo, a.sitio.documentos, a.app.app.zonaHoraria);

  try {
    switch (op) {
      case "listar": {
        const maximo = Math.max(1, Math.min(5000, Math.trunc(Number(entrada.maximo ?? a.nodo?.props?.maximo ?? 500)) || 500));
        const l = await disco.listar(a.velneo, a.sitio, r.texto, maximo);
        return json({ ok: true, resultado: l.entradas.map((x) => ({ ...x, ruta: quitarBase(x.ruta) })), cortado: l.cortado });
      }
      case "atributos": {
        const x = await disco.atributos(a.velneo, a.sitio, r.texto);
        return json({ ok: true, resultado: { ...x, ruta: quitarBase(x.ruta) } });
      }
      case "mover": {
        const n = rutaDentroDe(a.base, entrada.nueva);
        if (!n.ok) return no(n.motivo, "valor");
        if (await disco.existe(a.velneo, a.sitio, n.texto)) return no(`Ya existe: ${quitarBase(n.texto)}`, "existe", 409);
        return json({ ok: true, resultado: quitarBase(await disco.mover(a.velneo, a.sitio, r.texto, n.texto)) });
      }
      case "borrar": {
        const hecho = await disco.borrar(a.velneo, a.sitio, r.texto);
        return json({ ok: true, resultado: hecho });
      }
      case "crearDirectorio":
        await disco.crearDirectorio(a.velneo, a.sitio, r.texto);
        return json({ ok: true, resultado: quitarBase(r.texto) });
      case "subir": {
        const nombre = sanearNombreFichero(entrada.nombre ?? r.partes.at(-1));
        const sobrescribir = a.instruccion ? a.instruccion.sobrescribir === true : entrada.sobrescribir === true;
        const final = await disco.subir(a.velneo, a.sitio, r.texto, bytes!, { nombre, sobrescribir });
        return json({ ok: true, resultado: quitarBase(final), bytes: bytes!.length });
      }
      case "bajar": {
        const f = await disco.bajar(a.velneo, a.sitio, r.texto);
        return new Response(f.cuerpo, { status: 200, headers: cabecerasFichero(f, false) });
      }
    }
  } catch (e) {
    return respuestaError(e, op === "bajar" ? "No se pudo traer el fichero" : op === "subir" ? "No se pudo subir el fichero" : "No se pudo hablar con el disco del servidor");
  }
}

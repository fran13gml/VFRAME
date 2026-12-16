/**
 * «Guardar fichero en campo» (LECTORES.md §5): sube un fichero (base64) a un campo objeto o imagen de Velneo.
 * Es una ruta y no una acción del servidor porque un fichero puede pesar hasta 10 MB y las acciones tienen un límite
 * de 1 MB (que se deja así para todo lo demás).
 *
 * Mismas defensas que una acción del servidor:
 *   - solo POST JSON desde el mismo origen (o VFRAME_ORIGENES_PERMITIDOS), con tamaño máximo antes de leer;
 *   - sesión, y la instrucción tiene que existir en la definición (autorizarComando, lista blanca);
 *   - tabla y campo salen de la definición; el campo tiene que ser objeto, imagen o binario del esquema;
 *   - límite de escrituras por usuario; perfil del rol, reglas de datos y auditoría con el cliente de siempre.
 */
import { autorizarComando, comoFichero, type PeticionComando } from "@velneo-builder/modelo";
import { cargarApp } from "@/lib/app";
import { claveDe } from "@/lib/comandos-datos";
import { codigoError, mensajeError } from "@/lib/errores";
import { limites, textoEspera } from "@/lib/limites";
import { sesionActual } from "@/lib/sesion";
import { clienteVelneo, tablaEsquema } from "@/lib/velneo";

export const dynamic = "force-dynamic";

/** 10 MiB de fichero en base64 (+ un margen para el resto del JSON). */
const MAX_FICHERO = 10 * 1024 * 1024;
const MAX_CUERPO = Math.ceil((MAX_FICHERO * 4) / 3) + 64 * 1024;
const TIPOS_FICHERO = new Set(["objeto", "imagen", "binario"]);

const json = (cuerpo: unknown, status = 200) => Response.json(cuerpo, { status, headers: { "cache-control": "no-store" } });
const no = (mensaje: string, codigo: string | number, status = 400) => json({ ok: false, mensaje, codigo }, status);

function origenValido(req: Request): boolean {
  const origen = req.headers.get("origin");
  if (!origen) return false;
  let host: string;
  try {
    host = new URL(origen).host;
  } catch {
    return false;
  }
  const propio = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host");
  const extra = (process.env.VFRAME_ORIGENES_PERMITIDOS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return host === propio || extra.includes(host);
}

/** Lee el cuerpo cortando en cuanto pasa del máximo (no se fía de content-length). */
async function leerCuerpo(req: Request): Promise<string | null> {
  const largo = Number(req.headers.get("content-length") ?? 0);
  if (largo > MAX_CUERPO) return null;
  const lector = req.body?.getReader();
  if (!lector) return "";
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > MAX_CUERPO) {
      await lector.cancel();
      return null;
    }
    trozos.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(trozos));
}

export async function POST(req: Request) {
  if (!origenValido(req)) return no("Origen no permitido", "permiso", 403);
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return no("Se espera JSON", "valor", 415);
  const carga = cargarApp();
  if (!carga.ok) return no("La app tiene errores de definición", "definicion", 503);
  const app = carga.app;
  const sesion = await sesionActual(app);
  if (!sesion) return no("Tu sesión ha caducado. Vuelve a entrar", "sesion", 401);
  const rol = sesion.usuario.rol;

  const texto = await leerCuerpo(req);
  if (texto === null) return no("El fichero pasa de 10 MB", "tamano", 413);
  let entrada: { pagina?: unknown; conexion?: Record<string, unknown>; cadena?: unknown; ruta?: unknown; clave?: unknown; fichero?: unknown };
  try {
    entrada = JSON.parse(texto);
  } catch {
    return no("Petición no válida", "valor");
  }
  const pagina = app.paginas.find((p) => p.id === entrada.pagina);
  if (!pagina) return no("La acción no existe en la página", "permiso", 403);
  const peticion: PeticionComando = {
    conexion: { control: String(entrada.conexion?.control ?? ""), senal: String(entrada.conexion?.senal ?? ""), ...(entrada.conexion?.subcontrol ? { subcontrol: String(entrada.conexion.subcontrol) } : {}) },
    cadena: Array.isArray(entrada.cadena) ? entrada.cadena.map(String) : [],
    ruta: Array.isArray(entrada.ruta) ? entrada.ruta.map((x) => (typeof x === "number" ? x : String(x))) : [],
  };
  const a = autorizarComando(pagina, rol, peticion, ["guardarFichero"]);
  if (!a.ok) return no(a.motivo, "permiso", 403);
  const tabla = String(a.instruccion.tabla ?? "");
  const campo = String(a.instruccion.campo ?? "");
  const t = tablaEsquema(app, tabla);
  const def = t?.campos.find((c) => c.id === campo);
  if (!t || !def) return no(`El campo ${tabla}.${campo} no existe`, "definicion");
  if (!TIPOS_FICHERO.has(def.tipo)) return no(`${campo} no es un campo objeto o imagen`, "definicion");

  const f = comoFichero(entrada.fichero);
  if (!f) return no("Eso no es un fichero", "valor");
  const base64 = f.datos.slice(f.datos.indexOf(",") + 1);
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return no("El fichero no está bien codificado", "valor");
  if (Math.floor((base64.length * 3) / 4) > MAX_FICHERO) return no("El fichero pasa de 10 MB", "tamano", 413);
  const clave = entrada.clave;
  if ((typeof clave !== "string" && typeof clave !== "number") || clave === "") return no("La clave del registro está vacía", "valor");

  const permiso = limites.escrituras.intentar(`${app.app.id}|${sesion.usuario.id || `rol:${rol}`}`);
  if (!permiso.ok) return no(`Demasiadas grabaciones seguidas. Espera ${textoEspera(permiso.esperaSegundos)}`, "limite", 429);
  try {
    const ctx = { usuario: { rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre }, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria };
    // La API admite el binario en base64 con el prefijo «data:…;base64,» (VELNEO-APIREST-INSTANCIA-V38 §6).
    await clienteVelneo(app, rol, ctx).tablas.modificar(tabla, claveDe(t, clave), { [campo]: f.datos });
    return json({ ok: true });
  } catch (e) {
    return json({ ok: false, mensaje: mensajeError(e, "No se pudo guardar el fichero"), codigo: codigoError(e) ?? "error" }, 200);
  }
}

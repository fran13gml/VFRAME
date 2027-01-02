/**
 * Agentes y despliegues en la nube (N2, NUBE-MINIMA.md §13). Lo que se guarda: nombre, huellas de la credencial y de
 * los códigos, qué app va en qué subdominio y qué versión debe tener, y lo que informa cada agente. Nunca claves de
 * Velneo: esas solo viven en el servidor del cliente.
 */
import "server-only";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { enContexto, enEspacio } from "../postgres/bd";

const huella = (t: string) => createHash("sha256").update(t).digest();
export const MINUTOS_CODIGO = 10;
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I: se dicta sin dudas

/** Código de emparejar legible: «ABCD-EFGH-JKLM» (60 bits). */
function nuevoCodigo(): string {
  const b = randomBytes(12);
  const s = [...b].map((x) => ALFABETO[x % ALFABETO.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
const normalizarCodigo = (c: string) => String(c ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export const hostValido = (h: string) => /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(h);

export async function crearCodigo(espacio: string, nombre: string, por: string | null): Promise<string> {
  const codigo = nuevoCodigo();
  await enEspacio(espacio, (c) =>
    c.query("INSERT INTO emparejamientos (huella, espacio, nombre, por, caduca) VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))", [huella(normalizarCodigo(codigo)), espacio, nombre.trim().slice(0, 80) || "Agente", por, MINUTOS_CODIGO]),
  );
  return codigo;
}

/** Canjea un código (una sola vez, antes de que caduque): crea el agente y su credencial. */
export async function emparejar(codigo: string, runtime: string): Promise<{ agente: string; credencial: string; espacio: string; espacioNombre: string; nombre: string } | null> {
  const h = huella(normalizarCodigo(codigo));
  return enContexto({}, async (c) => {
    const e = (await c.query<{ espacio: string; nombre: string }>("UPDATE emparejamientos SET usado = now() WHERE huella = $1 AND usado IS NULL AND caduca > now() RETURNING espacio, nombre", [h])).rows[0];
    if (!e) return null;
    const agente = randomUUID();
    const credencial = randomBytes(32).toString("base64url");
    await c.query("SELECT set_config('vframe.espacio', $1, true)", [e.espacio]);
    await c.query("INSERT INTO agentes (espacio, id, nombre, runtime, visto) VALUES ($1, $2, $3, $4, now())", [e.espacio, agente, e.nombre, runtime.slice(0, 40) || null]);
    await c.query("INSERT INTO credenciales_agente (huella, espacio, agente) VALUES ($1, $2, $3)", [huella(credencial), e.espacio, agente]);
    const nombreEspacio = (await c.query<{ nombre: string }>("SELECT nombre FROM espacios WHERE id = $1", [e.espacio])).rows[0]?.nombre ?? "";
    return { agente, credencial, espacio: e.espacio, espacioNombre: nombreEspacio, nombre: e.nombre };
  });
}

export async function agenteDeCredencial(credencial: string | null | undefined): Promise<{ espacio: string; agente: string } | null> {
  if (!credencial || credencial.length < 30 || credencial.length > 100) return null;
  return enContexto({}, async (c) => (await c.query<{ espacio: string; agente: string }>("SELECT espacio, agente FROM credenciales_agente WHERE huella = $1", [huella(credencial)])).rows[0] ?? null);
}

export interface InformeAgente {
  app: string;
  actual: number | null;
  guardadas: number[];
  sinEnv: boolean;
  error: string | null;
  /** Correos de la app (solo cifras y el tipo del último error: nunca contenido ni direcciones). */
  correos?: { enviados: number; errores: number; reintentos: number; ultimoError: string | null; sinServidor: boolean };
}

const TIPOS_ERROR_CORREO = ["plantilla", "direcciones", "formula", "datos", "registro", "informe", "servidor", "velneo"];
const cifra = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? Math.min(n, 1e9) : 0);

export interface Agente {
  id: string;
  nombre: string;
  creado: string;
  visto: string | null;
  runtime: string | null;
  informe: InformeAgente[];
  despliegues: { app: string; host: string; version: number | null }[];
}

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

export async function listarAgentes(espacio: string): Promise<Agente[]> {
  return enEspacio(espacio, async (c) => {
    const a = await c.query<{ id: string; nombre: string; creado: Date; visto: Date | null; runtime: string | null; informe: InformeAgente[] }>("SELECT id, nombre, creado, visto, runtime, informe FROM agentes WHERE espacio = $1 ORDER BY nombre", [espacio]);
    const d = await c.query<{ agente: string; app: string; host: string; version: number | null }>("SELECT agente, app, host, version FROM despliegues WHERE espacio = $1 ORDER BY app", [espacio]);
    return a.rows.map((x) => ({ id: x.id, nombre: x.nombre, creado: iso(x.creado)!, visto: iso(x.visto), runtime: x.runtime, informe: x.informe ?? [], despliegues: d.rows.filter((y) => y.agente === x.id).map(({ agente: _a, ...r }) => r) }));
  });
}

export async function quitarAgente(espacio: string, id: string): Promise<boolean> {
  return enEspacio(espacio, async (c) => ((await c.query("DELETE FROM agentes WHERE espacio = $1 AND id = $2", [espacio, id])).rowCount ?? 0) > 0);
}

export async function ponerDespliegue(espacio: string, agente: string, app: string, host: string, version: number | null): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const h = host.trim().toLowerCase().replace(/\.$/, "");
  if (!hostValido(h)) return { ok: false, mensaje: "Escribe un subdominio válido (p. ej. pedidos.cliente.es)" };
  return enEspacio(espacio, async (c) => {
    if (!(await c.query("SELECT 1 FROM agentes WHERE espacio = $1 AND id = $2", [espacio, agente])).rowCount) return { ok: false as const, mensaje: "Ese agente no existe" };
    const otro = (await c.query<{ app: string }>("SELECT app FROM despliegues WHERE espacio = $1 AND agente = $2 AND host = $3 AND app <> $4", [espacio, agente, h, app])).rows[0];
    if (otro) return { ok: false as const, mensaje: `Ese subdominio ya lo usa «${otro.app}» en este agente` };
    await c.query(
      `INSERT INTO despliegues (espacio, agente, app, host, version) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (espacio, agente, app) DO UPDATE SET host = EXCLUDED.host, actualizado = now()`,
      [espacio, agente, app, h, version],
    );
    return { ok: true as const };
  });
}

export async function quitarDespliegue(espacio: string, agente: string, app: string): Promise<boolean> {
  return enEspacio(espacio, async (c) => ((await c.query("DELETE FROM despliegues WHERE espacio = $1 AND agente = $2 AND app = $3", [espacio, agente, app])).rowCount ?? 0) > 0);
}

/** La versión que deben tener los agentes de una app (todos, o uno). Devuelve a qué agentes afecta. */
export async function fijarVersion(espacio: string, app: string, version: number, agente?: string): Promise<string[]> {
  return enEspacio(espacio, async (c) =>
    (
      await c.query<{ agente: string }>("UPDATE despliegues SET version = $3, actualizado = now() WHERE espacio = $1 AND app = $2 AND ($4::uuid IS NULL OR agente = $4::uuid) RETURNING agente", [espacio, app, version, agente ?? null])
    ).rows.map((r) => r.agente),
  );
}

export async function desplieguesDeAgente(espacio: string, agente: string): Promise<{ app: string; host: string; version: number | null }[]> {
  return enEspacio(espacio, async (c) => (await c.query<{ app: string; host: string; version: number | null }>("SELECT app, host, version FROM despliegues WHERE espacio = $1 AND agente = $2 ORDER BY app", [espacio, agente])).rows);
}

/** Lo que informa el agente en cada vuelta (solo estructura: versiones y errores). */
export async function guardarInforme(espacio: string, agente: string, runtime: string, informe: InformeAgente[]): Promise<void> {
  const limpio = informe.slice(0, 200).map((i) => ({
    app: String(i.app).slice(0, 63),
    actual: Number.isInteger(i.actual) ? i.actual : null,
    guardadas: Array.isArray(i.guardadas) ? i.guardadas.filter((n) => Number.isInteger(n)).slice(-20) : [],
    sinEnv: !!i.sinEnv,
    error: i.error ? String(i.error).slice(0, 300) : null,
    ...(i.correos && typeof i.correos === "object"
      ? {
          correos: {
            enviados: cifra(i.correos.enviados),
            errores: cifra(i.correos.errores),
            reintentos: cifra(i.correos.reintentos),
            ultimoError: TIPOS_ERROR_CORREO.includes(String(i.correos.ultimoError)) ? String(i.correos.ultimoError) : null,
            sinServidor: !!i.correos.sinServidor,
          },
        }
      : {}),
  }));
  await enEspacio(espacio, (c) => c.query("UPDATE agentes SET visto = now(), runtime = $3, informe = $4 WHERE espacio = $1 AND id = $2", [espacio, agente, runtime.slice(0, 40) || null, JSON.stringify(limpio)]));
}

/**
 * Token de «Ayuda» de una app en un agente: se calcula (HMAC con la clave maestra), no se guarda. Cambia con cada
 * versión; la nube guarda solo su huella en canales_soporte (soporte/almacen.ts).
 */
export function tokenSoporteAgente(espacio: string, agente: string, app: string, version: number): string {
  const clave = process.env.VFRAME_CLAVE_MAESTRA;
  if (!clave) throw new Error("Falta VFRAME_CLAVE_MAESTRA");
  return createHmac("sha256", clave).update(`soporte|${espacio}|${agente}|${app}|${version}`).digest("base64url");
}
export const destinoAgente = (agente: string) => `agente:${agente}`;

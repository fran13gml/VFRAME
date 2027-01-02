/**
 * Acceso a Velneo desde el servidor (BFF). Las credenciales nunca salen de aquí.
 * Cada rol de app.json tiene su clave (perfil de seguridad en Velneo); el login usa otra aparte.
 */
import { fetchDeConexion } from "@velneo-builder/conector/certificado";
import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { crearCliente, type ClienteVelneo, type TablaEsquema } from "@velneo-builder/conector";
import type { AppEnEjecucion } from "./app";
import type { LlamarProceso } from "./login";
import { clienteMuestra } from "./muestra";
import { conReglas, reglasActivas } from "./reglas";
import { conAuditoria, destinoAuditoria } from "./auditoria";
import { limites, Ventana } from "./limites";

const SIN_LIMITE = new Ventana(Number.POSITIVE_INFINITY, 60_000);
import { conMemoria, type Memoria } from "./memoria";
import { campoClaveDurable, type ContextoValores } from "@velneo-builder/modelo";

const clientes = new Map<string, ClienteVelneo>();

const numero = (v: string | undefined, defecto: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : defecto;
};

/**
 * Plazo de la petición en curso (AUDITORIA-PROPUESTAS §2): todas las lecturas a Velneo de una misma página
 * (fuentes, indicadores, gráficos, líneas, combos) comparten un plazo total. Lo que no llegue a tiempo sale como
 * «no ha llegado a tiempo» en su bloque y el resto de la página se ve. `cache` de React lo hace por petición; fuera
 * de una (acciones, rutas de la API), cada llamada empieza su propio plazo.
 */
/** Memoria de lecturas de la petición en curso, una por cliente (clave de rol). Fuera de una petición, ninguna. */
const memoriasPeticion = cache(() => new WeakMap<ClienteVelneo, Memoria>());
function memoriaDe(c: ClienteVelneo): Memoria | null {
  try {
    const m = memoriasPeticion();
    let x = m.get(c);
    if (!x) m.set(c, (x = new Map()));
    return x;
  } catch {
    return null;
  }
}

/** Plazo propio de la petición (informes: leen muchas páginas de Velneo). Se pide antes de la primera llamada. */
const plazoPropio = cache(() => ({ ms: 0 }));
const plazoPeticion = cache(() => Date.now() + (plazoPropio().ms || numero(process.env.VFRAME_PLAZO_PAGINA_MS, 8000)));

/** Esta petición es un informe: su plazo total es VFRAME_PLAZO_INFORME_MS (60 s por defecto), no el de una página. */
export function usarPlazoDeInforme(): void {
  try {
    plazoPropio().ms = numero(process.env.VFRAME_PLAZO_INFORME_MS, 60_000);
  } catch {
    /* fuera de una petición: cada llamada tiene su plazo */
  }
}

function cliente(app: AppEnEjecucion, envClave: string, descripcion: string): ClienteVelneo {
  // Primero el .env de la app; si no, el entorno del proceso (agente configurado por variables).
  const url = app.env.VELNEO_URL ?? process.env.VELNEO_URL;
  const credencial = app.env[envClave] ?? process.env[envClave];
  if (!url) throw new Error("Falta VELNEO_URL (en el .env de la app o en el entorno)");
  if (!credencial) throw new Error(`Falta la variable ${envClave} con la clave ${descripcion}`);
  // La huella de la clave en la llave de la caché: dos apps con la misma dirección y distinta clave no comparten cliente.
  const clave = `${url}|${envClave}|${createHash("sha256").update(credencial).digest("hex").slice(0, 16)}`;
  let c = clientes.get(clave);
  if (!c) {
    c = crearCliente({
      url,
      credencial,
      plazo: plazoPeticion,
      plazoLecturaMs: numero(process.env.VFRAME_PLAZO_LECTURA_MS, 10_000),
      // Certificado del vServer solo para esta conexión (conector/certificado): primero el .env de la app, luego el entorno.
      ...(() => {
        const g = fetchDeConexion({ ...process.env, ...app.env });
        return g ? { fetch: g } : {};
      })(),
      cortacircuitos: { umbral: numero(process.env.VFRAME_CORTACIRCUITOS_FALLOS, 5), esperaMs: numero(process.env.VFRAME_CORTACIRCUITOS_ESPERA_MS, 10_000) },
      alPeticion: process.env.NODE_ENV === "production" ? undefined : (t) => console.log(`[velneo] ${t.metodo} ${t.ruta} → ${t.status} (${t.ms} ms)`),
    } as Parameters<typeof crearCliente>[0]);
    clientes.set(clave, c);
  }
  return c;
}

/**
 * Cliente con la clave del rol activo de la sesión, la auditoría de escrituras y las REGLAS DE DATOS de la app ya aplicadas (lib/reglas.ts):
 * `ctx` (usuario y sesión) da sus valores. No hay otra forma de llegar a Velneo con datos: nadie se las salta.
 */
/**
 * `enBloque`: para escrituras masivas («Interfaz: Procesar»). Cada escritura se audita igual, pero el límite de
 * escrituras por usuario lo cuenta quien llama, una vez por bloque de 500 (como un alta masiva), no una por ficha.
 */
export function clienteVelneo(app: AppEnEjecucion, rolId: string, ctx: ContextoValores, o: { enBloque?: boolean } = {}): ClienteVelneo {
  // Lienzo de diseño: datos de muestra, sin llamar a Velneo (salvo que el diseñador pida los reales).
  if (app.diseno && app.diseno.datos !== "reales") return clienteMuestra(app, app.diseno.datos);
  const rol = app.app.roles.find((r) => r.id === rolId);
  if (!rol) throw new Error(`El rol "${rolId}" no existe en app.json`);
  const base = cliente(app, rol.apiKeyEnv, `del rol "${rol.id}"`);
  // De dentro afuera: memoria de la petición (lecturas iguales, una vez), reglas de datos, auditoría y límites.
  const conRegla = conReglas(conMemoria(base, memoriaDe(base)), reglasActivas(app.app, rolId, ctx, app.esquema?.tablas));
  // Por fuera, el registro de quién cambia qué y el límite de escrituras por usuario (lib/auditoria.ts).
  const quien = { app: app.app.id, usuario: String(ctx.usuario?.id ?? ""), rol: rolId };
  return o.enBloque ? conAuditoria(conRegla, quien, destinoAuditoria(), { escrituras: SIN_LIMITE, procesos: limites.procesos }) : conAuditoria(conRegla, quien);
}

/** Reglas de datos activas para el rol (en el lienzo con datos de muestra, ninguna: no hay datos reales). */
export function reglasDe(app: AppEnEjecucion, rolId: string, ctx: ContextoValores) {
  return app.diseno && app.diseno.datos !== "reales" ? new Map() : reglasActivas(app.app, rolId, ctx, app.esquema?.tablas);
}

/**
 * Cliente «de sistema» con la clave de un rol, SIN reglas de datos de usuario ni auditoría por usuario: para el
 * cartero de los correos, que no tiene sesión (lee la bandeja de salida y el registro que eligió Velneo o la web).
 */
export function clienteSistema(app: AppEnEjecucion, rolId: string): ClienteVelneo {
  const rol = app.app.roles.find((r) => r.id === rolId);
  if (!rol) throw new Error(`El rol "${rolId}" no existe en app.json`);
  return cliente(app, rol.apiKeyEnv, `del rol "${rol.id}" (correos)`);
}

/** Ejecuta procesos de login con la clave del perfil de login (solo puede ejecutar FWK_LOGIN*). */
export function llamarLogin(app: AppEnEjecucion): LlamarProceso {
  if (!app.app.login) throw new Error("La app no tiene login (app.json › login)");
  // Sin clave propia, la del rol principal (mismo enganche en vServer que los datos).
  const env = app.app.login.apiKeyEnv ?? app.app.roles[0]!.apiKeyEnv;
  const c = cliente(app, env, app.app.login.apiKeyEnv ? "del perfil de login" : `del rol principal "${app.app.roles[0]!.id}" (usada también para el login)`);
  return async (proceso, argumentos) => (await c.procesos.ejecutar(proceso, argumentos)).variables;
}

export function tablaEsquema(app: AppEnEjecucion, tabla: string): TablaEsquema | undefined {
  return app.esquema?.tablas.find((t) => t.id === tabla);
}

/** Campo con el que identificar registros de forma durable (ver modelo › campoClaveDurable). */
export function campoClave(t: TablaEsquema | undefined): string | null {
  return campoClaveDurable(t);
}

/**
 * «Probar conexión» de una app (AUDITORIA-PROPUESTAS §10): la conexión de su .env paso a paso, y además lo que solo
 * se sabe con la definición de la app:
 *   · cada rol: su clave en el .env, que Velneo la acepta y qué permisos ha PERDIDO respecto al esquema guardado
 *     (el validador comprueba las páginas contra el esquema guardado; si Velneo ya no da un permiso, la app fallará);
 *   · el login: que su clave puede ejecutar FWK_LOGIN_INICIO, FWK_LOGIN, FWK_SESION_VALIDA (y el proceso de sesión).
 * Las claves se leen del .env de la app, en el servidor del editor, y no salen de aquí.
 */
import "server-only";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crearCliente, cuenta, diagnosticarConexion, importarEsquema, leerOpenApi, VelneoError, type EsquemaLock, type PermisosRol, type ResultadoDiagnostico } from "@velneo-builder/conector";
import { carpetaDe } from "./apps";

export interface ComprobacionRol {
  id: string;
  nombre: string;
  estado: "ok" | "aviso" | "error";
  mensaje: string;
  /** Permisos del esquema guardado que Velneo ya no da a esta clave. */
  perdidos: string[];
}

export interface DiagnosticoApp {
  ok: boolean;
  /** No se ha podido ni empezar (falta el .env, la dirección…). */
  sinEmpezar?: string;
  conexion: ResultadoDiagnostico | null;
  /** El .env desactiva la comprobación del certificado (solo pruebas). */
  certificadoSinComprobar: boolean;
  roles: ComprobacionRol[];
  login: { estado: "ok" | "aviso" | "error"; mensaje: string } | null;
}

interface AppMinima {
  roles: { id: string; nombre: string; apiKeyEnv: string }[];
  login?: { apiKeyEnv?: string };
  sesion?: { variables?: Record<string, unknown>; inicio?: string };
}

/** KEY=valor por línea; # comentarios; comillas opcionales. */
export function leerEnv(texto: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const linea of texto.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(linea);
    if (!m) continue;
    let v = m[2]!.trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]!] = v;
  }
  return out;
}

const VERBOS_ESCRITURA = new Set(["POST", "PATCH", "PUT", "DELETE"]);

/** Lo que el esquema guardado dice que el rol puede usar y Velneo ya no le da. */
export function permisosPerdidos(guardado: PermisosRol | undefined, actual: Omit<PermisosRol, "etag">): string[] {
  if (!guardado) return [];
  const out: string[] = [];
  for (const [tabla, verbos] of Object.entries(guardado.tablas)) {
    const ahora = new Set(actual.tablas[tabla] ?? []);
    if (!ahora.size) out.push(`tabla ${tabla}`);
    else {
      if (verbos.includes("GET") && !ahora.has("GET")) out.push(`leer ${tabla}`);
      const faltan = verbos.filter((v) => VERBOS_ESCRITURA.has(v) && !ahora.has(v));
      if (faltan.length) out.push(`${faltan.join("/")} en ${tabla}`);
    }
  }
  for (const p of guardado.procesos) if (!actual.procesos.includes(p)) out.push(`proceso ${p}`);
  for (const b of guardado.busquedas) if (!actual.busquedas.includes(b)) out.push(`búsqueda ${b}`);
  return out;
}

async function permisosDe(url: string, clave: string, f?: typeof fetch): Promise<Omit<PermisosRol, "etag">> {
  const c = crearCliente({ url, credencial: clave, timeoutMs: 30_000, reintentos: 0, cortacircuitos: false, ...(f ? { fetch: f } : {}) });
  return leerOpenApi(await c.http.json("GET", "openapi.json")).permisos;
}

const textoFallo = (e: unknown) =>
  e instanceof VelneoError ? (e.status === 401 ? "Velneo no acepta esta clave" : e.status === 403 ? "Esta clave es de otra ruta o la IP no está permitida" : e.mensaje) : e instanceof Error ? e.message : String(e);

export async function diagnosticarApp(id: string, f?: typeof fetch): Promise<DiagnosticoApp> {
  const dir = carpetaDe(id);
  const vacio = (sinEmpezar: string): DiagnosticoApp => ({ ok: false, sinEmpezar, conexion: null, certificadoSinComprobar: false, roles: [], login: null });
  if (!existsSync(join(dir, ".env"))) return vacio("Esta app no tiene .env (la conexión de desarrollo). Créalo en su carpeta con VELNEO_URL y la clave de cada rol");
  const env = leerEnv(readFileSync(join(dir, ".env"), "utf8"));
  const app = JSON.parse(readFileSync(join(dir, "app.json"), "utf8")) as AppMinima;
  const esquema = existsSync(join(dir, "esquema.lock.json")) ? (JSON.parse(readFileSync(join(dir, "esquema.lock.json"), "utf8")) as EsquemaLock) : null;
  const url = env.VELNEO_URL;
  if (!url) return vacio("Falta VELNEO_URL en el .env de la app");
  const principal = app.roles[0];
  if (!principal) return vacio("La app no tiene roles");
  const certificadoSinComprobar = env.NODE_TLS_REJECT_UNAUTHORIZED === "0";
  // Como la vista previa: con el certificado de pruebas, sin comprobarlo (afecta al proceso del editor; deuda conocida).
  if (certificadoSinComprobar) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const clavePrincipal = env[principal.apiKeyEnv] ?? "";
  if (!clavePrincipal) return { ...vacio(`Falta ${principal.apiKeyEnv} en el .env (la clave del rol «${principal.nombre}»)`), certificadoSinComprobar };

  const conexion = await diagnosticarConexion({ url, credencial: clavePrincipal, ...(f ? { fetch: f } : {}) });
  const res: DiagnosticoApp = { ok: conexion.ok, conexion, certificadoSinComprobar, roles: [], login: null };
  if (!conexion.ok) return res;

  // Cada rol: su clave y sus permisos frente al esquema guardado.
  const cache = new Map<string, Promise<Omit<PermisosRol, "etag">>>();
  if (conexion.permisos) cache.set(clavePrincipal, Promise.resolve(conexion.permisos));
  const permisos = (clave: string) => {
    let p = cache.get(clave);
    if (!p) cache.set(clave, (p = permisosDe(url, clave, f)));
    return p;
  };
  for (const rol of app.roles) {
    const clave = env[rol.apiKeyEnv];
    const base = { id: rol.id, nombre: rol.nombre, perdidos: [] as string[] };
    if (!clave) {
      res.roles.push({ ...base, estado: "error", mensaje: `Falta ${rol.apiKeyEnv} en el .env` });
      continue;
    }
    try {
      const actual = await permisos(clave);
      const guardado = esquema?.roles[rol.id];
      const perdidos = permisosPerdidos(guardado, actual);
      const nT = Object.keys(actual.tablas).length;
      if (!guardado) res.roles.push({ ...base, estado: "aviso", mensaje: `${cuenta(nT, "tabla", "tablas")}. El esquema guardado no tiene sus permisos: vuelve a importarlo para que el editor los compruebe` });
      else if (perdidos.length) res.roles.push({ ...base, perdidos, estado: "error", mensaje: `Velneo ya no le da ${perdidos.length} ${perdidos.length === 1 ? "permiso" : "permisos"} que tiene el esquema guardado. Revisa su perfil en vAdmin o vuelve a importar el esquema para ver qué páginas afecta` });
      else res.roles.push({ ...base, estado: "ok", mensaje: `${cuenta(nT, "tabla", "tablas")}, ${cuenta(actual.procesos.length, "proceso", "procesos")} y ${cuenta(actual.busquedas.length, "búsqueda", "búsquedas")}, como en el esquema guardado` });
    } catch (e) {
      res.roles.push({ ...base, estado: "error", mensaje: textoFallo(e) });
    }
  }

  // Login: los procesos que la pantalla de entrada necesita, con su clave.
  if (app.login) {
    const env1 = app.login.apiKeyEnv ?? principal.apiKeyEnv;
    const clave = env[env1];
    const necesarios = ["FWK_LOGIN_INICIO", "FWK_LOGIN", "FWK_SESION_VALIDA", ...(Object.keys(app.sesion?.variables ?? {}).length ? [app.sesion?.inicio ?? "FWK_SESION_INICIO"] : [])];
    if (!clave) res.login = { estado: "error", mensaje: `Falta ${env1} en el .env (la clave del login)` };
    else
      try {
        const p = await permisos(clave);
        const faltan = necesarios.filter((x) => !p.procesos.includes(x));
        res.login = faltan.length
          ? { estado: "error", mensaje: `Con su clave no se pueden ejecutar: ${faltan.join(", ")}. Nadie podrá entrar hasta que el perfil los permita (o existan en la solución)` }
          : { estado: "ok", mensaje: `Puede ejecutar ${necesarios.join(", ")}` };
      } catch (e) {
        res.login = { estado: "error", mensaje: textoFallo(e) };
      }
  }
  res.ok = conexion.ok && res.roles.every((r) => r.estado !== "error") && res.login?.estado !== "error";
  return res;
}

export type ResultadoActualizarEsquema = { ok: true; esquema: EsquemaLock; cambios: string[] } | { ok: false; mensaje: string };

/**
 * «Actualizar esquema» (GENERADOR-IA.md §8): vuelve a leer de Velneo tablas, procesos, búsquedas y los permisos de
 * cada rol, con las claves del .env de la app, y guarda esquema.lock.json. Diseño: VELNEO_KEY_DISENO si existe; si
 * no, la clave del primer rol. Devuelve en palabras lo que ha cambiado.
 */
export async function actualizarEsquema(id: string, f?: typeof fetch): Promise<ResultadoActualizarEsquema> {
  const dir = carpetaDe(id);
  if (!existsSync(join(dir, ".env"))) return { ok: false, mensaje: "Esta app no tiene .env (la conexión de desarrollo)" };
  const env = leerEnv(readFileSync(join(dir, ".env"), "utf8"));
  const app = JSON.parse(readFileSync(join(dir, "app.json"), "utf8")) as AppMinima;
  const url = env.VELNEO_URL;
  if (!url) return { ok: false, mensaje: "Falta VELNEO_URL en el .env de la app" };
  const principal = app.roles[0];
  const claveDiseno = env.VELNEO_KEY_DISENO || (principal ? env[principal.apiKeyEnv] : "");
  if (!claveDiseno) return { ok: false, mensaje: `Falta la clave de diseño (VELNEO_KEY_DISENO o ${principal?.apiKeyEnv ?? "la del primer rol"}) en el .env` };
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === "0") process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const nuevo = (clave: string) => crearCliente({ url, credencial: clave, timeoutMs: 60_000, reintentos: 0, ...(f ? { fetch: f } : {}) });
  const ruta = join(dir, "esquema.lock.json");
  const anterior = existsSync(ruta) ? (JSON.parse(readFileSync(ruta, "utf8")) as EsquemaLock) : undefined;
  const roles: Record<string, ReturnType<typeof nuevo>> = {};
  for (const r of app.roles) if (env[r.apiKeyEnv]) roles[r.id] = nuevo(env[r.apiKeyEnv]!);
  let esquema: EsquemaLock;
  try {
    esquema = await importarEsquema({ diseno: nuevo(claveDiseno), roles, anterior });
  } catch (e) {
    return { ok: false, mensaje: textoFallo(e) };
  }
  // Escritura atómica: un esquema a medias rompería la validación de todo.
  writeFileSync(`${ruta}.tmp`, `${JSON.stringify(esquema, null, 2)}\n`, "utf8");
  renameSync(`${ruta}.tmp`, ruta);
  // Lo que no se pudo leer esta vez (se conserva lo de antes): se dice, para que no parezca que la tabla se ha ido.
  const porMotivo = new Map<string, string[]>();
  for (const a of esquema.avisos)
    if (a.codigo === "SCHEMA_ILEGIBLE" || a.codigo === "ESTATICA_ILEGIBLE") {
      const motivo = a.mensaje.replace(/ \(se conserva[^)]*\)$/, "");
      porMotivo.set(motivo, [...(porMotivo.get(motivo) ?? []), a.objeto]);
    }
  const aviso = [...porMotivo].map(([motivo, ids]) => `No se pudieron leer ${ids.length === 1 ? "esta tabla" : `estas ${ids.length} tablas`} («${motivo}»); se conserva lo anterior y se reintentará la próxima vez: ${ids.join(", ")}`);
  return { ok: true, esquema, cambios: [...aviso, ...diferenciasEsquema(anterior, esquema)] };
}

/** Lo que ha cambiado entre dos esquemas, en frases cortas. */
export function diferenciasEsquema(a: EsquemaLock | undefined, b: EsquemaLock): string[] {
  if (!a) return [`${cuenta(b.tablas.length, "tabla", "tablas")}, ${cuenta(b.procesos.length, "proceso", "procesos")} y ${cuenta(b.busquedas.length, "búsqueda", "búsquedas")}`];
  const out: string[] = [];
  const dif = (que: string, x: string[], y: string[], femenino = false) => {
    const nuevos = [...new Set(y.filter((i) => !x.includes(i)))];
    const idos = [...new Set(x.filter((i) => !y.includes(i)))];
    if (nuevos.length) out.push(`${que} ${femenino ? "nuevas" : "nuevos"}: ${nuevos.join(", ")}`);
    if (idos.length) out.push(`${que} que ya no están: ${idos.join(", ")}`);
  };
  dif("Tablas", a.tablas.map((t) => t.id), b.tablas.map((t) => t.id), true);
  dif("Procesos", a.procesos.map((p) => p.id), b.procesos.map((p) => p.id));
  dif("Búsquedas", a.busquedas.map((p) => p.id), b.busquedas.map((p) => p.id), true);
  for (const t of b.tablas) {
    const v = a.tablas.find((x) => x.id === t.id);
    if (!v) continue;
    dif(`Campos de ${t.id}`, v.campos.map((c) => c.id), t.campos.map((c) => c.id));
    dif(`Índices de ${t.id}`, v.indices.map((c) => c.id), t.indices.map((c) => c.id));
  }
  for (const [rol, p] of Object.entries(b.roles)) {
    const q = a.roles[rol];
    if (!q) continue;
    const ya = (x: string[], y: string[]) => [...new Set(y.filter((i) => !x.includes(i)))];
    const ejec = [...ya(q.procesos, p.procesos), ...ya(q.busquedas, p.busquedas)];
    const quitados = [...ya(p.procesos, q.procesos), ...ya(p.busquedas, q.busquedas)];
    if (ejec.length) out.push(`${rol} ahora puede ejecutar: ${ejec.join(", ")}`);
    if (quitados.length) out.push(`${rol} ya no puede ejecutar: ${quitados.join(", ")}`);
    for (const [t, v] of Object.entries(p.tablas)) {
      const nuevos = v.filter((x) => !(q.tablas[t] ?? []).includes(x));
      if (nuevos.length) out.push(`${rol} ahora puede ${nuevos.join("/")} en ${t}`);
    }
  }
  return out.length ? out : ["Nada ha cambiado en Velneo"];
}

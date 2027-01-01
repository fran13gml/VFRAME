/**
 * «Probar conexión» de una app (AUDITORIA-PROPUESTAS §10): la conexión de su .env paso a paso, y además lo que solo
 * se sabe con la definición de la app:
 *   · cada rol: su clave en el .env, que Velneo la acepta y qué permisos ha PERDIDO respecto al esquema guardado
 *     (el validador comprueba las páginas contra el esquema guardado; si Velneo ya no da un permiso, la app fallará);
 *   · el login: que su clave puede ejecutar FWK_LOGIN_INICIO, FWK_LOGIN, FWK_SESION_VALIDA (y el proceso de sesión).
 * Las claves se leen del .env de la app, en el servidor del editor, y no salen de aquí.
 */
import "server-only";
import { fetchDeConexion, sinComprobar } from "@velneo-builder/conector/certificado";
import { crearCliente, cuenta, diagnosticarConexion, hayCambiosEnVelneo, importarEsquemaConResumen, leerOpenApi, VelneoError, type EsquemaLock, type PermisosRol, type ResultadoDiagnostico } from "@velneo-builder/conector";
import { Contexto, evaluarValor, fuenteDeCarga, Lista } from "@velneo-builder/modelo";
import { almacenes } from "./almacenes";
export { leerEnv } from "./env";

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
  login: { estado: "ok" | "aviso" | "error"; mensaje: string; /** Procesos del login que su clave no puede ejecutar. */ faltan?: string[] } | null;
}

interface AppMinima {
  roles: { id: string; nombre: string; apiKeyEnv: string }[];
  login?: { apiKeyEnv?: string };
  sesion?: { variables?: Record<string, unknown>; inicio?: string };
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
  const a = almacenes().app(id);
  const vacio = (sinEmpezar: string): DiagnosticoApp => ({ ok: false, sinEmpezar, conexion: null, certificadoSinComprobar: false, roles: [], login: null });
  const env = await a.secretos.leer();
  if (!env) return vacio("Esta app no tiene .env (la conexión de desarrollo). Créalo en su carpeta con VELNEO_URL y la clave de cada rol");
  const app = (await a.definicion.cargar()).app as unknown as AppMinima;
  const esquema = await a.esquema.leer();
  const url = env.VELNEO_URL;
  if (!url) return vacio("Falta VELNEO_URL en el .env de la app");
  const principal = app.roles[0];
  if (!principal) return vacio("La app no tiene roles");
  const certificadoSinComprobar = sinComprobar(env);
  // El certificado (propio, de pruebas o con VELNEO_CA) se trata solo en estas conexiones, no en todo el proceso.
  f ??= fetchDeConexion(env);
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
          ? { estado: "error", mensaje: `Con su clave no se pueden ejecutar: ${faltan.join(", ")}. Nadie podrá entrar hasta que el perfil los permita (o existan en la solución)`, faltan }
          : { estado: "ok", mensaje: `Puede ejecutar ${necesarios.join(", ")}`, faltan: [] };
      } catch (e) {
        res.login = { estado: "error", mensaje: textoFallo(e) };
      }
  }
  res.ok = conexion.ok && res.roles.every((r) => r.estado !== "error") && res.login?.estado !== "error";
  return res;
}

export type ResultadoActualizarEsquema =
  | { ok: true; esquema: EsquemaLock; cambios: string[]; sinCambios: boolean; segundos: number; releidas: number }
  | { ok: false; mensaje: string };

/** Lo que hace falta para leer el esquema de una app: clientes (diseño y roles) y el lock anterior. */
async function prepararLectura(id: string, f?: typeof fetch) {
  const a = almacenes().app(id);
  const env = await a.secretos.leer();
  if (!env) return { error: "Esta app no tiene .env (la conexión de desarrollo)" } as const;
  const app = (await a.definicion.cargar()).app as unknown as AppMinima;
  const url = env.VELNEO_URL;
  if (!url) return { error: "Falta VELNEO_URL en el .env de la app" } as const;
  const principal = app.roles[0];
  const claveDiseno = env.VELNEO_KEY_DISENO || (principal ? env[principal.apiKeyEnv] : "");
  if (!claveDiseno) return { error: `Falta la clave de diseño (VELNEO_KEY_DISENO o ${principal?.apiKeyEnv ?? "la del primer rol"}) en el .env` } as const;
  f ??= fetchDeConexion(env);
  const nuevo = (clave: string) => crearCliente({ url, credencial: clave, timeoutMs: 60_000, reintentos: 0, ...(f ? { fetch: f } : {}) });
  const anterior = (await a.esquema.leer()) ?? undefined;
  const roles: Record<string, ReturnType<typeof nuevo>> = {};
  for (const r of app.roles) if (env[r.apiKeyEnv]) roles[r.id] = nuevo(env[r.apiKeyEnv]!);
  return { diseno: nuevo(claveDiseno), roles, anterior, guardar: (e: EsquemaLock) => a.esquema.guardar(e) } as const;
}

/** Nombres de las variables del .env de la app que tienen valor (nunca los valores): ¿está puesta la clave del rol? */
export async function clavesPresentes(id: string): Promise<string[]> {
  const env = await almacenes().app(id).secretos.leer();
  if (!env) return [];
  return Object.keys(env).filter((k) => /^VELNEO_KEY_/.test(k) && !!env[k]);
}

/** Una comprobación en curso por app: el vigilante del editor no lanza dos a la vez. */
const enCurso = new Map<string, Promise<ResultadoActualizarEsquema>>();

/**
 * ¿Ha cambiado Velneo? Barato (~1 s con el inspector 1.2: fecha e historia de los proyectos, y el etag de los
 * permisos). null = no se puede saber así (sin .env, sin lock o inspector antiguo): el editor no vigila.
 */
export async function comprobarEsquema(id: string, f?: typeof fetch): Promise<boolean | null> {
  if (enCurso.has(id)) return false;
  const l = await prepararLectura(id, f);
  if ("error" in l) return null;
  try {
    return await hayCambiosEnVelneo({ diseno: l.diseno, roles: l.roles, anterior: l.anterior });
  } catch {
    return null;
  }
}

/**
 * «Actualizar esquema» (GENERADOR-IA.md §8): vuelve a leer de Velneo tablas, procesos, búsquedas y los permisos de
 * cada rol, con las claves del .env de la app, y guarda esquema.lock.json. Diseño: VELNEO_KEY_DISENO si existe; si
 * no, la clave del primer rol. Solo relee lo que ha cambiado (inspector 1.2); `forzar` lo relee todo.
 * Devuelve en palabras lo que ha cambiado.
 */
export function actualizarEsquema(id: string, f?: typeof fetch, forzar = false): Promise<ResultadoActualizarEsquema> {
  const ya = enCurso.get(id);
  if (ya) return ya;
  const p = actualizarEsquemaYa(id, f, forzar).finally(() => enCurso.delete(id));
  enCurso.set(id, p);
  return p;
}

async function actualizarEsquemaYa(id: string, f: typeof fetch | undefined, forzar: boolean): Promise<ResultadoActualizarEsquema> {
  const l = await prepararLectura(id, f);
  if ("error" in l) return { ok: false, mensaje: l.error! };
  const { anterior } = l;
  const t0 = Date.now();
  let r;
  try {
    r = await importarEsquemaConResumen({ diseno: l.diseno, roles: l.roles, anterior, forzar });
  } catch (e) {
    return { ok: false, mensaje: textoFallo(e) };
  }
  const segundos = Math.round((Date.now() - t0) / 100) / 10;
  const { esquema, resumen } = r;
  const tiempos = Object.entries(resumen.tiempos).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)} s`).join(", ");
  console.log(`[esquema] ${id}: ${resumen.sinCambios ? "sin cambios" : `${resumen.releidas.length} tablas releídas`} en ${segundos} s (${tiempos})`);
  if (resumen.sinCambios) return { ok: true, esquema, cambios: ["Nada ha cambiado en Velneo"], sinCambios: true, segundos, releidas: 0 };
  // El almacén lo escribe de una vez: un esquema a medias rompería la validación de todo.
  await l.guardar(esquema);
  // Lo que no se pudo leer esta vez (se conserva lo de antes): se dice, para que no parezca que la tabla se ha ido.
  const porMotivo = new Map<string, string[]>();
  for (const a of esquema.avisos)
    if (a.codigo === "SCHEMA_ILEGIBLE" || a.codigo === "ESTATICA_ILEGIBLE") {
      const motivo = a.mensaje.replace(/ \(se conserva[^)]*\)$/, "");
      porMotivo.set(motivo, [...(porMotivo.get(motivo) ?? []), a.objeto]);
    }
  const aviso = [...porMotivo].map(([motivo, ids]) => `No se pudieron leer ${ids.length === 1 ? "esta tabla" : `estas ${ids.length} tablas`} («${motivo}»); se conserva lo anterior y se reintentará la próxima vez: ${ids.join(", ")}`);
  const sinInspectorRapido = esquema.inspector && !/^1\.([2-9]|\d\d)/.test(esquema.inspector.contrato) ? ["Pega FWK_INSPECTOR.js 1.2 en Velneo: así solo se relee lo que cambia y el editor lo vigila solo"] : [];
  return { ok: true, esquema, cambios: [...aviso, ...diferenciasEsquema(anterior, esquema), ...sinInspectorRapido], sinCambios: false, segundos, releidas: resumen.releidas.length };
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

/** Resultado de «Medir» una lista reutilizable (LISTAS-OBJETO §6): cuánto trae su carga y cuánto tarda. */
export type MedidaLista =
  | { ok: true; registros: number; exacto: boolean; ms: number; llamadas: number; nota?: string; muestra: Record<string, unknown>[]; campos: string[] }
  | { ok: false; mensaje: string };

/**
 * Mide la carga (principal o de una vista) de una lista con la clave de diseño: una llamada con límite 5, que
 * devuelve el total y una muestra. Las entradas de la lista se dejan vacías (sus filtros se omiten, como en Velneo
 * con un valor vacío). La muestra solo se ve en el editor: nunca se envía a la IA.
 */
export async function medirLista(id: string, listaCruda: unknown, vista: string | null, f?: typeof fetch): Promise<MedidaLista> {
  const r = Lista.safeParse(listaCruda);
  if (!r.success) return { ok: false, mensaje: "La lista no es válida: corrige los problemas antes de medir" };
  const lista = r.data;
  const carga = vista ? lista.vistas.find((v) => v.id === vista)?.carga : lista.carga;
  if (!carga) return { ok: false, mensaje: `No existe la vista ${vista}` };
  if (carga.modo === "busqueda") return { ok: false, mensaje: "Las cargas con una búsqueda de Velneo se miden en la vista previa (necesitan sus variables)" };
  const l = await prepararLectura(id, f);
  if ("error" in l) return { ok: false, mensaje: l.error ?? "Sin conexión" };
  const fuente = fuenteDeCarga(lista, carga, {});
  if (fuente.tipo !== "lista") return { ok: false, mensaje: "Carga no medible" };
  const ctx = { usuario: { rol: "diseno" } };
  const filtros = fuente.filtros
    .map((x) => {
      if (x.op === "empty" || x.op === "notEmpty") return { campo: x.campo, op: x.op };
      if (x.op === "between" && Array.isArray(x.valor)) {
        const a = evaluarValor(x.valor[0], ctx);
        const b = evaluarValor(x.valor[1], ctx);
        return a === undefined || a === null || a === "" || b === undefined || b === null || b === "" ? null : { campo: x.campo, op: "between", valor: [a, b] };
      }
      const v = evaluarValor(x.valor as string, ctx);
      return v === undefined || v === null || v === "" ? null : { campo: x.campo, op: x.op, valor: v };
    })
    .filter((x) => x !== null) as Parameters<typeof l.diseno.tablas.listar>[1] extends infer O ? (O extends { filtros?: infer F } ? F : never) : never;
  const campos = [...new Set([lista.campoClave, ...lista.columnas.map((c) => (typeof c === "string" ? c : c.campo))].filter((c): c is string => !!c && !c.includes(".")))];
  const t0 = Date.now();
  try {
    const p = await l.diseno.tablas.listar(lista.tabla, { campos, orden: fuente.orden, filtros, limite: 5, offset: 0 });
    const ms = Date.now() - t0;
    return {
      ok: true,
      registros: p.total ?? p.registros.length,
      exacto: p.totalExacto !== false,
      ms,
      llamadas: fuente.esperarBusqueda ? 0 : 1,
      ...(fuente.esperarBusqueda ? { nota: "Buscar primero: al abrirse no llama a Velneo; esto es lo que traería sin filtrar" } : {}),
      muestra: p.registros as Record<string, unknown>[],
      campos,
    };
  } catch (e) {
    return { ok: false, mensaje: e instanceof VelneoError ? e.message : String(e) };
  }
}

/**
 * Cuántos registros entran en un contexto (con la clave de diseño, una llamada con límite 1). Si espera un campo
 * nuevo o un valor por elegir, no se llama a Velneo.
 */
export async function medirContexto(id: string, crudo: unknown, f?: typeof fetch): Promise<{ ok: true; registros: number; exacto: boolean; ms: number } | { ok: false; mensaje: string }> {
  const r = Contexto.safeParse(crudo);
  if (!r.success) return { ok: false, mensaje: "El contexto no es válido" };
  const c = r.data;
  if (c.revisar.length) return { ok: false, mensaje: "Primero resuelve lo que queda por revisar" };
  const l = await prepararLectura(id, f);
  if ("error" in l) return { ok: false, mensaje: l.error ?? "Sin conexión" };
  const ctx = { usuario: { rol: "diseno" } };
  const filtros = c.filtros.flatMap((x): unknown[] => {
    if (x.op === "empty" || x.op === "notEmpty") return [{ campo: x.campo, op: x.op }];
    const v = typeof x.valor === "string" ? evaluarValor(x.valor, ctx) : x.valor;
    return v === undefined || v === null || v === "" ? [] : [{ campo: x.campo, op: x.op, valor: v }];
  }) as unknown as Parameters<typeof l.diseno.tablas.listar>[1] extends infer O ? (O extends { filtros?: infer F } ? F : never) : never;
  const t0 = Date.now();
  try {
    const p = await l.diseno.tablas.listar(c.tabla, { campos: [], filtros, limite: 1, offset: 0 });
    return { ok: true, registros: p.total ?? p.registros.length, exacto: p.totalExacto !== false, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, mensaje: e instanceof VelneoError ? e.message : String(e) };
  }
}

/**
 * Valores de un maestro que casan con un texto (para elegir «qué familia es la de EPIS»). Con la clave de diseño;
 * los registros solo se enseñan en el editor y nunca se envían a la IA.
 */
export async function valoresMaestro(id: string, tabla: string, texto: string, f?: typeof fetch): Promise<{ ok: true; valores: { valor: string; texto: string }[] } | { ok: false; mensaje: string }> {
  if (!/^[A-Za-z0-9_]+$/.test(tabla)) return { ok: false, mensaje: "Tabla no válida" };
  const l = await prepararLectura(id, f);
  if ("error" in l) return { ok: false, mensaje: l.error ?? "Sin conexión" };
  const t = l.anterior?.tablas.find((x) => x.id === tabla);
  if (!t) return { ok: false, mensaje: `La tabla ${tabla} no está en el esquema` };
  const clave = t.campos.some((c) => c.id === "ID") ? "ID" : t.campos[0]!.id;
  const nombre = t.campos.find((c) => /^(NAME|NOM|NOMBRE|DSC|DES)$/.test(c.id))?.id ?? t.campos.find((c) => c.tipo === "texto" && c.id !== clave)?.id;
  try {
    const p = await l.diseno.tablas.listar(tabla, { campos: [clave, ...(nombre ? [nombre] : [])], ...(texto.trim() && nombre ? { filtros: [{ campo: nombre, op: "contains", valor: texto.trim() }] } : {}), orden: nombre ? [nombre] : [clave], limite: 30, offset: 0 });
    return { ok: true, valores: p.registros.map((r) => ({ valor: String(r[clave] ?? ""), texto: String((nombre ? r[nombre] : r[clave]) ?? "") })) };
  } catch (e) {
    return { ok: false, mensaje: e instanceof VelneoError ? e.message : String(e) };
  }
}

// ---------------------------------------------------------------- cambiar la conexión (N1.4)

/** Lo que el navegador puede saber de la conexión de desarrollo: la dirección y QUÉ claves hay, nunca su valor. */
export interface ConexionVisible {
  url: string;
  claves: { env: string; para: string; puesta: boolean }[];
  certificado: "normal" | "autoridad" | "sin-comprobar";
}

export interface CambioConexion {
  url: string;
  /** Solo las que se cambian: env → clave nueva. Vacía = no se toca. */
  claves: Record<string, string>;
  certificado: "normal" | "autoridad" | "sin-comprobar";
  /** PEM del certificado del vServer (con «autoridad»); vacío = se deja el que hay. */
  ca?: string;
}

/** Variables de clave que admite la app: la de cada rol, la del login y la de diseño (opcional). */
async function variablesDeClave(id: string): Promise<{ env: string; para: string }[]> {
  const app = (await almacenes().app(id).definicion.cargar()).app as unknown as AppMinima;
  const out: { env: string; para: string }[] = [];
  const poner = (env: string, para: string) => {
    if (!out.some((x) => x.env === env)) out.push({ env, para });
  };
  for (const r of app.roles) poner(r.apiKeyEnv, `rol «${r.nombre}»`);
  if (app.login?.apiKeyEnv) poner(app.login.apiKeyEnv, "el login");
  poner("VELNEO_KEY_DISENO", "leer el esquema (opcional; si no, la del primer rol)");
  return out;
}

export async function leerConexion(id: string): Promise<ConexionVisible> {
  const env = (await almacenes().app(id).secretos.leer()) ?? {};
  const m = env.VELNEO_CA ? "autoridad" : sinComprobar(env) ? "sin-comprobar" : "normal";
  return { url: env.VELNEO_URL ?? "", claves: (await variablesDeClave(id)).map((v) => ({ ...v, puesta: !!env[v.env] })), certificado: m };
}

/** Cambia la conexión de desarrollo. Devuelve los NOMBRES de lo que ha cambiado (para el registro). */
export async function guardarConexion(id: string, c: CambioConexion): Promise<{ ok: true; cambiadas: string[] } | { ok: false; mensaje: string }> {
  const url = c.url.trim().replace(/\/+$/, "");
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { ok: false, mensaje: "La dirección no es válida (p. ej. https://host.docker.internal:4443/fwk_api)" };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, mensaje: "La dirección tiene que empezar por https:// (o http:// en la red local)" };
  const validas = new Set((await variablesDeClave(id)).map((v) => v.env));
  for (const k of Object.keys(c.claves)) if (!validas.has(k)) return { ok: false, mensaje: `${k} no es una clave de esta app` };
  const s = almacenes().app(id).secretos;
  const actual = (await s.leer()) ?? {};
  const ca = c.ca?.trim();
  if (c.certificado === "autoridad" && !ca && !actual.VELNEO_CA) return { ok: false, mensaje: "Pega el certificado del vServer (PEM, empieza por -----BEGIN CERTIFICATE-----)" };
  if (ca && !/-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----/.test(ca)) return { ok: false, mensaje: "Eso no parece un certificado PEM (-----BEGIN CERTIFICATE----- … -----END CERTIFICATE-----)" };
  const cambios: [string, string | null][] = [];
  if (actual.VELNEO_URL !== url) cambios.push(["VELNEO_URL", url]);
  for (const [k, v] of Object.entries(c.claves)) if (v.trim()) cambios.push([k, v.trim()]);
  // Certificado: un solo modo a la vez; la variable antigua (NODE_TLS…) se quita siempre.
  const caNueva = c.certificado === "autoridad" ? (ca ? Buffer.from(ca).toString("base64") : actual.VELNEO_CA!) : null;
  if ((actual.VELNEO_CA ?? null) !== caNueva) cambios.push(["VELNEO_CA", caNueva]);
  const sin = c.certificado === "sin-comprobar" ? "sin-comprobar" : null;
  if ((actual.VELNEO_CERTIFICADO ?? null) !== sin) cambios.push(["VELNEO_CERTIFICADO", sin]);
  if (actual.NODE_TLS_REJECT_UNAUTHORIZED) cambios.push(["NODE_TLS_REJECT_UNAUTHORIZED", null]);
  for (const [k, v] of cambios) await s.poner(k, v);
  return { ok: true, cambiadas: cambios.map(([k]) => k) };
}

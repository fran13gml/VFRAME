/**
 * «Probar conexión» paso a paso (AUDITORIA-PROPUESTAS §10). Dice QUÉ falla y QUÉ hacer, en este orden:
 *
 *   1. dirección     — bien escrita, con https y con el nombre de la ruta al final
 *   2. servidor      — se llega (nombre, puerto, cortafuegos)
 *   3. certificado   — https aceptado (solo con https)
 *   4. ruta          — responde como la API REST de instancia de Velneo (sin clave: tiene que pedirla)
 *   5. clave         — Velneo la acepta
 *   6. permisos      — qué tablas, procesos y búsquedas puede usar (openapi.json de esa clave)
 *   7. velocidad     — cuánto tarda una lectura pequeña
 *
 * Un paso que falla deja los siguientes como «no probado». Nunca lanza. La clave no aparece en ningún texto.
 */
import { crearCliente } from "./index.js";
import { errorDeRed, errorDesdeRespuesta, VelneoError } from "./errores.js";
import { leerOpenApi, type OpenApiInstancia } from "./esquema/traducir.js";
import type { PermisosRol } from "./esquema/tipos.js";

export type EstadoPaso = "ok" | "aviso" | "error" | "omitido";

export interface PasoDiagnostico {
  id: "direccion" | "servidor" | "certificado" | "ruta" | "clave" | "permisos" | "velocidad";
  titulo: string;
  estado: EstadoPaso;
  mensaje: string;
  /** Texto técnico (código, respuesta) para quien lo quiera ver. */
  detalle?: string;
  ms?: number;
}

export interface ResultadoDiagnostico {
  ok: boolean;
  pasos: PasoDiagnostico[];
  instancia: string | null;
  version: string | null;
  /** Lo que puede usar la clave (si se llegó al paso de permisos). */
  permisos: Omit<PermisosRol, "etag"> | null;
}

export interface OpcionesDiagnostico {
  url: string;
  credencial: string;
  fetch?: typeof fetch;
  /** Por paso. El openapi.json de una instancia grande tarda (≈10 s con vERP completo). */
  timeoutMs?: number;
}

const TITULOS: Record<PasoDiagnostico["id"], string> = {
  direccion: "Dirección",
  servidor: "Servidor",
  certificado: "Certificado",
  ruta: "Ruta de la API",
  clave: "Clave",
  permisos: "Permisos de la clave",
  velocidad: "Velocidad",
};
const ORDEN = Object.keys(TITULOS) as PasoDiagnostico["id"][];
/** 1 proceso, 2 procesos; 1 búsqueda, 2 búsquedas. */
export const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export async function diagnosticarConexion(op: OpcionesDiagnostico): Promise<ResultadoDiagnostico> {
  const pasos: PasoDiagnostico[] = [];
  const res: ResultadoDiagnostico = { ok: false, pasos, instancia: null, version: null, permisos: null };
  const paso = (id: PasoDiagnostico["id"], estado: EstadoPaso, mensaje: string, extra: { detalle?: string | undefined; ms?: number } = {}) => {
    pasos.push({ id, titulo: TITULOS[id], estado, mensaje, ...(extra.detalle ? { detalle: extra.detalle } : {}), ...(extra.ms !== undefined ? { ms: extra.ms } : {}) });
    return estado !== "error";
  };
  const terminar = () => {
    for (const id of ORDEN) if (!pasos.some((p) => p.id === id)) pasos.push({ id, titulo: TITULOS[id], estado: "omitido", mensaje: "No se ha probado: falla un paso anterior" });
    pasos.sort((a, b) => ORDEN.indexOf(a.id) - ORDEN.indexOf(b.id));
    res.ok = !pasos.some((p) => p.estado === "error") && pasos.some((p) => p.id === "clave" && p.estado === "ok");
    return res;
  };
  const fetchImpl = op.fetch ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = op.timeoutMs ?? 15_000;

  // 1. Dirección
  const texto = op.url.trim();
  let u: URL;
  try {
    u = new URL(texto);
  } catch {
    paso("direccion", "error", `No es una dirección válida: «${texto || "(vacía)"}». Tiene que ser como https://servidor:puerto/fwk_api`);
    return terminar();
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    paso("direccion", "error", `La dirección tiene que empezar por https:// (empieza por «${u.protocol}»)`);
    return terminar();
  }
  if (u.pathname.replace(/\/+$/, "") === "") {
    paso("direccion", "error", "Falta el nombre de la ruta al final: https://servidor:puerto/fwk_api (el que tiene en vAdmin)");
    return terminar();
  }
  if (u.search || u.hash) {
    paso("direccion", "error", "La dirección no lleva «?» ni «#»: solo servidor, puerto y ruta");
    return terminar();
  }
  if (!op.credencial.trim()) {
    paso("direccion", "error", "Falta la clave (API Key del perfil de seguridad)");
    return terminar();
  }
  const base = u.href.endsWith("/") ? u.href : `${u.href}/`;
  if (u.protocol === "http:") paso("direccion", "aviso", "Sin cifrar (http): la clave y los datos viajan en claro. Usa https fuera de tu red de pruebas");
  else paso("direccion", "ok", base.replace(/\/$/, ""));

  // 2-4. Servidor, certificado y ruta: una petición SIN clave; la API de Velneo tiene que pedirla (401).
  const t0 = Date.now();
  let resp: Response;
  try {
    resp = await fetchImpl(`${base}data/tables`, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json, application/problem+json" } });
  } catch (causa) {
    const e = errorDeRed("GET", "data/tables", causa);
    if (e.tipo === "certificado") {
      paso("servidor", "ok", `Se llega a ${u.host}`);
      paso("certificado", "error", `El certificado del vServer no se acepta (${e.codigo ?? "certificado"}). Si es el de pruebas de Velneo: al crear la app, marca «Certificado propio del vServer»; en una app ya creada, añade NODE_TLS_REJECT_UNAUTHORIZED=0 a su .env y reinicia el editor (solo para pruebas). En producción, instala uno válido o indica su autoridad con NODE_EXTRA_CA_CERTS`, { detalle: e.mensaje });
    } else if (e.tipo === "timeout") paso("servidor", "error", `${u.host} no contesta en ${Math.round(timeoutMs / 1000)} s: ¿servidor apagado, cortafuegos o VPN?`, { ms: Date.now() - t0 });
    else paso("servidor", "error", e.mensaje, { detalle: e.codigo });
    return terminar();
  }
  const ms0 = Date.now() - t0;
  paso("servidor", "ok", `Se llega a ${u.host}`, { ms: ms0 });
  if (u.protocol === "https:") paso("certificado", "ok", "Certificado aceptado");
  else paso("certificado", "omitido", "No aplica: la dirección es http");
  const cuerpo = await resp.text().catch(() => "");
  const tipo = resp.headers.get("content-type") ?? "";
  if (resp.status === 401 && (/problem\+json|json/.test(tipo) || /bearer/i.test(resp.headers.get("www-authenticate") ?? ""))) {
    paso("ruta", "ok", "Responde como la API REST de instancia de Velneo y pide clave");
  } else if (resp.ok) {
    paso("ruta", "aviso", "Responde sin pedir clave: la ruta no tiene perfil de seguridad. Cualquiera que llegue a ella puede leer los datos. Ponle un perfil con API Key en vAdmin");
  } else {
    const e = errorDesdeRespuesta({ status: resp.status, cuerpo, metodo: "GET", ruta: "data/tables", tipoContenido: tipo, ubicacion: resp.headers.get("location") ?? undefined });
    const html = /html/i.test(tipo) || /^\s*</.test(cuerpo);
    const mensaje =
      resp.status === 503
        ? `Velneo responde, pero no está disponible: ${e.mensaje}. ¿Solución en pausa, sin licencias de ejecución libres o ruta sin seguridad?`
        : html
          ? "Responde una página web, no la API de Velneo: ¿la dirección es la de un proxy o un portal, o la ruta está mal escrita?"
          : e.mensaje;
    paso("ruta", "error", mensaje, { detalle: `HTTP ${resp.status}${cuerpo ? ` · ${cuerpo.slice(0, 200)}` : " sin contenido"}` });
    return terminar();
  }

  // 5. Clave
  const c = crearCliente({ url: base, credencial: op.credencial.trim(), fetch: fetchImpl, timeoutMs, reintentos: 0, cortacircuitos: false });
  let tablas: { id: string }[] = [];
  const t1 = Date.now();
  try {
    tablas = await c.tablas.catalogo();
    paso("clave", "ok", `Aceptada: ve ${tablas.length} ${tablas.length === 1 ? "tabla" : "tablas"}`, { ms: Date.now() - t1 });
  } catch (e) {
    const v = e instanceof VelneoError ? e : null;
    const m =
      v?.status === 401
        ? "Velneo no acepta la clave. Cópiala otra vez del perfil de seguridad de la ruta en vAdmin (sin espacios)"
        : v?.status === 403
          ? "La clave es válida, pero no para esta ruta, o tu dirección IP no está permitida en el perfil"
          : (v?.mensaje ?? String(e));
    paso("clave", "error", m, { detalle: v ? `HTTP ${v.status} · ${v.mensaje}` : undefined });
    return terminar();
  }

  // 6. Permisos (openapi.json: el mismo perfil lo filtra, así que es lo que esta clave puede usar).
  const t2 = Date.now();
  try {
    const doc = await c.http.json<OpenApiInstancia & { info?: { title?: string; version?: string } }>("GET", "openapi.json");
    const r = leerOpenApi(doc);
    res.instancia = doc.info?.title ?? null;
    res.version = doc.info?.version ?? null;
    res.permisos = r.permisos;
    const nT = Object.keys(r.permisos.tablas).length;
    const escribibles = Object.values(r.permisos.tablas).filter((v) => v.some((x) => x === "POST" || x === "PATCH" || x === "PUT" || x === "DELETE")).length;
    paso("permisos", nT ? "ok" : "aviso", nT ? `${cuenta(nT, "tabla", "tablas")} (${escribibles} con escritura), ${cuenta(r.permisos.procesos.length, "proceso", "procesos")} y ${cuenta(r.permisos.busquedas.length, "búsqueda", "búsquedas")}` : "Esta clave no puede usar ninguna tabla: revisa el perfil de seguridad", { ms: Date.now() - t2 });
  } catch (e) {
    paso("permisos", "aviso", "No se ha podido leer la lista de permisos (openapi.json)", { detalle: e instanceof Error ? e.message : String(e), ms: Date.now() - t2 });
  }

  // 7. Velocidad: una lectura pequeña de la primera tabla que se pueda leer.
  const legible = (res.permisos ? Object.entries(res.permisos.tablas).find(([, v]) => v.includes("GET"))?.[0] : undefined) ?? tablas[0]?.id;
  if (legible) {
    const t3 = Date.now();
    try {
      await c.tablas.listar(legible, { limite: 1, campos: [] });
      const ms = Date.now() - t3;
      paso("velocidad", ms > 1500 ? "aviso" : "ok", ms > 1500 ? `Una lectura pequeña tarda ${ms} ms: las páginas irán lentas. ¿Red lenta, VPN o servidor cargado?` : `Una lectura pequeña: ${ms} ms`, { ms });
    } catch (e) {
      paso("velocidad", "aviso", `No se ha podido leer ${legible}`, { detalle: e instanceof Error ? e.message : String(e) });
    }
  } else paso("velocidad", "aviso", "No hay ninguna tabla que leer con esta clave");

  return terminar();
}

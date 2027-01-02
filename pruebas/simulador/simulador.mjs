#!/usr/bin/env node
/**
 * Simulador de la API REST de instancia de Velneo 38 para las pruebas de punta a punta.
 *
 * Imita lo que sabemos de la API real (HALLAZGOS-API-V38*.md): Bearer, problem+json, listas con
 * limit/offset/fields/sort/filter[CAMPO][op], registro por _dir o key[ID], altas, modificaciones y bajas,
 * objetos (imagen), búsquedas con variables, el proceso FWK_PRUEBA y el login (FWK_LOGIN_INICIO, FWK_LOGIN,
 * FWK_SESION_VALIDA; usuario PEPE / clave-de-pepe). Tabla principal: ART_M. Maestro FAM_M (solo
 * lectura por clave, para los campos de maestro #FAM.NAME; no sale en el catálogo de tablas).
 *
 * Sin dependencias (node:http). Datos de partida: los fixtures del conector (estructura de la instancia de pruebas).
 *
 * Rutas de control para las pruebas (sin clave, solo en el simulador):
 *   POST /__simulador/reiniciar   → vuelve a los datos de partida y vacía el registro de escrituras
 *   GET  /__simulador/escrituras  → escrituras recibidas [{ metodo, ruta, cuerpo }]
 *   GET  /__simulador/peticiones  → todas las peticiones [{ metodo, ruta }] (para contar llamadas)
 *   POST /__simulador/fallos      → simula un Velneo lento o caído hasta reiniciar. Cuerpo:
 *        { retrasoMs?, estado?, cuerpoVacio?, ruta? }  — `ruta`: solo las peticiones que la contienen;
 *        `estado`: responde ese código (503, 401, 404…); `cuerpoVacio`: sin cuerpo (como una ruta inexistente).
 *
 * Ficheros (DISCO-VIRTUAL.md): tablas FWK_DISCO_TMP y DOC_W (en memoria) y el proceso FWK_DISCO sobre un disco
 * en memoria con la carpeta compartida Velella (mismas reglas y mensajes que velneo/FWK_DISCO.js).
 *   GET /__simulador/disco → { ruta: bytes } de lo que hay en el disco
 *
 * Uso: node simulador.mjs  (VELNEO_SIM_PUERTO=8766, VELNEO_SIM_CLAVE=clave-de-pruebas)
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const aqui = (r) => fileURLToPath(new URL(r, import.meta.url));
const FIXTURES = aqui("../../packages/conector/test/fixtures/");
const PUERTO = Number(process.env.VELNEO_SIM_PUERTO ?? 8766);
const CLAVE = process.env.VELNEO_SIM_CLAVE ?? "clave-de-pruebas";
const SILENCIO = process.env.VELNEO_SIM_SILENCIO === "1";

const INICIAL = JSON.parse(readFileSync(FIXTURES + "lista-art-m.json", "utf8")).records;
const SCHEMA = readFileSync(FIXTURES + "schema-art-m.json");
/** El OpenAPI recortado del conector y el proceso de informes de prueba (FWK_INFORME: TITULO, SIN_PDF → PDF). */
const OPENAPI = (() => {
  const d = JSON.parse(readFileSync(FIXTURES + "openapi-recortado.json", "utf8"));
  const base = JSON.stringify(d.paths["/data/processes/FWK_PRUEBA"]);
  const vars = [
    { in: "query", name: "TITULO", required: false, schema: { type: "string" }, description: "Variable del proceso." },
    { in: "query", name: "SIN_PDF", required: false, schema: { type: "boolean" }, description: "Variable del proceso." },
    { in: "query", name: "PDF", required: false, schema: { type: "string" }, description: "Variable del proceso." },
  ];
  const informe = JSON.parse(base.replaceAll("FWK_PRUEBA", "FWK_INFORME"));
  for (const op of Object.values(informe)) if (Array.isArray(op.parameters)) op.parameters = [...vars, ...op.parameters.filter((x) => !["NUM", "TXT"].includes(x.name))];
  d.paths["/data/processes/FWK_INFORME"] = informe;
  // Ficheros: proceso FWK_DISCO y tablas FWK_DISCO_TMP y DOC_W (como FAM_M, con todos los verbos).
  const disco = JSON.parse(base.replaceAll("FWK_PRUEBA", "FWK_DISCO"));
  const varsDisco = ["OPERACION", "RUTA", "DESTINO", "TOKEN", "RESULTADO", "ERROR"].map((name) => ({ in: "query", name, required: false, schema: { type: "string" }, description: "Variable del proceso." }));
  varsDisco.push({ in: "query", name: "MAXIMO", required: false, schema: { type: "number" }, description: "Variable del proceso." });
  for (const op of Object.values(disco)) if (Array.isArray(op.parameters)) op.parameters = [...varsDisco, ...op.parameters.filter((x) => !["NUM", "TXT"].includes(x.name))];
  d.paths["/data/processes/FWK_DISCO"] = disco;
  // Correos: la bandeja de salida (FWK_CORREO_COLA) y el proceso FWK_CORREO que da de alta una fila.
  const correo = JSON.parse(base.replaceAll("FWK_PRUEBA", "FWK_CORREO"));
  const varsCorreo = ["APP", "PLANTILLA", "PARA", "CC", "CCO", "TABLA", "CLAVE", "DATOS", "ID", "ERROR"].map((name) => ({ in: "query", name, required: false, schema: { type: "string" }, description: "Variable del proceso." }));
  for (const op of Object.values(correo)) if (Array.isArray(op.parameters)) op.parameters = [...varsCorreo, ...op.parameters.filter((x) => !["NUM", "TXT"].includes(x.name))];
  d.paths["/data/processes/FWK_CORREO"] = correo;
  for (const t of ["FWK_DISCO_TMP", "DOC_W", "UBI_M", "NOT_W", "FWK_CORREO_COLA"])
    for (const suf of ["/records", "/records/{code}", "/schema"]) d.paths[`/data/tables/${t}${suf}`] = JSON.parse(JSON.stringify(d.paths[`/data/tables/FAM_M${suf}`]).replaceAll("FAM_M", t));
  return Buffer.from(JSON.stringify(d));
})();
const IMAGEN = readFileSync(aqui("./imagen.jpg"));
/** Usuarios de USR_M para el login (solo pruebas). */
const USUARIOS = [{ ID: "7", NAME: "PEPE", PWD: "clave-de-pepe", NOMBRE: "Pepe Cliente", ROLES: "ADMIN" }];
/** Familias de los artículos de partida (FAM = "1", "VTA", "SUM"). */
const FAMILIAS = [
  { _dir: 1, ID: "1", NAME: "General" },
  { _dir: 2, ID: "VTA", NAME: "Venta" },
  { _dir: 3, ID: "SUM", NAME: "Suministros" },
];
const VARIABLES_BUSQUEDA = new Set(["ALM", "ART", "EMP", "LOT", "PRE"]);

let registros = structuredClone(INICIAL);
/** Tablas de ficheros: registros en memoria con autonumérico. */
const UBICACIONES = [
  { _dir: 1, ID: 1, NAME: "Almacén central", PADRE: 0 },
  { _dir: 2, ID: 2, NAME: "Pasillo A", PADRE: 1 },
  { _dir: 3, ID: 3, NAME: "Estantería A1", PADRE: 2 },
  { _dir: 4, ID: 4, NAME: "Estantería A2", PADRE: 2 },
  { _dir: 5, ID: 5, NAME: "Cámara frigorífica", PADRE: 1 },
  { _dir: 6, ID: 6, NAME: "Tienda", PADRE: 0 },
];
/** Tablas en memoria: ficheros (FWK_DISCO_TMP, DOC_W), ubicaciones arboladas (UBI_M) y notas de artículos (NOT_W). */
const nuevasOtras = () => ({ FWK_DISCO_TMP: { filas: [], sig: 1 }, DOC_W: { filas: [], sig: 1 }, UBI_M: { filas: structuredClone(UBICACIONES), sig: 7 }, NOT_W: { filas: [], sig: 1 }, FWK_CORREO_COLA: { filas: [], sig: 1 } });
/** Hora local «de la instancia» sin zona, como la devuelve Velneo (el simulador usa la del equipo). */
const ahoraVelneo = (ms = Date.now()) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 19);
let otras = nuevasOtras();
/** Disco en memoria: ruta completa («VFRAME/a/b.pdf») → Buffer; carpetas aparte. */
let disco = new Map();
let carpetasDisco = new Set(["VFRAME"]);
let escrituras = [];
let peticiones = [];
let fallos = null;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

const sinTildes = (x) => String(x ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const numero = (x) => (x === "" || x === null || Number.isNaN(Number(x)) ? x : Number(x));
const vacio = (v) => v === null || v === undefined || v === "";

function responder(res, codigo, cuerpo, tipo = "application/json; charset=utf-8", extra = {}) {
  const b = Buffer.isBuffer(cuerpo) ? cuerpo : cuerpo === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(cuerpo));
  res.writeHead(codigo, { "content-type": tipo, "content-length": b.length, ...extra });
  res.end(b);
}
const problema = (res, codigo, detalle) =>
  responder(res, codigo, { type: `https://velneo.com/api/problems/${codigo}`, title: "x", status: codigo, detail: detalle, error: detalle, message: detalle }, "application/problem+json");

function proyectar(r, fields) {
  if (!fields) return r;
  const d = {};
  for (const k of fields.split(",")) if (k in r) d[k] = r[k];
  d._dir = r._dir;
  return d;
}

function filtrar(rs, q, comprobarCampos = true) {
  for (const [k, v] of Object.entries(q)) {
    const m = /^filter\[(\w+)\]\[(\w+)\]$/.exec(k) ?? (/^filter\[(\w+)\]$/.exec(k) ? [k, /^filter\[(\w+)\]$/.exec(k)[1], "eq"] : null);
    if (!m) continue;
    const [, c, op] = m;
    const ok = {
      contains: (r) => sinTildes(r[c]).includes(sinTildes(v)),
      notcontains: (r) => !sinTildes(r[c]).includes(sinTildes(v)),
      eq: (r) => String(r[c]) === v || (["true", "false"].includes(v) && String(r[c]).toLowerCase() === v),
      ne: (r) => String(r[c]) !== v,
      gt: (r) => !vacio(r[c]) && numero(r[c]) > numero(v),
      gte: (r) => !vacio(r[c]) && numero(r[c]) >= numero(v),
      lt: (r) => !vacio(r[c]) && numero(r[c]) < numero(v),
      lte: (r) => !vacio(r[c]) && numero(r[c]) <= numero(v),
      between: (r) => {
        const [a, b] = v.split(",").map((x) => numero(x.trim()));
        return !vacio(r[c]) && numero(r[c]) >= a && numero(r[c]) <= b;
      },
      empty: (r) => vacio(r[c]) || r[c] === 0,
      notempty: (r) => !(vacio(r[c]) || r[c] === 0),
    }[op.toLowerCase()];
    if (!ok) throw Object.assign(new Error(`Operador de filtro no válido: ${op}`), { status: 400 });
    if (comprobarCampos && registros.length && !(c in registros[0])) throw Object.assign(new Error(`Campo de filtro '${c}' no existe`), { status: 400 });
    rs = rs.filter(ok);
  }
  return rs;
}

function ordenar(rs, sort) {
  if (!sort) return rs;
  const claves = sort.split(",").map((s) => ({ campo: s.replace(/^-/, ""), desc: s.startsWith("-") }));
  return [...rs].sort((a, b) => {
    for (const { campo, desc } of claves) {
      const x = a[campo], y = b[campo];
      const c = typeof x === "string" || typeof y === "string" ? String(x ?? "").localeCompare(String(y ?? ""), "es") : (x ?? 0) - (y ?? 0);
      if (c) return desc ? -c : c;
    }
    return 0;
  });
}

async function cuerpoJson(req) {
  let s = "";
  for await (const t of req) s += t;
  return s ? JSON.parse(s) : {};
}

async function atender(req, res) {
  const url = new URL(req.url, "http://x");
  const q = Object.fromEntries(url.searchParams);
  let p = url.pathname;

  if (p.startsWith("/__simulador/")) {
    if (p === "/__simulador/reiniciar" && req.method === "POST") {
      registros = structuredClone(INICIAL);
      otras = nuevasOtras();
      disco = new Map();
      carpetasDisco = new Set(["VFRAME"]);
      escrituras = [];
      peticiones = [];
      fallos = null;
      return responder(res, 200, { ok: true });
    }
    if (p === "/__simulador/fallos" && req.method === "POST") {
      fallos = await cuerpoJson(req);
      return responder(res, 200, { ok: true });
    }
    if (p === "/__simulador/escrituras") return responder(res, 200, escrituras);
    if (p === "/__simulador/peticiones") return responder(res, 200, peticiones);
    if (p === "/__simulador/disco") return responder(res, 200, Object.fromEntries([...disco].map(([k, v]) => [k, v.length])));
    if (p === "/__simulador/tabla" && req.method === "GET") return responder(res, 200, otras[q.id]?.filas ?? []);
    return problema(res, 404, "Ruta del simulador desconocida");
  }

  peticiones.push({ metodo: req.method, ruta: p + url.search });
  if (fallos && (!fallos.ruta || (p + url.search).includes(fallos.ruta))) {
    if (fallos.retrasoMs) await dormir(fallos.retrasoMs);
    if (res.destroyed || req.destroyed) return; // el cliente ya se cansó de esperar
    if (fallos.estado) {
      if (fallos.cuerpoVacio) return responder(res, fallos.estado, undefined);
      return problema(res, fallos.estado, fallos.estado === 503 ? "Instancia pausada" : `Error simulado ${fallos.estado}`);
    }
  }
  if (req.headers.authorization !== `Bearer ${CLAVE}`) return problema(res, 401, "Falta cabecera Authorization: Bearer <token>");
  if (!p.startsWith("/fwk_api/")) return responder(res, 404, undefined); // como vServer sin la ruta: 404 sin cuerpo
  p = p.slice("/fwk_api/".length);

  if (p === "" ) return problema(res, 404, "No route");
  if (p === "data/tables") return responder(res, 200, { data: [{ id: "ART_M", name: "Artículos" }] });
  if (p === "data/tables/ART_M/schema") return responder(res, 200, SCHEMA);
  if (p === "data/static-tables") return responder(res, 200, { data: [] });
  if (p === "openapi.json") {
    if (req.headers["if-none-match"] === '"e1"') return responder(res, 304, undefined, undefined, { etag: '"e1"' });
    return responder(res, 200, OPENAPI, undefined, { etag: '"e1"' });
  }

  const mq = /^data\/queries\/(\w+)$/.exec(p);
  if (mq) {
    const malas = Object.keys(q).filter((k) => !VARIABLES_BUSQUEDA.has(k) && k !== "limit" && k !== "offset");
    if (malas.length) return problema(res, 400, `Variable desconocida: ${malas[0]}`);
    let rs = [...registros];
    if (q.ART) rs = rs.filter((r) => String(r.ID) === q.ART);
    if (q.PRE) rs = rs.filter((r) => Number(r.PVP || 0) >= Number(q.PRE));
    const lim = Number(q.limit ?? 20), off = Number(q.offset ?? 0);
    const pag = rs.slice(off, off + lim);
    return responder(res, 200, { count: pag.length, hasMore: off + lim < rs.length, limit: lim, offset: off, totalRecords: rs.length, queryId: mq[1], queryName: "x", records: pag });
  }

  // Tablas de ficheros (FWK_DISCO_TMP, DOC_W).
  const mo = /^data\/tables\/(FWK_DISCO_TMP|DOC_W|UBI_M|NOT_W|FWK_CORREO_COLA)\/records(?:\/(\w+))?(?:\/(\w+))?$/.exec(p);
  if (mo) return tablaFicheros(req, res, q, mo[1], mo[2], mo[3], p + url.search);
  if (p === "data/processes/FWK_DISCO" && req.method === "POST") return fwkDisco(req, res);
  if (p === "data/processes/FWK_CORREO" && req.method === "POST") {
    // Como velneo/FWK_CORREO.js: da de alta la fila PENDIENTE y no envía nada.
    const a = (await cuerpoJson(req)).arguments ?? {};
    const v = (k) => String(a[k] ?? "").trim();
    let error = "";
    if (!/^[a-z0-9-]{1,64}$/.test(v("APP"))) error = "APP: el id de la app de Velella";
    else if (!/^[a-z][a-zA-Z0-9_]{0,63}$/.test(v("PLANTILLA"))) error = "PLANTILLA: el id de la plantilla en la app";
    else if (!v("PARA")) error = "PARA: falta a quién se envía";
    let id = "";
    if (!error) {
      const t = otras.FWK_CORREO_COLA;
      const rec = { _dir: t.sig, ID: t.sig, APP: v("APP"), PLANTILLA: v("PLANTILLA"), PARA: v("PARA"), CC: v("CC"), CCO: v("CCO"), TABLA: v("TABLA"), CLAVE: v("CLAVE"), DATOS: v("DATOS"), ESTADO: "PENDIENTE", INTENTOS: 0, PROX_TIM: ahoraVelneo(), ERROR: "", ORIGEN: "VELNEO", ALT_TIM: ahoraVelneo(), ENV_TIM: "" };
      t.sig++;
      t.filas.push(rec);
      id = String(rec.ID);
    }
    return responder(res, 200, { processId: "FWK_CORREO", processName: "Correo", resolvedScope: "data", returnValue: null, status: "success", variables: { ID: id, ERROR: error } });
  }

  // Maestro de familias: ficha por clave (lo que hace Velella para #FAM.NAME).
  const mf = /^data\/tables\/FAM_M\/records\/(\w+)$/.exec(p);
  if (mf && req.method === "GET") {
    const id = q["key[ID]"] ?? mf[1];
    const f = FAMILIAS.find((x) => x.ID === id);
    if (!f) return problema(res, 404, `No existe el registro con clave ${id} en FAM_M`);
    return responder(res, 200, proyectar(f, q.fields));
  }

  const m = /^data\/tables\/ART_M\/records(?:\/(\w+))?(?:\/(\w+))?$/.exec(p);
  if (m && ["POST", "PATCH", "DELETE"].includes(req.method)) {
    const cuerpo = await cuerpoJson(req);
    escrituras.push({ metodo: req.method, ruta: p + url.search, cuerpo });
    if (!SILENCIO) process.stderr.write(`SIM escritura ${req.method} ${p} ${JSON.stringify(cuerpo)}\n`);
    if (req.method === "POST" && !m[1]) {
      const id = Math.max(...registros.map((r) => r.ID)) + 1;
      const dir = Math.max(...registros.map((r) => r._dir)) + 1;
      const base = Object.fromEntries(Object.entries(registros[0] ?? INICIAL[0]).map(([k, v]) => [k, typeof v === "number" ? 0 : typeof v === "boolean" ? false : v === null ? null : ""]));
      const rec = { ...base, ...(cuerpo.fields ?? {}), ID: id, _dir: dir };
      registros.push(rec);
      return responder(res, 201, { _dir: dir, key: { ID: id }, record: rec });
    }
    const r = q["key[ID]"] ? registros.find((x) => String(x.ID) === q["key[ID]"]) : registros.find((x) => String(x._dir) === m[1]);
    if (!r) return problema(res, 404, "Registro no encontrado");
    if (req.method === "PATCH") {
      Object.assign(r, cuerpo.fields ?? {});
      return responder(res, 200, { _dir: r._dir });
    }
    registros = registros.filter((x) => x !== r);
    return responder(res, 204);
  }
  if (m) {
    if (m[2]) return responder(res, 200, IMAGEN, "image/jpeg", { "x-velneo-object-content-type": "image/jpeg", "cache-control": "no-store" });
    if (m[1]) {
      const r = q["key[ID]"] ? registros.find((x) => String(x.ID) === q["key[ID]"]) : registros.find((x) => String(x._dir) === m[1]);
      if (!r) return problema(res, 404, "Registro no encontrado");
      return responder(res, 200, proyectar(verArt(r), q.fields));
    }
    let rs;
    try {
      rs = ordenar(filtrar([...registros], q), q.sort);
    } catch (e) {
      return problema(res, e.status ?? 400, e.message);
    }
    const lim = Number(q.limit ?? 50), off = Number(q.offset ?? 0);
    const pag = rs.slice(off, off + lim);
    return responder(res, 200, { count: pag.length, hasMore: off + lim < rs.length, limit: lim, offset: off, records: pag.map((r) => proyectar(verArt(r), q.fields)), totalRecords: rs.length });
  }

  if (p === "data/processes/FWK_INFORME" && req.method === "POST") {
    // Informe de prueba: un PDF mínimo (base64) en la variable PDF, como lo dejaría «Exportar informe a fichero».
    const a = (await cuerpoJson(req)).arguments ?? {};
    const texto = `Informe ${a.TITULO ?? ""}`.replace(/[()\\]/g, "");
    const cont = `BT /F1 24 Tf 72 720 Td (${texto}) Tj ET`;
    const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${cont.length} >>\nstream\n${cont}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
    let pdf = "%PDF-1.4\n";
    const offs = objs.map((o, k) => {
      const at = pdf.length;
      pdf += `${k + 1} 0 obj\n${o}\nendobj\n`;
      return at;
    });
    const xref = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return responder(res, 200, { processId: "FWK_INFORME", processName: "Informe", resolvedScope: "data", returnValue: null, status: "success", variables: { TITULO: a.TITULO ?? "", PDF: a.SIN_PDF ? "" : Buffer.from(pdf).toString("base64") } });
  }
  // Login (VELNEO-LOGIN-PROCESOS.md): usuarios de USR_M con sus campos FWK_*, en memoria.
  const login = /^data\/processes\/(FWK_LOGIN_INICIO|FWK_LOGIN|FWK_SESION_VALIDA)$/.exec(p);
  if (login && req.method === "POST") {
    const a = (await cuerpoJson(req)).arguments ?? {};
    const v = (variables) => responder(res, 200, { processId: login[1], processName: login[1], resolvedScope: "data", returnValue: null, status: "success", variables });
    if (login[1] === "FWK_LOGIN_INICIO") return v({ USUARIO: a.USUARIO ?? "", METODO: "VELNEO" });
    if (login[1] === "FWK_SESION_VALIDA") return v({ ID_USUARIO: a.ID_USUARIO ?? "", OK: USUARIOS.some((u) => u.ID === String(a.ID_USUARIO)) });
    const u = USUARIOS.find((x) => x.NAME === String(a.USUARIO ?? "").toUpperCase() && x.PWD === a.CLAVE);
    return v(u ? { USUARIO: a.USUARIO, CLAVE: "", OK: true, ID_USUARIO: u.ID, NOMBRE: u.NOMBRE, ROLES: u.ROLES, MENSAJE: "" } : { USUARIO: a.USUARIO, CLAVE: "", OK: false, ID_USUARIO: "", NOMBRE: "", ROLES: "", MENSAJE: "" });
  }
  if (p === "data/processes/FWK_PRUEBA" && req.method === "POST") {
    const a = (await cuerpoJson(req)).arguments ?? {};
    if (a.TXT === "ERROR") return problema(res, 400, "Error provocado en el proceso");
    return responder(res, 200, { processId: "FWK_PRUEBA", processName: "Prueba framework", resolvedScope: "data", returnValue: null, status: "success", variables: { NUM: (a.NUM || 0) * 2, TXT: `RECIBIDO${a.TXT ?? ""}` } });
  }
  return problema(res, 404, `no accesible con este perfil: no existe en la instancia o el perfil de acceso no lo concede (${p})`);
}

// ---------------------------------------------------------------- ficheros

const LIMITE_CUERPO = 10 * 1024 * 1024;

async function cuerpoGrande(req) {
  const trozos = [];
  let total = 0;
  for await (const t of req) {
    total += t.length;
    if (total > LIMITE_CUERPO) return null;
    trozos.push(t);
  }
  const s = Buffer.concat(trozos).toString("utf8");
  return s ? JSON.parse(s) : {};
}

/** En ART_M, un IMG con algo se enseña como la URL del objeto (como Velneo: sondeo 3). */
const verArt = (r) => (r.IMG ? { ...r, IMG: `/fwk_api/data/tables/ART_M/records/${r._dir}/IMG` } : r);
const urlObjeto = (tabla, r) => `/fwk_api/data/tables/${tabla}/records/${r._dir}/FICHERO`;
function verFila(tabla, r, fields) {
  const v = { ...r };
  if ("FICHERO" in v) v.FICHERO = v.FICHERO ? urlObjeto(tabla, r) : "";
  return proyectar(v, fields);
}

async function tablaFicheros(req, res, q, tabla, idDir, campo, ruta) {
  const t = otras[tabla];
  const buscar = () => (q["key[ID]"] ? t.filas.find((x) => String(x.ID) === q["key[ID]"]) : t.filas.find((x) => String(x._dir) === idDir));
  if (req.method === "GET") {
    if (campo) {
      const r = buscar();
      if (!r) return problema(res, 404, "Registro no encontrado");
      return responder(res, 200, Buffer.from(r[campo] || "", "base64"), "application/octet-stream", { "cache-control": "no-store" });
    }
    if (idDir) {
      const r = buscar();
      if (!r) return problema(res, 404, `No existe el registro con clave ${q["key[ID]"] ?? idDir} en ${tabla}`);
      return responder(res, 200, verFila(tabla, r, q.fields));
    }
    let rs = t.filas;
    if (tabla === "FWK_CORREO_COLA") rs = filtrar(rs, q, false);
    else
      for (const [k, v] of Object.entries(q)) {
        const m = /^filter\[(\w+)\](?:\[eq\])?$/.exec(k);
        if (m) rs = rs.filter((r) => String(r[m[1]]) === v);
      }
    rs = ordenar(rs, q.sort);
    const lim = Number(q.limit ?? 50), off = Number(q.offset ?? 0);
    const pag = rs.slice(off, off + lim);
    return responder(res, 200, { count: pag.length, hasMore: off + lim < rs.length, limit: lim, offset: off, records: pag.map((r) => verFila(tabla, r, q.fields)), totalRecords: rs.length });
  }
  const cuerpo = await cuerpoGrande(req);
  if (cuerpo === null) return problema(res, 413, "Body too large");
  escrituras.push({ metodo: req.method, ruta, cuerpo: { campos: Object.keys(cuerpo.fields ?? {}) } });
  if (req.method === "POST" && !idDir) {
    const f = cuerpo.fields ?? {};
    if (tabla === "FWK_DISCO_TMP" && t.filas.some((x) => x.TOKEN === f.TOKEN)) return problema(res, 409, "Clave duplicada en el índice TOKEN");
    if (typeof f.NAME === "string" && tabla === "FWK_DISCO_TMP" && /[^\x20-\x7e\u00a0-\uffff]/.test(f.NAME)) return problema(res, 400, "NAME no válido");
    const rec = { _dir: t.sig, ID: t.sig, ...f, ...(tabla === "FWK_DISCO_TMP" ? { ALT_TIM: new Date().toISOString().slice(0, 19) } : {}) };
    t.sig++;
    t.filas.push(rec);
    return responder(res, 201, { _dir: rec._dir, key: { ID: rec.ID }, record: verFila(tabla, rec) });
  }
  const r = buscar();
  if (!r) return problema(res, 404, "Registro no encontrado");
  if (req.method === "PATCH") {
    Object.assign(r, cuerpo.fields ?? {});
    return responder(res, 200, { _dir: r._dir });
  }
  t.filas = t.filas.filter((x) => x !== r);
  return responder(res, 204);
}

/** FWK_DISCO sobre el disco en memoria: mismas operaciones y mensajes que velneo/FWK_DISCO.js. */
async function fwkDisco(req, res) {
  const a = (await cuerpoJson(req)).arguments ?? {};
  const salida = (resultado, error = "") =>
    responder(res, 200, { processId: "FWK_DISCO", processName: "Disco", resolvedScope: "data", returnValue: null, status: "success", variables: { ...a, RESULTADO: resultado === null ? "" : JSON.stringify(resultado), ERROR: error } });
  const resolver = (ruta, raiz = false) => {
    const r = String(ruta ?? "");
    if (!r) throw new Error("Falta RUTA");
    if (/[\x00-\x1f\\]/.test(r)) throw new Error("Ruta no válida");
    if (r.startsWith("/")) throw new Error("La ruta empieza por el nombre de la carpeta compartida, no por /");
    const partes = r.split("/").filter(Boolean);
    const carpeta = partes.shift();
    if (carpeta !== "VFRAME") throw new Error("Carpeta no permitida: " + carpeta);
    if (partes.some((x) => x === "." || x === "..")) throw new Error("Ruta no válida");
    if (!partes.length && !raiz) throw new Error("La ruta apunta a la carpeta, no a un fichero");
    return [carpeta, ...partes].join("/");
  };
  const esDir = (r) => carpetasDisco.has(r);
  const crearPadres = (r) => {
    const ps = r.split("/");
    for (let k = 2; k < ps.length; k++) carpetasDisco.add(ps.slice(0, k).join("/"));
  };
  const entrada = (r) => ({ ruta: r, nombre: r.split("/").pop(), directorio: esDir(r), soloLectura: false, bytes: esDir(r) ? 0 : disco.get(r).length, modificado: "2026-12-27T12:00:00.000Z" });
  try {
    switch (a.OPERACION) {
      case "carpetas":
        return salida([{ nombre: "VFRAME", existe: true, instancias: false }]);
      case "listar": {
        const r = resolver(a.RUTA, true);
        if (!esDir(r)) throw new Error("No existe: " + r);
        const hijos = [...new Set([...carpetasDisco, ...disco.keys()])].filter((x) => x.startsWith(r + "/") && !x.slice(r.length + 1).includes("/"));
        hijos.sort((x, y) => Number(esDir(y)) - Number(esDir(x)) || x.localeCompare(y));
        const max = Number(a.MAXIMO) > 0 ? Number(a.MAXIMO) : 500;
        return salida({ ruta: r, entradas: hijos.slice(0, max).map(entrada), cortado: hijos.length > max, total: hijos.length });
      }
      case "atributos": {
        const r = resolver(a.RUTA, true);
        if (!disco.has(r) && !esDir(r)) throw new Error("No existe: " + r);
        return salida(entrada(r));
      }
      case "bajar": {
        const r = resolver(a.RUTA);
        if (!/^[A-Za-z0-9_-]{8,40}$/.test(a.TOKEN ?? "")) throw new Error("TOKEN no válido");
        if (!disco.has(r)) throw new Error("No existe: " + r);
        const t = otras.FWK_DISCO_TMP;
        const rec = { _dir: t.sig, ID: t.sig, TOKEN: a.TOKEN, NAME: r.split("/").pop(), FICHERO: disco.get(r).toString("base64"), ALT_TIM: new Date().toISOString().slice(0, 19) };
        t.sig++;
        t.filas.push(rec);
        return salida({ token: a.TOKEN, nombre: rec.NAME, bytes: disco.get(r).length });
      }
      case "subir": {
        const r = resolver(a.RUTA);
        const t = otras.FWK_DISCO_TMP;
        const rec = t.filas.find((x) => x.TOKEN === a.TOKEN);
        if (!rec) throw new Error("No hay fichero con ese TOKEN en FWK_DISCO_TMP (índice TOKEN: 0)");
        crearPadres(r);
        disco.set(r, Buffer.from(rec.FICHERO || "", "base64"));
        t.filas = t.filas.filter((x) => x !== rec);
        return salida({ ruta: r, bytes: disco.get(r).length });
      }
      case "mover": {
        const o = resolver(a.RUTA), d = resolver(a.DESTINO);
        if (!disco.has(o)) throw new Error("No existe: " + o);
        if (disco.has(d)) throw new Error("Ya existe: " + d);
        crearPadres(d);
        disco.set(d, disco.get(o));
        disco.delete(o);
        return salida({ ruta: d });
      }
      case "borrar": {
        const r = resolver(a.RUTA);
        if (disco.has(r)) {
          disco.delete(r);
          return salida({ ruta: r });
        }
        if (esDir(r)) {
          if ([...disco.keys(), ...carpetasDisco].some((x) => x.startsWith(r + "/"))) throw new Error("La carpeta no está vacía o no se puede borrar: " + r);
          carpetasDisco.delete(r);
          return salida({ ruta: r });
        }
        throw new Error("No existe: " + r);
      }
      case "crearDirectorio": {
        const r = resolver(a.RUTA);
        crearPadres(r + "/x");
        return salida({ ruta: r });
      }
      default:
        throw new Error("OPERACION desconocida: " + a.OPERACION);
    }
  } catch (e) {
    return salida(null, e.message);
  }
}

createServer((req, res) => {
  atender(req, res).catch((e) => problema(res, 500, String(e?.message ?? e)));
}).listen(PUERTO, "127.0.0.1", () => {
  if (!SILENCIO) process.stderr.write(`Simulador de Velneo en http://127.0.0.1:${PUERTO}/fwk_api/ (clave: ${CLAVE})\n`);
});

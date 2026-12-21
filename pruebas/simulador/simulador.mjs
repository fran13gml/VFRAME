#!/usr/bin/env node
/**
 * Simulador de la API REST de instancia de Velneo 38 para las pruebas de punta a punta.
 *
 * Imita lo que sabemos de la API real (HALLAZGOS-API-V38*.md): Bearer, problem+json, listas con
 * limit/offset/fields/sort/filter[CAMPO][op], registro por _dir o key[ID], altas, modificaciones y bajas,
 * objetos (imagen), búsquedas con variables y el proceso FWK_PRUEBA. Tabla principal: ART_M. Maestro FAM_M (solo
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
  return Buffer.from(JSON.stringify(d));
})();
const IMAGEN = readFileSync(aqui("./imagen.jpg"));
/** Familias de los artículos de partida (FAM = "1", "VTA", "SUM"). */
const FAMILIAS = [
  { _dir: 1, ID: "1", NAME: "General" },
  { _dir: 2, ID: "VTA", NAME: "Venta" },
  { _dir: 3, ID: "SUM", NAME: "Suministros" },
];
const VARIABLES_BUSQUEDA = new Set(["ALM", "ART", "EMP", "LOT", "PRE"]);

let registros = structuredClone(INICIAL);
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

function filtrar(rs, q) {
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
    if (registros.length && !(c in registros[0])) throw Object.assign(new Error(`Campo de filtro '${c}' no existe`), { status: 400 });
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

  // Maestro de familias: ficha por clave (lo que hace VFRAME para #FAM.NAME).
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
      return responder(res, 200, proyectar(r, q.fields));
    }
    let rs;
    try {
      rs = ordenar(filtrar([...registros], q), q.sort);
    } catch (e) {
      return problema(res, e.status ?? 400, e.message);
    }
    const lim = Number(q.limit ?? 50), off = Number(q.offset ?? 0);
    const pag = rs.slice(off, off + lim);
    return responder(res, 200, { count: pag.length, hasMore: off + lim < rs.length, limit: lim, offset: off, records: pag.map((r) => proyectar(r, q.fields)), totalRecords: rs.length });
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
  if (p === "data/processes/FWK_PRUEBA" && req.method === "POST") {
    const a = (await cuerpoJson(req)).arguments ?? {};
    if (a.TXT === "ERROR") return problema(res, 400, "Error provocado en el proceso");
    return responder(res, 200, { processId: "FWK_PRUEBA", processName: "Prueba framework", resolvedScope: "data", returnValue: null, status: "success", variables: { NUM: (a.NUM || 0) * 2, TXT: `RECIBIDO${a.TXT ?? ""}` } });
  }
  return problema(res, 404, `no accesible con este perfil: no existe en la instancia o el perfil de acceso no lo concede (${p})`);
}

createServer((req, res) => {
  atender(req, res).catch((e) => problema(res, 500, String(e?.message ?? e)));
}).listen(PUERTO, "127.0.0.1", () => {
  if (!SILENCIO) process.stderr.write(`Simulador de Velneo en http://127.0.0.1:${PUERTO}/fwk_api/ (clave: ${CLAVE})\n`);
});

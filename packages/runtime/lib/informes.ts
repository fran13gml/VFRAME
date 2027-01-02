/**
 * Informes en el servidor (INFORMES-DISENO.md §5.1): parámetros de la URL validados por su tipo, y los datos de
 * cada fuente leídos con la clave del rol y sus reglas de datos (el cliente de Velneo ya va envuelto). Lo que se
 * recorre se lee entero hasta `limiteFilas`. Las fórmulas de las fuentes solo ven param, usuario y la sesión.
 */
import "server-only";
import { camposDeInforme, completarDocumentos, construirDocumento, informesDeApp, rolPermitido, svgDeGrafico, type EntornoInforme, type ModuloECharts, type PintoresInforme, evaluarValor, expandirTabla, listasDe, type DocumentoLogico, type FuenteInforme, esLista, esObjeto, comoValor, type ContextoValores, type DatosInforme, type Informe, type ParametroInforme } from "@velneo-builder/modelo";
import type { Filtro, Registro } from "@velneo-builder/conector";
import { mensajeError } from "./errores";
import type { SesionActual } from "./sesion";
import { temaDe } from "./tema";
import type { AppEnEjecucion } from "./app";
import { filtroDe } from "./datos";
import { nuevaCacheMaestros, resolverMaestros } from "./maestros";
import { ejecutarBusqueda } from "./reglas";
import { campoClave, clienteVelneo, reglasDe, tablaEsquema } from "./velneo";
import { svgDeCodigo } from "./zxing";

export interface ParametrosInforme {
  valores: Record<string, string | number | boolean | null>;
  /** Obligatorios sin valor (se preguntan). */
  faltan: string[];
  /** Los que llegaron con un valor que no vale para su tipo. */
  errores: Record<string, string>;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function convertir(p: ParametroInforme, crudo: string): { ok: true; v: string | number | boolean } | { ok: false; error: string } {
  const t = crudo.trim();
  switch (p.tipo) {
    case "numero": {
      const n = Number(t.replace(",", "."));
      return Number.isFinite(n) ? { ok: true, v: n } : { ok: false, error: "No es un número" };
    }
    case "fecha":
      return FECHA.test(t) && !Number.isNaN(Date.parse(t)) ? { ok: true, v: t } : { ok: false, error: "Fecha no válida (aaaa-mm-dd)" };
    case "booleano":
      return { ok: true, v: t === "1" || t === "true" || t === "si" || t === "sí" };
    default:
      return t.length <= 500 ? { ok: true, v: t } : { ok: false, error: "Demasiado largo" };
  }
}

/** Solo se aceptan los parámetros declarados; los que faltan toman su valor inicial (si lo tienen). */
export function parametrosDe(informe: Informe, query: Record<string, string>, ctx: ContextoValores): ParametrosInforme {
  const r: ParametrosInforme = { valores: {}, faltan: [], errores: {} };
  for (const [id, p] of Object.entries(informe.parametros)) {
    const crudo = query[id];
    if (crudo !== undefined && crudo !== "") {
      const c = convertir(p, crudo);
      if (c.ok) r.valores[id] = c.v;
      else {
        r.errores[id] = c.error;
        r.valores[id] = null;
      }
      continue;
    }
    let inicial: unknown = null;
    if (p.inicial && crudo === undefined) {
      try {
        inicial = evaluarValor(p.inicial, ctx);
      } catch {
        inicial = null;
      }
    }
    if (p.tipo === "fecha" && inicial instanceof Date) inicial = inicial.toISOString().slice(0, 10);
    r.valores[id] = inicial === undefined || inicial === "" ? null : (inicial as string | number | boolean | null);
    if ((r.valores[id] === null || crudo === "") && p.obligatorio) r.faltan.push(id);
  }
  return r;
}

const vacio = (v: unknown) => v === undefined || v === null || v === "";

/** Tope de valores distintos del vínculo que se piden uno a uno (más: se avisa y se corta). */
export const MAXIMO_VINCULOS = 500;

/**
 * Lee todas las fuentes del informe. Un fallo en una fuente no tumba las demás (sale como aviso).
 * Listas dentro de bandas vinculadas a la fila (p. ej. las líneas de cada pedido):
 *   · si su fuente tiene filtros propios, se lee una vez con ellos y el motor reparte las filas;
 *   · si no, se pide a Velneo por cada valor distinto del vínculo (PED = 1, PED = 2…), de 4 en 4 y hasta
 *     MAXIMO_VINCULOS, para no leer la tabla entera.
 */
export async function datosDeInforme(app: AppEnEjecucion, informe: Informe, ctx: ContextoValores & { usuario: { rol: string } }): Promise<DatosInforme> {
  const velneo = clienteVelneo(app, ctx.usuario.rol, ctx);
  const reglas = reglasDe(app, ctx.usuario.rol, ctx);
  const usados = camposDeInforme(informe);
  const cache = nuevaCacheMaestros();
  const valor = (v: unknown, c: ContextoValores = ctx) => evaluarValor(v as string, c);
  const vinculos = new Map<string, { campo: string; valores: string[] }>();
  for (const { lista } of listasDe(expandirTabla(informe))) {
    if (!lista.vinculo) continue;
    const x = vinculos.get(lista.fuente) ?? { campo: lista.vinculo.campo, valores: [] };
    x.valores.push(lista.vinculo.valor);
    vinculos.set(lista.fuente, x);
  }
  const porPadre = (id: string, f: FuenteInforme) => f.tipo === "lista" && !f.filtros.length && vinculos.has(id) && !!informe.recorre && id !== informe.recorre;

  const camposDe = (id: string, tabla: string) => {
    const campos = new Set(id === informe.recorre ? usados.fila : (usados.fuentes[id] ?? []));
    const clave = campoClave(tablaEsquema(app, tabla));
    if (clave) campos.add(clave);
    const directos = [...campos].filter((c) => !c.includes("."));
    for (const c of campos) if (c.includes(".")) directos.push(c.split(".")[0]!);
    return { campos, directos: [...new Set(directos)] };
  };

  const leer = async (id: string, f: FuenteInforme, extra: Filtro[] = []): Promise<DatosInforme[string]> => {
    const recorre = id === informe.recorre;
    const limite = informe.limiteFilas;
    try {
      if (f.tipo === "lista" || f.tipo === "registro") {
        const { campos, directos } = camposDe(id, f.tabla);
        const pedir = Array.isArray(f.campos) ? [...new Set([...f.campos, ...directos])] : directos;
        let filas: Registro[] = [];
        let recortado = false;
        if (f.tipo === "lista") {
          const filtros = [...f.filtros.map((x) => filtroDe(x, ctx)).filter((x): x is Filtro => x !== null), ...extra];
          // Lo que recorre el detalle o una lista vinculada se lee entero (hasta el límite); una fuente suelta, su «pagina».
          const max = recorre || vinculos.has(id) ? limite : Math.min(limite, f.pagina);
          for await (const r of velneo.tablas.recorrer(f.tabla, { campos: pedir, filtros, orden: f.orden, limite: Math.min(500, max + 1) })) {
            if (filas.length >= max) {
              recortado = true;
              break;
            }
            filas.push(r);
          }
        } else {
          const v = valor(f.clave);
          const campo = f.campoClave ?? campoClave(tablaEsquema(app, f.tabla));
          const reg = vacio(v) ? null : campo ? await velneo.tablas.leer(f.tabla, { partes: { [campo]: v as string | number } }, { campos: pedir }) : await velneo.tablas.leer(f.tabla, { dir: Number(v) }, { campos: pedir });
          filas = reg ? [reg] : [];
        }
        await resolverMaestros(velneo, app, f.tabla, filas as Record<string, unknown>[], [...campos].filter((c) => c.includes(".")), cache);
        return f.tipo === "registro" ? { registro: filas[0] ?? null } : { filas, recortado };
      }
      if (f.tipo === "busqueda") {
        const campos = new Set(recorre ? usados.fila : (usados.fuentes[id] ?? []));
        const vars = Object.fromEntries(
          Object.entries(f.variables)
            .map(([k, v]) => [k, valor(v)] as const)
            .filter((e): e is readonly [string, string | number | boolean] => !vacio(e[1]) && typeof e[1] !== "object"),
        );
        const filas: Registro[] = [];
        let offset = 0;
        let recortado = false;
        for (;;) {
          const p = await ejecutarBusqueda(velneo, reglas, f.busqueda, f.tabla ?? null, vars, { limite: 500, offset });
          filas.push(...p.registros);
          offset += p.recibidos;
          if (filas.length >= limite) {
            recortado = filas.length > limite || p.hayMas;
            filas.length = Math.min(filas.length, limite);
            break;
          }
          if (!p.hayMas || !p.recibidos) break;
        }
        if (f.tabla) await resolverMaestros(velneo, app, f.tabla, filas as Record<string, unknown>[], [...campos].filter((c) => c.includes(".")), cache);
        return { filas, recortado };
      }
      // Proceso: su variable de salida es un JSON (lista u objeto). La seguridad la pone el perfil del rol en Velneo.
      const args = Object.fromEntries(
        Object.entries(f.variables).map(([k, v]) => {
          const x = valor(v);
          return [k, x === undefined ? null : typeof x === "object" && x !== null ? JSON.stringify(x) : x];
        }),
      );
      const r = await velneo.procesos.ejecutar(f.proceso, args as Record<string, string | number | boolean | null>);
      const crudo = r.variables[f.salida];
      let json: unknown = crudo;
      if (typeof crudo === "string") {
        try {
          json = JSON.parse(crudo);
        } catch {
          return { error: `El proceso ${f.proceso} no devolvió un JSON en ${f.salida}` };
        }
      }
      const v = comoValor(json);
      if (esLista(v)) {
        const filas = v.filter(esObjeto) as Registro[];
        return { filas: filas.slice(0, limite), recortado: filas.length > limite };
      }
      return esObjeto(v) ? { registro: v as Registro } : { error: `${f.salida} no es una lista ni un objeto` };
    } catch (e) {
      return { error: mensajeError(e, "No se pudieron leer los datos") };
    }
  };

  const fuentes = Object.entries(informe.datos);
  const primero = Object.fromEntries(await Promise.all(fuentes.filter(([id, f]) => !porPadre(id, f)).map(async ([id, f]) => [id, await leer(id, f)] as const)));
  const padres = informe.recorre ? (primero[informe.recorre]?.filas ?? []) : [];
  for (const [id, f] of fuentes.filter(([i, x]) => porPadre(i, x))) {
    const v = vinculos.get(id)!;
    const distintos = new Map<string, string | number>();
    for (const p of padres)
      for (const formula of v.valores) {
        const x = valor(formula, { ...ctx, fila: p as Record<string, unknown> });
        if (!vacio(x) && (typeof x === "string" || typeof x === "number")) distintos.set(String(x), x);
      }
    const lista = [...distintos.values()];
    const filas: Record<string, unknown>[] = [];
    let error: string | undefined;
    for (let i = 0; i < Math.min(lista.length, MAXIMO_VINCULOS); i += 4) {
      const trozo = await Promise.all(lista.slice(i, Math.min(i + 4, MAXIMO_VINCULOS)).map((x) => leer(id, f, [{ campo: v.campo, op: "eq", valor: x }])));
      for (const t of trozo) {
        if (t.error) error ??= t.error;
        filas.push(...(t.filas ?? []));
      }
    }
    primero[id] = error ? { error } : { filas, recortado: lista.length > MAXIMO_VINCULOS };
  }
  return primero;
}

// ---------------------------------------------------------------- códigos e imágenes de campo

/** Tope de una imagen de campo que se incrusta (bytes). */
export const LIMITE_IMAGEN_CAMPO = 4 * 1024 * 1024;
const TIPOS_IMAGEN = /^image\/(png|jpeg|gif|webp|svg\+xml)$/;

async function leerHasta(cuerpo: ReadableStream<Uint8Array> | null, limite: number): Promise<Uint8Array | null> {
  if (!cuerpo) return new Uint8Array();
  const trozos: Uint8Array[] = [];
  let total = 0;
  const lector = cuerpo.getReader();
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > limite) {
      await lector.cancel();
      return null;
    }
    trozos.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const t of trozos) out.set(t, (o += t.length) - t.length);
  return out;
}

/**
 * Pintores del servidor: códigos con ZXing y las imágenes de los campos objeto descargadas con la clave del rol
 * (y sus reglas de datos), como data:. Solo URLs de objetos de Velneo (data/tables/…/records/…/CAMPO).
 */
let echartsServidor: Promise<ModuloECharts> | null = null;

export function pintoresDeInforme(app: AppEnEjecucion, ctx: ContextoValores & { usuario: { rol: string } }): PintoresInforme {
  return {
    codigo: svgDeCodigo,
    // ECharts en Node con ssr (sin DOM): solo se carga si el informe tiene gráficos.
    async grafico(espec) {
      echartsServidor ??= import("echarts").then((m) => m as unknown as ModuloECharts);
      return svgDeGrafico(await echartsServidor, espec);
    },
    async objeto(url) {
      if (!/\/data\/tables\/[A-Za-z0-9_]+\/records\/[^/]+\/[A-Za-z0-9_]+$/.test(url.split("?")[0]!)) throw new Error("no es la dirección de un campo objeto de Velneo");
      const obj = await clienteVelneo(app, ctx.usuario.rol, ctx).objetos.descargarUrl(url);
      const tipo = (obj.contentType.split(";")[0] ?? "").trim().toLowerCase();
      if (!TIPOS_IMAGEN.test(tipo)) {
        await obj.cuerpo?.cancel();
        return null;
      }
      if (obj.longitud !== undefined && obj.longitud > LIMITE_IMAGEN_CAMPO) {
        await obj.cuerpo?.cancel();
        throw new Error(`una imagen pasa de ${LIMITE_IMAGEN_CAMPO / 1024 / 1024} MB`);
      }
      const bytes = await leerHasta(obj.cuerpo, LIMITE_IMAGEN_CAMPO);
      if (!bytes) throw new Error(`una imagen pasa de ${LIMITE_IMAGEN_CAMPO / 1024 / 1024} MB`);
      if (!bytes.length) return null;
      return `data:${tipo};base64,${Buffer.from(bytes).toString("base64")}`;
    },
  };
}

// ---------------------------------------------------------------- subinformes

/** Tope de lecturas de subinformes distintas (informe + parámetros) por petición. */
export const MAXIMO_SUBINFORMES = 300;
type CacheSubinformes = Map<string, { informe: Informe; datos: DatosInforme } | null>;
const claveSub = (id: string, p: Record<string, unknown>) => `${id}\u0000${JSON.stringify(Object.entries(p).sort(([a], [b]) => a.localeCompare(b)))}`;

/**
 * Construye el documento y lee lo que sus subinformes piden (cada combinación de informe y parámetros una vez, de 4
 * en 4, con la clave del rol y sus reglas), y vuelve a construir hasta tenerlo todo (un nivel por vuelta). Un
 * subinforme que no existe o que el rol no puede imprimir no se pinta (y se avisa).
 */
async function conSubinformes(app: AppEnEjecucion, informe: Informe, datos: DatosInforme, entorno: EntornoInforme, base: ContextoValores & { usuario: { rol: string } }, cache: CacheSubinformes): Promise<DocumentoLogico> {
  const todos = informesDeApp(app.app);
  const resolver: EntornoInforme["subinformes"] = (id, p) => cache.get(claveSub(id, p));
  let doc = construirDocumento(informe, datos, { ...entorno, subinformes: resolver });
  for (let vuelta = 0; vuelta < 3 && doc.pendientes?.length; vuelta++) {
    const faltan = new Map<string, { informe: string; parametros: Record<string, unknown> }>();
    for (const x of doc.pendientes) if (!cache.has(claveSub(x.informe, x.parametros))) faltan.set(claveSub(x.informe, x.parametros), x);
    const lista = [...faltan.entries()];
    const sitio = Math.max(0, MAXIMO_SUBINFORMES - cache.size);
    if (lista.length > sitio) doc.avisos.push(`El informe pide ${lista.length} subinformes distintos: se leen ${sitio}`);
    for (const [k] of lista.slice(sitio)) cache.set(k, null);
    const leer = lista.slice(0, sitio);
    for (let i = 0; i < leer.length; i += 4)
      await Promise.all(
        leer.slice(i, i + 4).map(async ([k, x]) => {
          const sub = todos[x.informe];
          if (!sub || !rolPermitido(sub.roles, base.usuario.rol)) return cache.set(k, null);
          cache.set(k, { informe: sub, datos: await datosDeInforme(app, { ...sub, contextos: sub.contextos ?? [] }, { ...base, param: x.parametros, contextosDatos: sub.contextos ?? [] }) });
        }),
      );
    doc = construirDocumento(informe, datos, { ...entorno, subinformes: resolver });
  }
  // Lo que quede sin leer (más niveles de los que se recorren): no se pinta.
  if (doc.pendientes?.length) doc = construirDocumento(informe, datos, { ...entorno, subinformes: (id, p) => cache.get(claveSub(id, p)) ?? null });
  return doc;
}

// ---------------------------------------------------------------- documentos (uno o un lote)

/** Tope de documentos de un lote. */
export const LIMITE_LOTE = 200;

export type ConsultaInforme = Record<string, string | string[] | undefined>;

export type Documentos =
  | { ok: true; documentos: DocumentoLogico[]; lote: { parametro: string; valores: string[] } | null }
  | { ok: false; parametros: ParametrosInforme; error?: string };

/**
 * Los documentos lógicos de un informe para esta consulta. Un parámetro con varios valores (?pedido=1&pedido=2)
 * es un LOTE: un documento por valor (los demás parámetros, iguales para todos). Solo un parámetro puede repetirse.
 */
export async function documentosDeInforme(app: AppEnEjecucion, informe: Informe, sesion: SesionActual, sp: ConsultaInforme): Promise<Documentos> {
  const usuario = { rol: sesion.usuario.rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre };
  // Los contextos de datos del informe se aplican al leer sus fuentes (reglas.ts), como en una página.
  const base: ContextoValores & { usuario: { rol: string } } = { usuario, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria, contextosDatos: informe.contextos ?? [] };
  const declarados = Object.keys(informe.parametros);
  const simples: Record<string, string> = {};
  let lote: { parametro: string; valores: string[] } | null = null;
  for (const k of declarados) {
    const v = sp[k];
    if (Array.isArray(v) && v.length > 1) {
      if (lote) return { ok: false, parametros: parametrosDe(informe, simples, base), error: `Solo un parámetro puede llevar varios valores (${lote.parametro} y ${k})` };
      lote = { parametro: k, valores: v.slice(0, LIMITE_LOTE) };
    } else if (v !== undefined) simples[k] = Array.isArray(v) ? (v[0] ?? "") : v;
  }
  const subs: CacheSubinformes = new Map();
  const juegos = lote ? lote.valores.map((x) => ({ ...simples, [lote!.parametro]: x })) : [simples];
  const logo = temaDe(app).logo;
  const documentos: DocumentoLogico[] = [];
  for (const q of juegos) {
    const prm = parametrosDe(informe, q, base);
    if (prm.faltan.length || Object.keys(prm.errores).length) return { ok: false, parametros: prm };
    const ctx = { ...base, param: prm.valores };
    const datos = await datosDeInforme(app, informe, ctx);
    const entorno: EntornoInforme = { parametros: prm.valores, sesion: sesion.variables, usuario, zonaHoraria: app.app.zonaHoraria, logo: logo ? `/api/recurso/${logo}` : null };
    documentos.push(await conSubinformes(app, informe, datos, entorno, base, subs));
  }
  // Códigos como SVG e imágenes de campo incrustadas: el documento va entero a la página y al impresor.
  await completarDocumentos(documentos, pintoresDeInforme(app, { ...base }));
  if (lote && Array.isArray(sp[lote.parametro]) && (sp[lote.parametro] as string[]).length > LIMITE_LOTE) documentos[0]!.avisos.unshift(`El lote tiene más de ${LIMITE_LOTE} documentos: se sacan los ${LIMITE_LOTE} primeros`);
  return { ok: true, documentos, lote };
}

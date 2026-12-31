/**
 * Propuestas de cambio (EQUIPO-Y-NEGOCIO.md §10, E3a): un borrador propio de la app con los documentos que toca y
 * cómo estaban al tocarlos, y la fusión a tres bandas por propiedades (no por texto). Puro: el almacén vive en el editor.
 */
import { igualContenido as igual, leerDoc, ponerDoc, documentosCambiados, type AppJson } from "./historial.js";
import { VERSION_MODELO } from "./migraciones.js";
import { textoVelneo } from "./eventos/codigo.js";
import type { Instruccion } from "./eventos/tipos.js";

type Crudo = Record<string, unknown>;
type Ruta = (string | number)[];

export type EstadoPropuesta = "abierta" | "fusionada" | "descartada";

export interface Propuesta {
  v: 1;
  id: string;
  /** Versión del formato de las apps con que se guardaron sus documentos (para migrarlos al leerla). */
  modelo: string;
  titulo: string;
  nota?: string;
  autor: string;
  creada: string;
  actualizada: string;
  estado: EstadoPropuesta;
  /** Cada documento tocado («app» o «pagina:<id>») tal como estaba en la app al tocarlo (null = no existía). */
  base: Record<string, Crudo | null>;
  /** Cada documento tocado tal como queda en la propuesta (null = borrado). */
  docs: Record<string, Crudo | null>;
  aprobadaPor?: string;
  fusionada?: string;
  descartadaPor?: string;
}

/** Id corto y legible para una propuesta nueva: fecha + 4 letras. */
export function idPropuesta(cuando: string, azar: () => number = Math.random): string {
  const letras = Array.from({ length: 4 }, () => "abcdefghijkmnpqrstuvwxyz23456789"[Math.floor(azar() * 32)]).join("");
  return `${cuando.slice(0, 10).replace(/-/g, "")}-${letras}`;
}

export function nuevaPropuesta(id: string, titulo: string, autor: string, cuando: string, nota?: string): Propuesta {
  return { v: 1, id, modelo: VERSION_MODELO, titulo: titulo.trim() || "Propuesta sin título", ...(nota?.trim() ? { nota: nota.trim() } : {}), autor, creada: cuando, actualizada: cuando, estado: "abierta", base: {}, docs: {} };
}

/** La app principal con los documentos de la propuesta encima: lo que se edita en modo propuesta. */
export function appConPropuesta(principal: AppJson, p: Propuesta): AppJson {
  let a = principal;
  for (const [doc, valor] of Object.entries(p.docs)) a = ponerDoc(a, doc, valor);
  return a;
}

/**
 * Guardar en modo propuesta: lo que difiere de la app principal pasa a la propuesta (con su base la primera vez que se
 * toca); un documento que vuelve a ser igual que en la principal sale de la propuesta.
 */
export function actualizarPropuesta(p: Propuesta, principal: AppJson, nueva: AppJson, cuando: string): Propuesta {
  const base = { ...p.base };
  const docs = { ...p.docs };
  const tocados = new Set([...documentosCambiados(principal, nueva).map((c) => c.doc), ...Object.keys(docs)]);
  for (const doc of tocados) {
    const ahora = leerDoc(nueva, doc);
    const enPrincipal = leerDoc(principal, doc);
    if (igual(ahora, enPrincipal)) {
      delete docs[doc];
      delete base[doc];
      continue;
    }
    if (!(doc in base)) base[doc] = enPrincipal;
    docs[doc] = ahora;
  }
  return { ...p, modelo: VERSION_MODELO, base, docs, actualizada: cuando };
}

// ---------------------------------------------------------------- fusión a tres bandas

/** Un choque: las dos partes cambiaron lo mismo de forma distinta. `undefined` = quitado. */
export interface Choque {
  doc: string;
  ruta: Ruta;
  /** Clave para elegir: `doc|ruta`. */
  clave: string;
  base: unknown;
  app: unknown;
  propuesta: unknown;
}

/** Qué gana en cada choque (por su clave). Sin elección, gana la app principal. */
export type Elecciones = Record<string, "app" | "propuesta">;

export interface ResultadoFusion {
  app: AppJson;
  choques: Choque[];
  /** Documentos que cambian en la app principal al fusionar. */
  cambiados: string[];
}

const QUITADO = Symbol("quitado");
const esObjeto = (v: unknown): v is Crudo => !!v && typeof v === "object" && !Array.isArray(v);
const conId = (v: unknown): v is Crudo[] => Array.isArray(v) && v.length > 0 && v.every((x) => esObjeto(x) && typeof x.id === "string") && new Set(v.map((x) => (x as Crudo).id)).size === v.length;
const claveDe = (doc: string, ruta: Ruta) => `${doc}|${ruta.join("/")}`;

class Fusion {
  choques: Choque[] = [];
  constructor(
    readonly doc: string,
    readonly elecciones: Elecciones,
  ) {}

  /** Un choque: se anota y se resuelve con la elección (o la app). */
  choque(ruta: Ruta, base: unknown, app: unknown, propuesta: unknown): unknown {
    const clave = claveDe(this.doc, ruta);
    this.choques.push({ doc: this.doc, ruta, clave, base, app, propuesta });
    return this.elecciones[clave] === "propuesta" ? propuesta : app;
  }

  /** `undefined` = no existe en ese lado. */
  valor(base: unknown, app: unknown, prop: unknown, ruta: Ruta): unknown {
    if (igual(app, prop)) return app;
    if (igual(base, app)) return prop;
    if (igual(base, prop)) return app;
    // Los dos cambiaron, y distinto.
    if (esObjeto(app) && esObjeto(prop) && (base === undefined || esObjeto(base))) return this.objeto((base ?? {}) as Crudo, app, prop, ruta);
    if ((conId(app) || (Array.isArray(app) && !app.length)) && (conId(prop) || (Array.isArray(prop) && !prop.length)) && (base === undefined || conId(base) || (Array.isArray(base) && !base.length)) && (conId(app) || conId(prop)))
      return this.lista((base ?? []) as Crudo[], app as Crudo[], prop as Crudo[], ruta);
    return this.choque(ruta, base, app, prop);
  }

  objeto(base: Crudo, app: Crudo, prop: Crudo, ruta: Ruta): Crudo {
    const out: Crudo = {};
    // Orden de claves: las de la propuesta, y después las nuevas de la app.
    for (const k of new Set([...Object.keys(prop), ...Object.keys(app), ...Object.keys(base)])) {
      const v = this.valor(base[k], app[k], prop[k], [...ruta, k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  /** Listas de cosas con id: elemento a elemento, con el orden de la propuesta y lo nuevo de la app en su sitio. */
  lista(base: Crudo[], app: Crudo[], prop: Crudo[], ruta: Ruta): Crudo[] {
    const mb = new Map(base.map((x) => [String(x.id), x]));
    const ma = new Map(app.map((x) => [String(x.id), x]));
    const mp = new Map(prop.map((x) => [String(x.id), x]));
    const resultado = new Map<string, Crudo | typeof QUITADO>();
    for (const id of new Set([...mp.keys(), ...ma.keys()])) {
      const r = [...ruta, id];
      const b = mb.get(id);
      const a = ma.get(id);
      const p = mp.get(id);
      let v: unknown;
      if (a && p) v = this.valor(b, a, p, r);
      else if (p) v = b === undefined ? p : igual(b, p) ? undefined : this.choque(r, b, undefined, p); // la app lo quitó
      else v = b === undefined ? a : igual(b, a) ? undefined : this.choque(r, b, a, undefined); // la propuesta lo quitó
      resultado.set(id, v === undefined ? QUITADO : (v as Crudo));
    }
    // Orden: el de la propuesta; lo que solo está en la app va detrás de su anterior en la app.
    const orden = prop.map((x) => String(x.id));
    app.forEach((x, i) => {
      const id = String(x.id);
      if (orden.includes(id)) return;
      let pos = 0;
      for (let j = i - 1; j >= 0; j--) {
        const k = orden.indexOf(String(app[j]!.id));
        if (k >= 0) {
          pos = k + 1;
          break;
        }
      }
      orden.splice(pos, 0, id);
    });
    return orden.map((id) => resultado.get(id)).filter((x): x is Crudo => !!x && x !== QUITADO);
  }
}

/**
 * Fusiona una propuesta en la app principal tal como está ahora. Documento a documento, a tres bandas (base de la
 * propuesta, app principal, propuesta): objetos por propiedad, listas con id por elemento, lo demás entero.
 */
export function fusionarPropuesta(principal: AppJson, p: Propuesta, elecciones: Elecciones = {}): ResultadoFusion {
  let a = principal;
  const choques: Choque[] = [];
  const cambiados: string[] = [];
  for (const [doc, prop] of Object.entries(p.docs)) {
    const base = p.base[doc] ?? null;
    const actual = leerDoc(principal, doc);
    const f = new Fusion(doc, elecciones);
    const v = f.valor(base ?? undefined, actual ?? undefined, prop ?? undefined, []);
    choques.push(...f.choques);
    const nuevo = (v ?? null) as Crudo | null;
    if (doc === "app" && !nuevo) continue; // los ajustes de la app no se borran
    if (!igual(nuevo, actual)) {
      a = ponerDoc(a, doc, nuevo);
      cambiados.push(doc);
    }
  }
  return { app: a, choques, cambiados };
}

/** Choques de la propuesta con la app principal ahora (sin elegir nada). */
export const choquesDePropuesta = (principal: AppJson, p: Propuesta) => fusionarPropuesta(principal, p).choques;

/**
 * Ruta legible de un choque: «Página Artículos › boton nuevo › texto». Cada elemento con id se nombra por su tipo
 * (o su título) y su id; `titulo` traduce el id de página.
 */
export function textoRuta(c: Choque, p: Propuesta, principal: AppJson, titulo?: (id: string) => string): string {
  const partes: string[] = [c.doc === "app" ? "Ajustes de la app" : `Página ${titulo ? titulo(c.doc.slice(7)) : c.doc.slice(7)}`];
  let nodo: unknown = p.docs[c.doc] ?? leerDoc(principal, c.doc) ?? p.base[c.doc];
  const nombre = (x: Crudo) => [x.tipo ?? x.cmd ?? x.titulo, x.id].filter(Boolean).join(" ");
  c.ruta.forEach((seg, i) => {
    const ultimo = i === c.ruta.length - 1;
    if (Array.isArray(nodo)) {
      const x = nodo.find((e) => esObjeto(e) && e.id === seg) as Crudo | undefined;
      partes.push(x ? nombre(x) : String(seg));
      nodo = x;
      return;
    }
    nodo = esObjeto(nodo) ? nodo[seg as string] : undefined;
    // Las claves que solo contienen (raiz, hijos, props, lineas…) no se nombran: se nombra lo que hay dentro.
    if (!ultimo && (Array.isArray(nodo) || (seg === "props" && esObjeto(nodo)))) return;
    partes.push(!ultimo && esObjeto(nodo) && typeof nodo.id === "string" ? nombre(nodo) : String(seg));
  });
  return partes.join(" › ");
}

// ---------------------------------------------------------------- revisión: propiedades antes → después

export interface PropiedadCambiada {
  /** Id del componente (o «(página)» para los ajustes de la página). */
  nodo: string;
  tipo?: string;
  prop: string;
  antes: unknown;
  despues: unknown;
}

/** Componentes de un árbol por id (sin sus hijos). */
function componentes(raiz: unknown, out = new Map<string, Crudo>()): Map<string, Crudo> {
  if (!esObjeto(raiz)) return out;
  if (typeof raiz.id === "string") out.set(raiz.id, raiz);
  for (const v of Object.values(raiz)) {
    if (Array.isArray(v)) for (const x of v) if (esObjeto(x) && typeof x.tipo === "string") componentes(x, out);
    if (esObjeto(v) && typeof v.tipo === "string" && typeof v.id === "string") componentes(v, out);
  }
  return out;
}
const esHijo = (v: unknown) => (Array.isArray(v) && v.some((x) => esObjeto(x) && typeof x.tipo === "string" && typeof x.id === "string")) || (esObjeto(v) && typeof v.tipo === "string" && typeof v.id === "string");

/**
 * Tabla `antes → después` de una página: cada propiedad que cambia en cada componente (sin contar sus hijos, que van en
 * su propia fila) y los ajustes de la página. Los eventos van aparte (diferencia de líneas).
 */
export function propiedadesCambiadas(antes: Crudo | null, despues: Crudo | null): PropiedadCambiada[] {
  const out: PropiedadCambiada[] = [];
  const ca = componentes(antes?.raiz);
  const cd = componentes(despues?.raiz);
  for (const id of new Set([...ca.keys(), ...cd.keys()])) {
    const a = ca.get(id);
    const d = cd.get(id);
    const tipo = String((d ?? a)!.tipo ?? "");
    if (!a || !d) {
      out.push({ nodo: id, tipo, prop: a ? "(quitado)" : "(nuevo)", antes: a ? tipo : undefined, despues: d ? tipo : undefined });
      continue;
    }
    for (const k of new Set([...Object.keys(a), ...Object.keys(d)])) {
      if (k === "id" || esHijo(a[k]) || esHijo(d[k])) continue;
      if (igual(a[k], d[k])) continue;
      // Las propiedades del componente van en `props`: una fila por cada una.
      if (k === "props" && (esObjeto(a[k]) || a[k] === undefined) && (esObjeto(d[k]) || d[k] === undefined)) {
        const pa = (a[k] ?? {}) as Crudo;
        const pd = (d[k] ?? {}) as Crudo;
        for (const q of new Set([...Object.keys(pa), ...Object.keys(pd)])) if (!esHijo(pa[q]) && !esHijo(pd[q]) && !igual(pa[q], pd[q])) out.push({ nodo: id, tipo, prop: q, antes: pa[q], despues: pd[q] });
        continue;
      }
      out.push({ nodo: id, tipo, prop: k, antes: a[k], despues: d[k] });
    }
  }
  for (const k of new Set([...Object.keys(antes ?? {}), ...Object.keys(despues ?? {})])) {
    if (k === "raiz" || k === "manejadores" || k === "id") continue;
    if (!igual(antes?.[k], despues?.[k])) out.push({ nodo: "(página)", prop: k, antes: antes?.[k], despues: despues?.[k] });
  }
  return out;
}

// ---------------------------------------------------------------- revisión: eventos, línea a línea

export interface LineaDiferencia {
  tipo: "igual" | "nueva" | "quitada";
  texto: string;
}
export interface EventoCambiado {
  manejador: string;
  estado: "nuevo" | "quitado" | "cambiado";
  lineas: LineaDiferencia[];
}

/** Diferencia de dos listas de líneas (la subsecuencia común más larga). */
export function diferenciaTexto(antes: readonly string[], despues: readonly string[]): LineaDiferencia[] {
  const n = antes.length;
  const m = despues.length;
  const t: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i]![j] = antes[i] === despues[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const out: LineaDiferencia[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && antes[i] === despues[j]) {
      out.push({ tipo: "igual", texto: antes[i]! });
      i++;
      j++;
    } else if (j < m && (i >= n || t[i]![j + 1]! >= t[i + 1]![j]!)) out.push({ tipo: "nueva", texto: despues[j++]! });
    else out.push({ tipo: "quitada", texto: antes[i++]! });
  }
  return out;
}

const textoManejador = (m: unknown): string[] => {
  if (!esObjeto(m)) return [];
  if (m.lenguaje === "typescript") return String(m.codigo ?? "").split("\n");
  try {
    return textoVelneo((Array.isArray(m.instrucciones) ? m.instrucciones : []) as Instruccion[]).split("\n").filter((l) => l.length);
  } catch {
    return [];
  }
};

/** Los manejadores de una página que cambian, con sus líneas (texto como en el editor de código). */
export function eventosCambiados(antes: Crudo | null, despues: Crudo | null): EventoCambiado[] {
  const ma = (esObjeto(antes?.manejadores) ? antes!.manejadores : {}) as Crudo;
  const md = (esObjeto(despues?.manejadores) ? despues!.manejadores : {}) as Crudo;
  const out: EventoCambiado[] = [];
  for (const id of new Set([...Object.keys(ma), ...Object.keys(md)])) {
    if (igual(ma[id], md[id])) continue;
    out.push({ manejador: id, estado: !(id in ma) ? "nuevo" : !(id in md) ? "quitado" : "cambiado", lineas: diferenciaTexto(textoManejador(ma[id]), textoManejador(md[id])) });
  }
  return out;
}

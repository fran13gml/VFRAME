/**
 * Componentes y comandos PROPIOS de una app (IA-APP-COMPLETA.md §6). Cuando falta algo en el catálogo, el
 * desarrollador (o la IA, con su aprobación) lo crea para esa app, y queda disponible como uno más:
 *
 *   · compuesto: se arma con componentes de serie; al cargar la página se EXPANDE a definición normal, así que el
 *     validador, los permisos, los datos y los eventos funcionan como siempre (todo es definición);
 *   · html: HTML, CSS y JS en un marco aislado (sandbox sin allow-same-origin, CSP sin red): recibe sus propiedades y,
 *     si se le da una fuente, los registros que el usuario ya puede ver; habla con la app solo por señales declaradas;
 *   · comando propio: una secuencia de comandos con parámetros y salida. Se ejecuta como un manejador más
 *     (CMD_<ID> en cada página), así que la lista blanca del servidor lo autoriza igual.
 */
import { z } from "zod";
import { definirComponente } from "./componentes.js";
import { definirComando } from "./eventos/catalogo.js";
import { prop } from "./props.js";
import { expandirListas } from "./listas.js";
import { ComandoPropio, ComponentePropio, type App, type Nodo, type Pagina } from "./esquemas.js";
import type { Instruccion, Manejador } from "./eventos/tipos.js";

export const TIPO_PROPIO = "propio";
export const prefijoComando = (id: string) => `CMD_${id}`;

export const Propio = definirComponente({
  tipo: TIPO_PROPIO,
  nombre: "Componente propio",
  categoria: "personalizados",
  descripcion: "Un componente propio de esta app (app.json › componentes): compuesto con los de serie o HTML aislado. Sus propiedades y señales son las que declara.",
  icono: "propio",
  hijos: false,
  propiedades: z.object({
    componente: prop.componentePropio({ etiqueta: "Componente" }),
    valores: prop.valoresPropio({ etiqueta: "Propiedades", propComponente: "componente" }),
  }),
  plantilla: () => ({ valores: {} }),
});

definirComando({
  id: "comandoPropio",
  nombre: "Comando propio",
  velneo: "Ejecutar proceso (de la app)",
  carpeta: ["Básicos", "Ejecución"],
  descripcion: "Ejecuta un comando propio de la app (app.json › comandos) con sus parámetros y, si devuelve algo, lo guarda en una variable.",
  parametros: z.object({
    comando: prop.comandoPropio({ etiqueta: "Comando", requerida: true }),
    argumentos: prop.argumentosComando({ etiqueta: "Parámetros", propComando: "comando" }),
    variable: prop.variable({ etiqueta: "Resultado en", ambito: "local", ayuda: "Opcional: la salida del comando." }),
  }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  creaVariables: ["variable"],
  corre: "navegador",
  espera: true,
  implementacion: "vf.comando",
  texto: (i, e) =>
    `${typeof i.comando === "string" ? i.comando : "…"} ( ${Object.entries((i.argumentos as Record<string, unknown>) ?? {})
      .map(([k, v]) => `${k} = ${e.f(v)}`)
      .join(", ")} )${typeof i.variable === "string" && i.variable ? ` → ${i.variable}` : ""}`,
  ts: (i, e) => `${typeof i.variable === "string" && i.variable ? `${e.v(i.variable)} = ` : ""}await vf.comando(${e.cadena(String(i.comando ?? ""))}, {});`,
});

// ---------------------------------------------------------------- valores de una instancia

/** Valor de cada propiedad: lo que diga la instancia o el defecto. */
export function valoresInstancia(def: ComponentePropio, valores: Record<string, unknown> | undefined): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, p] of Object.entries(def.propiedades)) {
    const v = valores?.[k];
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[k] = v;
    else if (p.defecto !== undefined) out[k] = p.defecto;
  }
  return out;
}

const HUECO = /\{\{\s*([a-z][a-zA-Z0-9]*)\s*\}\}/g;
/** Cambia {{propiedad}} por su valor en todos los textos (props, condiciones, fórmulas de los manejadores). */
function sustituir<T>(v: T, valores: Record<string, string | number | boolean>): T {
  if (typeof v === "string") {
    const solo = /^\{\{\s*([a-z][a-zA-Z0-9]*)\s*\}\}$/.exec(v);
    // Un hueco solo conserva el tipo (número, sí/no).
    if (solo && solo[1]! in valores) return valores[solo[1]!] as T;
    return v.replace(HUECO, (m, k: string) => (k in valores ? String(valores[k]) : m)) as T;
  }
  if (Array.isArray(v)) return v.map((x) => sustituir(x, valores)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sustituir(x, valores)])) as T;
  return v;
}

// ---------------------------------------------------------------- expansión

export interface ProblemaPropio {
  nodo: string;
  mensaje: string;
  nivel: "error" | "aviso";
}

const MAX_ANIDADOS = 5;

/**
 * Expande en una página los compuestos (y los compuestos dentro de compuestos, hasta 5 niveles) y añade los
 * comandos propios como manejadores CMD_<ID>. Puro. Los HTML se quedan como nodo «propio» (los pinta el runtime).
 * Ids: el compuesto conserva el id de la instancia en su raíz; lo de dentro pasa a <instancia>_<id>.
 */
export function expandirPropios(p0: Pagina, app: App): { pagina: Pagina; problemas: ProblemaPropio[] } {
  // Primero las listas reutilizables (también las que haya dentro de un compuesto se expanden en su página).
  const el = expandirListas(p0, app.listas as Record<string, unknown> | undefined);
  const p = el.pagina;
  const problemas: ProblemaPropio[] = [...el.problemas];
  const defs = app.componentes ?? {};
  const comandos = app.comandos ?? {};
  if (!Object.keys(defs).length && !Object.keys(comandos).length) return { pagina: p, problemas };
  const manejadores: Record<string, Manejador> = { ...p.manejadores };
  let conexiones = [...(p.conexiones ?? [])];

  const visitar = (n: Nodo, nivel: number, cadena: string[]): Nodo => {
    const hijos = n.hijos?.map((h) => visitar(h, nivel, cadena));
    const base: Nodo = hijos ? { ...n, hijos } : n;
    if (n.tipo !== TIPO_PROPIO) return base;
    const id = String(n.props?.componente ?? "");
    // Con sus valores por defecto (el editor trabaja con la definición tal cual está en el fichero).
    const leido = defs[id] ? ComponentePropio.safeParse(defs[id]) : null;
    const def = leido?.success ? leido.data : undefined;
    if (leido && !leido.success) {
      problemas.push({ nodo: n.id, mensaje: `La definición de "${id}" no es válida (app.json › componentes)`, nivel: "error" });
      return base;
    }
    if (!def) {
      problemas.push({ nodo: n.id, mensaje: id ? `El componente propio "${id}" no existe en app.json › componentes` : "Elige el componente propio", nivel: "error" });
      return base;
    }
    const valores = valoresInstancia(def, n.props?.valores as Record<string, unknown> | undefined);
    for (const [k, pr] of Object.entries(def.propiedades)) if (pr.requerida && (valores[k] === undefined || valores[k] === "")) problemas.push({ nodo: n.id, mensaje: `Falta «${pr.etiqueta}» (${k})`, nivel: "error" });
    if (def.tipo !== "compuesto") {
      // HTML: qué campos de qué fuentes lee (para pedir a Velneo solo eso: plan-datos).
      const camposFuentes: Record<string, string[]> = {};
      for (const [k, pr] of Object.entries(def.propiedades)) if (pr.tipo === "fuente" && typeof valores[k] === "string" && valores[k]) camposFuentes[valores[k] as string] = pr.campos ?? [];
      return { ...base, props: { ...base.props, camposFuentes } };
    }
    if (cadena.includes(id) || nivel >= MAX_ANIDADOS) {
      problemas.push({ nodo: n.id, mensaje: `El compuesto "${id}" se usa dentro de sí mismo o hay demasiados anidados`, nivel: "error" });
      return { ...base, tipo: "seccion", props: {} };
    }
    const pref = (x: string) => (x === def.contenido.id ? n.id : `${n.id}_${x}`);
    const PREF = `${n.id.toUpperCase()}_`;
    const renombrar = (m: Nodo): Nodo => ({ ...m, id: pref(m.id), ...(m.hijos ? { hijos: m.hijos.map(renombrar) } : {}) });
    const contenido = sustituir(renombrar(def.contenido), valores);
    // Lo común de la instancia (roles, visible si, tamaño…) manda sobre la raíz del compuesto.
    const { id: _i, tipo: _t, props: _p, hijos: _h, ...comunes } = n;
    const raiz = visitar({ ...contenido, ...comunes, id: n.id }, nivel + 1, [...cadena, id]);
    // Manejadores internos con nombre propio de la instancia; sus llamadas entre ellos también.
    const nombre = (m: string) => (m in def.manejadores ? PREF + m : m);
    const renombrarLlamadas = (l: readonly Instruccion[]): Instruccion[] =>
      l.map((i) => {
        const r: Instruccion = { ...i };
        if (i.cmd === "ejecutarManejador" && typeof i.manejador === "string") r.manejador = nombre(i.manejador);
        for (const [k, v] of Object.entries(i)) if (Array.isArray(v) && v.every((x) => x && typeof x === "object" && "cmd" in x)) r[k] = renombrarLlamadas(v as Instruccion[]);
        return r;
      });
    for (const [k, m] of Object.entries(def.manejadores)) manejadores[PREF + k] = sustituir({ ...m, instrucciones: renombrarLlamadas(m.instrucciones) }, valores);
    for (const c of def.conexiones) conexiones.push({ ...c, control: c.control ? pref(c.control) : n.id, manejador: nombre(c.manejador) });
    // Señales propias: lo conectado a la instancia pasa a la señal del componente de dentro.
    conexiones = conexiones.flatMap((c) => {
      if (c.control !== n.id) return [c];
      const s = def.senales.find((x) => x.id === c.senal);
      if (!s?.desde) return [c];
      return [{ ...c, control: pref(s.desde.nodo), senal: s.desde.senal }];
    });
    return raiz;
  };
  const raiz = visitar(p.raiz, 0, []);
  for (const [id, c0] of Object.entries(comandos)) {
    const r = ComandoPropio.safeParse(c0);
    if (!r.success) continue;
    const c = r.data;
    const k = prefijoComando(id);
    if (k in (p.manejadores ?? {})) continue;
    manejadores[k] = { nombre: c.nombre, lenguaje: "velneo", variables: { ...Object.fromEntries(Object.entries(c.parametros).map(([n, x]) => [n, { tipo: x.tipo }])), ...c.variables }, instrucciones: c.instrucciones, ...(c.salida ? { salida: c.salida } : {}) } as Manejador;
  }
  return { pagina: { ...p, raiz, manejadores, conexiones }, problemas };
}

// ---------------------------------------------------------------- validación de las definiciones

export interface ProblemaDefinicion {
  donde: string;
  mensaje: string;
  nivel: "error" | "aviso";
}

/** Lo que se comprueba de app.json › componentes y comandos sin página (el contenido se valida expandido en cada uso). */
export function validarPropios(app: App, existe: (tipo: string) => boolean, comandoExiste: (id: string) => boolean): ProblemaDefinicion[] {
  const out: ProblemaDefinicion[] = [];
  for (const [id, d] of Object.entries(app.componentes ?? {})) {
    const donde = `app.json › componentes › ${id}`;
    if (existe(id)) out.push({ donde, nivel: "error", mensaje: `"${id}" se llama igual que un componente de serie: usa otro nombre` });
    for (const [k, pr] of Object.entries(d.propiedades)) {
      if (pr.tipo === "opciones" && !pr.opciones?.length) out.push({ donde: `${donde} › propiedades › ${k}`, nivel: "error", mensaje: "Una propiedad de opciones necesita sus opciones" });
      if (pr.tipo === "campo" && (!pr.deFuente || d.propiedades[pr.deFuente]?.tipo !== "fuente")) out.push({ donde: `${donde} › propiedades › ${k}`, nivel: "error", mensaje: "Un campo necesita «deFuente»: el nombre de una propiedad de tipo fuente" });
    }
    if (d.tipo === "compuesto") {
      const ids = new Set<string>();
      const recorrer = (n: Nodo) => {
        ids.add(n.id);
        if (n.tipo === TIPO_PROPIO && n.props?.componente === id) out.push({ donde, nivel: "error", mensaje: "Un compuesto no puede contenerse a sí mismo" });
        else if (!existe(n.tipo) && n.tipo !== TIPO_PROPIO) out.push({ donde: `${donde} › ${n.id}`, nivel: "error", mensaje: `Componente desconocido: "${n.tipo}"` });
        n.hijos?.forEach(recorrer);
      };
      recorrer(d.contenido);
      for (const s of d.senales) {
        if (!s.desde) out.push({ donde: `${donde} › senales › ${s.id}`, nivel: "error", mensaje: "En un compuesto, cada señal dice de qué componente de dentro sale (desde)" });
        else if (!ids.has(s.desde.nodo)) out.push({ donde: `${donde} › senales › ${s.id}`, nivel: "error", mensaje: `"${s.desde.nodo}" no está dentro del compuesto` });
      }
      for (const c of d.conexiones) {
        if (c.control && !ids.has(c.control)) out.push({ donde: `${donde} › conexiones`, nivel: "error", mensaje: `"${c.control}" no está dentro del compuesto` });
        if (!(c.manejador in d.manejadores)) out.push({ donde: `${donde} › conexiones`, nivel: "error", mensaje: `El manejador ${c.manejador} no está en el compuesto` });
      }
    } else {
      if (!d.html.trim() && !d.js.trim()) out.push({ donde, nivel: "error", mensaje: "Un componente HTML necesita su HTML o su JS" });
      for (const [k, pr] of Object.entries(d.propiedades)) if (pr.tipo === "fuente" && !pr.campos?.length) out.push({ donde: `${donde} › propiedades › ${k}`, nivel: "aviso", mensaje: "Di qué campos lee de la fuente («campos»): si no, solo recibe la clave" });
      if (d.datos && d.propiedades[d.datos]?.tipo !== "fuente") out.push({ donde: `${donde} › datos`, nivel: "error", mensaje: `«datos» tiene que ser una propiedad de tipo fuente` });
      // El marco no tiene red: avisar de lo que no va a funcionar.
      const codigo = `${d.html}\n${d.js}\n${d.css}`;
      if (/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|navigator\.sendBeacon/.test(codigo)) out.push({ donde, nivel: "aviso", mensaje: "El componente intenta usar la red: en el marco aislado no hay red. Los datos le llegan en vframe.datos" });
      if (/<script[^>]+src\s*=|<link[^>]+href\s*=\s*["']https?:|@import\s+url\(\s*["']?https?:|src\s*=\s*["']https?:/i.test(codigo)) out.push({ donde, nivel: "aviso", mensaje: "Carga ficheros de internet (scripts, estilos o imágenes): el marco no los deja. Incluye el código o usa data:" });
      if (/localStorage|sessionStorage|document\.cookie|indexedDB/.test(codigo)) out.push({ donde, nivel: "aviso", mensaje: "El marco aislado no tiene almacenamiento ni cookies: guarda el estado con una señal (y un manejador)" });
    }
  }
  for (const [id, c] of Object.entries(app.comandos ?? {})) {
    const donde = `app.json › comandos › ${id}`;
    if (comandoExiste(id)) out.push({ donde, nivel: "error", mensaje: `"${id}" se llama igual que un comando de serie` });
    if (c.salida && !(c.salida in c.variables) && !(c.salida in c.parametros)) out.push({ donde: `${donde} › salida`, nivel: "error", mensaje: `La salida ${c.salida} tiene que ser una variable o un parámetro del comando` });
    for (const k of Object.keys(c.parametros)) if (k in c.variables) out.push({ donde: `${donde} › parametros › ${k}`, nivel: "error", mensaje: `${k} es parámetro y variable a la vez` });
    const usa = (l: readonly Instruccion[]): boolean => l.some((i) => (i.cmd === "comandoPropio" && i.comando === id) || Object.values(i).some((v) => Array.isArray(v) && v.length > 0 && typeof v[0] === "object" && v[0] !== null && "cmd" in v[0] && usa(v as Instruccion[])));
    if (usa(c.instrucciones)) out.push({ donde, nivel: "error", mensaje: "Un comando propio no puede llamarse a sí mismo" });
  }
  return out;
}

/** Datos que recibe un componente HTML (lo que el usuario ya puede ver): solo valores sencillos y hasta 1000 registros. */
export function datosParaHtml(registros: readonly Record<string, unknown>[]): Record<string, string | number | boolean | null>[] {
  return registros.slice(0, 1000).map((r) => Object.fromEntries(Object.entries(r).filter(([k, v]) => k !== "_dir" && (v === null || ["string", "number", "boolean"].includes(typeof v))))) as Record<string, string | number | boolean | null>[];
}

/** Documento del marco aislado: CSP sin red, el puente `vframe` y el código del componente. */
/**
 * `nonce`: el de la página que lo contiene. Un documento srcdoc HEREDA la CSP de la página (script-src con nonce y
 * strict-dynamic), así que sus scripts llevan ese nonce; la CSP propia del marco, dentro, quita además la red.
 */
export function documentoHtml(def: Extract<ComponentePropio, { tipo: "html" }>, canal: string, nonce?: string): string {
  const n = nonce ? ` nonce="${nonce.replace(/[^A-Za-z0-9+/=]/g, "")}"` : "";
  const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:";
  const puente = `(function(){var C=${JSON.stringify(canal)},oy=[],s={props:{},datos:[]},ya=false;function env(m){m.canal=C;parent.postMessage(m,"*")}
window.vframe={get props(){return s.props},get datos(){return s.datos},alCambiar:function(f){oy.push(f);if(ya)try{f(s)}catch(e){console.error(e)}},emitir:function(n,d){env({tipo:"senal",senal:String(n),datos:d||{}})},alto:function(px){env({tipo:"alto",alto:Number(px)})}};
addEventListener("message",function(e){var m=e.data;if(!m||m.canal!==C||m.tipo!=="estado")return;s={props:m.props||{},datos:m.datos||[]};ya=true;oy.forEach(function(f){try{f(s)}catch(x){console.error(x)}})});
new ResizeObserver(function(){env({tipo:"alto",alto:document.documentElement.scrollHeight})}).observe(document.documentElement);env({tipo:"listo"});})();`;
  // </script> dentro del código cerraría la etiqueta: se parte.
  const js = def.js.replace(/<\/script/gi, "<\\/script");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;color:#1f2937}${def.css.replace(/<\/style/gi, "<\\/style")}</style></head><body>${def.html}<script${n}>${puente}</script><script${n}>${js}</script></body></html>`;
}

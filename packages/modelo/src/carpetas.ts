/**
 * Carpetas del editor, como las de vDevelop: solo organizan las páginas (no cambian rutas, menú ni permisos).
 *
 * Dónde se guardan (decidido con el autor, opción A):
 *   · cada página dice su carpeta: `"carpeta": "Ventas/Clientes"` → mover una página solo toca esa página
 *     (una página, un documento: varias personas pueden trabajar a la vez sin pisarse);
 *   · `app.json` guarda la lista de carpetas, para que existan aunque estén vacías.
 * Dentro de una carpeta se ordena por nombre, como en vDevelop.
 *
 * Todo cambio se expresa con las operaciones genéricas (`cambiarApp`, `cambiarPagina`): se deshace en un paso.
 */
import type { AppCargada } from "./validar.js";
import type { Operacion } from "./operaciones.js";
import type { Pagina } from "./esquemas.js";

export interface NodoCarpeta {
  /** Nombre de esta carpeta ("Clientes"); "" en la raíz. */
  nombre: string;
  /** Ruta completa ("Ventas/Clientes"); "" en la raíz. */
  ruta: string;
  carpetas: NodoCarpeta[];
  paginas: Pagina[];
}

const comparar = new Intl.Collator("es", { numeric: true, sensitivity: "base" }).compare;

/** Limpia lo que escribe la persona: espacios sobrantes, barras repetidas o al principio y al final. */
export function normalizarCarpeta(texto: string): string {
  return texto
    .split("/")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .join("/");
}

export function padreDe(ruta: string): string {
  const i = ruta.lastIndexOf("/");
  return i < 0 ? "" : ruta.slice(0, i);
}

export function nombreDe(ruta: string): string {
  return ruta.slice(ruta.lastIndexOf("/") + 1);
}

/** ¿`ruta` es `carpeta` o está dentro de ella? */
export function dentroDe(ruta: string | undefined, carpeta: string): boolean {
  if (!ruta) return carpeta === "";
  return carpeta === "" || ruta === carpeta || ruta.startsWith(`${carpeta}/`);
}

/** Todas las carpetas: las declaradas, las que usan las páginas y sus antepasadas. Ordenadas. */
export function todasLasCarpetas(app: AppCargada): string[] {
  const set = new Set<string>();
  const anadir = (r: string | undefined) => {
    let x = r ?? "";
    while (x) {
      set.add(x);
      x = padreDe(x);
    }
  };
  (app.app.carpetas ?? []).forEach(anadir);
  app.paginas.forEach((p) => anadir(p.carpeta));
  return [...set].sort(comparar);
}

const nombrePagina = (p: Pagina) => p.titulo ?? p.id;

/** Árbol de carpetas y páginas para el editor; carpetas primero, todo por nombre. */
export function arbolCarpetas(app: AppCargada): NodoCarpeta {
  const raiz: NodoCarpeta = { nombre: "", ruta: "", carpetas: [], paginas: [] };
  const porRuta = new Map<string, NodoCarpeta>([["", raiz]]);
  for (const r of todasLasCarpetas(app)) {
    const n: NodoCarpeta = { nombre: nombreDe(r), ruta: r, carpetas: [], paginas: [] };
    porRuta.set(r, n);
    porRuta.get(padreDe(r))!.carpetas.push(n);
  }
  for (const p of app.paginas) porRuta.get(p.carpeta ?? "")!.paginas.push(p);
  const ordenar = (n: NodoCarpeta) => {
    n.carpetas.sort((a, b) => comparar(a.nombre, b.nombre));
    n.paginas.sort((a, b) => comparar(nombrePagina(a), nombrePagina(b)));
    n.carpetas.forEach(ordenar);
  };
  ordenar(raiz);
  return raiz;
}

/** Lista de carpetas que se guarda en app.json: sin repetir y ordenada; undefined si no hay ninguna. */
function listaCarpetas(rutas: Iterable<string>): string[] | undefined {
  const l = [...new Set(rutas)].filter(Boolean).sort(comparar);
  return l.length ? l : undefined;
}

export class ErrorCarpeta extends Error {
  override readonly name = "ErrorCarpeta";
}

/** Crea una carpeta (y sus antepasadas). `padre` "" = en la raíz. */
export function operacionesCrearCarpeta(app: AppCargada, padre: string, nombre: string): { ops: Operacion[]; ruta: string } {
  const limpio = normalizarCarpeta(nombre).replace(/\//g, " ");
  if (!limpio) throw new ErrorCarpeta("Escribe un nombre para la carpeta");
  const ruta = padre ? `${padre}/${limpio}` : limpio;
  const existentes = todasLasCarpetas(app);
  if (existentes.some((c) => c.toLowerCase() === ruta.toLowerCase())) throw new ErrorCarpeta(`Ya existe la carpeta «${ruta}»`);
  return { ops: [{ op: "cambiarApp", ruta: ["carpetas"], valor: listaCarpetas([...existentes, ruta]) }], ruta };
}

/**
 * Cambia la ruta de una carpeta: renombrarla ("Ventas/Clientes" → "Ventas/Clientes activos") o moverla a otra
 * ("Ventas/Clientes" → "Comercial/Clientes"). Arrastra sus subcarpetas y sus páginas.
 */
export function operacionesCambiarRutaCarpeta(app: AppCargada, de: string, a: string): Operacion[] {
  const destino = normalizarCarpeta(a);
  if (!destino) throw new ErrorCarpeta("Escribe un nombre para la carpeta");
  if (destino === de) return [];
  if (dentroDe(destino, de)) throw new ErrorCarpeta("Una carpeta no puede ir dentro de sí misma");
  const existentes = todasLasCarpetas(app);
  if (!existentes.includes(de)) throw new ErrorCarpeta(`No existe la carpeta «${de}»`);
  const nueva = (r: string) => (dentroDe(r, de) ? destino + r.slice(de.length) : r);
  const resto = existentes.filter((c) => !dentroDe(c, de));
  const movidas = existentes.filter((c) => dentroDe(c, de)).map(nueva);
  const choque = movidas.find((m) => resto.some((c) => c.toLowerCase() === m.toLowerCase()));
  if (choque) throw new ErrorCarpeta(`Ya existe la carpeta «${choque}»`);
  return [
    { op: "cambiarApp", ruta: ["carpetas"], valor: listaCarpetas([...resto, ...movidas]) },
    ...app.paginas.filter((p) => p.carpeta && dentroDe(p.carpeta, de)).map((p): Operacion => ({ op: "cambiarPagina", pagina: p.id, ruta: ["carpeta"], valor: nueva(p.carpeta!) })),
  ];
}

/** Borra una carpeta: lo que contiene (páginas y subcarpetas) sube a la carpeta de arriba. No se pierde nada. */
export function operacionesBorrarCarpeta(app: AppCargada, ruta: string): Operacion[] {
  const existentes = todasLasCarpetas(app);
  if (!existentes.includes(ruta)) throw new ErrorCarpeta(`No existe la carpeta «${ruta}»`);
  const padre = padreDe(ruta);
  const subir = (r: string) => {
    const resto = r.slice(ruta.length + 1);
    return padre ? `${padre}/${resto}` : resto;
  };
  const resto = existentes.filter((c) => !dentroDe(c, ruta));
  const subidas = existentes.filter((c) => c !== ruta && dentroDe(c, ruta)).map(subir);
  const choque = subidas.find((m) => resto.some((c) => c.toLowerCase() === m.toLowerCase()));
  if (choque) throw new ErrorCarpeta(`Al subir su contenido chocaría con la carpeta «${choque}»: renómbrala antes`);
  return [
    { op: "cambiarApp", ruta: ["carpetas"], valor: listaCarpetas([...resto, ...subidas]) },
    ...app.paginas
      .filter((p) => p.carpeta && dentroDe(p.carpeta, ruta))
      .map((p): Operacion => ({ op: "cambiarPagina", pagina: p.id, ruta: ["carpeta"], valor: p.carpeta === ruta ? padre || undefined : subir(p.carpeta!) })),
  ];
}

/** Mueve una página a una carpeta ("" = raíz). La carpeta se declara si no lo estaba. */
export function operacionesMoverPagina(app: AppCargada, pagina: string, carpeta: string): Operacion[] {
  const p = app.paginas.find((x) => x.id === pagina);
  if (!p) throw new ErrorCarpeta(`No existe la página ${pagina}`);
  const destino = normalizarCarpeta(carpeta);
  if ((p.carpeta ?? "") === destino) return [];
  const ops: Operacion[] = [];
  const declaradas = app.app.carpetas ?? [];
  if (destino && !declaradas.includes(destino)) ops.push({ op: "cambiarApp", ruta: ["carpetas"], valor: listaCarpetas([...todasLasCarpetas(app), destino]) });
  ops.push({ op: "cambiarPagina", pagina, ruta: ["carpeta"], valor: destino || undefined });
  return ops;
}

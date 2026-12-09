/**
 * Funciones de listas (arrays) y JSON (objetos) para las fórmulas (FORMULAS.md §4b).
 * Nombres en inglés, como las de Velneo (choose, round, left…); la ayuda, en español.
 * Decisión de Frankie (2026-12-09): dentro de una lista o un JSON se lee SOLO con funciones
 * (`jsonGet(PEDIDO, 'cliente.nombre')`), no con punto ni corchetes.
 *
 * Todas son puras: nunca modifican la lista u objeto que reciben; devuelven uno nuevo.
 * Posiciones desde 0, como en JavaScript y en los índices de la API.
 */
import { aNumero, aTexto, definirFuncion, esLista, esObjeto, esVerdadero, type ValorFormula } from "./funciones.js";

type Obj = { [clave: string]: ValorFormula };

/** Límite de tamaño (en caracteres de JSON) de lo que se crea en una fórmula: que nada cuelgue la página. */
export const MAX_JSON = 1_000_000;

const lista = (v: ValorFormula | undefined): ValorFormula[] => (esLista(v ?? null) ? (v as ValorFormula[]) : v === null || v === undefined || v === "" ? [] : [v]);
const objeto = (v: ValorFormula | undefined): Obj => (esObjeto(v ?? null) ? (v as Obj) : {});
const igual = (a: ValorFormula, b: ValorFormula) => (typeof a === "object" || typeof b === "object" ? aTexto(a) === aTexto(b) : a === b || (typeof a !== typeof b && aTexto(a) === aTexto(b)));

/** Ruta "cliente.direcciones[0].calle" o "cliente.direcciones.0.calle" → partes. */
export function partesRuta(ruta: string): (string | number)[] {
  const out: (string | number)[] = [];
  for (const trozo of ruta.split(".")) {
    if (trozo === "") continue;
    const re = /([^[\]]+)|\[(\d+)\]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(trozo))) {
      if (m[2] !== undefined) out.push(Number(m[2]));
      else if (/^\d+$/.test(m[1]!)) out.push(Number(m[1]));
      else out.push(m[1]!);
    }
  }
  return out;
}

export function leerEn(v: ValorFormula, ruta: string): ValorFormula {
  let actual: ValorFormula = v;
  for (const p of partesRuta(ruta)) {
    if (typeof p === "number" && esLista(actual)) actual = actual[p] ?? null;
    else if (esObjeto(actual)) actual = actual[String(p)] ?? null;
    else return null;
  }
  return actual;
}

function ponerEn(v: ValorFormula, partes: (string | number)[], valor: ValorFormula | undefined): ValorFormula {
  if (!partes.length) return valor === undefined ? null : valor;
  const [p, ...resto] = partes;
  if (typeof p === "number") {
    const l = esLista(v) ? [...v] : [];
    if (valor === undefined && !resto.length) {
      l.splice(p, 1);
      return l;
    }
    while (l.length < p) l.push(null);
    l[p] = ponerEn(l[p] ?? null, resto, valor);
    return l;
  }
  const o: Obj = esObjeto(v) ? { ...v } : {};
  if (valor === undefined && !resto.length) {
    delete o[p!];
    return o;
  }
  o[p!] = ponerEn(o[p!] ?? null, resto, valor);
  return o;
}

function limitar(v: ValorFormula): ValorFormula {
  if (typeof v === "object" && v !== null && JSON.stringify(v).length > MAX_JSON) throw new Error(`Lista u objeto demasiado grande (más de ${MAX_JSON} caracteres)`);
  return v;
}

/** Valor para ordenar o sumar: el elemento o, si se da campo, su propiedad. */
const deCampo = (x: ValorFormula, campo: ValorFormula | undefined) => (campo === undefined || campo === null || campo === "" ? x : leerEn(x, aTexto(campo)));

// ---------------------------------------------------------------- listas

definirFuncion({
  nombre: "listNew",
  categoria: "listas",
  parametros: [{ nombre: "elemento", tipo: "cualquiera", opcional: true }],
  variadica: true,
  resultado: "lista",
  descripcion: "Crea una lista con los elementos indicados (o vacía).",
  ejemplo: "listNew(1, 2, 3)",
  implementar: (args) => limitar(args.map((x) => x ?? null)),
});

definirFuncion({
  nombre: "listCount",
  categoria: "listas",
  parametros: [{ nombre: "lista", tipo: "lista" }],
  resultado: "numero",
  descripcion: "Número de elementos de la lista.",
  ejemplo: "listCount(LINEAS)",
  implementar: ([l]) => lista(l).length,
});

definirFuncion({
  nombre: "listGet",
  categoria: "listas",
  parametros: [
    { nombre: "lista", tipo: "lista" },
    { nombre: "posición", tipo: "numero" },
  ],
  resultado: "cualquiera",
  descripcion: "Elemento en esa posición (la primera es 0). Vacío si no existe. Con posición negativa cuenta desde el final (-1 = el último).",
  ejemplo: "listGet(LINEAS, 0)",
  implementar: ([l, i]) => {
    const x = lista(l);
    const n = Math.trunc(aNumero(i ?? null));
    return x[n < 0 ? x.length + n : n] ?? null;
  },
});

definirFuncion({
  nombre: "listAppend",
  categoria: "listas",
  parametros: [
    { nombre: "lista", tipo: "lista" },
    { nombre: "elemento", tipo: "cualquiera" },
  ],
  resultado: "lista",
  descripcion: "Lista nueva con el elemento añadido al final.",
  ejemplo: "listAppend(CODIGOS, #ID)",
  implementar: ([l, v]) => limitar([...lista(l), v ?? null]),
});

definirFuncion({
  nombre: "listInsert",
  categoria: "listas",
  parametros: [
    { nombre: "lista", tipo: "lista" },
    { nombre: "posición", tipo: "numero" },
    { nombre: "elemento", tipo: "cualquiera" },
  ],
  resultado: "lista",
  descripcion: "Lista nueva con el elemento metido en esa posición.",
  implementar: ([l, i, v]) => {
    const x = [...lista(l)];
    x.splice(Math.max(0, Math.trunc(aNumero(i ?? null))), 0, v ?? null);
    return limitar(x);
  },
});

definirFuncion({
  nombre: "listRemove",
  categoria: "listas",
  parametros: [
    { nombre: "lista", tipo: "lista" },
    { nombre: "posición", tipo: "numero" },
  ],
  resultado: "lista",
  descripcion: "Lista nueva sin el elemento de esa posición.",
  implementar: ([l, i]) => {
    const x = [...lista(l)];
    const n = Math.trunc(aNumero(i ?? null));
    x.splice(n < 0 ? x.length + n : n, 1);
    return x;
  },
});

definirFuncion({
  nombre: "listIndexOf",
  categoria: "listas",
  parametros: [
    { nombre: "lista", tipo: "lista" },
    { nombre: "elemento", tipo: "cualquiera" },
  ],
  resultado: "numero",
  descripcion: "Posición del elemento en la lista, o -1 si no está.",
  implementar: ([l, v]) => lista(l).findIndex((x) => igual(x, v ?? null)),
});

definirFuncion({
  nombre: "listContains",
  categoria: "listas",
  parametros: [
    { nombre: "lista", tipo: "lista" },
    { nombre: "elemento", tipo: "cualquiera" },
  ],
  resultado: "booleano",
  descripcion: "¿Está el elemento en la lista?",
  ejemplo: "listContains(listNew('A', 'B'), #TIPO)",
  implementar: ([l, v]) => lista(l).some((x) => igual(x, v ?? null)),
});

definirFuncion({
  nombre: "listJoin",
  categoria: "listas",
  parametros: [
    { nombre: "lista", tipo: "lista" },
    { nombre: "separador", tipo: "texto", opcional: true },
  ],
  resultado: "texto",
  descripcion: "Une los elementos en un texto con el separador (por defecto «, »).",
  ejemplo: "listJoin(NOMBRES, ' / ')",
  implementar: ([l, sep]) => lista(l).map(aTexto).join(sep === undefined ? ", " : aTexto(sep)),
});

definirFuncion({
  nombre: "listSplit",
  categoria: "listas",
  parametros: [
    { nombre: "texto", tipo: "texto" },
    { nombre: "separador", tipo: "texto" },
  ],
  resultado: "lista",
  descripcion: "Parte un texto en una lista por el separador.",
  ejemplo: "listSplit('A;B;C', ';')",
  implementar: ([t, sep]) => {
    const s = aTexto(t ?? null);
    return s === "" ? [] : s.split(aTexto(sep ?? null));
  },
});

definirFuncion({
  nombre: "listSlice",
  categoria: "listas",
  parametros: [
    { nombre: "lista", tipo: "lista" },
    { nombre: "desde", tipo: "numero" },
    { nombre: "cuántos", tipo: "numero", opcional: true },
  ],
  resultado: "lista",
  descripcion: "Trozo de la lista: desde una posición, todos o los indicados.",
  implementar: ([l, d, n]) => {
    const desde = Math.trunc(aNumero(d ?? null));
    return n === undefined ? lista(l).slice(desde) : lista(l).slice(desde, desde + Math.trunc(aNumero(n)));
  },
});

definirFuncion({
  nombre: "listField",
  categoria: "listas",
  parametros: [
    { nombre: "lista", tipo: "lista" },
    { nombre: "ruta", tipo: "texto" },
  ],
  resultado: "lista",
  descripcion: "De una lista de objetos, la lista con el valor de esa propiedad en cada uno.",
  ejemplo: "listField(LINEAS, 'CANT')",
  implementar: ([l, r]) => lista(l).map((x) => leerEn(x, aTexto(r ?? null))),
});

for (const [nombre, descripcion, op] of [
  ["listSum", "Suma de los elementos (o de esa propiedad de cada objeto).", (xs: number[]) => xs.reduce((a, b) => a + b, 0)],
  ["listMax", "Mayor de los elementos (o de esa propiedad). Vacío si la lista está vacía.", (xs: number[]) => (xs.length ? Math.max(...xs) : null)],
  ["listMin", "Menor de los elementos (o de esa propiedad). Vacío si la lista está vacía.", (xs: number[]) => (xs.length ? Math.min(...xs) : null)],
] as const) {
  definirFuncion({
    nombre,
    categoria: "listas",
    parametros: [
      { nombre: "lista", tipo: "lista" },
      { nombre: "ruta", tipo: "texto", opcional: true },
    ],
    resultado: "numero",
    descripcion,
    ejemplo: `${nombre}(LINEAS, 'IMPORTE')`,
    implementar: ([l, campo]) => op(lista(l).map((x) => aNumero(deCampo(x, campo)))),
  });
}

definirFuncion({
  nombre: "listSort",
  categoria: "listas",
  parametros: [
    { nombre: "lista", tipo: "lista" },
    { nombre: "ruta", tipo: "texto", opcional: true },
    { nombre: "descendente", tipo: "booleano", opcional: true },
  ],
  resultado: "lista",
  descripcion: "Lista nueva ordenada (por el valor, o por esa propiedad de cada objeto). Los números se ordenan como números.",
  ejemplo: "listSort(LINEAS, 'FECHA', true)",
  implementar: ([l, campo, desc]) => {
    const signo = desc !== undefined && esVerdadero(desc) ? -1 : 1;
    return [...lista(l)].sort((a, b) => {
      const x = deCampo(a, campo);
      const y = deCampo(b, campo);
      const c = typeof x === "number" && typeof y === "number" ? x - y : aTexto(x).localeCompare(aTexto(y), "es");
      return c * signo;
    });
  },
});

definirFuncion({
  nombre: "listUnique",
  categoria: "listas",
  parametros: [{ nombre: "lista", tipo: "lista" }],
  resultado: "lista",
  descripcion: "Lista nueva sin elementos repetidos.",
  implementar: ([l]) => {
    const vistos = new Set<string>();
    return lista(l).filter((x) => {
      const k = typeof x === "object" ? aTexto(x) : `${typeof x}:${String(x)}`;
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    });
  },
});

// ---------------------------------------------------------------- JSON (objetos)

definirFuncion({
  nombre: "objNew",
  categoria: "json",
  parametros: [
    { nombre: "clave", tipo: "texto", opcional: true },
    { nombre: "valor", tipo: "cualquiera", opcional: true },
  ],
  variadica: true,
  resultado: "objeto",
  descripcion: "Crea un objeto con parejas clave, valor (o vacío).",
  ejemplo: "objNew('codigo', #ID, 'cantidad', 3)",
  implementar: (args) => {
    const o: Obj = {};
    for (let i = 0; i + 1 < args.length; i += 2) o[aTexto(args[i] ?? null)] = args[i + 1] ?? null;
    return limitar(o);
  },
});

definirFuncion({
  nombre: "jsonParse",
  categoria: "json",
  parametros: [{ nombre: "texto", tipo: "texto" }],
  resultado: "cualquiera",
  descripcion: "Convierte un texto JSON (p. ej. lo que devuelve un proceso de Velneo) en lista u objeto. Vacío si el texto no es JSON válido.",
  ejemplo: "jsonParse(resultado.pedido.variables.JSON)",
  implementar: ([t]) => {
    const s = aTexto(t ?? null);
    if (s.length > MAX_JSON) throw new Error(`Texto JSON demasiado grande (más de ${MAX_JSON} caracteres)`);
    try {
      return JSON.parse(s) as ValorFormula;
    } catch {
      return null;
    }
  },
});

definirFuncion({
  nombre: "jsonStringify",
  categoria: "json",
  parametros: [
    { nombre: "valor", tipo: "cualquiera" },
    { nombre: "sangrar", tipo: "booleano", opcional: true },
  ],
  resultado: "texto",
  descripcion: "Convierte una lista u objeto en texto JSON (para pasarlo a un proceso de Velneo, por ejemplo).",
  ejemplo: "jsonStringify(PEDIDO)",
  implementar: ([v, sangrar]) => JSON.stringify(v ?? null, null, sangrar !== undefined && esVerdadero(sangrar) ? 2 : undefined),
});

definirFuncion({
  nombre: "jsonGet",
  categoria: "json",
  parametros: [
    { nombre: "objeto", tipo: "cualquiera" },
    { nombre: "ruta", tipo: "texto" },
  ],
  resultado: "cualquiera",
  descripcion: "Valor dentro de un objeto o lista. Ruta con puntos y posiciones: 'cliente.nombre', 'lineas[0].cantidad'. Vacío si no existe.",
  ejemplo: "jsonGet(PEDIDO, 'cliente.nombre')",
  implementar: ([o, r]) => leerEn(o ?? null, aTexto(r ?? null)),
});

definirFuncion({
  nombre: "jsonSet",
  categoria: "json",
  parametros: [
    { nombre: "objeto", tipo: "cualquiera" },
    { nombre: "ruta", tipo: "texto" },
    { nombre: "valor", tipo: "cualquiera" },
  ],
  resultado: "cualquiera",
  descripcion: "Objeto nuevo con ese valor puesto en la ruta (crea lo que falte por el camino).",
  ejemplo: "jsonSet(PEDIDO, 'cliente.nombre', #NAME)",
  implementar: ([o, r, v]) => limitar(ponerEn(o ?? null, partesRuta(aTexto(r ?? null)), v ?? null)),
});

definirFuncion({
  nombre: "jsonRemove",
  categoria: "json",
  parametros: [
    { nombre: "objeto", tipo: "cualquiera" },
    { nombre: "ruta", tipo: "texto" },
  ],
  resultado: "cualquiera",
  descripcion: "Objeto nuevo sin lo que hay en esa ruta.",
  implementar: ([o, r]) => ponerEn(o ?? null, partesRuta(aTexto(r ?? null)), undefined),
});

definirFuncion({
  nombre: "jsonHas",
  categoria: "json",
  parametros: [
    { nombre: "objeto", tipo: "cualquiera" },
    { nombre: "ruta", tipo: "texto" },
  ],
  resultado: "booleano",
  descripcion: "¿Existe esa ruta dentro del objeto?",
  implementar: ([o, r]) => {
    const partes = partesRuta(aTexto(r ?? null));
    let actual: ValorFormula = o ?? null;
    for (const p of partes) {
      if (typeof p === "number" && esLista(actual) && p < actual.length) actual = actual[p]!;
      else if (esObjeto(actual) && String(p) in actual) actual = actual[String(p)]!;
      else return false;
    }
    return true;
  },
});

definirFuncion({
  nombre: "jsonKeys",
  categoria: "json",
  parametros: [{ nombre: "objeto", tipo: "objeto" }],
  resultado: "lista",
  descripcion: "Lista con las claves del objeto.",
  implementar: ([o]) => Object.keys(objeto(o)),
});

definirFuncion({
  nombre: "typeOf",
  categoria: "json",
  parametros: [{ nombre: "valor", tipo: "cualquiera" }],
  resultado: "texto",
  descripcion: "Qué es un valor: 'texto', 'numero', 'booleano', 'lista', 'objeto' o 'vacio'.",
  ejemplo: "typeOf(jsonGet(RESPUESTA, 'datos'))",
  implementar: ([v]) => {
    const x = v ?? null;
    if (x === null) return "vacio";
    if (esLista(x)) return "lista";
    if (esObjeto(x)) return "objeto";
    return typeof x === "string" ? "texto" : typeof x === "number" ? "numero" : "booleano";
  },
});

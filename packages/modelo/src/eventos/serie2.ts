/**
 * Comandos de serie, tanda 2 (CATALOGO-COMANDOS.md §6): datos de Velneo (Cargar lista de una tabla o de una
 * búsqueda, leer, alta, modificar, eliminar, ¿ya existe?), listas, fichas en memoria y JSON, flujo (en paralelo,
 * repetir, tiempo límite), Pedir datos, navegación, ficheros, dispositivo, preferencias, auditoría y depuración.
 */
import { z } from "zod";
import { prop } from "../props.js";
import { definirComando } from "./catalogo.js";
import { ETIQUETAS_OPERADOR, LIMITE_CARGAR_LISTA, OPERADORES_DATOS, filtrosDe, ordenDe, origenDe, sinValor } from "./datos.js";
import type { Instruccion } from "./tipos.js";

const sinParametros = z.object({});
const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
const FLUJO = ["Básicos", "Controles de flujo"] as const;
const DATOS = ["Velneo", "Datos"] as const;
const LISTAS = ["Básicos", "Listas y JSON"] as const;
const DIALOGOS = ["Interfaz", "Diálogos"] as const;
const NAVEGACION = ["Interfaz", "Navegación"] as const;
const CONTROL = ["Interfaz", "Controles"] as const;
const FICHEROS = ["Sistema", "Ficheros"] as const;
const DISPOSITIVO = ["Sistema", "Dispositivo"] as const;
const PREFERENCIAS = ["Sistema", "Preferencias del usuario"] as const;
const SESION = ["Sistema", "Sesión y auditoría"] as const;
const DEPURACION = ["Básicos", "Depuración"] as const;

const cuerpo = [{ clave: "cuerpo" }] as const;
const okError = [
  { clave: "siOk", etiqueta: "Si va bien" },
  { clave: "siError", etiqueta: "Si falla" },
] as const;
const aceptaCancela = [
  { clave: "siAcepta", etiqueta: "Si acepta" },
  { clave: "siCancela", etiqueta: "Si cancela" },
] as const;

// ---------------------------------------------------------------- piezas comunes de los comandos de datos

const conTabla = { soloSi: { prop: "origen", no: ["busqueda"] } } as const;
const filtrosParam = (extra: object = {}) =>
  prop.lista({
    etiqueta: "Filtros",
    ayuda: "Se cumplen todos a la vez (Y). Un filtro cuyo valor queda vacío no se aplica: así un filtro opcional se escribe una vez. Para O, índices de palabras o entre límites, usa una búsqueda de Velneo.",
    elemento: {
      campo: prop.campo({ etiqueta: "Campo", de: { propTabla: "tabla" }, requerida: true }),
      op: prop.opciones({ etiqueta: "Operador", opciones: OPERADORES_DATOS, etiquetas: ETIQUETAS_OPERADOR, defecto: "eq" }),
      valor: prop.formula({ etiqueta: "Valor (o desde)", contexto: "evento", ayuda: "«Está vacío» y «No está vacío» no llevan valor." }),
      hasta: prop.formula({ etiqueta: "Hasta", contexto: "evento", ayuda: "Solo con «Entre». Si uno de los dos queda vacío, es «desde» o «hasta» solo.", soloSi: { prop: "op", en: ["between"] } }),
    },
    titulo: "campo",
    nuevo: () => ({ campo: "", op: "eq" }),
    ...extra,
  });
const textoFiltros = (i: Instruccion, f: (v: unknown) => string) =>
  filtrosDe(i)
    .map((x) => `${x.campo ?? "?"} ${x.op ?? "eq"}${sinValor(x.op ?? "") ? "" : ` ${f(x.valor)}${x.op === "between" ? ` y ${f(x.hasta)}` : ""}`}`)
    .join(" Y ");
const tsFiltros = (i: Instruccion, f: (v: unknown) => string) =>
  `[${filtrosDe(i)
    .map((x) => `{ campo: ${JSON.stringify(x.campo ?? "")}, op: ${JSON.stringify(x.op ?? "eq")}${sinValor(x.op ?? "") ? "" : `, valor: ${x.op === "between" ? `[${f(x.valor)}, ${f(x.hasta)}]` : f(x.valor)}`} }`)
    .join(", ")}]`;
const tsValores = (i: Instruccion, f: (v: unknown) => string) =>
  `{ ${Object.entries((i.valores as Record<string, unknown>) ?? {})
    .map(([k, v]) => `${k}: ${f(v)}`)
    .join(", ")} }`;

// ---------------------------------------------------------------- Velneo: datos

definirComando({
  id: "cargarLista",
  nombre: "Cargar lista",
  velneo: "Cargar lista",
  carpeta: DATOS,
  descripcion:
    "Trae registros de Velneo a una variable lista: de una TABLA (con filtros, orden y campos) o de una BÚSQUEDA de Velneo (con sus variables), que es como se usan los índices de palabras, los trozos y las búsquedas entre límites. «Con la lista» se ejecuta después, con la lista ya cargada.",
  parametros: z.object({
    origen: prop.opciones({ etiqueta: "Desde", opciones: ["tabla", "busqueda"], etiquetas: { tabla: "Una tabla", busqueda: "Una búsqueda de Velneo (índices)" }, defecto: "tabla" }),
    tabla: prop.tabla({ etiqueta: "Tabla", ...conTabla }),
    filtros: filtrosParam(conTabla),
    orden: prop.lista({
      etiqueta: "Orden",
      elemento: { campo: prop.campo({ etiqueta: "Campo", de: { propTabla: "tabla" }, requerida: true }), descendente: prop.booleano({ etiqueta: "De mayor a menor", defecto: false }) },
      titulo: "campo",
      nuevo: () => ({ campo: "" }),
      ...conTabla,
    }),
    campos: prop.camposTabla({ propTabla: "tabla", etiqueta: "Campos", ayuda: "Vacío = todos los que permita el perfil del rol. Pedir solo los que se usan es más rápido.", ...conTabla }),
    busqueda: prop.busqueda({ etiqueta: "Búsqueda", soloSi: { prop: "origen", en: ["busqueda"] } }),
    variables: prop.argumentos({ etiqueta: "Variables de la búsqueda", propProceso: "busqueda", de: "busqueda", soloSi: { prop: "origen", en: ["busqueda"] } }),
    tablaBusqueda: prop.tabla({
      etiqueta: "Tabla de los registros",
      ayuda: "La tabla de la que devuelve registros la búsqueda. Obligatoria si la app tiene reglas de datos (para aplicarlas).",
      soloSi: { prop: "origen", en: ["busqueda"] },
    }),
    limite: prop.numero({ etiqueta: "Máximo de registros", min: 1, max: LIMITE_CARGAR_LISTA, entero: true, defecto: 500, ayuda: `Hasta ${LIMITE_CARGAR_LISTA}. Para recorrer y escribir muchos registros, mejor un proceso de Velneo (3er plano).` }),
    variable: prop.variable({ etiqueta: "Guardar en la lista", ambito: "local", requerida: true }),
    total: prop.variable({ etiqueta: "Total en", ambito: "local", ayuda: "Opcional: cuántos registros cumplen (aunque se traigan menos)." }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Con la lista" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  creaVariables: ["variable", "total"],
  corre: "velneo",
  espera: true,
  implementacion: "vf.datos.lista",
  texto: (i, e) => {
    if (origenDe(i) === "busqueda") {
      const vars = Object.entries((i.variables as Record<string, unknown>) ?? {}).map(([k, v]) => `${k} = ${e.f(v)}`);
      return `Cargar lista ( búsqueda ${s(i, "busqueda") || "…"}${vars.length ? `, ${vars.join(", ")}` : ""} ) → ${s(i, "variable") || "…"}`;
    }
    const f = textoFiltros(i, e.f);
    const o = ordenDe(i)
      .map((x) => `${x.descendente ? "-" : ""}${x.campo ?? ""}`)
      .join(", ");
    return `Cargar lista ( ${s(i, "tabla") || "…"}${f ? `, ${f}` : ""}${o ? `, orden ${o}` : ""} ) → ${s(i, "variable") || "…"}`;
  },
  ts: (i, e) => {
    const destino = e.v(s(i, "variable"));
    if (origenDe(i) === "busqueda") {
      const vars = Object.entries((i.variables as Record<string, unknown>) ?? {}).map(([k, v]) => `${k}: ${e.f(v)}`);
      return `${destino} = await vf.velneo.busqueda(${e.cadena(s(i, "busqueda"))}, { ${vars.join(", ")} });`;
    }
    const orden = ordenDe(i).map((x) => JSON.stringify(`${x.descendente ? "-" : ""}${x.campo ?? ""}`));
    return `${destino} = await vf.datos.lista(${e.cadena(s(i, "tabla"))}, { filtros: ${tsFiltros(i, e.f)}${orden.length ? `, orden: [${orden.join(", ")}]` : ""} });`;
  },
  ejemplo: "Cargar lista ( ART_M, FAM eq FAMILIA, orden NAME ) → ARTICULOS",
});

const claveParam = prop.formula({ etiqueta: "Clave", contexto: "evento", requerida: true, ayuda: "El valor de la clave del registro (su ID). Sin índice ID en la tabla, la posición _dir (no es estable)." });

definirComando({
  id: "leerRegistro",
  nombre: "Leer registro",
  velneo: "Leer ficha seleccionada / Leer ficha por índice",
  carpeta: DATOS,
  descripcion: "Lee un registro por su clave y lo guarda en una variable (Registro de tabla). «Si no existe» si no está (o no es de tu ámbito de datos).",
  parametros: z.object({
    tabla: prop.tabla({ etiqueta: "Tabla", requerida: true }),
    clave: claveParam,
    campos: prop.camposTabla({ propTabla: "tabla", etiqueta: "Campos", ayuda: "Vacío = todos los que permita el perfil del rol." }),
    variable: prop.variable({ etiqueta: "Guardar en", ambito: "local", requerida: true }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si existe" },
    { clave: "siNo", etiqueta: "Si no existe" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  creaVariables: ["variable"],
  corre: "velneo",
  espera: true,
  implementacion: "vf.datos.leer",
  texto: (i, e) => `Leer registro ( ${s(i, "tabla") || "…"}, ${e.f(i.clave)} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.datos.leer(${e.cadena(s(i, "tabla"))}, ${e.f(i.clave)});`,
});

definirComando({
  id: "crearRegistro",
  nombre: "Alta de ficha",
  alias: ["Alta de registro"],
  velneo: "Alta de ficha",
  carpeta: DATOS,
  descripcion: "Da de alta un registro con los campos indicados (fórmulas). Las reglas de datos de la app ponen sus valores fijos. Con «Guardar en», el registro creado.",
  parametros: z.object({
    tabla: prop.tabla({ etiqueta: "Tabla", requerida: true }),
    valores: prop.valoresTabla({ etiqueta: "Campos", propTabla: "tabla" }),
    variable: prop.variable({ etiqueta: "Guardar en", ambito: "local", ayuda: "Opcional: el registro creado (con su ID)." }),
  }),
  subramas: okError,
  creaVariables: ["variable"],
  corre: "velneo",
  espera: true,
  implementacion: "vf.datos.crear",
  texto: (i, e) =>
    `Alta de ficha ( ${s(i, "tabla") || "…"}${Object.entries((i.valores as Record<string, unknown>) ?? {})
      .map(([k, v]) => `, ${k} = ${e.f(v)}`)
      .join("")} )${i.variable ? ` → ${s(i, "variable")}` : ""}`,
  ts: (i, e) => `${i.variable ? `${e.v(s(i, "variable"))} = ` : ""}await vf.datos.crear(${e.cadena(s(i, "tabla"))}, ${tsValores(i, e.f)});`,
});

definirComando({
  id: "modificarRegistro",
  nombre: "Modificar registro",
  velneo: "Modificar ficha / Modificar campo",
  carpeta: DATOS,
  descripcion: "Modifica los campos indicados (fórmulas) del registro con esa clave. Solo se graban esos campos.",
  parametros: z.object({
    tabla: prop.tabla({ etiqueta: "Tabla", requerida: true }),
    clave: claveParam,
    valores: prop.valoresTabla({ etiqueta: "Campos", propTabla: "tabla" }),
  }),
  subramas: okError,
  corre: "velneo",
  espera: true,
  implementacion: "vf.datos.modificar",
  texto: (i, e) =>
    `Modificar registro ( ${s(i, "tabla") || "…"}, ${e.f(i.clave)}${Object.entries((i.valores as Record<string, unknown>) ?? {})
      .map(([k, v]) => `, ${k} = ${e.f(v)}`)
      .join("")} )`,
  ts: (i, e) => `await vf.datos.modificar(${e.cadena(s(i, "tabla"))}, ${e.f(i.clave)}, ${tsValores(i, e.f)});`,
});

definirComando({
  id: "eliminarRegistro",
  nombre: "Baja de ficha",
  alias: ["Eliminar registro"],
  velneo: "Baja de ficha",
  carpeta: DATOS,
  descripcion: "Elimina el registro con esa clave. Pide confirmación antes con «Pregunta» si hace falta.",
  parametros: z.object({ tabla: prop.tabla({ etiqueta: "Tabla", requerida: true }), clave: claveParam }),
  subramas: okError,
  corre: "velneo",
  espera: true,
  implementacion: "vf.datos.eliminar",
  texto: (i, e) => `Baja de ficha ( ${s(i, "tabla") || "…"}, ${e.f(i.clave)} )`,
  ts: (i, e) => `await vf.datos.eliminar(${e.cadena(s(i, "tabla"))}, ${e.f(i.clave)});`,
});

definirComando({
  id: "existeRegistro",
  nombre: "¿Ya existe en el índice?",
  alias: ["¿Ya existe?"],
  velneo: "¿Ya existe en el índice?",
  carpeta: DATOS,
  descripcion: "Pone Sí en la variable si hay algún registro que cumple los filtros (p. ej. un NIF ya dado de alta).",
  parametros: z.object({
    tabla: prop.tabla({ etiqueta: "Tabla", requerida: true }),
    filtros: filtrosParam(),
    variable: prop.variable({ etiqueta: "Guardar en (Sí/No)", ambito: "local", requerida: true }),
  }),
  creaVariables: ["variable"],
  subramas: [{ clave: "siOk", etiqueta: "Si existe" }, { clave: "siNo", etiqueta: "Si no existe" }, { clave: "siError", etiqueta: "Si falla" }],
  corre: "velneo",
  espera: true,
  implementacion: "vf.datos.existe",
  texto: (i, e) => `¿Ya existe en el índice? ( ${s(i, "tabla") || "…"}, ${textoFiltros(i, e.f)} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.datos.existe(${e.cadena(s(i, "tabla"))}, ${tsFiltros(i, e.f)});`,
});

// ---------------------------------------------------------------- listas

const varLista = prop.variable({ etiqueta: "Lista", ambito: "local", requerida: true });

definirComando({
  id: "cortarLista",
  nombre: "Cortar lista",
  velneo: "Cortar lista",
  carpeta: LISTAS,
  descripcion: "Deja en la lista solo los elementos desde una posición (la primera es 0) y, si se indica, cuántos.",
  parametros: z.object({
    variable: varLista,
    desde: prop.formula({ etiqueta: "Desde", contexto: "evento", ayuda: "Vacío = 0. Negativo = contando desde el final." }),
    cuantos: prop.formula({ etiqueta: "Cuántos", contexto: "evento", ayuda: "Vacío = hasta el final." }),
  }),
  corre: "navegador",
  implementacion: "slice",
  texto: (i, e) => `Cortar lista ( ${s(i, "variable")}, desde ${i.desde ? e.f(i.desde) : "0"}${i.cuantos ? `, ${e.f(i.cuantos)} elementos` : ""} )`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = vf.lista.cortar(${e.v(s(i, "variable"))}, ${i.desde ? e.f(i.desde) : "0"}${i.cuantos ? `, ${e.f(i.cuantos)}` : ""});`,
});

definirComando({
  id: "invertirLista",
  nombre: "Invertir lista",
  velneo: "Invertir lista",
  carpeta: LISTAS,
  descripcion: "Da la vuelta a la lista: el último pasa a ser el primero.",
  parametros: z.object({ variable: varLista }),
  corre: "navegador",
  implementacion: "reverse",
  texto: (i) => `Invertir lista ( ${s(i, "variable")} )`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = [...${e.v(s(i, "variable"))}].reverse();`,
});

definirComando({
  id: "partirLista",
  nombre: "Multipartir lista",
  alias: ["Partir lista"],
  velneo: "Multipartir lista",
  carpeta: LISTAS,
  descripcion: "Parte una lista en trozos del tamaño indicado y los guarda como una lista de listas (p. ej. para enviar en lotes).",
  parametros: z.object({
    variable: varLista,
    tamano: prop.formula({ etiqueta: "Tamaño de cada trozo", contexto: "evento", requerida: true }),
    destino: prop.variable({ etiqueta: "Guardar los trozos en", ambito: "local", requerida: true }),
  }),
  creaVariables: ["destino"],
  corre: "navegador",
  implementacion: "vf.lista.partir",
  texto: (i, e) => `Multipartir lista ( ${s(i, "variable")}, de ${e.f(i.tamano)} en ${e.f(i.tamano)} ) → ${s(i, "destino")}`,
  ts: (i, e) => `${e.v(s(i, "destino"))} = vf.lista.partir(${e.v(s(i, "variable"))}, ${e.f(i.tamano)});`,
});

export const OPERACIONES_LISTA = ["suma", "media", "maximo", "minimo", "cuenta"] as const;

definirComando({
  id: "calcularLista",
  nombre: "Calcular fórmula sobre lista",
  alias: ["Calcular sobre lista"],
  velneo: "Calcular fórmula sobre lista",
  carpeta: LISTAS,
  descripcion: "Suma, media, máximo, mínimo o cuenta de una lista: de su valor o de un campo de cada registro (p. ej. el importe de las líneas). Los vacíos no cuentan.",
  parametros: z.object({
    variable: varLista,
    operacion: prop.opciones({ etiqueta: "Cálculo", opciones: OPERACIONES_LISTA, etiquetas: { suma: "Suma", media: "Media", maximo: "Máximo", minimo: "Mínimo", cuenta: "Cuenta" }, defecto: "suma" }),
    campo: prop.texto({ etiqueta: "Campo o propiedad", ayuda: "Vacío = el propio valor. P. ej. IMPORTE o cliente.saldo." }),
    destino: prop.variable({ etiqueta: "Guardar en", ambito: "local", requerida: true }),
  }),
  creaVariables: ["destino"],
  corre: "navegador",
  implementacion: "vf.lista.calcular",
  texto: (i) => `Calcular fórmula sobre lista ( ${s(i, "variable")}, ${s(i, "operacion") || "suma"}${i.campo ? ` de ${s(i, "campo")}` : ""} ) → ${s(i, "destino")}`,
  ts: (i, e) => `${e.v(s(i, "destino"))} = vf.lista.calcular(${e.v(s(i, "variable"))}, ${JSON.stringify(s(i, "operacion") || "suma")}${i.campo ? `, ${JSON.stringify(s(i, "campo"))}` : ""});`,
});

// ---------------------------------------------------------------- fichas en memoria y JSON

definirComando({
  id: "crearFichaMemoria",
  nombre: "Crear ficha en memoria",
  velneo: "Crear nueva ficha en memoria / Crear copia de ficha en memoria",
  carpeta: LISTAS,
  descripcion:
    "Prepara un registro en una variable sin grabarlo: nuevo, o copia de otro, con los campos indicados. Luego se modifica con «Poner propiedad» o «Set», y se graba con «Alta de ficha».",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Variable (registro)", ambito: "local", requerida: true }),
    tabla: prop.tabla({ etiqueta: "Tabla" }),
    copiaDe: prop.formula({ etiqueta: "Copia de", contexto: "evento", ayuda: "Opcional: el registro que se copia." }),
    valores: prop.valoresTabla({ etiqueta: "Campos", propTabla: "tabla" }),
  }),
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "vf.fichaMemoria",
  texto: (i, e) => `Crear ficha en memoria ( ${s(i, "variable")}${i.copiaDe ? `, copia de ${e.f(i.copiaDe)}` : ""}${Object.keys((i.valores as object) ?? {}).length ? `, ${Object.keys(i.valores as object).join(", ")}` : ""} )`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = { ...${i.copiaDe ? e.f(i.copiaDe) : "{}"}, ...${tsValores(i, e.f)} };`,
});

definirComando({
  id: "generarJson",
  nombre: "Generar JSON desde ficha",
  alias: ["Generar JSON"],
  velneo: "Generar JSON desde ficha",
  carpeta: LISTAS,
  descripcion: "Convierte un valor (registro, lista u objeto) en texto JSON y lo guarda en una variable de texto.",
  parametros: z.object({
    valor: prop.formula({ etiqueta: "Valor", contexto: "evento", requerida: true }),
    variable: prop.variable({ etiqueta: "Guardar en (texto)", ambito: "local", requerida: true }),
    legible: prop.booleano({ etiqueta: "Con saltos de línea", defecto: false }),
  }),
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "JSON.stringify",
  texto: (i, e) => `Generar JSON desde ficha desde ficha ( ${e.f(i.valor)} ) → ${s(i, "variable")}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = JSON.stringify(${e.f(i.valor)}${i.legible ? ", null, 2" : ""});`,
});

definirComando({
  id: "leerJson",
  nombre: "Crear o modificar ficha desde JSON",
  alias: ["Leer JSON"],
  velneo: "Crear o modificar ficha desde JSON",
  carpeta: LISTAS,
  descripcion: "Convierte un texto JSON en objeto, lista o registro. Si el texto no es JSON válido, falla (con «Intentar» se puede atrapar).",
  parametros: z.object({
    texto: prop.formula({ etiqueta: "Texto JSON", contexto: "evento", requerida: true }),
    variable: prop.variable({ etiqueta: "Guardar en", ambito: "local", requerida: true }),
  }),
  creaVariables: ["variable"],
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  implementacion: "JSON.parse",
  texto: (i, e) => `Crear o modificar ficha desde JSON ( ${e.f(i.texto)} ) → ${s(i, "variable")}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = JSON.parse(${e.f(i.texto)});`,
});

// ---------------------------------------------------------------- flujo

definirComando({
  id: "enParalelo",
  nombre: "En paralelo",
  velneo: null,
  carpeta: FLUJO,
  descripcion:
    "Lanza a la vez cada línea de su subrama (p. ej. tres «Cargar lista» o procesos) y sigue cuando han terminado todas. Lo más parecido al 2º plano en la web. Si una falla, falla el conjunto cuando acaban las demás.",
  parametros: sinParametros,
  subramas: cuerpo,
  corre: "navegador",
  espera: true,
  implementacion: "Promise.all",
  texto: () => "En paralelo",
  ts: () => "await vf.enParalelo(async () => {{cuerpo}}); // cada línea de dentro, a la vez",
});

definirComando({
  id: "repetirSiFalla",
  nombre: "Repetir si falla",
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Ejecuta su subrama y, si falla, la repite hasta las veces indicadas, esperando entre intentos. Si sigue fallando, el error sigue su camino. No la uses con altas: se podrían repetir.",
  parametros: z.object({
    veces: prop.numero({ etiqueta: "Intentos", min: 1, max: 10, entero: true, defecto: 3 }),
    espera: prop.numero({ etiqueta: "Espera entre intentos (ms)", min: 0, max: 60_000, entero: true, defecto: 1000 }),
  }),
  subramas: cuerpo,
  corre: "navegador",
  espera: true,
  implementacion: "vf.reintentar",
  texto: (i) => `Repetir si falla ( ${Number(i.veces ?? 3)} intentos, ${Number(i.espera ?? 1000)} ms )`,
  ts: (i) => `await vf.reintentar(${Number(i.veces ?? 3)}, ${Number(i.espera ?? 1000)}, async () => {{cuerpo}});`,
});

definirComando({
  id: "conTiempoLimite",
  nombre: "Con tiempo límite",
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Ejecuta su subrama; si tarda más de lo indicado, falla con «Se ha pasado el tiempo» (atrápalo con «Intentar»). Lo que ya estuviera en marcha en Velneo no se para.",
  parametros: z.object({ milisegundos: prop.numero({ etiqueta: "Milisegundos", min: 100, max: 600_000, entero: true, defecto: 10_000 }) }),
  subramas: cuerpo,
  corre: "navegador",
  espera: true,
  implementacion: "vf.conLimite",
  texto: (i) => `Con tiempo límite ( ${Number(i.milisegundos ?? 10_000)} ms )`,
  ts: (i) => `await vf.conLimite(${Number(i.milisegundos ?? 10_000)}, async () => {{cuerpo}});`,
});

// ---------------------------------------------------------------- diálogos

export const TIPOS_DATO_PEDIDO = ["texto", "numero", "fecha", "booleano", "opciones", "multilinea"] as const;

definirComando({
  id: "pedirDatos",
  nombre: "Pedir dato",
  alias: ["Pedir datos"],
  velneo: "Pedir dato",
  carpeta: DIALOGOS,
  descripcion: "Abre un diálogo con uno o varios campos y guarda lo escrito en variables. «Si acepta» / «Si cancela». Comprueba los obligatorios antes de aceptar.",
  parametros: z.object({
    titulo: prop.formula({ etiqueta: "Título", contexto: "evento" }),
    texto: prop.formula({ etiqueta: "Explicación", contexto: "evento" }),
    campos: prop.lista({
      etiqueta: "Campos",
      elemento: {
        variable: prop.variable({ etiqueta: "Variable", ambito: "local", requerida: true }),
        etiqueta: prop.texto({ etiqueta: "Etiqueta", requerida: true }),
        tipo: prop.opciones({
          etiqueta: "Tipo",
          opciones: TIPOS_DATO_PEDIDO,
          etiquetas: { texto: "Texto", numero: "Número", fecha: "Fecha", booleano: "Sí/No", opciones: "Elegir de una lista", multilinea: "Texto largo" },
          defecto: "texto",
        }),
        opciones: prop.texto({ etiqueta: "Opciones", ayuda: "Separadas por comas (tipo «Elegir de una lista»)." }),
        obligatorio: prop.booleano({ etiqueta: "Obligatorio", defecto: false }),
      },
      titulo: "etiqueta",
      nuevo: () => ({ variable: "", etiqueta: "", tipo: "texto" }),
    }),
    textoAceptar: prop.texto({ etiqueta: "Botón aceptar", defecto: "Aceptar" }),
  }),
  subramas: aceptaCancela,
  creaVariables: [],
  corre: "navegador",
  espera: true,
  implementacion: "vf.ui.pedirDatos",
  texto: (i) => `Pedir dato ( ${((i.campos as { variable?: string }[]) ?? []).map((c) => c.variable ?? "?").join(", ")} )`,
  ts: (i) => `const datos = await vf.ui.pedirDatos(${JSON.stringify(((i.campos as { variable?: string; tipo?: string }[]) ?? []).map((c) => ({ variable: c.variable, tipo: c.tipo ?? "texto" })))}); if (datos) {{siAcepta}} else {{siCancela}}`,
});

definirComando({
  id: "confirmarEscribiendo",
  nombre: "Confirmar escribiendo",
  velneo: null,
  carpeta: DIALOGOS,
  descripcion: "Para acciones peligrosas (borrar muchos datos, cerrar un ejercicio): el usuario tiene que escribir una palabra exacta para confirmar.",
  parametros: z.object({
    texto: prop.formula({ etiqueta: "Texto", contexto: "evento", requerida: true }),
    palabra: prop.formula({ etiqueta: "Palabra que hay que escribir", contexto: "evento", requerida: true, ayuda: "P. ej. 'BORRAR' o el nombre del ejercicio." }),
  }),
  subramas: aceptaCancela,
  corre: "navegador",
  espera: true,
  implementacion: "vf.ui.confirmarEscribiendo",
  texto: (i, e) => `Confirmar escribiendo ( ${e.f(i.texto)}, ${e.f(i.palabra)} )`,
  ts: (i, e) => `if (await vf.ui.confirmarEscribiendo(${e.f(i.texto)}, ${e.f(i.palabra)})) {{siAcepta}} else {{siCancela}}`,
});

// ---------------------------------------------------------------- navegación e interfaz

definirComando({
  id: "recargarPagina",
  nombre: "Recargar la página",
  velneo: null,
  carpeta: NAVEGACION,
  descripcion: "Vuelve a pintar la página desde el principio (variables de página incluidas). Para solo los datos, mejor «Interfaz: refrescar».",
  parametros: sinParametros,
  corre: "navegador",
  implementacion: "vf.nav.recargar",
  texto: () => "Recargar la página",
  ts: () => "vf.nav.recargar();",
});

definirComando({
  id: "cambiarParametros",
  nombre: "Cambiar parámetros de la dirección",
  velneo: null,
  carpeta: NAVEGACION,
  descripcion:
    "Pone (o quita, si el valor queda vacío) parámetros en la dirección de la página: se pueden compartir y respetan «Atrás». La página se vuelve a pedir con ellos.",
  parametros: z.object({
    parametros: prop.lista({
      etiqueta: "Parámetros",
      elemento: {
        nombre: prop.texto({ etiqueta: "Nombre", requerida: true, placeholder: "familia" }),
        valor: prop.formula({ etiqueta: "Valor", contexto: "evento" }),
      },
      titulo: "nombre",
      nuevo: () => ({ nombre: "" }),
    }),
    reemplazar: prop.booleano({ etiqueta: "Sin añadir al historial", defecto: true }),
  }),
  corre: "navegador",
  implementacion: "vf.nav.parametros",
  texto: (i, e) => `Cambiar parámetros ( ${((i.parametros as { nombre?: string; valor?: unknown }[]) ?? []).map((p) => `${p.nombre} = ${e.f(p.valor)}`).join(", ")} )`,
  ts: (i, e) => `vf.nav.parametros({ ${((i.parametros as { nombre?: string; valor?: unknown }[]) ?? []).map((p) => `${JSON.stringify(p.nombre ?? "")}: ${p.valor ? e.f(p.valor) : "null"}`).join(", ")} });`,
});

definirComando({
  id: "abrirEnPestana",
  nombre: "Abrir en otra pestaña",
  velneo: null,
  carpeta: NAVEGACION,
  descripcion: "Abre una página de la app en otra pestaña del navegador (p. ej. la ficha de un cliente sin perder la lista).",
  parametros: z.object({
    pagina: prop.pagina({ etiqueta: "Página", requerida: true }),
    parametros: prop.parametrosRuta({ etiqueta: "Parámetros", propPagina: "pagina" }),
  }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  implementacion: "vf.nav.nuevaPestana",
  texto: (i, e) => `Abrir en otra pestaña ( ${s(i, "pagina") || "…"}${Object.entries((i.parametros as Record<string, unknown>) ?? {}).map(([k, v]) => `, ${k} = ${e.f(v)}`).join("")} )`,
  ts: (i, e) => `vf.nav.nuevaPestana(${e.cadena(s(i, "pagina"))}, { ${Object.entries((i.parametros as Record<string, unknown>) ?? {}).map(([k, v]) => `${k}: ${e.f(v)}`).join(", ")} });`,
});

definirComando({
  id: "desplazarA",
  nombre: "Desplazar hasta",
  velneo: null,
  carpeta: CONTROL,
  descripcion: "Desplaza la página hasta que se vea el componente (p. ej. el primer campo con un error).",
  parametros: z.object({ control: prop.control({ etiqueta: "Componente", requerida: true }) }),
  corre: "navegador",
  implementacion: "vf.ui.desplazar",
  texto: (i) => `Desplazar hasta ( ${s(i, "control")} )`,
  ts: (i, e) => `vf.ui.desplazar(${e.cadena(s(i, "control"))});`,
});

// ---------------------------------------------------------------- ficheros

definirComando({
  id: "exportarLista",
  nombre: "Exportar informe a fichero",
  alias: ["Exportar lista"],
  velneo: "Exportar informe a fichero",
  carpeta: FICHEROS,
  descripcion: "Descarga una lista (de «Cargar lista» o propia) como fichero CSV que abre Excel. Se hace en el navegador: los datos no vuelven a pasar por el servidor.",
  parametros: z.object({
    lista: prop.formula({ etiqueta: "Lista", contexto: "evento", requerida: true }),
    fichero: prop.formula({ etiqueta: "Nombre del fichero", contexto: "evento", ayuda: "Sin extensión. Por defecto, «lista»." }),
    columnas: prop.lista({
      etiqueta: "Columnas",
      ayuda: "Vacío = todas las propiedades de los elementos.",
      elemento: { campo: prop.texto({ etiqueta: "Campo o propiedad", requerida: true }), titulo: prop.texto({ etiqueta: "Título" }) },
      titulo: "campo",
      nuevo: () => ({ campo: "" }),
    }),
  }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  implementacion: "vf.ficheros.exportar",
  texto: (i, e) => `Exportar informe a fichero ( ${e.f(i.lista)}${i.fichero ? `, ${e.f(i.fichero)}` : ""} )`,
  ts: (i, e) => `vf.ficheros.exportar(${e.f(i.lista)}, ${i.fichero ? e.f(i.fichero) : "'lista'"});`,
});

definirComando({
  id: "imprimirPagina",
  nombre: "Imprimir la página",
  velneo: null,
  carpeta: FICHEROS,
  descripcion: "Abre la ventana de imprimir del navegador con la página actual (sin menús ni botones).",
  parametros: sinParametros,
  corre: "navegador",
  implementacion: "vf.ficheros.imprimirPagina",
  texto: () => "Imprimir la página",
  ts: () => "vf.ficheros.imprimirPagina();",
});

definirComando({
  id: "descargarObjeto",
  nombre: "Descargar contenido de campo",
  velneo: "Exportar binario / texto / dibujo",
  carpeta: FICHEROS,
  descripcion: "Descarga el contenido de un campo objeto (imagen, PDF, documento) de un registro. El servidor comprueba el perfil del rol y las reglas de datos, como con las imágenes.",
  parametros: z.object({
    tabla: prop.tabla({ etiqueta: "Tabla", requerida: true }),
    clave: claveParam,
    campo: prop.campo({ etiqueta: "Campo", de: { propTabla: "tabla" }, requerida: true }),
  }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  implementacion: "vf.ficheros.descargar",
  texto: (i, e) => `Descargar contenido de campo ( ${s(i, "tabla")}, ${e.f(i.clave)}, ${s(i, "campo")} )`,
  ts: (i, e) => `vf.ficheros.descargar(${e.cadena(s(i, "tabla"))}, ${e.f(i.clave)}, ${e.cadena(s(i, "campo"))});`,
});

// ---------------------------------------------------------------- dispositivo

definirComando({
  id: "sonido",
  nombre: "Reproducir o emitir sonido",
  alias: ["Sonido"],
  velneo: "Reproducir o emitir sonido",
  carpeta: DISPOSITIVO,
  descripcion: "Emite un pitido: correcto, aviso o error (p. ej. al leer un código en el almacén).",
  parametros: z.object({ tipo: prop.opciones({ etiqueta: "Tipo", opciones: ["exito", "aviso", "error"], etiquetas: { exito: "Correcto", aviso: "Aviso", error: "Error" }, defecto: "exito" }) }),
  corre: "navegador",
  implementacion: "vf.disp.sonido",
  texto: (i) => `Reproducir o emitir sonido ( ${s(i, "tipo") || "exito"} )`,
  ts: (i) => `vf.disp.sonido(${JSON.stringify(s(i, "tipo") || "exito")});`,
});

definirComando({
  id: "pantallaEncendida",
  nombre: "Mantener la pantalla encendida",
  velneo: null,
  carpeta: DISPOSITIVO,
  descripcion: "Evita que la pantalla se apague mientras la página esté abierta (terminales de almacén, cocina, producción). Con «No», lo deja como siempre.",
  parametros: z.object({ activar: prop.booleano({ etiqueta: "Mantener encendida", defecto: true }) }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  implementacion: "vf.disp.pantallaEncendida",
  texto: (i) => `Mantener la pantalla encendida ( ${i.activar === false ? "No" : "Sí"} )`,
  ts: (i) => `await vf.disp.pantallaEncendida(${i.activar !== false});`,
});

definirComando({
  id: "posicion",
  nombre: "GPS: obtener posición",
  alias: ["Posición actual"],
  velneo: "GPS: obtener posición",
  carpeta: DISPOSITIVO,
  descripcion: "Pide la posición (el navegador pregunta permiso la primera vez) y la guarda en un objeto: latitud, longitud y precision (metros). «Si no da permiso» si el usuario lo niega; «Si falla» si no se puede obtener.",
  parametros: z.object({ variable: prop.variable({ etiqueta: "Guardar en (objeto)", ambito: "local", requerida: true }) }),
  creaVariables: ["variable"],
  subramas: [{ clave: "siOk", etiqueta: "Si va bien" }, { clave: "siCancela", etiqueta: "Si no da permiso" }, { clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  espera: true,
  implementacion: "vf.disp.posicion",
  texto: (i) => `GPS: obtener posición → ${s(i, "variable")}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.disp.posicion();`,
});

definirComando({
  id: "infoDispositivo",
  nombre: "Get información pantalla",
  alias: ["Información del dispositivo"],
  velneo: "Get información pantalla",
  carpeta: DISPOSITIVO,
  descripcion: "Guarda en un objeto: ancho y alto de la ventana, movil (Sí/No), orientacion ('vertical'/'horizontal') y conectado (Sí/No, si hay internet).",
  parametros: z.object({ variable: prop.variable({ etiqueta: "Guardar en (objeto)", ambito: "local", requerida: true }) }),
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "vf.disp.info",
  texto: (i) => `Get información pantalla → ${s(i, "variable")}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = vf.disp.info();`,
});

// ---------------------------------------------------------------- preferencias del usuario

definirComando({
  id: "guardarPreferencia",
  nombre: "Configuración del sistema: escribir",
  alias: ["Guardar preferencia"],
  velneo: "Configuración del sistema: escribir",
  carpeta: PREFERENCIAS,
  descripcion: "Guarda un valor para este usuario en este navegador (último almacén elegido, vista preferida…). No es seguro para datos sensibles: queda en el navegador.",
  parametros: z.object({
    clave: prop.texto({ etiqueta: "Nombre", requerida: true, placeholder: "almacen" }),
    valor: prop.formula({ etiqueta: "Valor", contexto: "evento", requerida: true }),
  }),
  corre: "navegador",
  implementacion: "vf.preferencias.guardar",
  texto: (i, e) => `Configuración del sistema: escribir ( ${s(i, "clave")}, ${e.f(i.valor)} )`,
  ts: (i, e) => `vf.preferencias.guardar(${JSON.stringify(s(i, "clave"))}, ${e.f(i.valor)});`,
});

definirComando({
  id: "leerPreferencia",
  nombre: "Configuración del sistema: leer",
  alias: ["Leer preferencia"],
  velneo: "Configuración del sistema: leer",
  carpeta: PREFERENCIAS,
  descripcion: "Lee un valor guardado con «Configuración del sistema: escribir» (o el valor por defecto si no hay).",
  parametros: z.object({
    clave: prop.texto({ etiqueta: "Nombre", requerida: true }),
    variable: prop.variable({ etiqueta: "Guardar en", ambito: "local", requerida: true }),
    defecto: prop.formula({ etiqueta: "Si no hay", contexto: "evento" }),
  }),
  creaVariables: ["variable"],
  subramas: [{ clave: "siOk", etiqueta: "Si la hay" }, { clave: "siNo", etiqueta: "Si no la hay" }],
  corre: "navegador",
  implementacion: "vf.preferencias.leer",
  texto: (i) => `Configuración del sistema: leer ( ${s(i, "clave")} ) → ${s(i, "variable")}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = vf.preferencias.leer(${JSON.stringify(s(i, "clave"))}${i.defecto ? `, ${e.f(i.defecto)}` : ""});`,
});

// ---------------------------------------------------------------- auditoría y depuración

definirComando({
  id: "registrarAuditoria",
  nombre: "Registrar en la auditoría",
  velneo: null,
  carpeta: SESION,
  descripcion: "Apunta en el registro de auditoría del servidor quién (usuario y rol), cuándo, en qué página y el texto indicado (p. ej. «Imprimió la factura 2026/0042»). Las grabaciones ya se apuntan solas.",
  parametros: z.object({ texto: prop.formula({ etiqueta: "Texto", contexto: "evento", requerida: true }) }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "servidor",
  espera: true,
  implementacion: "vf.auditar",
  texto: (i, e) => `Registrar en la auditoría ( ${e.f(i.texto)} )`,
  ts: (i, e) => `await vf.auditar(${e.f(i.texto)});`,
});

definirComando({
  id: "medirTiempo",
  nombre: "Medir tiempo",
  velneo: null,
  carpeta: DEPURACION,
  descripcion: "Mide cuánto tarda su subrama y lo escribe en la consola de la vista previa (para ver qué hace lenta una acción).",
  parametros: z.object({ etiqueta: prop.texto({ etiqueta: "Etiqueta", requerida: true }) }),
  subramas: cuerpo,
  corre: "navegador",
  espera: true,
  implementacion: "vf.debug.medir",
  texto: (i) => `Medir tiempo ( ${s(i, "etiqueta")} )`,
  ts: (i) => `await vf.debug.medir(${JSON.stringify(s(i, "etiqueta"))}, async () => {{cuerpo}});`,
});

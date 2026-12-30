/**
 * Comandos de serie, tanda 2 (segunda parte): rejillas (fila en curso y selección), Según y lo que faltaba de
 * listas para cubrir los Array de Velneo. Decisiones en COMANDOS-TANDA-2.md §6.
 */
import { z } from "zod";
import { prop } from "../props.js";
import { definirComando } from "./catalogo.js";
import type { Instruccion } from "./tipos.js";

const sinParametros = z.object({});
const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
const FLUJO = ["Básicos", "Controles de flujo"] as const;
const LISTAS = ["Básicos", "Listas y JSON"] as const;
const REJILLAS = ["Interfaz", "Rejillas"] as const;
const cuerpo = [{ clave: "cuerpo" }] as const;

/** Qué filas toca un comando de rejilla. */
export const FILAS_REJILLA = ["enCurso", "seleccionadas"] as const;
/** Qué fichas recorre «Interfaz: Procesar» (Interfaz: Procesar de Velneo, más «la fila en curso»). */
export const FICHAS_PROCESAR = ["enCurso", "seleccionadas", "todas"] as const;
export const OPERACIONES_SELECCION = ["leer", "poner", "anadir", "quitar", "limpiar", "pagina"] as const;

const rejilla = prop.control({ etiqueta: "Rejilla", tipos: ["rejilla"], requerida: true });
const cuales = prop.opciones({
  etiqueta: "Filas",
  opciones: FILAS_REJILLA,
  etiquetas: { enCurso: "La fila en curso", seleccionadas: "Las seleccionadas" },
  defecto: "enCurso",
});
const textoCuales = (i: Instruccion) => (i.filas === "seleccionadas" ? "seleccionadas" : "en curso");

// ---------------------------------------------------------------- rejillas

definirComando({
  id: "leerFilaRejilla",
  nombre: "Leer ficha seleccionada",
  alias: ["Leer fila en curso"],
  velneo: "Leer ficha seleccionada",
  carpeta: REJILLAS,
  descripcion:
    "Guarda en una variable el registro de la fila en curso de la rejilla (la última pulsada o a la que se llega con las flechas) y, si se indica, su posición en la página (la primera es 0). Trae los campos que lleva la rejilla; para el registro entero, «Leer registro» con su clave. «Si no hay fila» si no hay ninguna.",
  parametros: z.object({
    control: rejilla,
    variable: prop.variable({ etiqueta: "Guardar el registro en", ambito: "local", requerida: true }),
    posicion: prop.variable({ etiqueta: "Posición en", ambito: "local" }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si hay fila" },
    { clave: "siNo", etiqueta: "Si no hay fila" },
  ],
  creaVariables: ["variable", "posicion"],
  corre: "navegador",
  implementacion: "vf.ui.fila.leer",
  texto: (i) => `Leer ficha seleccionada ( ${s(i, "control") || "…"} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = vf.ui.fila(${e.cadena(s(i, "control"))}).leer(); if (${e.v(s(i, "variable"))}) {{siOk}} else {{siNo}}`,
});

definirComando({
  id: "seleccionarFila",
  nombre: "Seleccionar ficha por posición",
  alias: ["Seleccionar fila por posición"],
  velneo: "Seleccionar ficha por posición",
  carpeta: REJILLAS,
  descripcion: "Pone la fila en curso en esa posición de la página de la rejilla (la primera es 0; -1 = la última) y lanza «Al cambiar de fila».",
  parametros: z.object({ control: rejilla, posicion: prop.formula({ etiqueta: "Posición", contexto: "evento", requerida: true }) }),
  subramas: [{ clave: "siOk", etiqueta: "Si hay fila" }, { clave: "siNo", etiqueta: "Si no hay fila" }],
  corre: "navegador",
  implementacion: "vf.ui.fila.ir",
  texto: (i, e) => `Seleccionar ficha por posición ( ${s(i, "control") || "…"}, ${e.f(i.posicion)} )`,
  ts: (i, e) => `vf.ui.fila(${e.cadena(s(i, "control"))}).ir(${e.f(i.posicion)});`,
});

definirComando({
  id: "seleccionRejilla",
  nombre: "Interfaz: multi-selección",
  alias: ["Selección de la rejilla"],
  velneo: "Interfaz: multi-selección",
  carpeta: REJILLAS,
  descripcion:
    "Trabaja con la selección (casillas) de la rejilla: leerla (lista de claves), ponerla, añadir o quitar claves, limpiarla o seleccionar toda la página. Lanza «Al cambiar la selección» si cambia.",
  parametros: z.object({
    control: rejilla,
    operacion: prop.opciones({
      etiqueta: "Qué hacer",
      opciones: OPERACIONES_SELECCION,
      etiquetas: { leer: "Leer (→ lista de claves)", poner: "Poner estas claves", anadir: "Añadir claves", quitar: "Quitar claves", limpiar: "Quitar toda la selección", pagina: "Seleccionar la página" },
      defecto: "leer",
    }),
    claves: prop.formula({ etiqueta: "Claves", contexto: "evento", ayuda: "Una clave o una lista de claves.", requerida: true, soloSi: { prop: "operacion", en: ["poner", "anadir", "quitar"] } }),
    variable: prop.variable({ etiqueta: "Guardar en (lista)", ambito: "local", requerida: true, soloSi: { prop: "operacion", en: ["leer"] } }),
  }),
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "vf.ui.seleccion",
  texto: (i, e) => {
    const op = s(i, "operacion") || "leer";
    if (op === "leer") return `Interfaz: multi-selección ( ${s(i, "control") || "…"} ) → ${s(i, "variable") || "…"}`;
    return `Interfaz: multi-selección ( ${s(i, "control") || "…"}, ${op}${["poner", "anadir", "quitar"].includes(op) ? ` ${e.f(i.claves)}` : ""} )`;
  },
  ts: (i, e) => {
    const op = s(i, "operacion") || "leer";
    const r = `vf.ui.seleccion(${e.cadena(s(i, "control"))})`;
    if (op === "leer") return `${e.v(s(i, "variable"))} = ${r}.leer();`;
    return `${r}.${op}(${["poner", "anadir", "quitar"].includes(op) ? e.f(i.claves) : ""});`;
  },
});

definirComando({
  id: "modificarFilasRejilla",
  nombre: "Modificar ficha seleccionada",
  alias: ["Modificar fila de la rejilla"],
  velneo: "Modificar ficha seleccionada",
  carpeta: REJILLAS,
  descripcion:
    "Modifica los campos indicados de la fila en curso o de todas las seleccionadas (el mismo valor para todas), por su clave, y refresca la rejilla. La tabla es la de la rejilla. Hasta 500 filas; con más o con reglas de negocio, mejor un proceso.",
  parametros: z.object({
    control: rejilla,
    filas: cuales,
    valores: prop.valoresRejilla({ etiqueta: "Campos", propControl: "control" }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "velneo",
  espera: true,
  implementacion: "vf.ui.fila.modificar",
  texto: (i, e) =>
    `Modificar ficha seleccionada ( ${s(i, "control") || "…"}, ${textoCuales(i)}${Object.entries((i.valores as Record<string, unknown>) ?? {})
      .map(([k, v]) => `, ${k} = ${e.f(v)}`)
      .join("")} )`,
  ts: (i, e) =>
    `await vf.ui.fila(${e.cadena(s(i, "control"))}).modificar(${JSON.stringify(i.filas ?? "enCurso")}, { ${Object.entries((i.valores as Record<string, unknown>) ?? {})
      .map(([k, v]) => `${k}: ${e.f(v)}`)
      .join(", ")} });`,
});

definirComando({
  id: "eliminarFilasRejilla",
  nombre: "Eliminar ficha seleccionada",
  alias: ["Eliminar fila de la rejilla"],
  velneo: "Eliminar ficha seleccionada",
  carpeta: REJILLAS,
  descripcion: "Elimina la fila en curso o las seleccionadas (por su clave; hasta 500) y refresca la rejilla. Pide confirmación antes con «Pregunta». Las que se borran salen de la selección.",
  parametros: z.object({ control: rejilla, filas: cuales }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "velneo",
  espera: true,
  implementacion: "vf.ui.fila.eliminar",
  texto: (i) => `Eliminar ficha seleccionada ( ${s(i, "control") || "…"}, ${textoCuales(i)} )`,
  ts: (i, e) => `await vf.ui.fila(${e.cadena(s(i, "control"))}).eliminar(${JSON.stringify(i.filas ?? "enCurso")});`,
});

// ---------------------------------------------------------------- Procesar (Interfaz: Procesar de Velneo)

definirComando({
  id: "procesarRejilla",
  nombre: "Interfaz: Procesar",
  alias: ["Procesar rejilla"],
  velneo: "Interfaz: Procesar",
  carpeta: REJILLAS,
  descripcion:
    "Recorre las fichas de la rejilla (la fila en curso, las seleccionadas o todas las que ve el usuario, con sus filtros y su orden; hasta 10.000) y, por cada una, ejecuta su subrama con #CAMPO = esa ficha (el registro entero, no solo las columnas). Dentro, «Modificar campo» cambia campos de la ficha; al terminar el recorrido se graba todo de una vez (de 500 en 500) y se refresca la rejilla. «Cancelar» o un error dentro: no se graba nada. «Finalizar bucle»: se graba lo hecho hasta ahí.",
  parametros: z.object({
    control: rejilla,
    fichas: prop.opciones({
      etiqueta: "Fichas a procesar",
      opciones: FICHAS_PROCESAR,
      etiquetas: { enCurso: "La fila en curso", seleccionadas: "Las seleccionadas", todas: "Todas (las que ve el usuario)" },
      defecto: "seleccionadas",
    }),
  }),
  subramas: [
    { clave: "cuerpo", etiqueta: "Por cada ficha" },
    { clave: "siOk", etiqueta: "Al terminar" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  bucle: true,
  corre: "velneo",
  espera: true,
  implementacion: "vf.ui.procesar",
  texto: (i) => `Interfaz: Procesar ( ${s(i, "control") || "…"}, ${i.fichas === "todas" ? "todas" : i.fichas === "enCurso" ? "en curso" : "seleccionadas"} )`,
  ts: (i, e) => `for (const ficha of await vf.ui.procesar(${e.cadena(s(i, "control"))}, ${JSON.stringify(i.fichas ?? "seleccionadas")})) {{cuerpo}}`,
  ejemplo: "Procesar rejilla ( ARTICULOS, seleccionadas )",
});

definirComando({
  id: "modificarCampo",
  nombre: "Modificar campo",
  velneo: "Modificar campo",
  carpeta: REJILLAS,
  descripcion:
    "Cambia campos de la ficha en curso (Modificar campo de Velneo). Dentro de «Interfaz: Procesar», de la ficha que se recorre: se graba al terminar el «Procesar». En un evento de una ficha (formulario) abierta, pone los valores en pantalla («al elegir la familia, poner el descuento»): se graban al pulsar Guardar. Desde aquí #CAMPO ya da el valor nuevo.",
  parametros: z.object({ valores: prop.valoresProcesar({ etiqueta: "Campos" }) }),
  corre: "navegador",
  implementacion: "ficha.modificar",
  texto: (i, e) =>
    `Modificar campo ( ${Object.entries((i.valores as Record<string, unknown>) ?? {})
      .map(([k, v]) => `${k} = ${e.f(v)}`)
      .join(", ") || "…"} )`,
  ts: (i, e) =>
    `ficha.modificar({ ${Object.entries((i.valores as Record<string, unknown>) ?? {})
      .map(([k, v]) => `${k}: ${e.f(v)}`)
      .join(", ")} });`,
  ejemplo: "Modificar campo ( PVP = round(#PVP * 1.05, 2) )",
});

// ---------------------------------------------------------------- Según

definirComando({
  id: "segun",
  nombre: "Switch",
  alias: ["Switch"],
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Compara un valor con los «Case» que le siguen y ejecuta el primero que coincide; si ninguno, «Default». Números y textos se comparan como en Velneo ('7' = 7).",
  parametros: z.object({ valor: prop.formula({ etiqueta: "Valor", contexto: "evento", requerida: true }) }),
  corre: "navegador",
  implementacion: "switch",
  texto: (i, e) => `Switch ( ${e.f(i.valor)} )`,
  ts: (i, e) => `const segun = ${e.f(i.valor)}; if (false) {}`,
  ejemplo: "Según ( #ESTADO )",
});

definirComando({
  id: "caso",
  nombre: "Case",
  alias: ["Case"],
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Una rama de «Switch»: se ejecuta si el valor es igual a este (o a alguno de la lista).",
  parametros: z.object({ valores: prop.formula({ etiqueta: "Igual a", contexto: "evento", requerida: true, ayuda: "Un valor o una lista: listNew('A', 'B')." }) }),
  subramas: cuerpo,
  sigueA: ["segun", "caso"],
  corre: "navegador",
  implementacion: "case",
  texto: (i, e) => `Case ( ${e.f(i.valores)} )`,
  ts: (i, e) => `else if (vf.coincide(segun, ${e.f(i.valores)})) {{cuerpo}}`,
});

definirComando({
  id: "otroCaso",
  nombre: "Default",
  alias: ["Default"],
  velneo: null,
  carpeta: FLUJO,
  descripcion: "La rama de «Switch» que se ejecuta si ningún «Case» coincide.",
  parametros: sinParametros,
  subramas: cuerpo,
  sigueA: ["caso"],
  corre: "navegador",
  implementacion: "default",
  texto: () => "Default",
  ts: () => "else {{cuerpo}}",
});

// ---------------------------------------------------------------- listas (lo que faltaba para los Array de Velneo)

definirComando({
  id: "ponerEnLista",
  nombre: "Array: set",
  alias: ["Poner en lista"],
  velneo: "Array: set",
  carpeta: LISTAS,
  descripcion: "Cambia el elemento de esa posición de la lista (la primera es 0; -1 = el último). Si la posición no existe, falla.",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Lista", ambito: "local", requerida: true }),
    posicion: prop.formula({ etiqueta: "Posición", contexto: "evento", requerida: true }),
    valor: prop.formula({ etiqueta: "Elemento", contexto: "evento", requerida: true }),
  }),
  corre: "navegador",
  implementacion: "lista[i] = v",
  texto: (i, e) => `Array: set ( ${s(i, "variable")}, posición ${e.f(i.posicion)}, ${e.f(i.valor)} )`,
  ts: (i, e) => `${e.v(s(i, "variable"))}[${e.f(i.posicion)}] = ${e.f(i.valor)};`,
});

definirComando({
  id: "listaDesdeTexto",
  nombre: "Array: crear desde cadena",
  alias: ["Lista desde texto"],
  velneo: "Array: crear desde cadena",
  carpeta: LISTAS,
  descripcion: "Parte un texto por un separador y guarda los trozos en una lista (sin espacios a los lados; con «Quitar vacíos», sin los trozos vacíos).",
  parametros: z.object({
    texto: prop.formula({ etiqueta: "Texto", contexto: "evento", requerida: true }),
    separador: prop.texto({ etiqueta: "Separador", defecto: "," }),
    sinVacios: prop.booleano({ etiqueta: "Quitar vacíos", defecto: true }),
    variable: prop.variable({ etiqueta: "Guardar en (lista)", ambito: "local", requerida: true }),
  }),
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "split",
  texto: (i, e) => `Array: crear desde cadena ( ${e.f(i.texto)}, '${s(i, "separador") || ","}' ) → ${s(i, "variable")}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = String(${e.f(i.texto)}).split(${JSON.stringify(s(i, "separador") || ",")}).map((x) => x.trim());`,
});

definirComando({
  id: "listaATexto",
  nombre: "Array: convertir a cadena",
  alias: ["Lista a texto"],
  velneo: "Array: convertir a cadena",
  carpeta: LISTAS,
  descripcion: "Junta los elementos de una lista en un texto con un separador (o los de una propiedad de cada elemento).",
  parametros: z.object({
    lista: prop.formula({ etiqueta: "Lista", contexto: "evento", requerida: true }),
    separador: prop.texto({ etiqueta: "Separador", defecto: ", " }),
    campo: prop.texto({ etiqueta: "Campo o propiedad", ayuda: "Opcional: p. ej. NAME de cada registro." }),
    variable: prop.variable({ etiqueta: "Guardar en (texto)", ambito: "local", requerida: true }),
  }),
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "join",
  texto: (i, e) => `Array: convertir a cadena ( ${e.f(i.lista)}${i.campo ? ` de ${s(i, "campo")}` : ""}, '${typeof i.separador === "string" ? i.separador : ", "}' ) → ${s(i, "variable")}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = ${e.f(i.lista)}${i.campo ? `.map((x) => x.${s(i, "campo")})` : ""}.join(${JSON.stringify(typeof i.separador === "string" ? i.separador : ", ")});`,
});

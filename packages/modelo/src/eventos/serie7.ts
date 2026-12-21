/**
 * Maestros y plurales (PLAN-VERSION-INTERNA.md §2), como en Velneo:
 *   · «Leer ficha de maestro»: la ficha a la que apunta un puntero del registro en curso (#FAM → FAM_M).
 *   · «Cargar plurales»: las líneas de un plural del registro en curso (pedido → líneas).
 * La tabla del maestro y la del plural salen del inspector de esquema y las rellena el editor al elegir el puntero o
 * el plural (`completar`): lo que se pide a Velneo queda en la definición y el servidor solo ejecuta eso.
 */
import { z } from "zod";
import { lineasPropuestas } from "../asistente.js";
import { destinoPuntero } from "../maestros.js";
import { prop } from "../props.js";
import { definirComando } from "./catalogo.js";
import { LIMITE_CARGAR_LISTA } from "./datos.js";
import type { Instruccion } from "./tipos.js";

const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
const DATOS = ["Velneo", "Datos"] as const;

definirComando({
  id: "leerMaestro",
  nombre: "Leer ficha de maestro",
  velneo: "Leer ficha de maestro",
  carpeta: DATOS,
  descripcion:
    "Lee la ficha a la que apunta un puntero del registro en curso (p. ej. la familia del artículo) y la guarda en una variable Registro. «Si no existe» si el puntero está vacío o la ficha no existe. Para enseñar un solo campo del maestro basta con #FAM.NAME en una fórmula.",
  parametros: z.object({
    puntero: prop.campo({ etiqueta: "Puntero", de: "ficha", requerida: true, ayuda: "El campo del registro en curso que apunta al maestro (FAM, CLT…)." }),
    tabla: prop.tabla({ etiqueta: "Tabla del maestro", ayuda: "La pone el editor al elegir el puntero (inspector de esquema)." }),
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
  texto: (i) => `Leer ficha de maestro ( #${s(i, "puntero") || "…"} → ${s(i, "tabla") || "…"} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.datos.leer(${e.cadena(s(i, "tabla"))}, ${e.f(`#${s(i, "puntero")}`)});`,
  completar: (i, c) => {
    const def = c.esquema?.tablas.find((t) => t.id === c.tabla)?.campos.find((x) => x.id === s(i, "puntero"));
    const d = destinoPuntero(def);
    return d?.tipo === "maestro" && d.tabla !== s(i, "tabla") ? { tabla: d.tabla } : {};
  },
  ejemplo: "Leer ficha de maestro ( #CLT → ENT_M ) → CLIENTE · Si existe: Mensaje ( 'Riesgo: ' + jsonGet(CLIENTE, 'RIE') )",
});

definirComando({
  id: "cargarPlurales",
  nombre: "Cargar plurales",
  velneo: "Cargar plurales",
  carpeta: DATOS,
  descripcion:
    "Carga en una variable lista las fichas de un plural del registro en curso (p. ej. las líneas de un pedido), por el índice que lo resuelve en Velneo. «Con la lista» se ejecuta con la lista ya cargada.",
  parametros: z.object({
    plural: prop.texto({ etiqueta: "Plural", requerida: true, ayuda: "El identificador del plural en Velneo (LINEAS…). El editor rellena la tabla y el enlace." }),
    tabla: prop.tabla({ etiqueta: "Tabla de las fichas", ayuda: "La pone el editor al elegir el plural." }),
    campoEnlace: prop.campo({ etiqueta: "Campo de enlace", de: { propTabla: "tabla" }, ayuda: "El de las fichas del plural que apunta al registro en curso." }),
    valorEnlace: prop.formula({ etiqueta: "Valor del registro en curso", contexto: "evento", defecto: "#ID", ayuda: "Por defecto, su clave (#ID)." }),
    orden: prop.camposTabla({ propTabla: "tabla", etiqueta: "Orden", ayuda: "Por defecto, el resto de partes del índice del plural (p. ej. LIN)." }),
    campos: prop.camposTabla({ propTabla: "tabla", etiqueta: "Campos", ayuda: "Vacío = todos los que permita el perfil del rol." }),
    limite: prop.numero({ etiqueta: "Máximo de fichas", min: 1, max: LIMITE_CARGAR_LISTA, entero: true, defecto: 500 }),
    variable: prop.variable({ etiqueta: "Guardar en la lista", ambito: "local", requerida: true }),
    total: prop.variable({ etiqueta: "Total en", ambito: "local", ayuda: "Opcional: cuántas fichas tiene el plural (aunque se traigan menos)." }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Con la lista" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  creaVariables: ["variable", "total"],
  corre: "velneo",
  espera: true,
  implementacion: "vf.datos.lista",
  texto: (i, e) => `Cargar plurales ( ${s(i, "plural") || "…"}: ${s(i, "tabla") || "…"}.${s(i, "campoEnlace") || "…"} = ${e.f(i.valorEnlace ?? "#ID")} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) =>
    `${e.v(s(i, "variable"))} = await vf.datos.lista(${e.cadena(s(i, "tabla"))}, { filtros: [[${e.cadena(s(i, "campoEnlace"))}, "eq", ${e.f(i.valorEnlace ?? "#ID")}]] });`,
  completar: (i, c) => {
    const cab = c.esquema?.tablas.find((t) => t.id === c.tabla);
    const l = cab ? lineasPropuestas(cab, c.esquema).find((x) => x.id === s(i, "plural")) : undefined;
    if (!l) return {};
    const cambios: Record<string, unknown> = {};
    if (l.tabla !== s(i, "tabla")) cambios.tabla = l.tabla;
    if (l.campoEnlace !== s(i, "campoEnlace")) cambios.campoEnlace = l.campoEnlace;
    if (l.orden.length && !(Array.isArray(i.orden) && i.orden.length)) cambios.orden = l.orden;
    return cambios;
  },
  ejemplo: "Cargar plurales ( LINEAS ) → LINEAS · Con la lista: Recorrer lista ( LINEAS ) …",
});

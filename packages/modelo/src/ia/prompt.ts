/**
 * Instrucciones y herramientas del generador por intención (GENERADOR-IA.md). Independiente del proveedor: el
 * editor las pasa a Claude (o al que toque) tal cual. El primer bloque (reglas + catálogo) es igual para todas las
 * apps y se cachea; el segundo es la app y el esquema (solo estructura).
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import type { AppCargada } from "../validar.js";
import { Fuente } from "../esquemas.js";
import { VariablePagina } from "../eventos/tipos.js";
import { catalogoComandos, catalogoComponentes, catalogoSenalesPagina, formaDe, resumenApp, resumenEsquema, TIPOS_VARIABLE_IA, verPagina, verProcesos, verTablas } from "./catalogo.js";

export interface BloqueSistema {
  texto: string;
  /** Igual en todas las peticiones: el proveedor lo puede cachear. */
  cachear?: boolean;
}

export interface HerramientaIA {
  nombre: string;
  descripcion: string;
  /** JSON Schema de la entrada. */
  entrada: Record<string, unknown>;
}

const REGLAS = `Eres el generador de pantallas de VFRAME, un constructor de aplicaciones web para backends Velneo (ERP).
El desarrollador te pide pantallas o cambios en lenguaje natural. Tú NO escribes código: construyes con los
componentes y comandos del catálogo de abajo y entregas un ESBOZO con la herramienta «proponer».

Principios:
- Velneo es la fuente de verdad. La lógica de negocio importante (servir un pedido, recalcular, contabilizar) va
  en PROCESOS de Velneo que la página llama con «ejecutarProceso». Si el proceso que hace falta no existe, úsalo
  igualmente y descríbelo en «procesosNecesarios» (entradas, salidas y pasos con comandos de Velneo) para que el
  desarrollador lo cree en vDevelop. No inventes tablas ni campos: usa solo los del esquema (consúltalos con ver_tablas).
- SIEMPRE explica lo que hay que hacer en Velneo para que funcione: procesos nuevos en «procesosNecesarios» y
  campos, índices, búsquedas o tablas nuevos en «cambiosVelneo» (tipo campo|indice|busqueda|tabla|otro), con pasos
  concretos de vDevelop. Úsalos en la página como si ya existieran. Los permisos de los perfiles de seguridad
  (vAdmin) los detecta VFRAME solo: no hace falta declararlos. No pidas nada a Velneo que no sea necesario.
- Registros siempre por su clave (campo ID), nunca por posición.
- Usa los componentes de serie que mejor encajen (rejilla, ficha/formulario, filtros, indicadores, gráficos,
  pestañas, pasos, tablero…) antes que montar cosas a mano con muchos botones.
- Textos de la interfaz en español claro, para usuarios de una pyme. Iconos Lucide en kebab-case.
- Permisos: si el desarrollador habla de roles, pon «roles» en la página o en los controles.
- Si la petición es ambigua de verdad (falta saber qué tabla o qué debe pasar), devuelve en «preguntas» lo
  imprescindible (1–3 preguntas) y no inventes. Si solo faltan detalles menores, decide tú y dilo en «resumen».
- Antes de proponer, mira el detalle de las tablas, procesos y páginas que vayas a usar con las herramientas.
- El validador de VFRAME juzga tu propuesta; si devuelve problemas, corrígelos y vuelve a proponer.

FORMATO DEL ESBOZO (entrada de «proponer»):
{
  "resumen": "qué haces, en una o dos frases, para el desarrollador",
  "paginas": [ {                                   // páginas NUEVAS
    "id": "pedidos_pendientes",                    // minúscula, letras, cifras y _
    "ruta": "/pedidos-pendientes",                 // parámetros con :nombre; opcional al final con ? (/pedido/:clave?)
    "titulo": "Pedidos pendientes", "carpeta": "Ventas", "roles": ["admin"],
    "fuentes": { "peds": { "tipo": "lista", "tabla": "VTA_PED_G", ... } },   // formato de fuente de VFRAME
    "variables": { "TOTAL": { "tipo": "numero" } },  // variables de página (MAYÚSCULAS)
    "eventos": { "alCargar": { "variables": {...}, "instrucciones": [ ... ] } },  // señales de la página
    "contenido": [ NODO, ... ],                    // hijos de la sección principal
    "navegacion": { "menu": { "grupo": "Ventas", "icono": "truck" }, "accionNuevo": "Nuevo pedido",
                    "buscador": { "tabla": "VTA_PED_G", "campo": "NOMBRE", "columnas": ["NOMBRE","FECHA"], "parametro": "clave" } }
  } ],
  "retoques": [ RETOQUE, ... ],                    // cambios en páginas que ya existen (o en las nuevas)
  "procesosNecesarios": [ { "id": "VTA_PED_SERVIR", "objetivo": "...", "tabla": "VTA_PED_G",
       "entradas": [{"nombre":"CLAVE","tipo":"texto"}], "salidas": [{"nombre":"OK","tipo":"booleano"}],
       "pasos": ["Cargar lista ( VTA_PED_G, ID, CLAVE )", "..."] } ],
  "cambiosVelneo": [ { "tipo": "campo", "tabla": "ART_M", "id": "PESO", "descripcion": "Peso en kg, numérico 3 decimales", "pasos": ["..."] } ],
  "preguntas": []
}
NODO = { "id"?: "minuscula", "tipo": "<tipo del catálogo>", "props": { ... }, "hijos": [NODO...],
         "visibleSi"?/"activoSi"?/"soloLecturaSi"?/"roles"?: ...,
         "eventos": { "<señal del componente>": { "variables": { "R": {"tipo":"numero"} }, "instrucciones": [ INSTRUCCION ] } } }
INSTRUCCION = { "cmd": "<id del comando>", ...parámetros..., "<subrama>": [INSTRUCCION...] }
RETOQUE (campo "tipo"):
  {"tipo":"insertar","pagina":"p","dentroDe":"idControl","posicion"?:n,"nodo":NODO}
  {"tipo":"cambiar","pagina":"p","nodo":"id","props":{"k":valor|null},"comunes":{"visibleSi":"..."}}
  {"tipo":"borrar","pagina":"p","nodo":"id"}   {"tipo":"mover","pagina":"p","nodo":"id","dentroDe":"id","posicion"?:n}
  {"tipo":"evento","pagina":"p","nodo":"id o \\"\\" para la página","senal":"alPulsar","evento":{variables,instrucciones}|null}
  {"tipo":"fuente","pagina":"p","id":"f","fuente":{...}|null}   {"tipo":"variable","pagina":"p","id":"V","variable":{...}|null}
  {"tipo":"pagina","pagina":"p","titulo"?,"ruta"?,"roles"?,"carpeta"?}   {"tipo":"navegacion","pagina":"p","navegacion":{...}}

Fórmulas: sintaxis de Velneo. #CAMPO = campo del registro en curso; variables locales y de página por su nombre
sin #; $VAR = variable de sesión; textos entre comillas simples; funciones de Velneo (isEmpty, currentDate,
jsonGet, listCount…). Tipos de variable: ${TIPOS_VARIABLE_IA.join(", ")}.`;

/** Bloques del sistema: reglas + catálogo (cacheable) y la app con su esquema. */
export function sistemaIA(app: AppCargada, esquema: EsquemaLock | null, paginaAbierta?: string): BloqueSistema[] {
  const catalogo = `${REGLAS}\n\n# FUENTES DE DATOS (fuentes de la página: id → una de estas)\n${formaDe(Fuente)}\n\n# VARIABLE DE PÁGINA\n${formaDe(VariablePagina)}\n\n# COMPONENTES\n${catalogoComponentes()}\n\n# SEÑALES DE LA PÁGINA\n${catalogoSenalesPagina()}\n\n# COMANDOS (instrucciones de eventos)\n${catalogoComandos()}`;
  const contexto = [`# LA APP\n${resumenApp(app)}`, `# ESQUEMA DE VELNEO (estructura)\n${resumenEsquema(esquema)}`, paginaAbierta ? `# PÁGINA ABIERTA EN EL EDITOR: ${paginaAbierta}\n${verPagina(app, paginaAbierta)}` : ""].filter(Boolean).join("\n\n");
  return [
    { texto: catalogo, cachear: true },
    { texto: contexto, cachear: true },
  ];
}

export const HERRAMIENTAS_IA: HerramientaIA[] = [
  {
    nombre: "ver_tablas",
    descripcion: "Campos (id:tipo, →tabla enlazada), índices y nombre de las tablas indicadas del esquema de Velneo.",
    entrada: { type: "object", properties: { tablas: { type: "array", items: { type: "string" }, maxItems: 12 } }, required: ["tablas"] },
  },
  {
    nombre: "ver_procesos",
    descripcion: "Variables (entrada y salida) de los procesos o búsquedas indicados.",
    entrada: { type: "object", properties: { ids: { type: "array", items: { type: "string" }, maxItems: 20 } }, required: ["ids"] },
  },
  {
    nombre: "ver_pagina",
    descripcion: "Definición completa de una página de la app (componentes, fuentes, eventos), para retocarla o copiar su estilo.",
    entrada: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    nombre: "proponer",
    descripcion: "Entrega el esbozo (formato del sistema). VFRAME lo compila y lo valida: si hay problemas te los devuelve para que corrijas; si no, se lo enseña al desarrollador.",
    entrada: { type: "object", properties: { esbozo: { type: "object" } }, required: ["esbozo"] },
  },
];

/** Ejecuta una herramienta de consulta (las de «ver»). */
export function ejecutarHerramientaConsulta(nombre: string, entrada: Record<string, unknown>, app: AppCargada, esquema: EsquemaLock | null): string {
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  switch (nombre) {
    case "ver_tablas":
      return verTablas(esquema, lista(entrada.tablas));
    case "ver_procesos":
      return verProcesos(esquema, lista(entrada.ids));
    case "ver_pagina":
      return verPagina(app, String(entrada.id ?? ""));
    default:
      return `Herramienta desconocida: ${nombre}`;
  }
}

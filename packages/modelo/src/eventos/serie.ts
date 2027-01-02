/**
 * Comandos de serie, tanda 1 (CATALOGO-COMANDOS.md §6). Orden y carpetas como el selector de vDevelop.
 * Cada uno: parámetros (prop.*), subramas, dónde corre, texto Velneo y TypeScript.
 */
import { z } from "zod";
import { prop } from "../props.js";
import { definirComando } from "./catalogo.js";
import type { Instruccion } from "./tipos.js";

const sinParametros = z.object({});
const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
const FLUJO = ["Básicos", "Controles de flujo"] as const;
const VARIABLES = ["Básicos", "Variables"] as const;
const EJECUCION = ["Básicos", "Ejecución"] as const;
const DEPURACION = ["Básicos", "Depuración"] as const;
const CONTROL = ["Interfaz", "Controles"] as const;
const DIALOGOS = ["Interfaz", "Diálogos"] as const;
const NAVEGACION = ["Interfaz", "Navegación"] as const;
const VELNEO = ["Velneo", "Procesos"] as const;
const SISTEMA = ["Sistema"] as const;

const cuerpo = [{ clave: "cuerpo" }] as const;
const TIPOS_MENSAJE = ["info", "exito", "aviso", "error"] as const;
const ETIQ_MENSAJE = { info: "Información", exito: "Correcto", aviso: "Aviso", error: "Error" };

// ---------------------------------------------------------------- flujo

definirComando({
  id: "si",
  nombre: "If",
  alias: ["Si"],
  velneo: "If",
  carpeta: FLUJO,
  descripcion: "Ejecuta su subrama si la condición se cumple. Puede seguirle «Else if» y «Else».",
  parametros: z.object({ condicion: prop.formula({ etiqueta: "Condición", contexto: "evento", requerida: true }) }),
  subramas: cuerpo,
  corre: "navegador",
  implementacion: "if",
  texto: (i, e) => `If ( ${e.f(i.condicion)} )`,
  ts: (i, e) => `if (${e.f(i.condicion)}) {{cuerpo}}`,
  ejemplo: "Si ( #STOCK < 1 )",
});

definirComando({
  id: "sinoSi",
  nombre: "Else if",
  alias: ["Si no si"],
  velneo: "Else if",
  carpeta: FLUJO,
  descripcion: "Si no se cumplió el «If» (ni los «Else if») anterior y se cumple esta condición, ejecuta su subrama.",
  parametros: z.object({ condicion: prop.formula({ etiqueta: "Condición", contexto: "evento", requerida: true }) }),
  subramas: cuerpo,
  sigueA: ["si", "sinoSi"],
  corre: "navegador",
  implementacion: "else if",
  texto: (i, e) => `Else if ( ${e.f(i.condicion)} )`,
  ts: (i, e) => `else if (${e.f(i.condicion)}) {{cuerpo}}`,
});

definirComando({
  id: "sino",
  nombre: "Else",
  alias: ["Si no"],
  velneo: "Else",
  carpeta: FLUJO,
  descripcion: "Si no se cumplió el «If» (ni los «Else if») anterior, ejecuta su subrama.",
  parametros: sinParametros,
  subramas: cuerpo,
  sigueA: ["si", "sinoSi"],
  corre: "navegador",
  implementacion: "else",
  texto: () => "Else",
  ts: () => "else {{cuerpo}}",
});

definirComando({
  id: "para",
  nombre: "For",
  alias: ["Para"],
  velneo: "For",
  carpeta: FLUJO,
  descripcion:
    "Como en Velneo: pone la variable (Número, declarada) al valor inicial y repite su subrama mientras se cumpla la condición, sumándole el incremento en cada vuelta (1 si se deja vacío). Una condición mal puesta puede no acabar nunca: se corta al llegar al límite de pasos.",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Variable numérica", ambito: "local", requerida: true }),
    desde: prop.formula({ etiqueta: "Valor inicial", contexto: "evento", requerida: true }),
    condicion: prop.formula({ etiqueta: "Condición", contexto: "evento", requerida: true, ayuda: "Se repite mientras se cumpla. P. ej. I <= 10" }),
    paso: prop.formula({ etiqueta: "Incremento", contexto: "evento", ayuda: "Lo que se suma a la variable en cada vuelta. Vacío = 1" }),
  }),
  subramas: cuerpo,
  bucle: true,
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "for",
  // Como lo escribe vDevelop: For ( VARIABLE, valor inicial, condición, incremento ).
  texto: (i, e) => `For ( ${s(i, "variable")}, ${e.f(i.desde)}, ${e.f(i.condicion)}, ${i.paso === undefined || i.paso === "" ? "1" : e.f(i.paso)} )`,
  ts: (i, e) => {
    const v = e.v(s(i, "variable"));
    const paso = i.paso === undefined || i.paso === "" ? null : e.f(i.paso);
    return `for (${v} = ${e.f(i.desde)}; ${e.f(i.condicion)}; ${paso === null ? `${v}++` : `${v} += ${paso}`}) {{cuerpo}}`;
  },
});

definirComando({
  id: "paraCada",
  nombre: "For each",
  alias: ["For each"],
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Repite su subrama una vez por cada elemento de una lista, que queda en la variable (declarada del tipo de los elementos).",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Variable", ambito: "local", requerida: true }),
    lista: prop.formula({ etiqueta: "Lista", contexto: "evento", requerida: true }),
  }),
  subramas: cuerpo,
  bucle: true,
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "for…of",
  texto: (i, e) => `For each ${s(i, "variable")} in ( ${e.f(i.lista)} )`,
  ts: (i, e) => `for (${e.v(s(i, "variable"))} of vf.lista(${e.f(i.lista)})) {{cuerpo}}`,
});

definirComando({
  id: "mientras",
  nombre: "While",
  alias: ["While"],
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Repite su subrama mientras se cumpla la condición. Se corta tras 10.000 vueltas para no colgar la página.",
  parametros: z.object({ condicion: prop.formula({ etiqueta: "Condición", contexto: "evento", requerida: true }) }),
  subramas: cuerpo,
  bucle: true,
  corre: "navegador",
  implementacion: "while",
  texto: (i, e) => `While ( ${e.f(i.condicion)} )`,
  ts: (i, e) => `while (${e.f(i.condicion)}) {{cuerpo}}`,
});

definirComando({
  id: "salirBucle",
  nombre: "Finalizar bucle",
  alias: ["Romper bucle", "Salir del bucle"],
  velneo: "Finalizar bucle",
  carpeta: FLUJO,
  descripcion: "Termina el bucle (For, For each, While) en el que está: solo el más interior.",
  parametros: sinParametros,
  enBucle: true,
  corre: "navegador",
  implementacion: "break",
  texto: () => "Romper bucle",
  ts: () => "break;",
});

definirComando({
  id: "siguienteVuelta",
  nombre: "Continue",
  alias: ["Continue"],
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Salta al principio de la siguiente vuelta del bucle.",
  parametros: sinParametros,
  enBucle: true,
  corre: "navegador",
  implementacion: "continue",
  texto: () => "Continue",
  ts: () => "continue;",
});

definirComando({
  id: "intentar",
  nombre: "Try",
  alias: ["Try"],
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Ejecuta su subrama; si algo falla (un proceso, «Throw»…), en vez de parar salta al «Si falla» que le sigue.",
  parametros: sinParametros,
  subramas: cuerpo,
  corre: "navegador",
  implementacion: "try",
  texto: () => "Try",
  ts: () => "try {{cuerpo}}",
});

definirComando({
  id: "siFalla",
  nombre: "Catch",
  alias: ["Catch"],
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Se ejecuta si falló el «Try» anterior. error.mensaje y error.codigo dicen qué pasó.",
  parametros: sinParametros,
  subramas: cuerpo,
  sigueA: ["intentar"],
  corre: "navegador",
  implementacion: "catch",
  texto: () => "Catch",
  ts: () => "catch (error) {{cuerpo}}",
});

definirComando({
  id: "alFinal",
  nombre: "Finally",
  alias: ["Finally"],
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Se ejecuta siempre al terminar el «Try» (haya fallado o no).",
  parametros: sinParametros,
  subramas: cuerpo,
  sigueA: ["intentar", "siFalla"],
  corre: "navegador",
  implementacion: "finally",
  texto: () => "Finally",
  ts: () => "finally {{cuerpo}}",
});

definirComando({
  id: "lanzarError",
  nombre: "Throw",
  alias: ["Throw"],
  velneo: null,
  carpeta: FLUJO,
  descripcion: "Provoca un error con ese mensaje: lo recoge el «Si falla» más cercano o, si no hay, se muestra al usuario.",
  parametros: z.object({ mensaje: prop.formula({ etiqueta: "Mensaje", contexto: "evento", requerida: true }) }),
  corre: "navegador",
  implementacion: "vf.error",
  texto: (i, e) => `Throw ( ${e.f(i.mensaje)} )`,
  ts: (i, e) => `throw vf.error(${e.f(i.mensaje)});`,
});

definirComando({
  id: "finalizar",
  nombre: "Finalizar proceso",
  alias: ["Finalizar manejador"],
  velneo: "Finalizar proceso",
  carpeta: FLUJO,
  descripcion: "Termina el manejador aquí.",
  parametros: sinParametros,
  corre: "navegador",
  implementacion: "return",
  texto: () => "Finalizar proceso",
  ts: () => "return;",
});

definirComando({
  id: "cancelar",
  nombre: "Set retorno proceso = NO",
  alias: ["Cancelar (Set retorno = NO)"],
  velneo: "Set retorno proceso = NO",
  carpeta: FLUJO,
  descripcion: "En una señal «antes de…» (p. ej. antes de guardar), cancela lo que iba a pasar y termina el manejador.",
  parametros: sinParametros,
  soloCancelable: true,
  corre: "navegador",
  implementacion: "vf.cancelar",
  texto: () => "Set retorno proceso = NO",
  ts: () => "return vf.cancelar();",
});

definirComando({
  id: "esperar",
  nombre: "Esperar",
  velneo: "Esperar",
  carpeta: FLUJO,
  descripcion: "Espera los milisegundos indicados antes de seguir.",
  parametros: z.object({ milisegundos: prop.formula({ etiqueta: "Milisegundos", contexto: "evento", requerida: true }) }),
  corre: "navegador",
  espera: true,
  implementacion: "vf.esperar",
  texto: (i, e) => `Esperar ( ${e.f(i.milisegundos)} ms )`,
  ts: (i, e) => `await vf.esperar(${e.f(i.milisegundos)});`,
});

definirComando({
  id: "rem",
  nombre: "Rem",
  velneo: "Rem",
  carpeta: FLUJO,
  descripcion: "Comentario: no se ejecuta.",
  parametros: z.object({ texto: prop.texto({ etiqueta: "Comentario", multilinea: true }) }),
  corre: "navegador",
  implementacion: "//",
  texto: (i) => `// ${s(i, "texto")}`,
  ts: (i) => `// ${s(i, "texto").replace(/\n/g, "\n// ")}`,
});

// ---------------------------------------------------------------- ejecución y variables

definirComando({
  id: "ejecutarManejador",
  nombre: "Interfaz: ejecutar manejador de evento",
  alias: ["Ejecutar manejador"],
  velneo: "Interfaz: ejecutar manejador de evento",
  carpeta: EJECUCION,
  descripcion: "Ejecuta otro manejador de la página (con el mismo registro y las mismas variables de página) y sigue después.",
  parametros: z.object({ manejador: prop.manejador({ etiqueta: "Manejador", requerida: true }) }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  espera: true,
  implementacion: "vf.ejecutarManejador",
  texto: (i) => `Interfaz: ejecutar manejador de evento ( ${s(i, "manejador")} )`,
  ts: (i, e) => `await vf.ejecutarManejador(${e.cadena(s(i, "manejador"))});`,
});

definirComando({
  id: "set",
  nombre: "Set",
  velneo: "Set",
  carpeta: VARIABLES,
  descripcion: "Da valor a una variable declarada (local del manejador o de la página). El valor se convierte al tipo de la variable, como en Velneo.",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Variable", ambito: "local", requerida: true }),
    valor: prop.formula({ etiqueta: "Valor", contexto: "evento", requerida: true }),
  }),
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "=",
  texto: (i, e) => `Set ( ${s(i, "variable")}, ${e.f(i.valor)} )`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = ${e.f(i.valor)};`,
});

definirComando({
  id: "setSesion",
  nombre: "Modificar variable global",
  alias: ["Modificar variable de sesión"],
  velneo: "Modificar variable global",
  carpeta: VARIABLES,
  descripcion: "Cambia una variable de sesión ($EMPRESA…) para el resto de la sesión. Tiene que estar declarada en la app.",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Variable de sesión", ambito: "sesion", requerida: true }),
    valor: prop.formula({ etiqueta: "Valor", contexto: "evento", requerida: true }),
  }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "servidor",
  espera: true,
  implementacion: "vf.sesion.set",
  texto: (i, e) => `Modificar variable global ( $${s(i, "variable")}, ${e.f(i.valor)} )`,
  ts: (i, e) => `await vf.sesion.set(${e.cadena(s(i, "variable"))}, ${e.f(i.valor)});`,
});

// ---------------------------------------------------------------- Velneo

definirComando({
  id: "ejecutarProceso",
  nombre: "Ejecutar proceso",
  velneo: "Ejecutar proceso",
  carpeta: VELNEO,
  descripcion:
    "Lanza un proceso de Velneo (con acceso web) con sus variables. Con «Guardar resultado como X», después se lee resultado.X.variables.VAR. Si falla y no hay «Si falla», el manejador termina.",
  parametros: z.object({
    proceso: prop.proceso({ etiqueta: "Proceso", requerida: true }),
    argumentos: prop.argumentos({ etiqueta: "Variables del proceso", propProceso: "proceso" }),
    resultado: prop.texto({ etiqueta: "Guardar resultado como", ayuda: "Nombre (minúsculas) para leerlo después: resultado.<nombre>.variables.VAR" }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "velneo",
  espera: true,
  implementacion: "vf.velneo.ejecutarProceso",
  texto: (i, e) => {
    const args = Object.entries((i.argumentos as Record<string, unknown>) ?? {}).map(([k, v]) => `${k} = ${e.f(v)}`);
    return `Ejecutar proceso ( ${s(i, "proceso") || "…"}${args.length ? `, ${args.join(", ")}` : ""} )${i.resultado ? ` → ${s(i, "resultado")}` : ""}`;
  },
  ts: (i, e) => {
    const args = Object.entries((i.argumentos as Record<string, unknown>) ?? {}).map(([k, v]) => `${k}: ${e.f(v)}`);
    const llamada = `await vf.velneo.ejecutarProceso(${e.cadena(s(i, "proceso"))}, { ${args.join(", ")} })`;
    return `${i.resultado ? `resultado.${s(i, "resultado")} = ` : ""}${llamada};`;
  },
});

// ---------------------------------------------------------------- interfaz: controles

const comandoControl = (id: string, nombre: string, velneo: string, descripcion: string, metodo: string) =>
  definirComando({
    id,
    nombre: velneo,
    alias: [nombre],
    velneo,
    carpeta: CONTROL,
    descripcion,
    parametros: z.object({ control: prop.control({ etiqueta: "Control", requerida: true }) }),
    corre: "navegador",
    implementacion: `vf.ui.${metodo}`,
    texto: (i) => `${velneo} ( ${s(i, "control")} )`,
    ts: (i, e) => `vf.ui.${metodo}(${e.cadena(s(i, "control"))});`,
  });

comandoControl("mostrar", "Mostrar", "Interfaz: mostrar", "Muestra un control que se había ocultado con «Interfaz: ocultar». No salta su «Visible si».", "mostrar");
comandoControl("ocultar", "Ocultar", "Interfaz: ocultar", "Oculta un control hasta que se muestre otra vez o se cambie de página.", "ocultar");
comandoControl("habilitar", "Habilitar", "Interfaz: habilitar", "Vuelve a activar un control deshabilitado con «Interfaz: deshabilitar».", "habilitar");
comandoControl("deshabilitar", "Deshabilitar", "Interfaz: deshabilitar", "Deja un control en gris: se ve pero no responde.", "deshabilitar");
comandoControl("foco", "Establecer foco", "Interfaz: establecer foco", "Pone el cursor en el control.", "foco");

definirComando({
  id: "soloLectura",
  nombre: "Solo lectura",
  velneo: null,
  carpeta: CONTROL,
  descripcion: "Pone un control en solo lectura (o lo quita, si la condición es falsa).",
  parametros: z.object({
    control: prop.control({ etiqueta: "Control", requerida: true }),
    valor: prop.formula({ etiqueta: "Solo lectura", contexto: "evento", defecto: "true" }),
  }),
  corre: "navegador",
  implementacion: "vf.ui.soloLectura",
  texto: (i, e) => `Solo lectura ( ${s(i, "control")}, ${e.f(i.valor ?? "true")} )`,
  ts: (i, e) => `vf.ui.soloLectura(${e.cadena(s(i, "control"))}, ${e.f(i.valor ?? "true")});`,
});

definirComando({
  id: "abrirPestana",
  nombre: "Interfaz: activar subcontrol",
  alias: ["Activar subcontrol"],
  velneo: "Interfaz: activar subcontrol",
  carpeta: CONTROL,
  descripcion: "Abre una pestaña, enseña un elemento de una pila, abre una sección de un acordeón o va a un paso (como si el usuario lo eligiera). Queda en la dirección.",
  parametros: z.object({
    control: prop.control({ etiqueta: "Pestañas, pila, acordeón o pasos", requerida: true, tipos: ["pestanas", "pila", "acordeon", "pasos"] }),
    pestana: prop.control({ etiqueta: "Pestaña, elemento, sección o paso", requerida: true, tipos: ["pestana", "elementoPila", "seccionAcordeon", "paso"], propPadre: "control" }),
  }),
  corre: "navegador",
  implementacion: "vf.ui.abrirPestana",
  texto: (i) => `Interfaz: activar subcontrol ( ${s(i, "control")}, ${s(i, "pestana")} )`,
  ts: (i, e) => `vf.ui.abrirPestana(${e.cadena(s(i, "control"))}, ${e.cadena(s(i, "pestana"))});`,
});

definirComando({
  id: "refrescar",
  nombre: "Interfaz: refrescar",
  alias: ["Refrescar"],
  velneo: "Interfaz: refrescar",
  carpeta: CONTROL,
  descripcion: "Vuelve a pedir a Velneo los datos de la página (todas las fuentes, o las indicadas).",
  parametros: z.object({ fuentes: prop.fuentesPagina({ etiqueta: "Fuentes", ayuda: "Vacío = todas" }) }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "servidor",
  espera: true,
  implementacion: "vf.ui.refrescar",
  texto: (i) => `Interfaz: refrescar${Array.isArray(i.fuentes) && i.fuentes.length ? ` ( ${(i.fuentes as string[]).join(", ")} )` : ""}`,
  ts: (i, e) => `await vf.ui.refrescar(${Array.isArray(i.fuentes) && i.fuentes.length ? `[${(i.fuentes as string[]).map(e.cadena).join(", ")}]` : ""});`,
});

// ---------------------------------------------------------------- interfaz: diálogos

definirComando({
  id: "mensaje",
  nombre: "Mensaje",
  velneo: "Mensaje",
  carpeta: DIALOGOS,
  descripcion: "Ventana con un mensaje; espera a que el usuario pulse Aceptar.",
  parametros: z.object({
    texto: prop.formula({ etiqueta: "Texto", contexto: "evento", requerida: true }),
    tipo: prop.opciones({ etiqueta: "Tipo", opciones: TIPOS_MENSAJE, etiquetas: ETIQ_MENSAJE, defecto: "info" }),
    titulo: prop.formula({ etiqueta: "Título", contexto: "evento" }),
  }),
  corre: "navegador",
  espera: true,
  implementacion: "vf.ui.mensaje",
  texto: (i, e) => `Mensaje ( ${e.f(i.texto)}, ${ETIQ_MENSAJE[(i.tipo as keyof typeof ETIQ_MENSAJE) ?? "info"] ?? "Información"} )`,
  ts: (i, e) => `await vf.ui.mensaje(${e.f(i.texto)}, ${e.cadena(s(i, "tipo") || "info")}${i.titulo ? `, ${e.f(i.titulo)}` : ""});`,
});

definirComando({
  id: "notificar",
  nombre: "Notificación",
  velneo: null,
  carpeta: DIALOGOS,
  descripcion: "Aviso breve en una esquina que desaparece solo; no detiene el manejador. Sigue visible aunque se cambie de página.",
  parametros: z.object({
    texto: prop.formula({ etiqueta: "Texto", contexto: "evento", requerida: true }),
    tipo: prop.opciones({ etiqueta: "Tipo", opciones: TIPOS_MENSAJE, etiquetas: ETIQ_MENSAJE, defecto: "exito" }),
  }),
  corre: "navegador",
  implementacion: "vf.ui.notificar",
  texto: (i, e) => `Notificación ( ${e.f(i.texto)}, ${ETIQ_MENSAJE[(i.tipo as keyof typeof ETIQ_MENSAJE) ?? "exito"] ?? "Correcto"} )`,
  ts: (i, e) => `vf.ui.notificar(${e.f(i.texto)}, ${e.cadena(s(i, "tipo") || "exito")});`,
});

definirComando({
  id: "pregunta",
  nombre: "Pregunta",
  velneo: "Pregunta",
  carpeta: DIALOGOS,
  descripcion: "Pregunta con dos botones y espera la respuesta: sigue por la subrama «Si responde sí» o «Si responde no».",
  parametros: z.object({
    texto: prop.formula({ etiqueta: "Pregunta", contexto: "evento", requerida: true }),
    textoSi: prop.texto({ etiqueta: "Botón sí", defecto: "Sí" }),
    textoNo: prop.texto({ etiqueta: "Botón no", defecto: "No" }),
  }),
  subramas: [
    { clave: "si", etiqueta: "Si responde sí" },
    { clave: "no", etiqueta: "Si responde no" },
  ],
  corre: "navegador",
  espera: true,
  implementacion: "vf.ui.preguntar",
  texto: (i, e) => `Pregunta ( ${e.f(i.texto)} )`,
  ts: (i, e) => `if (await vf.ui.preguntar(${e.f(i.texto)}, ${e.cadena(s(i, "textoSi") || "Sí")}, ${e.cadena(s(i, "textoNo") || "No")})) {{si}} else {{no}}`,
});

definirComando({
  id: "cargando",
  nombre: "Interfaz: configurar overlay",
  alias: ["Indicador de carga"],
  velneo: "Interfaz: configurar overlay",
  carpeta: DIALOGOS,
  descripcion: "Muestra «Procesando…» bloqueando la pantalla mientras se ejecuta su subrama.",
  parametros: z.object({ texto: prop.formula({ etiqueta: "Texto", contexto: "evento", defecto: "'Procesando…'" }) }),
  subramas: cuerpo,
  corre: "navegador",
  espera: true,
  implementacion: "vf.ui.cargando",
  texto: (i, e) => `Interfaz: configurar overlay ( ${e.f(i.texto ?? "'Procesando…'")} )`,
  ts: (i, e) => `await vf.ui.cargando(${e.f(i.texto ?? "'Procesando…'")}, async () => {{cuerpo}});`,
});

// ---------------------------------------------------------------- navegación

definirComando({
  id: "navegar",
  nombre: "Navegar",
  velneo: "Disparar objeto",
  carpeta: NAVEGACION,
  descripcion: "Va a otra página de la app, con los parámetros de su ruta.",
  parametros: z.object({
    pagina: prop.pagina({ etiqueta: "Página", requerida: true }),
    parametros: prop.parametrosRuta({ etiqueta: "Parámetros", propPagina: "pagina" }),
    reemplazar: prop.booleano({ etiqueta: "Sin dejar rastro en «atrás»", defecto: false, avanzada: true }),
  }),
  corre: "navegador",
  implementacion: "vf.nav.ir",
  texto: (i, e) => {
    const ps = Object.entries((i.parametros as Record<string, unknown>) ?? {}).map(([k, v]) => `${k} = ${e.f(v)}`);
    return `Navegar ( ${s(i, "pagina") || "…"}${ps.length ? `, ${ps.join(", ")}` : ""} )`;
  },
  ts: (i, e) => {
    const ps = Object.entries((i.parametros as Record<string, unknown>) ?? {}).map(([k, v]) => `${k}: ${e.f(v)}`);
    return `vf.nav.ir(${e.cadena(s(i, "pagina"))}${ps.length ? `, { ${ps.join(", ")} }` : ""}${i.reemplazar ? ", { reemplazar: true }" : ""});`;
  },
});

definirComando({
  id: "volver",
  nombre: "Volver",
  velneo: null,
  carpeta: NAVEGACION,
  descripcion: "Vuelve a la página anterior (como el botón «atrás» del navegador).",
  parametros: sinParametros,
  corre: "navegador",
  implementacion: "vf.nav.volver",
  texto: () => "Volver",
  ts: () => "vf.nav.volver();",
});

definirComando({
  id: "abrirUrl",
  nombre: "Ejecutar documento",
  alias: ["Abrir dirección"],
  velneo: "Ejecutar documento",
  carpeta: NAVEGACION,
  descripcion: "Abre una dirección web (en esta pestaña o en otra).",
  parametros: z.object({
    url: prop.formula({ etiqueta: "Dirección", contexto: "evento", requerida: true }),
    nuevaPestana: prop.booleano({ etiqueta: "En otra pestaña", defecto: true }),
  }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  implementacion: "vf.nav.abrirUrl",
  texto: (i, e) => `Ejecutar documento ( ${e.f(i.url)} )`,
  ts: (i, e) => `vf.nav.abrirUrl(${e.f(i.url)}, ${i.nuevaPestana === false ? "false" : "true"});`,
});

definirComando({
  id: "informeApp",
  nombre: "Informe de la app",
  alias: ["Ver informe", "Informe de Velella"],
  velneo: null,
  carpeta: NAVEGACION,
  descripcion: "Abre un informe de la app (pestaña «Informes») con sus parámetros: para verlo, con el diálogo de imprimir ya abierto, o lo descarga en PDF, Excel o CSV. Un parámetro que da una lista (la selección de una rejilla) saca un documento por valor: un lote en un solo PDF. Para un informe de vReport hecho en Velneo, «Imprimir informe».",
  parametros: z.object({
    informe: prop.informe({ etiqueta: "Informe", requerida: true }),
    parametros: prop.parametrosInforme({ etiqueta: "Parámetros", propInforme: "informe" }),
    destino: prop.opciones({ etiqueta: "Destino", opciones: ["ver", "imprimir", "pdf", "excel", "csv"] as const, etiquetas: { ver: "Verlo", imprimir: "Imprimir (diálogo del navegador)", pdf: "Descargar PDF (necesita el impresor)", excel: "Descargar Excel", csv: "Descargar CSV" }, defecto: "ver" }),
  }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  implementacion: "vf.nav.abrirUrl",
  texto: (i, e) => {
    const ps = Object.entries((i.parametros as Record<string, unknown>) ?? {}).map(([k, v]) => `${k} = ${e.f(v)}`);
    return `Informe de la app ( ${s(i, "informe") || "…"}${ps.length ? `, ${ps.join(", ")}` : ""}${i.destino && i.destino !== "ver" ? `, ${String(i.destino)}` : ""} )`;
  },
  ts: (i, e) => {
    const ps = Object.entries((i.parametros as Record<string, unknown>) ?? {}).map(([k, v]) => `${JSON.stringify(k)}: String(${e.f(v)})`);
    const formato = { pdf: "pdf", excel: "xlsx", csv: "csv" }[String(i.destino) as "pdf"];
    const extra = i.destino === "imprimir" ? ['"_imprimir": "1"'] : formato ? [`"formato": "${formato}"`, '"descargar": "1"'] : [];
    return `vf.nav.abrirUrl("${formato ? "/api/vf-informe/" : "/vf-informe/"}${s(i, "informe")}?" + new URLSearchParams({ ${[...ps, ...extra].join(", ")} }), true);`;
  },
});

// ---------------------------------------------------------------- sistema

definirComando({
  id: "copiar",
  nombre: "Portapapeles: set texto",
  alias: ["Copiar al portapapeles"],
  velneo: "Portapapeles: set texto",
  carpeta: SISTEMA,
  descripcion: "Copia un texto al portapapeles del usuario.",
  parametros: z.object({ texto: prop.formula({ etiqueta: "Texto", contexto: "evento", requerida: true }) }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  espera: true,
  implementacion: "vf.disp.copiar",
  texto: (i, e) => `Portapapeles: set texto ( ${e.f(i.texto)} )`,
  ts: (i, e) => `await vf.disp.copiar(${e.f(i.texto)});`,
});

definirComando({
  id: "cerrarSesion",
  nombre: "Salir de la aplicación",
  alias: ["Cerrar sesión"],
  velneo: "Salir de la aplicación",
  carpeta: SISTEMA,
  descripcion: "Cierra la sesión del usuario y vuelve a la pantalla de entrada.",
  parametros: sinParametros,
  corre: "servidor",
  implementacion: "vf.sesion.cerrar",
  texto: () => "Salir de la aplicación",
  ts: () => "await vf.sesion.cerrar();",
});

// ---------------------------------------------------------------- depuración

definirComando({
  id: "debugMensaje",
  nombre: "Debug Mensaje",
  alias: ["Debug mensaje"],
  velneo: "Debug Mensaje",
  carpeta: DEPURACION,
  descripcion: "Escribe en la consola de la vista previa del editor. En producción no hace nada.",
  parametros: z.object({ texto: prop.formula({ etiqueta: "Texto", contexto: "evento", requerida: true }) }),
  corre: "navegador",
  implementacion: "vf.debug.mensaje",
  texto: (i, e) => `Debug Mensaje ( ${e.f(i.texto)} )`,
  ts: (i, e) => `vf.debug.mensaje(${e.f(i.texto)});`,
});

definirComando({
  id: "debugComprobar",
  nombre: "Debug Assert",
  alias: ["Debug comprobar"],
  velneo: "Debug Assert",
  carpeta: DEPURACION,
  descripcion: "Si la condición no se cumple, lo apunta en la consola de la vista previa con el mensaje.",
  parametros: z.object({
    condicion: prop.formula({ etiqueta: "Condición", contexto: "evento", requerida: true }),
    mensaje: prop.formula({ etiqueta: "Mensaje", contexto: "evento" }),
  }),
  corre: "navegador",
  implementacion: "vf.debug.comprobar",
  texto: (i, e) => `Debug Assert ( ${e.f(i.condicion)} )`,
  ts: (i, e) => `vf.debug.comprobar(${e.f(i.condicion)}${i.mensaje ? `, ${e.f(i.mensaje)}` : ""});`,
});

// ---------------------------------------------------------------- listas y JSON (tanda 1, ampliación 2026-12-09)

const LISTAS = ["Básicos", "Listas y JSON"] as const;

definirComando({
  id: "anadirALista",
  nombre: "Añadir a lista",
  velneo: null,
  carpeta: LISTAS,
  descripcion: "Añade un elemento al final de una variable de tipo lista (o en la posición indicada).",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Lista", ambito: "local", requerida: true }),
    valor: prop.formula({ etiqueta: "Elemento", contexto: "evento", requerida: true }),
    posicion: prop.formula({ etiqueta: "Posición", contexto: "evento", ayuda: "Vacío = al final. La primera es 0." }),
  }),
  corre: "navegador",
  implementacion: "push / splice",
  texto: (i, e) => `Añadir a lista ( ${s(i, "variable")}, ${e.f(i.valor)}${i.posicion ? `, posición ${e.f(i.posicion)}` : ""} )`,
  ts: (i, e) =>
    i.posicion
      ? `${e.v(s(i, "variable"))}.splice(${e.f(i.posicion)}, 0, ${e.f(i.valor)});`
      : `${e.v(s(i, "variable"))}.push(${e.f(i.valor)});`,
  ejemplo: "Añadir a lista ( CODIGOS, #ID )",
});

definirComando({
  id: "quitarDeLista",
  nombre: "Quitar de lista",
  velneo: null,
  carpeta: LISTAS,
  descripcion: "Quita de una variable lista el elemento de esa posición (la primera es 0; -1 = el último).",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Lista", ambito: "local", requerida: true }),
    posicion: prop.formula({ etiqueta: "Posición", contexto: "evento", requerida: true }),
  }),
  corre: "navegador",
  implementacion: "splice",
  texto: (i, e) => `Quitar de lista ( ${s(i, "variable")}, posición ${e.f(i.posicion)} )`,
  ts: (i, e) => `${e.v(s(i, "variable"))}.splice(${e.f(i.posicion)}, 1);`,
});

definirComando({
  id: "ponerPropiedad",
  nombre: "Poner propiedad",
  velneo: null,
  carpeta: LISTAS,
  descripcion: "Pone un valor dentro de una variable objeto (JSON), en la ruta indicada: 'cliente.nombre', 'lineas[0].cantidad'. Crea lo que falte.",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Objeto", ambito: "local", requerida: true }),
    ruta: prop.formula({ etiqueta: "Ruta", contexto: "evento", requerida: true, ayuda: "Texto: 'cliente.nombre'" }),
    valor: prop.formula({ etiqueta: "Valor", contexto: "evento", requerida: true }),
  }),
  corre: "navegador",
  implementacion: "fn.jsonSet",
  texto: (i, e) => `Poner propiedad ( ${s(i, "variable")}, ${e.f(i.ruta)}, ${e.f(i.valor)} )`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = fn.jsonSet(${e.v(s(i, "variable"))}, ${e.f(i.ruta)}, ${e.f(i.valor)});`,
  ejemplo: "Poner propiedad ( PEDIDO, 'cliente.nombre', #NAME )",
});

definirComando({
  id: "ordenarLista",
  nombre: "Ordenar lista",
  velneo: "Ordenar lista",
  carpeta: LISTAS,
  descripcion: "Ordena una variable lista por su valor o por una propiedad de cada objeto.",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Lista", ambito: "local", requerida: true }),
    ruta: prop.formula({ etiqueta: "Por la propiedad", contexto: "evento", ayuda: "Vacío = por el propio valor" }),
    descendente: prop.booleano({ etiqueta: "De mayor a menor", defecto: false }),
  }),
  corre: "navegador",
  implementacion: "fn.listSort",
  texto: (i, e) => `Ordenar lista ( ${s(i, "variable")}${i.ruta ? `, por ${e.f(i.ruta)}` : ""}${i.descendente ? ", descendente" : ""} )`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = fn.listSort(${e.v(s(i, "variable"))}${i.ruta || i.descendente ? `, ${i.ruta ? e.f(i.ruta) : "null"}` : ""}${i.descendente ? ", true" : ""});`,
});

definirComando({
  id: "filtrarLista",
  nombre: "Filtrar lista",
  velneo: "Filtrar lista",
  carpeta: LISTAS,
  descripcion:
    "Deja en la variable lista solo los elementos que cumplen la condición. En la condición, el elemento que se mira está en la variable «Elemento» (declárala del tipo de los elementos).",
  parametros: z.object({
    variable: prop.variable({ etiqueta: "Lista", ambito: "local", requerida: true }),
    elemento: prop.variable({ etiqueta: "Elemento", ambito: "local", requerida: true }),
    condicion: prop.formula({ etiqueta: "Condición", contexto: "evento", requerida: true }),
  }),
  corre: "navegador",
  implementacion: "filter",
  texto: (i, e) => `Filtrar lista ( ${s(i, "variable")}, ${s(i, "elemento")} cumple ${e.f(i.condicion)} )`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = ${e.v(s(i, "variable"))}.filter((x) => { ${e.v(s(i, "elemento"))} = x; return op.verdadero(${e.f(i.condicion)}); });`,
  ejemplo: "Filtrar lista ( LINEAS, LINEA cumple jsonGet(LINEA, 'CANT') > 0 )",
});

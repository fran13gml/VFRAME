/**
 * Tanda 2 de la auditoría de comandos (AUDITORIA-COMANDOS.md §2.1): lo de Velneo de uso diario que faltaba.
 *   · Eliminar ficha (dentro de Procesar rejilla) y Abrir ficha de la rejilla (alta o modificación).
 *   · Controles: Disparar señal de un control (Pulsar botón), Cambiar texto, Destacar, Estado del control.
 *   · Sistema: Pegar del portapapeles, Estado de la conexión, Cambiar de empresa y de rol.
 * («Modificar campo» en la ficha abierta es el mismo comando de serie3.ts, fuera de un Procesar.)
 */
import { z } from "zod";
import { prop } from "../props.js";
import { definirComando } from "./catalogo.js";
import type { Instruccion } from "./tipos.js";

const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
const REJILLAS = ["Interfaz", "Rejillas"] as const;
const CONTROLES = ["Interfaz", "Controles"] as const;
const SISTEMA = ["Sistema"] as const;
const SESION = ["Sistema", "Sesión y auditoría"] as const;
const DISPOSITIVO = ["Sistema", "Dispositivo"] as const;

export const ESTILOS_DESTACAR = ["normal", "principal", "exito", "aviso", "peligro", "apagado"] as const;
export const OPERACIONES_FICHA_REJILLA = ["alta", "modificar"] as const;

definirComando({
  id: "eliminarFicha",
  nombre: "Eliminar ficha",
  velneo: "Baja de ficha (en el recorrido)",
  carpeta: REJILLAS,
  descripcion:
    "Dentro de «Interfaz: Procesar»: marca para borrar la ficha que se está recorriendo. Se borra al terminar el «Procesar», junto con los «Modificar campo» (de 500 en 500). Una ficha borrada no se modifica.",
  parametros: z.object({}),
  corre: "navegador",
  implementacion: "ficha.eliminar",
  texto: () => "Eliminar ficha",
  ts: () => "ficha.eliminar();",
});

definirComando({
  id: "abrirFichaRejilla",
  nombre: "Abrir ficha de la rejilla",
  velneo: "Alta / Modificar ficha seleccionada con formulario",
  carpeta: REJILLAS,
  descripcion:
    "Abre la página de ficha de la rejilla en una ventana o un panel: vacía para dar de ALTA, o con la fila en curso para MODIFICAR (le pasa su clave en el parámetro de la ruta). Al guardar la ficha, la ventana se acepta sola y se refresca la rejilla; «Si acepta» lleva el registro guardado en #CAMPO.",
  parametros: z.object({
    control: prop.control({ etiqueta: "Rejilla", tipos: ["rejilla"], requerida: true }),
    pagina: prop.pagina({ etiqueta: "Página de ficha", requerida: true }),
    operacion: prop.opciones({ etiqueta: "Para", opciones: OPERACIONES_FICHA_REJILLA, etiquetas: { alta: "Dar de alta (vacía)", modificar: "Modificar la fila en curso" }, defecto: "modificar" }),
    modo: prop.opciones({ etiqueta: "Abrir en", opciones: ["ventana", "panel"], etiquetas: { ventana: "Ventana", panel: "Panel lateral" }, defecto: "ventana" }),
    parametro: prop.texto({ etiqueta: "Parámetro de la clave", defecto: "clave", ayuda: "El de la ruta de la ficha: /articulo/:clave? → clave", avanzada: true }),
  }),
  subramas: [
    { clave: "siAcepta", etiqueta: "Si guarda" },
    { clave: "siCancela", etiqueta: "Si cierra sin guardar" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "navegador",
  espera: true,
  implementacion: "vf.ui.fichaRejilla",
  texto: (i) => `Abrir ficha de la rejilla ( ${s(i, "control") || "…"}, ${s(i, "pagina") || "…"}, ${i.operacion === "alta" ? "alta" : "modificar"} )`,
  ts: (i, e) => `if (await vf.ui.fichaRejilla(${e.cadena(s(i, "control"))}, ${e.cadena(s(i, "pagina"))}, ${JSON.stringify(i.operacion ?? "modificar")})) {{siAcepta}} else {{siCancela}}`,
  ejemplo: "Abrir ficha de la rejilla ( ARTICULOS, ficha_articulo, alta )",
});

definirComando({
  id: "dispararSenal",
  nombre: "Interfaz: ejecutar acción",
  alias: ["Disparar señal de un control"],
  velneo: "Interfaz: ejecutar acción",
  carpeta: CONTROLES,
  descripcion:
    "Hace lo mismo que si el usuario pulsara el botón (o lanzara esa señal del control): ejecuta el manejador conectado y espera a que acabe. Sirve para no copiar lo que ya hace otro botón.",
  parametros: z.object({
    control: prop.control({ etiqueta: "Control", requerida: true }),
    senal: prop.texto({ etiqueta: "Señal", defecto: "alPulsar", ayuda: "alPulsar en un botón; la de cualquier otro control (alCambiar…)" }),
  }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  espera: true,
  implementacion: "vf.ui.disparar",
  texto: (i) => `Interfaz: ejecutar acción ( ${s(i, "control") || "…"}, ${s(i, "senal") || "alPulsar"} )`,
  ts: (i, e) => `await vf.ui.disparar(${e.cadena(s(i, "control"))}, ${e.cadena(s(i, "senal") || "alPulsar")});`,
  ejemplo: "Disparar señal ( GUARDAR, alPulsar )",
});

definirComando({
  id: "cambiarTexto",
  nombre: "Cambiar texto del control",
  velneo: null,
  carpeta: CONTROLES,
  descripcion: "Cambia el texto que se ve en un botón, un título, un texto o la etiqueta de un campo. Con el texto vacío vuelve al de la definición.",
  parametros: z.object({
    control: prop.control({ etiqueta: "Control", requerida: true }),
    texto: prop.formula({ etiqueta: "Texto", contexto: "evento" }),
  }),
  corre: "navegador",
  implementacion: "vf.ui.texto",
  texto: (i, e) => `Cambiar texto ( ${s(i, "control") || "…"}, ${e.f(i.texto) || "''"} )`,
  ts: (i, e) => `vf.ui.texto(${e.cadena(s(i, "control"))}, ${e.f(i.texto) || "''"});`,
});

definirComando({
  id: "destacarControl",
  nombre: "Establecer hoja de estilo",
  alias: ["Destacar control"],
  velneo: "Establecer hoja de estilo",
  carpeta: CONTROLES,
  descripcion: "Cambia el aspecto de un control para llamar la atención (un importe en rojo, un botón principal) o apagarlo. «Normal» lo deja como en la definición. Usa los colores del tema.",
  parametros: z.object({
    control: prop.control({ etiqueta: "Control", requerida: true }),
    estilo: prop.opciones({
      etiqueta: "Aspecto",
      opciones: ESTILOS_DESTACAR,
      etiquetas: { normal: "Normal", principal: "Principal (color de la app)", exito: "Correcto (verde)", aviso: "Aviso (ámbar)", peligro: "Peligro (rojo)", apagado: "Apagado (gris)" },
      defecto: "peligro",
    }),
  }),
  corre: "navegador",
  implementacion: "vf.ui.destacar",
  texto: (i) => `Establecer hoja de estilo ( ${s(i, "control") || "…"}, ${s(i, "estilo") || "peligro"} )`,
  ts: (i, e) => `vf.ui.destacar(${e.cadena(s(i, "control"))}, ${JSON.stringify(i.estilo ?? "peligro")});`,
});

definirComando({
  id: "estadoControl",
  nombre: "Estado del control",
  velneo: "¿Está visible? / ¿Está habilitado? / ¿Tiene foco?",
  carpeta: CONTROLES,
  descripcion: "Guarda en una variable objeto cómo está un control: visible, habilitado, soloLectura, foco (sí/no), texto y estilo (los que le hayan puesto los manejadores). Se leen con jsonGet(VARIABLE, 'visible').",
  parametros: z.object({
    control: prop.control({ etiqueta: "Control", requerida: true }),
    variable: prop.variable({ etiqueta: "Guardar en (objeto)", ambito: "local", requerida: true }),
  }),
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "vf.ui.estado",
  texto: (i) => `Estado del control ( ${s(i, "control") || "…"} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = vf.ui.estado(${e.cadena(s(i, "control"))});`,
});

definirComando({
  id: "pegar",
  nombre: "Portapapeles: get texto",
  alias: ["Pegar del portapapeles"],
  velneo: "Portapapeles: get texto",
  carpeta: SISTEMA,
  descripcion: "Lee el texto del portapapeles del usuario (el navegador le pide permiso la primera vez). «Si no da permiso» si lo niega.",
  parametros: z.object({ variable: prop.variable({ etiqueta: "Guardar en (texto)", ambito: "local", requerida: true }) }),
  creaVariables: ["variable"],
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siCancela", etiqueta: "Si no da permiso" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "navegador",
  espera: true,
  implementacion: "vf.disp.pegar",
  texto: (i) => `Portapapeles: get texto → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.disp.pegar();`,
});

definirComando({
  id: "estadoConexion",
  nombre: "Estado de la conexión",
  velneo: null,
  carpeta: DISPOSITIVO,
  descripcion: "Guarda en una variable si el navegador tiene conexión (sí/no). Para enterarse cuando cambia, conecta la señal «Al cambiar la conexión» de la página.",
  parametros: z.object({ variable: prop.variable({ etiqueta: "Guardar en (sí/no)", ambito: "local", requerida: true }) }),
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "vf.disp.conectado",
  texto: (i) => `Estado de la conexión → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = vf.disp.conectado();`,
});

definirComando({
  id: "cambiarEmpresa",
  nombre: "Cambiar de empresa",
  velneo: "Modificar variable global",
  carpeta: SESION,
  descripcion:
    "Pasa la sesión a otra empresa de las del usuario (las de FWK_SESION_EMPRESAS): vuelve a lanzar FWK_SESION_INICIO y lleva a la página de inicio. El servidor comprueba que la empresa es suya. Termina el manejador.",
  parametros: z.object({ empresa: prop.formula({ etiqueta: "Empresa (código)", contexto: "evento", requerida: true }) }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "servidor",
  espera: true,
  implementacion: "vf.sesion.cambiarEmpresa",
  texto: (i, e) => `Cambiar de empresa ( ${e.f(i.empresa) || "…"} )`,
  ts: (i, e) => `await vf.sesion.cambiarEmpresa(${e.f(i.empresa)});`,
});

definirComando({
  id: "cambiarRol",
  nombre: "Cambiar de rol",
  velneo: null,
  carpeta: SESION,
  descripcion:
    "Pasa la sesión a otro de los roles del usuario (los de FWK_ROLES): vuelve a lanzar FWK_SESION_INICIO con ese rol y lleva a su página de inicio. El servidor comprueba que el rol es suyo. Termina el manejador.",
  parametros: z.object({ rol: prop.formula({ etiqueta: "Rol (id)", contexto: "evento", requerida: true }) }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "servidor",
  espera: true,
  implementacion: "vf.sesion.cambiarRol",
  texto: (i, e) => `Cambiar de rol ( ${e.f(i.rol) || "…"} )`,
  ts: (i, e) => `await vf.sesion.cambiarRol(${e.f(i.rol)});`,
});

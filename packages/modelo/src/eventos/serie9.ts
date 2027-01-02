/**
 * Correos de la app (COMUNICACIONES-APPS.md §3.4). «Enviar correo» NO envía: escribe una fila en la bandeja de
 * salida de Velneo (origen «web») y el cartero la envía por el servidor de correo del cliente, con el mismo
 * registro y los mismos reintentos que los correos que dispara Velneo. La plantilla sale de la definición; del
 * navegador llegan solo los valores ya calculados (destinatarios, clave del registro, datos), que el servidor revisa.
 */
import { z } from "zod";
import { prop } from "../props.js";
import { definirComando } from "./catalogo.js";
import type { Instruccion } from "./tipos.js";

const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");

definirComando({
  id: "enviarCorreo",
  nombre: "Enviar correo",
  velneo: null,
  carpeta: ["Comunicación"],
  descripcion:
    "Pone un correo de una plantilla de la app en la bandeja de salida (FWK_CORREO_COLA); el cartero lo envía por el servidor de correo del cliente y lo reintenta si falla. El servidor comprueba que el usuario puede leer el registro y ver el informe adjunto.",
  parametros: z.object({
    plantilla: prop.plantillaCorreo({ etiqueta: "Plantilla", requerida: true }),
    para: prop.formula({ etiqueta: "Para", contexto: "evento", requerida: true, ayuda: "Direcciones separadas por comas (como mucho 10 en total)" }),
    cc: prop.formula({ etiqueta: "CC", contexto: "evento", avanzada: true }),
    cco: prop.formula({ etiqueta: "CCO", contexto: "evento", avanzada: true }),
    clave: prop.formula({ etiqueta: "Registro (clave)", contexto: "evento", ayuda: "Clave del registro de la tabla de la plantilla (p. ej. #ID de la ficha): de él salen los #CAMPO" }),
    datos: prop.datosCorreo({ etiqueta: "Datos", propPlantilla: "plantilla" }),
    resultado: prop.texto({ etiqueta: "Guardar resultado como", avanzada: true, ayuda: "resultado.<nombre>.variables.ID: la fila de la bandeja de salida" }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "servidor",
  espera: true,
  implementacion: "vf.correo.enviar",
  texto: (i, e) => `Enviar correo ( ${s(i, "plantilla") || "…"}, para: ${e.f(i.para) || "…"}${i.clave ? `, registro: ${e.f(i.clave)}` : ""} )`,
  ts: (i, e) => {
    const datos = Object.entries((i.datos as Record<string, unknown>) ?? {}).map(([k, v]) => `${JSON.stringify(k)}: ${e.f(v)}`);
    const campos = [`para: ${e.f(i.para)}`, ...(i.cc ? [`cc: ${e.f(i.cc)}`] : []), ...(i.cco ? [`cco: ${e.f(i.cco)}`] : []), ...(i.clave ? [`clave: ${e.f(i.clave)}`] : []), ...(datos.length ? [`datos: { ${datos.join(", ")} }`] : [])];
    return `${s(i, "resultado") ? `resultado.${s(i, "resultado")} = ` : ""}await vf.correo.enviar(${e.cadena(s(i, "plantilla"))}, { ${campos.join(", ")} });`;
  },
  ejemplo: "Al guardar un pedido: Enviar correo ( pedidoNuevo, para: #CLT.EMAIL, registro: #ID )",
});

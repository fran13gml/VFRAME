/**
 * «Tema con IA» (ESTILOS.md §6): la IA recibe SOLO la descripción que escribe el desarrollador (ni datos ni
 * estructura de la app) y devuelve un tema con la herramienta `proponer_tema`. El esquema del tema es el juez: si
 * no valida, se le devuelve el error y tiene un intento más. No toca logo, favicon ni componentes.
 */
import "server-only";
import { CLAVES_PALETA, FUENTES, TemaParcial, contraste } from "@velneo-builder/modelo";
import type { ProveedorIA, MensajeIA } from "./proveedor";

const color = { type: "string", pattern: "^#[0-9a-fA-F]{6}$" };
const fuentes = Object.keys(FUENTES);

export const HERRAMIENTA_TEMA = {
  nombre: "proponer_tema",
  descripcion: "Propone el tema visual de una app de gestión web. Colores en hexadecimal #rrggbb.",
  entrada: {
    type: "object",
    additionalProperties: false,
    required: ["colores"],
    properties: {
      colores: {
        type: "object",
        additionalProperties: false,
        required: ["claro"],
        properties: { claro: { type: "object", additionalProperties: false, required: ["principal"], properties: Object.fromEntries(CLAVES_PALETA.map((k) => [k, color])) } },
      },
      tipografia: { type: "object", additionalProperties: false, properties: { familia: { enum: fuentes }, titulos: { enum: fuentes }, tamano: { type: "integer", minimum: 13, maximum: 17 } } },
      forma: { type: "object", additionalProperties: false, properties: { radio: { type: "integer", minimum: 0, maximum: 16 }, sombra: { enum: ["ninguna", "suave", "marcada"] } } },
      densidad: { enum: ["comoda", "compacta"] },
      cabecera: { enum: ["principal", "superficie", "oscura"] },
      menu: { enum: ["claro", "oscuro", "principal"] },
    },
  },
};

const SISTEMA = `Eres el diseñador visual de Velella, un constructor de apps web de gestión (ERP) para empresas.
Te describen el negocio o el aire que quieren; propón UN tema con la herramienta proponer_tema.
Reglas:
- Es una herramienta de trabajo de horas al día: sobria, legible y profesional. Nada chillón.
- fondo y superficie claros (el modo oscuro se deriva solo); texto oscuro sobre ellos (contraste alto).
- principal es el color de marca (botones, cabecera): el texto blanco encima debe leerse (contraste ≥ 4.5).
- acento es un segundo color que combine (insignias, destacados). exito/aviso/error/info solo si hace falta.
- tipografía: ${fuentes.join(", ")}. Si no lo piden, "sistema".
- Contesta solo con la herramienta, sin texto.`;

export type ResultadoTemaIA = { ok: true; tema: TemaParcial } | { ok: false; error: string };

/** Fallos que el esquema no ve pero un tema no puede tener: principal ilegible con su texto encima. */
function problemas(t: TemaParcial): string[] {
  const p: string[] = [];
  const c = t.colores?.claro;
  if (c?.principal && contraste(c.principal, "#ffffff") < 4.5) p.push(`el texto blanco sobre principal ${c.principal} no se lee (contraste < 4.5): oscurécelo`);
  if (c?.texto && c?.fondo && contraste(c.texto, c.fondo) < 4.5) p.push("texto y fondo con contraste < 4.5");
  return p;
}

export async function temaConIA(proveedor: ProveedorIA, descripcion: string, senal?: AbortSignal): Promise<ResultadoTemaIA> {
  const mensajes: MensajeIA[] = [{ rol: "usuario", bloques: [{ tipo: "texto", texto: `Tema para: ${descripcion}` }] }];
  for (let intento = 0; intento < 2; intento++) {
    const r = await proveedor.conversar({ sistema: [{ texto: SISTEMA, cachear: true }], mensajes, herramientas: [HERRAMIENTA_TEMA], maxTokens: 1200, ...(senal ? { senal } : {}) });
    const llamada = r.bloques.find((b): b is Extract<typeof b, { tipo: "herramienta" }> => b.tipo === "herramienta" && b.nombre === "proponer_tema");
    if (!llamada) return { ok: false, error: "La IA no propuso ningún tema" };
    const v = TemaParcial.safeParse(llamada.entrada);
    const fallos = v.success ? problemas(v.data) : v.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    if (v.success && !fallos.length) {
      const { logo: _l, favicon: _f, componentes: _c, modo: _m, ...tema } = v.data;
      return { ok: true, tema };
    }
    mensajes.push({ rol: "asistente", bloques: r.bloques }, { rol: "usuario", bloques: [{ tipo: "resultado", id: llamada.id, contenido: `Tema no válido: ${fallos.join("; ")}. Corrígelo.`, error: true }] });
  }
  return { ok: false, error: "La IA no consiguió un tema válido; prueba a describirlo de otra forma" };
}

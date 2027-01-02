/**
 * Textos de la documentación (entrega D2): la ayuda de cada página (texto general y notas por componente) y las
 * guías de usuario por rol. Viven en la definición: se versionan y se publican con la app. Formato mínimo: párrafos,
 * listas con «- », títulos con «## » y **negritas**; nada de HTML (se pinta escapado).
 * Lo que escribe la IA queda como borrador sin revisar hasta que el desarrollador lo da por bueno: a los usuarios
 * finales solo llega lo revisado.
 */
import { z } from "zod";
import type { BloqueDoc } from "./tecnica.js";

const idNodo = z.string().regex(/^[a-z][a-zA-Z0-9_]*$/);
/** Captura de pantalla (D3): una imagen de la app en recursos/capturas/ (datos de muestra, nunca de Velneo). */
export const RutaCaptura = z.string().regex(/^capturas\/[A-Za-z0-9_-]+\.(webp|png)$/, "Tiene que ser una captura de recursos/capturas/ (.webp o .png)");

/** Quién escribió el texto y si el desarrollador lo ha revisado (sin origen: lo escribió una persona). */
export const OrigenTexto = z.object({ tipo: z.enum(["persona", "ia"]), revisado: z.boolean().default(false) }).strict();
export type OrigenTexto = z.infer<typeof OrigenTexto>;

export const AyudaPagina = z
  .object({
    /** Para qué sirve la página y cómo se usa. */
    texto: z.string().max(20000).default(""),
    /** Notas por componente (por su id): «Facturar: genera la factura y cierra el pedido». */
    componentes: z.record(idNodo, z.string().max(2000)).optional(),
    /** Captura de la pantalla con datos de muestra. */
    captura: RutaCaptura.optional(),
    origen: OrigenTexto.optional(),
  })
  .strict();
export type AyudaPagina = z.infer<typeof AyudaPagina>;

export const PasoGuia = z
  .object({
    texto: z.string().min(1).max(2000),
    /** Página en la que se hace (la app la enlaza) y, si se quiere, el componente. */
    pagina: idNodo.optional(),
    componente: idNodo.optional(),
    captura: RutaCaptura.optional(),
  })
  .strict();

export const GuiaApp = z
  .object({
    titulo: z.string().min(1).max(160),
    /** Para qué roles (vacío: todos). */
    roles: z.array(idNodo).default([]),
    /** Cuándo sirve, en una frase («Cuando entra un pedido por teléfono»). */
    resumen: z.string().max(500).optional(),
    pasos: z.array(PasoGuia).min(1).max(40),
    origen: OrigenTexto.optional(),
  })
  .strict();
export type GuiaApp = z.infer<typeof GuiaApp>;

/** ¿Lo pueden ver los usuarios finales? Lo de la IA, solo si está revisado. */
export const estaRevisado = (o: OrigenTexto | undefined) => !o || o.tipo === "persona" || o.revisado;

/** Trozos con y sin negrita de una línea (**así**), para pintarlos sin HTML. */
export function trozosNegrita(t: string): { texto: string; negrita: boolean }[] {
  const out: { texto: string; negrita: boolean }[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let i = 0;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    if (m.index > i) out.push({ texto: t.slice(i, m.index), negrita: false });
    out.push({ texto: m[1]!, negrita: true });
    i = m.index + m[0].length;
  }
  if (i < t.length) out.push({ texto: t.slice(i), negrita: false });
  return out;
}

/** Bloques de un texto de ayuda: «## título», listas de «- » seguidas y párrafos (separados por línea en blanco). */
export function bloquesDeTexto(texto: string): BloqueDoc[] {
  const out: BloqueDoc[] = [];
  let parrafo: string[] = [];
  let lista: string[] = [];
  const cerrar = () => {
    if (parrafo.length) out.push({ tipo: "parrafo", texto: parrafo.join(" ") });
    if (lista.length) out.push({ tipo: "lista", items: lista });
    parrafo = [];
    lista = [];
  };
  for (const linea of texto.replace(/\r/g, "").split("\n")) {
    const l = linea.trim();
    if (!l) cerrar();
    else if (/^#{1,3}\s+/.test(l)) {
      cerrar();
      out.push({ tipo: "subtitulo", texto: l.replace(/^#{1,3}\s+/, "") });
    } else if (/^[-*•]\s+/.test(l)) {
      if (parrafo.length) {
        out.push({ tipo: "parrafo", texto: parrafo.join(" ") });
        parrafo = [];
      }
      lista.push(l.replace(/^[-*•]\s+/, ""));
    } else {
      if (lista.length) {
        out.push({ tipo: "lista", items: lista });
        lista = [];
      }
      parrafo.push(l);
    }
  }
  cerrar();
  return out;
}

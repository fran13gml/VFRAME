/**
 * Claude por la API de mensajes de Anthropic, con `fetch` (sin SDK: una dependencia menos). La clave solo vive en
 * el servidor del editor. El catálogo va con caché de prompt: se repite en cada petición y así cuesta una décima
 * parte a partir de la segunda.
 */
import "server-only";
import { ErrorProveedor, type BloqueIA, type PeticionIA, type ProveedorIA, type RespuestaIA } from "./proveedor";

interface Opciones {
  clave: string;
  modelo: string;
  url: string;
  /** Para las pruebas. */
  fetch?: typeof fetch;
}

type BloqueApi = (
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean }
) & { cache_control?: { type: "ephemeral" } };

const aApi = (b: BloqueIA): BloqueApi =>
  b.tipo === "texto"
    ? { type: "text", text: b.texto }
    : b.tipo === "herramienta"
      ? { type: "tool_use", id: b.id, name: b.nombre, input: b.entrada }
      : { type: "tool_result", tool_use_id: b.id, content: b.contenido, ...(b.error ? { is_error: true } : {}) };

const deApi = (b: BloqueApi): BloqueIA | null =>
  b.type === "text" ? { tipo: "texto", texto: b.text } : b.type === "tool_use" ? { tipo: "herramienta", id: b.id, nombre: b.name, entrada: b.input ?? {} } : null;

export class ProveedorAnthropic implements ProveedorIA {
  readonly nombre: string;
  readonly modelo: string;
  constructor(private o: Opciones) {
    this.nombre = `Claude (${o.modelo})`;
    this.modelo = o.modelo;
  }

  async conversar(p: PeticionIA): Promise<RespuestaIA> {
    const cuerpo = {
      model: p.modelo ?? this.o.modelo,
      max_tokens: p.maxTokens,
      system: p.sistema.map((s) => ({ type: "text", text: s.texto, ...(s.cachear ? { cache_control: { type: "ephemeral" } } : {}) })),
      tools: p.herramientas.map((h) => ({ name: h.nombre, description: h.descripcion, input_schema: h.entrada })),
      // La conversación también va con caché: en cada vuelta del bucle (consultas, correcciones) se reenvía entera,
      // y así solo se paga entero lo nuevo. Marca en el último bloque (la API admite 4 marcas; el sistema usa 2).
      messages: p.mensajes.map((m, i) => {
        const bloques = m.bloques.map(aApi);
        if (i === p.mensajes.length - 1 && bloques.length) bloques[bloques.length - 1] = { ...bloques[bloques.length - 1]!, cache_control: { type: "ephemeral" } };
        return { role: m.rol === "usuario" ? "user" : "assistant", content: bloques };
      }),
    };
    const f = this.o.fetch ?? fetch;
    // Un reintento si Anthropic está saturado (429/529/5xx), con espera.
    for (let intento = 0; ; intento++) {
      let r: Response;
      try {
        r = await f(`${this.o.url.replace(/\/$/, "")}/v1/messages`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": this.o.clave, "anthropic-version": "2023-06-01" },
          body: JSON.stringify(cuerpo),
          signal: p.senal ? AbortSignal.any([p.senal, AbortSignal.timeout(240_000)]) : AbortSignal.timeout(240_000),
        });
      } catch (e) {
        if ((e as Error)?.name === "AbortError" || (e as Error)?.name === "TimeoutError") throw new ErrorProveedor("La IA ha tardado demasiado");
        throw new ErrorProveedor(`No se puede hablar con la IA (${this.o.url}): ${(e as Error)?.message ?? e}`, true);
      }
      if (r.ok) {
        const d = (await r.json()) as { content: BloqueApi[]; stop_reason: string; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } };
        return {
          modelo: p.modelo ?? this.o.modelo,
          bloques: d.content.map(deApi).filter((b): b is BloqueIA => !!b),
          parada: d.stop_reason === "tool_use" ? "herramienta" : d.stop_reason === "max_tokens" ? "limite" : "fin",
          uso: { entrada: d.usage?.input_tokens ?? 0, salida: d.usage?.output_tokens ?? 0, cache: d.usage?.cache_read_input_tokens ?? 0, cacheEscrita: d.usage?.cache_creation_input_tokens ?? 0 },
        };
      }
      const err = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
      const reintentable = r.status === 429 || r.status >= 500;
      if (reintentable && intento === 0) {
        await new Promise((ok) => setTimeout(ok, Number(r.headers.get("retry-after") ?? 0) * 1000 || 4000));
        continue;
      }
      if (r.status === 401) throw new ErrorProveedor("La clave de la IA no es válida (ANTHROPIC_API_KEY)");
      throw new ErrorProveedor(`La IA respondió ${r.status}: ${err?.error?.message ?? r.statusText}`, reintentable);
    }
  }
}

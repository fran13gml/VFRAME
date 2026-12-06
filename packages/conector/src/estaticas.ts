/** Tablas estáticas (solo lectura). Sondeo 1: catálogo en { data: [...] }; ítems en sobre de lista con { id, name }. */
import type { ClienteHttp } from "./cliente-http.js";
import { id, LIMITE_MAXIMO } from "./consulta.js";
import type { ElementoCatalogo, ListaVelneo } from "./tipos.js";

export class Estaticas {
  constructor(private readonly http: ClienteHttp) {}

  async catalogo(): Promise<ElementoCatalogo[]> {
    const r = await this.http.json<{ data: { id: string; name: string }[] }>("GET", "data/static-tables");
    return (r?.data ?? []).map((t) => ({ id: t.id, nombre: t.name }));
  }

  /** Todos los ítems de una tabla estática (pagina internamente). */
  async items(tabla: string): Promise<ElementoCatalogo[]> {
    const ruta = `data/static-tables/${id(tabla, "Tabla estática")}/items`;
    const out: ElementoCatalogo[] = [];
    for (let offset = 0; ; ) {
      const q = new URLSearchParams({ limit: String(LIMITE_MAXIMO) });
      if (offset) q.set("offset", String(offset));
      const l = await this.http.json<ListaVelneo<{ id: string; name: string }>>("GET", ruta, { query: q });
      for (const it of l.records ?? []) out.push({ id: it.id, nombre: it.name });
      if (!l.hasMore || (l.records ?? []).length === 0) return out;
      offset += l.records.length;
    }
  }
}

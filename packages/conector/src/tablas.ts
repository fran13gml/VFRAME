/** Lectura de tablas, catálogo de tablas y esquema por tabla. */
import type { ClienteHttp } from "./cliente-http.js";
import { aPagina, id, LIMITE_MAXIMO, queryLista, resolverClave, rutaTabla } from "./consulta.js";
import { ErrorUsoConector } from "./errores.js";
import type { ClaveRegistro, ElementoCatalogo, EsquemaTablaVelneo, ListaVelneo, OpcionesLista, Pagina, Registro } from "./tipos.js";

export class Tablas {
  constructor(private readonly http: ClienteHttp) {}

  /** Tablas accesibles con la credencial (`data/tables`). */
  async catalogo(): Promise<ElementoCatalogo[]> {
    const r = await this.http.json<{ data: { id: string; name: string }[] }>("GET", "data/tables");
    return (r?.data ?? []).map((t) => ({ id: t.id, nombre: t.name }));
  }

  /** Esquema de una tabla tal cual lo da Velneo (`data/tables/{T}/schema`). */
  async esquema(tabla: string): Promise<EsquemaTablaVelneo> {
    return this.http.json<EsquemaTablaVelneo>("GET", `${rutaTabla(tabla)}/schema`);
  }

  /** Una página de registros. */
  async listar<R extends Registro = Registro>(tabla: string, op: OpcionesLista = {}): Promise<Pagina<R>> {
    const l = await this.http.json<ListaVelneo<R>>("GET", `${rutaTabla(tabla)}/records`, { query: queryLista(op) });
    return aPagina(l);
  }

  /** Un registro. Lanza VelneoError 404 si no existe o no está permitido. */
  async leer<R extends Registro = Registro>(tabla: string, clave: ClaveRegistro, op: { campos?: readonly string[] } = {}): Promise<R> {
    const q = new URLSearchParams();
    if (op.campos && op.campos.length > 0) q.set("fields", op.campos.map((c) => id(c, "Campo")).join(","));
    const { codigo, query } = resolverClave(clave, q);
    return this.http.json<R>("GET", `${rutaTabla(tabla)}/records/${codigo}`, { query });
  }

  /**
   * Recorre todos los registros que cumplen el filtro, pidiendo páginas de `limite` (por defecto 500).
   * En tablas sin índice de recorrido (Velneo responde totalIsExact: false) continúa con since_dir.
   */
  async *recorrer<R extends Registro = Registro>(tabla: string, op: Omit<OpcionesLista, "offset"> = {}): AsyncGenerator<R> {
    const limite = op.limite ?? LIMITE_MAXIMO;
    let offset = 0;
    let sinceDir: number | undefined;
    for (;;) {
      const q = queryLista({ ...op, limite, offset: sinceDir === undefined ? offset : 0, sinceDir });
      const l = await this.http.json<ListaVelneo<R>>("GET", `${rutaTabla(tabla)}/records`, { query: q });
      const p = aPagina(l);
      for (const r of p.registros) yield r;
      if (!p.hayMas || p.registros.length === 0) return;
      if (p.siguienteDir !== undefined) {
        if ((op.filtros?.length ?? 0) > 0 || (op.orden?.length ?? 0) > 0) {
          throw new ErrorUsoConector(`La tabla ${tabla} no tiene índice de recorrido: no admite filtros ni orden`);
        }
        sinceDir = p.siguienteDir;
      } else {
        offset += p.registros.length;
      }
    }
  }
}

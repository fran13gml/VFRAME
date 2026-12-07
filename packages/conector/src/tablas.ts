/** Lectura de tablas, catálogo de tablas y esquema por tabla. */
import type { ClienteHttp } from "./cliente-http.js";
import { aPagina, id, LIMITE_MAXIMO, queryLista, resolverClave, rutaTabla } from "./consulta.js";
import { ErrorUsoConector } from "./errores.js";
import type { ClaveRegistro, ElementoCatalogo, EsquemaTablaVelneo, ListaVelneo, OpcionesLista, Pagina, Registro } from "./tipos.js";

/** Valores que se pueden grabar (objetos binarios en base64; null o la URL leída = no cambiar). */
export type CamposGrabar = Record<string, string | number | boolean | null>;

export interface ResultadoAlta<R extends Registro = Registro> {
  /** Posición física (solo para esta petición: no guardar). */
  dir: number;
  /** Clave del registro creado: { ID: 5 }. */
  clave: Record<string, string | number>;
  /** Ficha completa tal como quedó (autonuméricos, valores por defecto, triggers). */
  registro: R;
  /** Campos que Velneo no conoce y ha ignorado (suele ser un error de la definición). */
  camposIgnorados: string[];
}

export interface ResultadoAltaVarios {
  creados: { indice: number; dir: number; clave: Record<string, string | number> }[];
  errores: { indice: number; mensaje: string; camposIgnorados: string[] }[];
}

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
   * Alta de un registro (POST {"fields": …}). Velneo devuelve 201 con la ficha completa.
   * Errores: 400 (trigger que rechaza, datos no válidos), 403 forbiddenFields (fórmula, privado o sin permiso:
   * no se graba nada), 409 clave duplicada. Las escrituras NUNCA se reintentan.
   */
  async crear<R extends Registro = Registro>(tabla: string, campos: CamposGrabar): Promise<ResultadoAlta<R>> {
    const r = await this.http.json<{ _dir: number; key?: Record<string, string | number>; record: R; fieldsIgnored?: string[] }>(
      "POST",
      `${rutaTabla(tabla)}/records`,
      { cuerpo: { fields: campos } },
    );
    return { dir: r._dir, clave: r.key ?? {}, registro: r.record, camposIgnorados: r.fieldsIgnored ?? [] };
  }

  /**
   * Modificación (PATCH: solo cambia los campos enviados). Velneo NO devuelve la ficha: reléela si la necesitas.
   * Con una clave durable se resuelve antes su _dir con una lectura por clave.
   * Deuda: si Velneo admite PATCH con ?key[…] [VALIDAR], sobra esa lectura.
   */
  async modificar(tabla: string, clave: ClaveRegistro, campos: CamposGrabar): Promise<{ dir: number; camposIgnorados: string[] }> {
    const dir = await this.dirDe(tabla, clave);
    const r = await this.http.json<{ _dir: number; fieldsIgnored?: string[] }>("PATCH", `${rutaTabla(tabla)}/records/${dir}`, {
      cuerpo: { fields: campos },
    });
    return { dir: r._dir ?? dir, camposIgnorados: r.fieldsIgnored ?? [] };
  }

  /** Baja. 404 si no existe. Misma resolución de clave que `modificar`. */
  async eliminar(tabla: string, clave: ClaveRegistro): Promise<void> {
    const dir = await this.dirDe(tabla, clave);
    await this.http.json<unknown>("DELETE", `${rutaTabla(tabla)}/records/${dir}`);
  }

  /** Alta masiva (POST records/bulk): cada registro es independiente; los errores llevan su índice. */
  async crearVarios(tabla: string, registros: readonly CamposGrabar[]): Promise<ResultadoAltaVarios> {
    const r = await this.http.json<{
      created?: { index: number; _dir: number; key?: Record<string, string | number> }[];
      errors?: { index: number; error?: string; message?: string; fieldsIgnored?: string[] }[];
    }>("POST", `${rutaTabla(tabla)}/records/bulk`, { cuerpo: { records: registros } });
    return {
      creados: (r.created ?? []).map((c) => ({ indice: c.index, dir: c._dir, clave: c.key ?? {} })),
      errores: (r.errors ?? []).map((e) => ({ indice: e.index, mensaje: e.error ?? e.message ?? "Error", camposIgnorados: e.fieldsIgnored ?? [] })),
    };
  }

  /** _dir actual de un registro (lectura mínima por clave). */
  private async dirDe(tabla: string, clave: ClaveRegistro): Promise<number> {
    if ("dir" in clave) {
      resolverClave(clave);
      return clave.dir;
    }
    const campos = "campo" in clave ? [clave.campo] : Object.keys(clave.partes);
    const r = await this.leer(tabla, clave, { campos });
    if (typeof r._dir !== "number") throw new ErrorUsoConector(`Velneo no ha devuelto el _dir de ${tabla}`);
    return r._dir;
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

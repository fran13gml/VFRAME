/**
 * Campos objeto (imagen, texto largo, texto enriquecido, binario).
 *
 * Sondeo 3: en la fila llegan como URL RELATIVA con el _dir ("/fwk_api/data/tables/ART_M/records/2/IMG"),
 * exigen Bearer (401 sin él) y responden Cache-Control: no-store sin ETag. Por eso el navegador no puede
 * pedirlos directamente: el BFF usa `descargar` y reenvía el stream.
 */
import type { ClienteHttp } from "./cliente-http.js";
import { id } from "./consulta.js";
import type { Tablas } from "./tablas.js";
import type { ClaveRegistro } from "./tipos.js";

export interface ObjetoDescargado {
  /** Tipo real: image/jpeg, text/plain; charset=utf-8… */
  contentType: string;
  /** Bytes, si Velneo envía Content-Length. */
  longitud: number | undefined;
  /** Cuerpo sin leer (streaming). */
  cuerpo: ReadableStream<Uint8Array> | null;
}

export class Objetos {
  constructor(
    private readonly http: ClienteHttp,
    private readonly tablas: Tablas,
  ) {}

  /**
   * Descarga un campo objeto de un registro identificado por clave.
   * Devuelve null si el campo está vacío. Hace dos llamadas: leer la URL vigente y descargarla.
   */
  async descargar(tabla: string, clave: ClaveRegistro, campo: string): Promise<ObjetoDescargado | null> {
    id(campo, "Campo");
    const reg = await this.tablas.leer(tabla, clave, { campos: [campo] });
    const url = reg[campo];
    if (url === null || url === undefined || url === "") return null;
    if (typeof url !== "string") throw new TypeError(`El campo ${tabla}.${campo} no es un campo objeto`);
    return this.descargarUrl(url);
  }

  /** Descarga a partir de la URL que Velneo puso en la fila (relativa o absoluta). */
  async descargarUrl(url: string): Promise<ObjetoDescargado> {
    const resp = await this.http.crudo("GET", this.http.rutaDesdeUrlVelneo(url));
    const len = resp.headers.get("content-length");
    return {
      contentType: resp.headers.get("content-type") ?? "application/octet-stream",
      longitud: len === null ? undefined : Number(len),
      cuerpo: resp.body,
    };
  }
}

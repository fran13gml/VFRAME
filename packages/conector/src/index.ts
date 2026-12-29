/**
 * @velneo-builder/conector — cliente de la API REST de instancia de Velneo vServer 38.
 * Solo servidor. Ver claude/CONECTOR-DISENO.md.
 */
import { ClienteHttp, type OpcionesCliente } from "./cliente-http.js";
import { Estaticas } from "./estaticas.js";
import { Objetos } from "./objetos.js";
import { Busquedas, Procesos } from "./procesos.js";
import { Tablas } from "./tablas.js";

export interface ClienteVelneo {
  readonly tablas: Tablas;
  readonly objetos: Objetos;
  readonly procesos: Procesos;
  readonly busquedas: Busquedas;
  readonly estaticas: Estaticas;
  /** Acceso de bajo nivel (rutas no cubiertas aún). */
  readonly http: ClienteHttp;
}

export function crearCliente(op: OpcionesCliente): ClienteVelneo {
  const http = new ClienteHttp(op);
  const tablas = new Tablas(http);
  return {
    http,
    tablas,
    objetos: new Objetos(http, tablas),
    procesos: new Procesos(http),
    busquedas: new Busquedas(http),
    estaticas: new Estaticas(http),
  };
}

export { ClienteHttp } from "./cliente-http.js";
export { Cortacircuitos, cortacircuitosDe } from "./cortacircuitos.js";
export { cuenta, diagnosticarConexion } from "./diagnostico.js";
export type { EstadoPaso, OpcionesDiagnostico, PasoDiagnostico, ResultadoDiagnostico } from "./diagnostico.js";
export type { OpcionesCortacircuitos } from "./cortacircuitos.js";
export type { MetodoHttp, OpcionesCliente, OpcionesPeticion, TrazaPeticion } from "./cliente-http.js";
export { ErrorUsoConector, VelneoError } from "./errores.js";
export type { ProblemaVelneo } from "./errores.js";
export { dateAFechaVelneo, fechaVelneoADate } from "./fechas.js";
export type { FechaVelneo } from "./fechas.js";
export type { ObjetoDescargado } from "./objetos.js";
export type { OpcionesProceso, PaginaBusqueda, ValorArgumento } from "./procesos.js";
export { LIMITE_MAXIMO, LIMITE_POR_DEFECTO } from "./consulta.js";
export type { CamposGrabar, ResultadoAlta, ResultadoAltaVarios } from "./tablas.js";
export type * from "./tipos.js";

// Esquema
export { importarEsquema, importarEsquemaConResumen, hayCambiosEnVelneo, calcularHuella, ROL_DISENO } from "./esquema/importar.js";
export type { OpcionesImportar, ResumenImportacion } from "./esquema/importar.js";
export { leerInspector, enriquecerConInspector, idDeRef, PROCESO_INSPECTOR } from "./esquema/inspector.js";
export type { EsquemaInspector, TablaInspector, CampoInspector, OpcionesInspector } from "./esquema/inspector.js";
export { leerDisco } from "./esquema/disco.js";
export { compararEsquemas } from "./esquema/comparar.js";
export type { CambioEsquema, GravedadCambio } from "./esquema/comparar.js";
export { tipoSemantico, tipoIndice, leerOpenApi, traducirTabla } from "./esquema/traducir.js";
export { FORMATO_ESQUEMA } from "./esquema/tipos.js";
export type * from "./esquema/tipos.js";

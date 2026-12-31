/** Datos de prueba para el contrato de los almacenes. */
import { type PaqueteVersion } from "@velneo-builder/modelo";
import { firmarPaquete } from "@velneo-builder/modelo/servidor";
export { nuevaPropuesta } from "@velneo-builder/modelo";

/** Un paquete de versión válido y firmado con `privada`. */
export async function paqueteDePrueba(version: number, privada: string): Promise<PaqueteVersion> {
  return firmarPaquete(
    {
      formato: "1",
      app: "demo",
      version,
      nota: `v${version}`,
      publicada: "2026-12-31T10:00:00.000Z",
      por: "ana",
      modelo: "0.5",
      runtimeMinimo: "1.0.0",
      componentes: [],
      esquemaHuella: null,
      definicion: { app: { id: "demo" }, paginas: [], formularios: [], esquema: null, recursos: {} },
    },
    privada,
  );
}

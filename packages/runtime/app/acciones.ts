"use server";
/** Acciones de servidor del runtime. */
import { revalidatePath } from "next/cache";
import { VelneoError, type Registro } from "@velneo-builder/conector";
import { referencias, type Accion, type Nodo } from "@velneo-builder/modelo";
import { cargarApp } from "@/lib/app";
import { ejecutarAcciones, type Aviso } from "@/lib/motor";
import { campoClave, clienteVelneo, tablaEsquema } from "@/lib/velneo";

export type EstadoAccion = { avisos: Aviso[] } | null;

function buscarNodo(n: Nodo, id: string): Nodo | null {
  if (n.id === id) return n;
  for (const h of n.hijos ?? []) {
    const r = buscarNodo(h, id);
    if (r) return r;
  }
  return null;
}

function camposFila(acciones: readonly Accion[]): string[] {
  const out = new Set<string>();
  const ver = (v: unknown) => {
    if (typeof v === "string") {
      for (const r of referencias(v).validas) if (r.origen === "fila") out.add(r.ruta[0]!);
    } else if (v && typeof v === "object") for (const x of Object.values(v)) ver(x);
  };
  ver(acciones);
  return [...out];
}

const fallo = (texto: string): EstadoAccion => ({ avisos: [{ tipo: "error", texto }] });

export async function ejecutarAccionFila(_previo: EstadoAccion, datos: FormData): Promise<EstadoAccion> {
  const carga = cargarApp();
  if (!carga.ok) return fallo("La app tiene errores de definición");
  const app = carga.app;

  const pagina = app.paginas.find((p) => p.id === datos.get("pagina"));
  const nodo = pagina && buscarNodo(pagina.raiz, String(datos.get("nodo")));
  if (!pagina || !nodo || nodo.tipo !== "rejilla") return fallo("Acción no encontrada");
  const accionFila = (nodo.props?.accionesFila as { id: string; alPulsar: Accion[] }[] | undefined)?.find((a) => a.id === datos.get("accion"));
  const fuente = pagina.fuentes[String(nodo.props?.fuente)];
  if (!accionFila || !fuente || fuente.tipo === "busqueda") return fallo("Acción no encontrada");

  const velneo = clienteVelneo(app);
  // La fila se relee de Velneo: los valores que llegan del navegador no se usan.
  const clave = String(datos.get("clave") ?? "");
  let fila: Registro;
  try {
    const campos = camposFila(accionFila.alPulsar);
    const campoId = campoClave(tablaEsquema(app, fuente.tabla));
    if (clave.startsWith("dir:")) fila = await velneo.tablas.leer(fuente.tabla, { dir: Number(clave.slice(4)) }, { campos });
    else if (campoId) fila = await velneo.tablas.leer(fuente.tabla, { partes: { [campoId]: clave } }, { campos });
    else return fallo("No se puede identificar el registro");
  } catch (e) {
    return fallo(e instanceof VelneoError ? e.mensaje : "No se pudo leer el registro");
  }

  const r = await ejecutarAcciones(accionFila.alPulsar, { fila }, velneo.procesos);
  if (r.refrescar) revalidatePath(pagina.ruta);
  return { avisos: r.avisos };
}

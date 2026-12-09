/**
 * Migración 0.2 → 0.3: acciones en línea → manejadores de evento + conexiones (EVENTOS-Y-CODIGO.md, CODIGO-HIBRIDO.md).
 *
 *   · nodo.eventos.alPulsar            → manejador <NODO>_AL_PULSAR       + conexión (nodo, alPulsar)
 *   · formulario props.alGuardar/…     → manejador <FICHA>_AL_GUARDAR     + conexión (ficha, alGuardar)
 *   · rejilla accionesFila[i].alPulsar → manejador <REJILLA>_<ACCION>     + conexión (rejilla, accion, alPulsar)
 *
 * Cada acción pasa a su comando: ejecutarProceso (con siOk / siError), aviso → Notificación, navegar, refrescar.
 * No se pierde nada: lo que hacía cada botón lo sigue haciendo, ahora como código editable.
 */
import type { AppCruda, Migracion } from "./migraciones.js";

type Obj = Record<string, unknown>;
const esObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

/** "nuevo" + "alPulsar" → "NUEVO_AL_PULSAR". */
export function idManejadorPara(...partes: string[]): string {
  return partes
    .map((p) => p.replace(/([a-z0-9])([A-Z])/g, "$1_$2"))
    .join("_")
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_")
    .replace(/^([^A-Z])/, "M_$1");
}

/** Acción 0.2 → instrucción 0.3. */
export function accionAInstruccion(a: unknown): Obj | null {
  if (!esObj(a)) return null;
  const lista = (v: unknown) => (Array.isArray(v) ? v.map(accionAInstruccion).filter((x): x is Obj => !!x) : undefined);
  switch (a.accion) {
    case "ejecutarProceso": {
      const i: Obj = { cmd: "ejecutarProceso", proceso: a.proceso ?? "" };
      if (esObj(a.argumentos) && Object.keys(a.argumentos).length) i.argumentos = a.argumentos;
      if (typeof a.resultado === "string") i.resultado = a.resultado;
      const ok = lista(a.siOk);
      const error = lista(a.siError);
      if (ok?.length) i.siOk = ok;
      if (error?.length) i.siError = error;
      return i;
    }
    case "aviso":
      return { cmd: "notificar", texto: a.texto ?? "''", tipo: a.tipo ?? "info" };
    case "navegar": {
      const i: Obj = { cmd: "navegar", pagina: a.pagina ?? "" };
      if (esObj(a.parametros) && Object.keys(a.parametros).length) i.parametros = a.parametros;
      return i;
    }
    case "refrescar":
      return Array.isArray(a.fuentes) && a.fuentes.length ? { cmd: "refrescar", fuentes: a.fuentes } : { cmd: "refrescar" };
    default:
      return null;
  }
}

export const MIGRACION_0_3: Migracion = {
  desde: "0.2",
  hasta: "0.3",
  descripcion: "Acciones en línea → manejadores de evento y conexiones (al estilo Velneo)",
  migrar(entrada: AppCruda) {
    const avisos: string[] = [];
    for (const pag of entrada.paginas) {
      if (!esObj(pag.datos)) continue;
      const p = pag.datos;
      const manejadores: Obj = esObj(p.manejadores) ? p.manejadores : {};
      const conexiones: Obj[] = Array.isArray(p.conexiones) ? (p.conexiones as Obj[]) : [];
      const nuevo = (base: string, acciones: unknown, conexion: Obj) => {
        if (!Array.isArray(acciones) || acciones.length === 0) return;
        let id = base;
        for (let n = 2; id in manejadores; n++) id = `${base}_${n}`;
        const instrucciones = acciones.map(accionAInstruccion).filter((x): x is Obj => !!x);
        if (instrucciones.length < acciones.length) avisos.push(`${pag.fichero}: alguna acción de ${base} no se reconoció y se ha quitado`);
        manejadores[id] = { instrucciones };
        conexiones.push({ ...conexion, manejador: id });
      };
      const visitar = (n: unknown) => {
        if (!esObj(n)) return;
        const id = typeof n.id === "string" ? n.id : "nodo";
        if (esObj(n.eventos)) {
          for (const [senal, acciones] of Object.entries(n.eventos)) nuevo(idManejadorPara(id, senal), acciones, { control: id, senal });
          delete n.eventos;
        }
        const props = esObj(n.props) ? n.props : null;
        if (props && n.tipo === "formulario") {
          for (const senal of ["alGuardar", "alEliminar"]) {
            if (senal in props) {
              nuevo(idManejadorPara(id, senal), props[senal], { control: id, senal });
              delete props[senal];
            }
          }
        }
        if (props && n.tipo === "rejilla" && Array.isArray(props.accionesFila)) {
          for (const a of props.accionesFila) {
            if (!esObj(a)) continue;
            if ("alPulsar" in a) {
              nuevo(idManejadorPara(id, String(a.id ?? "accion")), a.alPulsar, { control: id, subcontrol: a.id, senal: "alPulsar" });
              delete a.alPulsar;
            }
          }
        }
        if (Array.isArray(n.hijos)) n.hijos.forEach(visitar);
      };
      visitar(p.raiz);
      if (Object.keys(manejadores).length) p.manejadores = manejadores;
      if (conexiones.length) p.conexiones = conexiones;
    }
    return { app: entrada, avisos };
  },
};

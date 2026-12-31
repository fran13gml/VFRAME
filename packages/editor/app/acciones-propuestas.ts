"use server";
/**
 * Propuestas de cambio (EQUIPO-Y-NEGOCIO.md §10, E3a): crear, guardar en modo propuesta, revisar, fusionar y descartar.
 * La app principal solo cambia al fusionar. Solo definición, nunca datos de negocio.
 */
import { accion } from "@/lib/sesion";
import { actualizarPropuesta, appConPropuesta, fusionarPropuesta, idPropuesta, migrarApp, leerDoc, nuevaPropuesta, resumirCambios, VERSION_MODELO, type AppJson, type Choque, type Elecciones, type Propuesta } from "@velneo-builder/modelo";
import { almacenes } from "@/lib/almacenes";
import { autorEditor } from "@/lib/autor";
import { diarioActivo } from "@/lib/diario";
import { estructuraRota, guardarPrincipal, limpiarInfo, type InfoGuardado } from "@/lib/guardar";

type Crudo = Record<string, unknown>;
export type Resultado<T = object> = ({ ok: true } & T) | { ok: false; mensaje: string };

/** Resumen para la lista. */
export interface ResumenPropuesta {
  id: string;
  titulo: string;
  nota?: string;
  autor: string;
  creada: string;
  actualizada: string;
  estado: Propuesta["estado"];
  docs: string[];
  aprobadaPor?: string;
  fusionada?: string;
}

const resumen = (p: Propuesta): ResumenPropuesta => ({
  id: p.id,
  titulo: p.titulo,
  ...(p.nota ? { nota: p.nota } : {}),
  autor: p.autor,
  creada: p.creada,
  actualizada: p.actualizada,
  estado: p.estado,
  docs: Object.keys(p.docs),
  ...(p.aprobadaPor ? { aprobadaPor: p.aprobadaPor } : {}),
  ...(p.fusionada ? { fusionada: p.fusionada } : {}),
});

const error = (e: unknown) => ({ ok: false as const, mensaje: e instanceof Error ? e.message : String(e) });
async function principal(id: string): Promise<AppJson> {
  const d = await almacenes().app(id).definicion.cargar();
  return { app: d.app, paginas: d.paginas };
}
/** Una propuesta escrita con un formato anterior se migra al leerla, igual que la app. */
function migrada(p: Propuesta): Propuesta {
  if (p.modelo === VERSION_MODELO) return p;
  const m = (docs: Record<string, Crudo | null>) => {
    const paginas = Object.entries(docs).filter(([doc, v]) => doc !== "app" && v) as [string, Crudo][];
    const r = migrarApp({ app: { ...(docs.app ?? {}), modelo: p.modelo ?? "0.1" }, paginas: paginas.map(([, v]) => ({ fichero: `paginas/${String(v.id)}.json`, datos: v })) });
    if (r.error) throw new Error(`No se puede migrar la propuesta: ${r.error}`);
    const out: Record<string, Crudo | null> = { ...docs };
    if (docs.app) out.app = r.app.app as Crudo;
    paginas.forEach(([doc], i) => (out[doc] = r.app.paginas[i]!.datos as Crudo));
    return out;
  };
  return { ...p, modelo: VERSION_MODELO, base: m(p.base), docs: m(p.docs) };
}
async function leerAbierta(id: string, pid: string): Promise<Propuesta> {
  const p = await almacenes().app(id).propuestas.leer(pid);
  if (!p) throw new Error("Esa propuesta no existe");
  return migrada(p);
}

export const accionListarPropuestas = accion("lectura", async function accionListarPropuestas(id: string): Promise<{ propuestas: ResumenPropuesta[]; proteger: boolean; yo: string }> {
  const [ps, a] = await Promise.all([almacenes().app(id).propuestas.listar(), almacenes().app(id).equipo.leer()]);
  return { propuestas: ps.map(resumen), proteger: a.proteger, yo: autorEditor() };
});

/** La propuesta y la app principal tal como está ahora (para revisarla en el navegador). */
export const accionLeerPropuesta = accion("lectura", async function accionLeerPropuesta(id: string, pid: string): Promise<Resultado<{ propuesta: Propuesta; principal: AppJson }>> {
  try {
    const [propuesta, app] = await Promise.all([leerAbierta(id, pid), principal(id)]);
    return { ok: true, propuesta, principal: app };
  } catch (e) {
    return error(e);
  }
});

/** Nueva propuesta; con `app` y `paginas`, nace con esos cambios (p. ej. los que no se pudieron guardar en una app protegida). */
export const accionCrearPropuesta = accion("editor", async function accionCrearPropuesta(
  id: string,
  titulo: string,
  nota = "",
  app?: Crudo,
  paginas?: Crudo[],
  /**
   * Desde qué versión se hicieron esos cambios. Si otra persona guardó entretanto, es la de ANTES de lo suyo: así la
   * fusión a tres bandas respeta sus cambios en vez de deshacerlos (NUBE-MINIMA.md §7.4).
   */
  base?: { app: Crudo; paginas: Crudo[] },
): Promise<Resultado<{ propuesta: ResumenPropuesta }>> {
  try {
    const cuando = new Date().toISOString();
    let p = nuevaPropuesta(idPropuesta(cuando), String(titulo).slice(0, 120), autorEditor(), cuando, String(nota).slice(0, 2000));
    if (app && paginas) {
      const rota = estructuraRota(app, paginas);
      if (rota) return { ok: false, mensaje: rota };
      p = actualizarPropuesta(p, await principal(id), { app, paginas }, cuando);
      if (base) {
        const desde: AppJson = { app: base.app, paginas: base.paginas };
        p = { ...p, base: Object.fromEntries(Object.keys(p.docs).map((doc) => [doc, leerDoc(desde, doc)])) };
      }
    }
    await almacenes().app(id).propuestas.guardar(p);
    return { ok: true, propuesta: resumen(p) };
  } catch (e) {
    return error(e);
  }
});

/** Guardar en modo propuesta: la app principal no se toca. Queda en el diario, marcado con la propuesta. */
export const accionGuardarPropuesta = accion("editor", async function accionGuardarPropuesta(id: string, pid: string, app: Crudo, paginas: Crudo[], info: InfoGuardado = {}): Promise<Resultado<{ momento: string }>> {
  try {
    const rota = estructuraRota(app, paginas);
    if (rota) return { ok: false, mensaje: rota };
    const p = await leerAbierta(id, pid);
    if (p.estado !== "abierta") return { ok: false, mensaje: `La propuesta está ${p.estado}: ya no se puede cambiar` };
    const base = await principal(id);
    const antes = appConPropuesta(base, p);
    const momento = new Date().toISOString();
    const nueva = actualizarPropuesta(p, base, { app, paginas }, momento);
    await almacenes().app(id).propuestas.guardar(nueva);
    if (diarioActivo())
      try {
        const cambios = resumirCambios(antes, { app, paginas });
        if (cambios.length) await almacenes().app(id).diario.anotar({ v: 1, cuando: momento, autor: autorEditor(), cambios, ...limpiarInfo({ ...info, propuesta: pid }) });
      } catch {
        /* informativo */
      }
    return { ok: true, momento };
  } catch (e) {
    return error(e);
  }
});

/**
 * Fusionar: la propuesta entra en la app principal tal como está ahora, a tres bandas. Cada choque tiene que estar
 * elegido; si falta alguno, se devuelven los choques y no se escribe nada. Aprueba quien fusiona (puede ser el autor).
 */
export const accionFusionarPropuesta = accion("editor", async function accionFusionarPropuesta(id: string, pid: string, elecciones: Elecciones = {}, salud?: number): Promise<Resultado<{ cambiados: string[] }> | { ok: false; mensaje: string; choques: Choque[] }> {
  try {
    const p = await leerAbierta(id, pid);
    if (p.estado !== "abierta") return { ok: false, mensaje: `La propuesta está ${p.estado}` };
    // Se fusiona sobre lo que hay ahora y se guarda sobre esas mismas revisiones: si alguien guarda justo entre medias, no se pisa.
    const ahora = await almacenes().app(id).definicion.cargar();
    const r = fusionarPropuesta({ app: ahora.app, paginas: ahora.paginas }, p, elecciones);
    const sinElegir = r.choques.filter((c) => !(c.clave in elecciones));
    if (sinElegir.length) return { ok: false, mensaje: `Hay ${sinElegir.length} choque${sinElegir.length === 1 ? "" : "s"} sin elegir`, choques: r.choques };
    const yo = autorEditor();
    if (r.cambiados.length) {
      const g = await guardarPrincipal(id, r.app.app, r.app.paginas, {
        etiquetas: [`Fusiona la propuesta «${p.titulo}» de ${p.autor} (aprobada por ${yo})`],
        ...(typeof salud === "number" ? { salud } : {}),
      }, ahora.revisiones);
      if (!g.ok) return { ok: false, mensaje: g.conflicto ? "Alguien ha guardado la app mientras fusionabas: vuelve a revisar la propuesta" : `No se fusiona: ${g.mensaje}` };
    }
    await almacenes().app(id).propuestas.guardar({ ...p, estado: "fusionada", aprobadaPor: yo, fusionada: new Date().toISOString() });
    return { ok: true, cambiados: r.cambiados };
  } catch (e) {
    return error(e);
  }
});

export const accionDescartarPropuesta = accion("editor", async function accionDescartarPropuesta(id: string, pid: string): Promise<Resultado> {
  try {
    const p = await leerAbierta(id, pid);
    if (p.estado !== "abierta") return { ok: false, mensaje: `La propuesta está ${p.estado}` };
    await almacenes().app(id).propuestas.guardar({ ...p, estado: "descartada", descartadaPor: autorEditor(), actualizada: new Date().toISOString() });
    return { ok: true };
  } catch (e) {
    return error(e);
  }
});

export const accionProtegerApp = accion("propietario", async function accionProtegerApp(id: string, proteger: boolean): Promise<Resultado> {
  try {
    const eq = almacenes().app(id).equipo;
    await eq.guardar({ ...(await eq.leer()), proteger: !!proteger });
    return { ok: true };
  } catch (e) {
    return error(e);
  }
});

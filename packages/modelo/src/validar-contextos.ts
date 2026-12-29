/**
 * Validación de los contextos de datos y de la lógica de negocio (CONTEXTOS-DATOS.md §5, §10.6).
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import type { App, Nodo, Pagina } from "./esquemas.js";
import { camposFijados, contextosDePagina, pendientesContexto } from "./contextos.js";

type P = { donde: string; mensaje: string; nivel: "error" | "aviso" };

export function validarContextos(app: App, esquema: EsquemaLock | null, paginas: readonly Pagina[]): P[] {
  const out: P[] = [];
  const ctxs = app.contextos ?? {};
  for (const [id, c] of Object.entries(ctxs)) {
    const d = `app.json › contextos › ${id}`;
    if (!esquema) continue;
    const t = esquema.tablas.find((x) => x.id === c.tabla);
    if (!t) {
      out.push({ donde: d, mensaje: `La tabla ${c.tabla} no existe en el esquema`, nivel: "error" });
      continue;
    }
    const pend = pendientesContexto(c, esquema);
    const existe = (campo: string) => t.campos.some((x) => x.id === campo) || pend.campoNuevo.includes(campo);
    for (const f of c.filtros) if (!existe(f.campo)) out.push({ donde: `${d} › filtros`, mensaje: `El campo ${f.campo} no existe en ${c.tabla}`, nivel: "error" });
    for (const k of Object.keys(c.alta)) if (!existe(k)) out.push({ donde: `${d} › alta`, mensaje: `El campo ${k} no existe en ${c.tabla}`, nivel: "error" });
    for (const k of [...c.campos.importan, ...c.campos.sobran]) if (!existe(k)) out.push({ donde: `${d} › campos`, mensaje: `El campo ${k} no existe en ${c.tabla}`, nivel: "aviso" });
    if (c.carga && !esquema.busquedas.some((b) => b.id === c.carga!.busqueda)) out.push({ donde: `${d} › carga`, mensaje: `La búsqueda ${c.carga.busqueda} no existe`, nivel: "error" });
    for (const campo of pend.campoNuevo) out.push({ donde: d, mensaje: `Espera a Velneo: falta el campo ${c.tabla}.${campo}. Mientras, sus páginas no ven ningún registro (pestaña Contextos: los pasos)`, nivel: "aviso" });
    for (const campo of pend.valores) out.push({ donde: d, mensaje: `Revisa: falta elegir el valor de ${campo} para «${c.nombre}» (pestaña Contextos)`, nivel: "aviso" });
    if (!c.filtros.length && !c.carga) out.push({ donde: d, mensaje: `«${c.nombre}» no filtra nada: ve toda la tabla`, nivel: "aviso" });
  }
  // Páginas: los que nombran existen; uno por tabla; los campos fijados no se editan.
  for (const p of paginas) {
    const d = `${p.tipo === "formulario" ? "formularios" : "paginas"}/${p.id}.json`;
    for (const id of p.contextos ?? []) if (!ctxs[id]) out.push({ donde: `${d} › contextos`, mensaje: `El contexto ${id} no existe`, nivel: "error" });
    const usados = contextosDePagina(app, p);
    const porTabla = new Map<string, string[]>();
    for (const id of usados) porTabla.set(ctxs[id]!.tabla, [...(porTabla.get(ctxs[id]!.tabla) ?? []), id]);
    for (const [tabla, ids] of porTabla) if (ids.length > 1) out.push({ donde: `${d} › contextos`, mensaje: `Dos contextos de ${tabla} en la misma página (${ids.join(", ")}): solo puede haber uno por tabla`, nivel: "error" });
    // Campos que fija el contexto, editables en una ficha de su tabla.
    const fijadosPorTabla = new Map(usados.map((id) => [ctxs[id]!.tabla, new Set(camposFijados(ctxs[id]!))]));
    const tablaFicha = (n: Nodo): string | null => {
      const f = (n.props as { fuente?: string } | undefined)?.fuente;
      const fu = f ? p.fuentes[f] : undefined;
      return fu && fu.tipo === "registro" ? fu.tabla : null;
    };
    const ver = (n: Nodo, tabla: string | null) => {
      const t = n.tipo === "formulario" ? tablaFicha(n) : tabla;
      const campo = (n.props as { campo?: unknown } | undefined)?.campo;
      if (t && typeof campo === "string" && n.tipo !== "etiqueta" && fijadosPorTabla.get(t)?.has(campo) && n.soloLecturaSi !== "true")
        out.push({ donde: `${d} › ${n.id}`, mensaje: `${campo} lo pone el contexto: el usuario no puede cambiarlo (sale de solo lectura)`, nivel: "aviso" });
      for (const h of n.hijos ?? []) ver(h, t);
    };
    ver(p.raiz, null);
  }
  for (const [id, l] of Object.entries(app.listas ?? {})) {
    if (!l.contexto) continue;
    const c = ctxs[l.contexto];
    if (!c) out.push({ donde: `app.json › listas › ${id}`, mensaje: `El contexto ${l.contexto} no existe`, nivel: "error" });
    else if (c.tabla !== l.tabla) out.push({ donde: `app.json › listas › ${id}`, mensaje: `El contexto ${l.contexto} es de ${c.tabla} y la lista de ${l.tabla}`, nivel: "error" });
  }
  return out;
}

export function validarLogica(app: App, esquema: EsquemaLock | null): P[] {
  const out: P[] = [];
  const ids = new Set<string>();
  const reglas = app.logica ?? [];
  reglas.forEach((r, i) => {
    const d = `app.json › logica › ${r.id}`;
    if (ids.has(r.id)) out.push({ donde: d, mensaje: `Regla repetida: ${r.id}`, nivel: "error" });
    ids.add(r.id);
    const c = r.ambito.contexto ? app.contextos?.[r.ambito.contexto] : undefined;
    if (r.ambito.contexto && !c) out.push({ donde: d, mensaje: `El contexto ${r.ambito.contexto} no existe`, nivel: "error" });
    if (r.ambito.rol && !app.roles.some((x) => x.id === r.ambito.rol)) out.push({ donde: d, mensaje: `El rol ${r.ambito.rol} no existe`, nivel: "error" });
    const tabla = r.ambito.tabla ?? c?.tabla;
    const t = tabla ? esquema?.tablas.find((x) => x.id === tabla) : undefined;
    if (r.ambito.tabla && esquema && !t) out.push({ donde: d, mensaje: `La tabla ${r.ambito.tabla} no existe`, nivel: "error" });
    const e = r.efecto;
    if (!e) return;
    const campos = e.tipo === "camposImportan" || e.tipo === "camposSobran" ? e.campos : e.tipo === "campoObligatorio" || e.tipo === "valorInicial" ? [e.campo] : e.tipo === "cargaInicial" ? e.filtros.map((f) => f.campo) : [];
    if (campos.length && !tabla) out.push({ donde: d, mensaje: "Una regla sobre campos necesita su tabla (o un contexto)", nivel: "error" });
    if (t) for (const campo of campos) if (!t.campos.some((x) => x.id === campo)) out.push({ donde: d, mensaje: `El campo ${campo} no existe en ${t.id}`, nivel: "error" });
    // Contradicciones: obligatorio y que sobra en la misma tabla.
    if (e.tipo === "campoObligatorio")
      for (const o of reglas.slice(i + 1).concat(reglas.slice(0, i)))
        if (o.efecto?.tipo === "camposSobran" && o.efecto.campos.includes(e.campo) && (o.ambito.tabla ?? app.contextos?.[o.ambito.contexto ?? ""]?.tabla) === tabla)
          out.push({ donde: d, mensaje: `Choca con «${o.texto}»: ${e.campo} es obligatorio y sobra a la vez`, nivel: "aviso" });
    if (e.tipo === "requiereVelneo" && !(e.objeto && esquema?.procesos.some((x) => x.id === e.objeto))) out.push({ donde: d, mensaje: `Pendiente en Velneo: ${e.que}`, nivel: "aviso" });
  });
  return out;
}

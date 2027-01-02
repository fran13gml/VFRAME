/**
 * Validador de los correos (`app.json › correos`): el rol del cartero, la bandeja de salida en el esquema, y en
 * cada plantilla su tabla, sus fórmulas (#CAMPO de su tabla, datos.X; nada de sesión ni de página) y el informe
 * adjunto con sus parámetros.
 */
import { dependencias } from "../formulas/index.js";
import { CorreosApp, type PlantillaCorreo } from "./esquema.js";
import { ErrorCorreo, formulasDeTexto } from "./plantilla.js";

type Nivel = "error" | "aviso";
export interface ProblemaCorreo {
  donde: string;
  mensaje: string;
  nivel: Nivel;
}

interface EsquemaMin {
  tablas: { id: string; campos: { id: string; enlace?: { tabla: string } | null }[] }[];
}
interface InformeMin {
  nombre?: string;
  roles?: string[];
  parametros?: Record<string, { obligatorio?: boolean; inicial?: string }>;
}

/** Los campos que debe tener la bandeja de salida. */
export const CAMPOS_COLA_CORREO = ["ID", "APP", "PLANTILLA", "PARA", "CC", "CCO", "TABLA", "CLAVE", "DATOS", "ESTADO", "INTENTOS", "PROX_TIM", "ERROR", "ORIGEN", "ALT_TIM", "ENV_TIM"] as const;

export function validarCorreos(crudo: unknown, esquema: EsquemaMin | null, roles: readonly string[], informes: Record<string, unknown> | undefined): ProblemaCorreo[] {
  const out: ProblemaCorreo[] = [];
  if (crudo === undefined) return out;
  const d = "app.json › correos";
  const p = (donde: string, mensaje: string, nivel: Nivel = "error") => out.push({ donde: donde ? `${d} › ${donde}` : d, mensaje, nivel });
  const r = CorreosApp.safeParse(crudo);
  if (!r.success) {
    for (const i of r.error.issues) p(i.path.join(" › "), i.message);
    return out;
  }
  const c = r.data;
  const rol = c.rol ?? roles[0];
  if (c.rol && !roles.includes(c.rol)) p("rol", `El rol ${c.rol} no existe`);
  const tabla = (t: string) => esquema?.tablas.find((x) => x.id === t);
  if (esquema) {
    const cola = tabla(c.tabla);
    if (!cola) p("tabla", `La bandeja de salida ${c.tabla} no está en el esquema: créala («Preparar Velneo») y «Actualizar esquema»`, "aviso");
    else {
      const faltan = CAMPOS_COLA_CORREO.filter((x) => !cola.campos.some((y) => y.id === x));
      if (faltan.length) p("tabla", `A ${c.tabla} le faltan campos: ${faltan.join(", ")}`);
    }
  }
  const campoExiste = (t: string | undefined, ruta: string) => {
    const te = t ? tabla(t) : undefined;
    if (!te) return true;
    const [primero, ...resto] = ruta.split(".");
    const x = te.campos.find((y) => y.id === primero);
    return !!x && (!resto.length || !!x.enlace);
  };

  for (const [id, pl] of Object.entries(c.plantillas)) {
    const dp = `plantillas › ${id}`;
    if (pl.tabla && esquema && !tabla(pl.tabla)) p(`${dp} › tabla`, `La tabla ${pl.tabla} no existe o no tiene acceso web`);
    const revisar = (donde: string, texto: string | undefined) => {
      let fs;
      try {
        fs = formulasDeTexto(texto);
      } catch (e) {
        return p(`${dp} › ${donde}`, e instanceof ErrorCorreo ? e.message : String(e));
      }
      for (const f of fs) revisarFormula(donde, f, pl);
    };
    const revisarFormula = (donde: string, f: ReturnType<typeof formulasDeTexto>[number], pl: PlantillaCorreo) => {
      const dd = `${dp} › ${donde}`;
      if (!f.ok) return p(dd, `Fórmula con error en «${f.texto}»: ${f.error.message}`);
      const dep = dependencias(f.arbol);
      for (const v of dep.variables) p(dd, `$${v}: el correo no tiene sesión. Pásalo en DATOS (datos.${v.toLowerCase()})`);
      for (const x of dep.campos) {
        if (!pl.tabla) p(dd, `#${x}: la plantilla no dice de qué tabla es el registro (tabla)`);
        else if (!campoExiste(pl.tabla, x)) p(dd, `${pl.tabla}.${x} no existe${x.includes(".") ? " (o no es un puntero a otra tabla)" : ""}`);
      }
      for (const x of dep.contexto) if (x.split(".")[0] !== "datos") p(dd, `«${x}» no se conoce en un correo (usa #CAMPO o datos.X)`);
    };
    revisar("asunto", pl.asunto);
    revisar("cuerpo", pl.cuerpo);
    revisar("responderA", pl.responderA);
    if (pl.adjunto) {
      const da = `${dp} › adjunto`;
      revisar("adjunto › nombre", pl.adjunto.nombre);
      for (const [k, f] of Object.entries(pl.adjunto.parametros)) revisar(`adjunto › parametros › ${k}`, `{{ ${f} }}`);
      const inf = informes?.[pl.adjunto.informe] as InformeMin | undefined;
      if (!inf) p(da, `El informe ${pl.adjunto.informe} no existe`);
      else {
        for (const k of Object.keys(pl.adjunto.parametros)) if (!inf.parametros?.[k]) p(da, `El informe no tiene el parámetro ${k}`);
        for (const [k, prm] of Object.entries(inf.parametros ?? {})) if (prm.obligatorio && prm.inicial === undefined && !(k in pl.adjunto.parametros)) p(da, `Falta el parámetro obligatorio ${k} del informe`);
        if (rol && inf.roles?.length && !inf.roles.includes(rol)) p(da, `El rol del cartero (${rol}) no puede ver el informe ${pl.adjunto.informe}`);
      }
    }
  }
  return out;
}

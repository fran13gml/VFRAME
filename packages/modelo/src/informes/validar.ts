/**
 * Validador de los informes (`app.json › informes`): formato, fuentes contra el esquema, fórmulas y su contexto,
 * variables, estilos, roles y maquetación (elementos que se salen de su banda, que se solapan, página sin sitio).
 */
import { compilarFormula, dependencias } from "../formulas/index.js";
import { bandasDe, expandirTabla } from "./expandir.js";
import { Informe, medidasPagina, type FuenteInforme } from "./esquema.js";

type Nivel = "error" | "aviso";
export interface ProblemaInforme {
  donde: string;
  mensaje: string;
  nivel: Nivel;
}

interface EsquemaMin {
  tablas: { id: string; campos: { id: string; enlace?: { tabla: string } | null }[] }[];
  busquedas: { id: string }[];
  procesos?: { id: string }[];
}

export const RAICES_INFORME = ["param", "var", "datos", "grupo", "usuario", "linea"] as const;
const EPS = 0.05;

const tablaDe = (f: FuenteInforme): string | null => (f.tipo === "lista" || f.tipo === "registro" ? f.tabla : f.tipo === "busqueda" ? (f.tabla ?? null) : null);

export function validarInformes(informes: Record<string, unknown> | undefined, esquema: EsquemaMin | null, roles: readonly string[]): ProblemaInforme[] {
  const out: ProblemaInforme[] = [];
  for (const [id, crudo] of Object.entries(informes ?? {})) {
    const d = `app.json › informes › ${id}`;
    const p = (donde: string, mensaje: string, nivel: Nivel = "error") => out.push({ donde: donde ? `${d} › ${donde}` : d, mensaje, nivel });
    if (!/^[a-z][a-zA-Z0-9_]*$/.test(id)) p("", "id: minúscula inicial, letras, números y _");
    const r = Informe.safeParse(crudo);
    if (!r.success) {
      for (const i of r.error.issues) p(i.path.join(" › "), i.message);
      continue;
    }
    const original = r.data;
    if (original.tabla && (original.bandas.detalle?.length || original.bandas.cabeceraColumnas))
      p("tabla", "Usa la tabla o tus propias bandas de detalle y cabecera de columnas, no las dos: la tabla las crearía de nuevo", "aviso");
    const inf = expandirTabla(original);
    const tabla = (t: string | null) => (t && esquema ? esquema.tablas.find((x) => x.id === t) : undefined);
    const campoExiste = (t: string | null, ruta: string) => {
      const te = tabla(t);
      if (!te) return true; // sin esquema o sin tabla conocida no se puede comprobar
      const [primero, ...resto] = ruta.split(".");
      const c = te.campos.find((x) => x.id === primero);
      return !!c && (!resto.length || !!c.enlace);
    };

    // Roles
    for (const rol of inf.roles ?? []) if (!roles.includes(rol)) p("roles", `El rol ${rol} no existe`);

    // Datos
    for (const [fid, f] of Object.entries(inf.datos)) {
      const df = `datos › ${fid}`;
      if (esquema) {
        const t = tablaDe(f);
        if (t && !tabla(t)) p(df, `La tabla ${t} no existe o no tiene acceso web`);
        if (f.tipo === "busqueda" && !esquema.busquedas.some((b) => b.id === f.busqueda)) p(df, `La búsqueda ${f.busqueda} no existe o no tiene acceso web`);
        if (f.tipo === "proceso" && esquema.procesos && !esquema.procesos.some((x) => x.id === f.proceso)) p(df, `El proceso ${f.proceso} no existe o no tiene acceso web`);
        if (f.tipo === "lista") {
          for (const x of f.filtros) if (!campoExiste(f.tabla, x.campo)) p(df, `Filtro por ${f.tabla}.${x.campo}, que no existe`);
          for (const o of f.orden) if (!campoExiste(f.tabla, o.replace(/^-/, ""))) p(df, `Orden por ${f.tabla}.${o.replace(/^-/, "")}, que no existe`);
        }
        if (f.tipo === "busqueda" && !f.tabla) p(df, "Búsqueda sin tabla: los campos (#CAMPO) no se pueden comprobar ni se aplican las reglas de datos", "aviso");
      }
    }
    const recorre = inf.recorre ? inf.datos[inf.recorre] : undefined;
    if (inf.recorre && !recorre) p("recorre", `La fuente ${inf.recorre} no existe en «datos»`);
    if (recorre?.tipo === "registro") p("recorre", `${inf.recorre} es un registro: el detalle recorre una lista, una búsqueda o un proceso que dé una lista`);
    const tablaFila = recorre ? tablaDe(recorre) : null;
    if (!inf.recorre && ((inf.bandas.detalle?.length ?? 0) > 0 || inf.grupos.length)) p("recorre", "Hay detalle o grupos pero no se dice qué fuente se recorre");

    // Fórmulas: compilan, su contexto existe y los campos son de la tabla que se recorre.
    const grupos = new Set(inf.grupos.map((g) => g.id));
    const variables = inf.variables;
    const porPagina = new Set(Object.entries(variables).filter(([, v]) => "calculo" in v && v.reinicio === "pagina").map(([k]) => k));
    const revisar = (donde: string, texto: string | undefined, o: { campos?: boolean; enPagina?: boolean } = {}) => {
      if (texto === undefined) return;
      const f = compilarFormula(texto);
      if (!f.ok) return p(donde, `Fórmula con error: ${f.error.message}`);
      const dep = dependencias(f.arbol);
      for (const c of dep.campos) {
        if (o.campos === false) p(donde, `#${c}: aquí no hay fila en curso`);
        else if (!inf.recorre) p(donde, `#${c}: el informe no recorre ninguna fuente (usa datos.<fuente>.${c})`);
        else if (!campoExiste(tablaFila, c)) p(donde, `${tablaFila}.${c} no existe${c.includes(".") ? " (o no es un puntero a otra tabla)" : ""}`);
      }
      for (const c of dep.contexto) {
        const [raiz, nombre] = c.split(".");
        if (!RAICES_INFORME.includes(raiz as (typeof RAICES_INFORME)[number])) {
          p(donde, `«${c}» no se conoce en un informe (usa ${RAICES_INFORME.join(", ")})`);
          continue;
        }
        if (raiz === "param" && nombre && !inf.parametros[nombre]) p(donde, `El parámetro ${nombre} no existe`);
        if (raiz === "datos" && nombre && !inf.datos[nombre]) p(donde, `La fuente ${nombre} no existe en «datos»`);
        if (raiz === "grupo" && nombre && !grupos.has(nombre)) p(donde, `El grupo ${nombre} no existe`);
        if (raiz === "var" && nombre) {
          if (!variables[nombre]) p(donde, `La variable ${nombre} no existe`);
          else if (porPagina.has(nombre) && !(o.enPagina && /^\s*var\.[a-zA-Z0-9_]+\s*$/.test(texto)))
            p(donde, `${nombre} se calcula por página: solo puede ir sola en un texto de la cabecera o el pie de página`);
        }
      }
    };

    for (const [k, prm] of Object.entries(inf.parametros)) revisar(`parametros › ${k} › inicial`, prm.inicial, { campos: false });
    for (const [fid, f] of Object.entries(inf.datos)) {
      const df = `datos › ${fid}`;
      if (f.tipo === "lista") for (const x of f.filtros) for (const v of Array.isArray(x.valor) ? x.valor : [x.valor]) if (typeof v === "string") revisar(df, v, { campos: false });
      if (f.tipo === "registro" && typeof f.clave === "string") revisar(df, f.clave, { campos: false });
      if (f.tipo === "busqueda" || f.tipo === "proceso") for (const v of Object.values(f.variables)) if (typeof v === "string") revisar(df, v, { campos: false });
    }
    const ordenVars = Object.keys(variables);
    for (const [k, v] of Object.entries(variables)) {
      const dv = `variables › ${k}`;
      const texto = "formula" in v ? v.formula : v.de;
      revisar(dv, texto);
      if ("calculo" in v) {
        if (v.reinicio.startsWith("grupo:") && !grupos.has(v.reinicio.slice(6))) p(dv, `Se reinicia con el grupo ${v.reinicio.slice(6)}, que no existe`);
        if (v.calculo !== "cuenta" && !v.de) p(dv, `«${v.calculo}» necesita qué acumular (de)`);
      }
      // Una variable por fila (o lo que acumula otra) solo usa variables por fila declaradas antes.
      if (texto) {
        const f = compilarFormula(texto);
        if (f.ok)
          for (const c of dependencias(f.arbol).contexto) {
            const [raiz, nombre] = c.split(".");
            if (raiz !== "var" || !nombre || !variables[nombre]) continue;
            if ("calculo" in variables[nombre]!) p(dv, `Usa ${nombre}, que es un total: por fila solo se usan variables por fila`);
            else if (ordenVars.indexOf(nombre) >= ordenVars.indexOf(k) && "formula" in v) p(dv, `Usa ${nombre}, que va después (o es ella misma): ponla antes`);
          }
      }
    }
    inf.grupos.forEach((g, i) => revisar(`grupos › ${i} › por`, g.por));
    const ids = new Set<string>();
    for (const g of inf.grupos) {
      if (ids.has(g.id)) p("grupos", `Grupo repetido: ${g.id}`);
      ids.add(g.id);
    }

    // Bandas: estilos, fórmulas, maquetación.
    const { ancho, alto } = medidasPagina(inf.pagina);
    const [mA, mD, mB, mI] = inf.pagina.margenes;
    const util = ancho - mI - mD;
    const fijas = (inf.bandas.cabeceraPagina?.alto ?? 0) + (inf.bandas.piePagina?.alto ?? 0);
    if (mA + mB + fijas >= alto - 10) p("pagina", `Márgenes, cabecera y pie de página ocupan ${mA + mB + fijas} mm de ${alto}: no queda sitio para el contenido`);
    const origenTabla = !!original.tabla;
    for (const { donde, banda } of bandasDe(inf)) {
      const enPagina = donde.endsWith("cabeceraPagina") || donde.endsWith("piePagina");
      const sinFila = donde.endsWith("titulo") || enPagina || donde.endsWith("sinDatos");
      revisar(`${donde} › visibleSi`, banda.visibleSi, sinFila && !inf.recorre ? { campos: false } : {});
      const vistos = new Set<string>();
      const textos: { id: string; x: number; y: number; ancho: number; alto: number }[] = [];
      banda.elementos.forEach((e, i) => {
        const de = `${donde} › elementos › ${i}`;
        if (vistos.has(e.id)) p(de, `Elemento repetido en la banda: ${e.id}`);
        vistos.add(e.id);
        if (e.estilo && !inf.estilos[e.estilo]) p(de, `El estilo ${e.estilo} no existe`);
        const o = { ...(sinFila && !inf.recorre ? { campos: false } : {}), enPagina };
        revisar(`${de} › visibleSi`, e.visibleSi, o);
        for (const s of e.estiloSi ?? []) revisar(`${de} › estiloSi`, s.si, o);
        if (e.tipo === "texto") {
          if (e.valor === undefined && e.texto === undefined) p(de, "Texto sin texto ni fórmula");
          revisar(`${de} › valor`, e.valor, o);
        }
        if (e.tipo === "numeroPagina" && !enPagina) p(de, "El número de página solo se puede poner en la cabecera o el pie de página");
        // Maquetación (lo que crea la tabla ya sale bien colocado).
        if (origenTabla && e.id.startsWith("tabla_")) return;
        if (e.y + e.alto > banda.alto + EPS && !(e.tipo === "linea" && e.alto === 0 && Math.abs(e.y - banda.alto) <= EPS)) p(de, `«${e.id}» se sale por abajo de su banda (${(e.y + e.alto).toFixed(1)} de ${banda.alto} mm)`, "aviso");
        if (e.x + e.ancho > util + EPS) p(de, `«${e.id}» se sale por la derecha (${(e.x + e.ancho).toFixed(1)} de ${util.toFixed(1)} mm útiles)`, "aviso");
        if (e.tipo === "texto") textos.push(e);
      });
      for (let a = 0; a < textos.length; a++)
        for (let b = a + 1; b < textos.length; b++) {
          const x = textos[a]!;
          const y = textos[b]!;
          const sx = Math.min(x.x + x.ancho, y.x + y.ancho) - Math.max(x.x, y.x);
          const sy = Math.min(x.y + x.alto, y.y + y.alto) - Math.max(x.y, y.y);
          if (sx > 0.5 && sy > 0.5) p(donde, `«${x.id}» y «${y.id}» se solapan`, "aviso");
        }
    }
  }
  return out;
}

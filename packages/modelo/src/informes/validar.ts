/**
 * Validador de los informes (`app.json › informes`): formato, fuentes contra el esquema, fórmulas y su contexto,
 * variables, estilos, roles y maquetación (elementos que se salen de su banda, que se solapan, página sin sitio).
 */
import { compilarFormula, dependencias } from "../formulas/index.js";
import { bandasDe, expandirTabla, listasDe } from "./expandir.js";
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

export const RAICES_INFORME = ["param", "var", "datos", "grupo", "usuario", "linea", "padre"] as const;
const EPS = 0.05;

const tablaDe = (f: FuenteInforme): string | null => (f.tipo === "lista" || f.tipo === "registro" ? f.tabla : f.tipo === "busqueda" ? (f.tabla ?? null) : null);

export function validarInformes(informes: Record<string, unknown> | undefined, esquema: EsquemaMin | null, roles: readonly string[], contextos?: readonly string[]): ProblemaInforme[] {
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
    // Personalización por el usuario final: solo sobre lo que existe.
    const pz = inf.personalizable;
    if (pz) {
      const tFila = inf.recorre && inf.datos[inf.recorre] ? tablaDe(inf.datos[inf.recorre]!) : null;
      if (pz.columnas && !original.tabla) p("personalizable", "Columnas personalizables sin tabla: el usuario solo puede ocultar y ordenar las columnas de la tabla", "aviso");
      const esLista = inf.recorre && inf.datos[inf.recorre]?.tipo === "lista";
      if ((pz.filtros?.length || pz.orden?.length) && !esLista) p("personalizable", "Filtros y orden del usuario solo sobre una lista (la fuente que se recorre)");
      for (const c of [...(pz.filtros ?? []), ...(pz.orden ?? [])]) if (!campoExiste(tFila, c)) p("personalizable", `${tFila}.${c} no existe`);
      const fijos = new Set(bandasDe(inf).flatMap(({ banda }) => banda.elementos.filter((e) => e.tipo === "texto" && e.valor === undefined).map((e) => e.id)));
      for (const t of pz.textos ?? []) if (!fijos.has(t)) p("personalizable", `No hay un texto fijo con id ${t}`);
      for (const r of pz.compartir ?? []) if (!roles.includes(r)) p("personalizable", `El rol ${r} no existe`);
    }
    if (contextos) for (const c of inf.contextos ?? []) if (!contextos.includes(c)) p("contextos", `El contexto de datos ${c} no existe`);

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
    /** `lista`: la fórmula es de una lista dentro de una banda (#CAMPO de su fuente; padre.CAMPO si la banda tiene fila). */
    const revisar = (donde: string, texto: string | undefined, o: { campos?: boolean; enPagina?: boolean; lista?: { tabla: string | null; padre: boolean } } = {}) => {
      if (texto === undefined) return;
      const f = compilarFormula(texto);
      if (!f.ok) return p(donde, `Fórmula con error: ${f.error.message}`);
      const dep = dependencias(f.arbol);
      for (const c of dep.campos) {
        if (o.lista) {
          if (!campoExiste(o.lista.tabla, c)) p(donde, `${o.lista.tabla}.${c} no existe${c.includes(".") ? " (o no es un puntero a otra tabla)" : ""}`);
        } else if (o.campos === false) p(donde, `#${c}: aquí no hay fila en curso`);
        else if (!inf.recorre) p(donde, `#${c}: el informe no recorre ninguna fuente (usa datos.<fuente>.${c})`);
        else if (!campoExiste(tablaFila, c)) p(donde, `${tablaFila}.${c} no existe${c.includes(".") ? " (o no es un puntero a otra tabla)" : ""}`);
      }
      for (const c of dep.contexto) {
        const [raiz, nombre] = c.split(".");
        if (!RAICES_INFORME.includes(raiz as (typeof RAICES_INFORME)[number])) {
          p(donde, `«${c}» no se conoce en un informe (usa ${RAICES_INFORME.join(", ")})`);
          continue;
        }
        if (raiz === "padre") {
          if (!o.lista?.padre) p(donde, "padre.CAMPO solo vale en las columnas de una lista dentro de una banda con fila en curso");
          else if (nombre && !campoExiste(tablaFila, c.slice(6))) p(donde, `${tablaFila}.${c.slice(6)} no existe (padre)`);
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
    const etq = inf.pagina.etiquetas;
    if (etq) {
      const anchoRejilla = etq.columnas * etq.ancho + (etq.columnas - 1) * etq.separacionH;
      if (anchoRejilla > util + EPS) p("pagina › etiquetas", `${etq.columnas} columnas de ${etq.ancho} mm ocupan ${anchoRejilla.toFixed(1)} mm y el ancho útil es ${util.toFixed(1)} mm`);
      if (etq.filas) {
        const altoRejilla = etq.filas * etq.alto + (etq.filas - 1) * etq.separacionV;
        if (altoRejilla > alto - mA - mB - fijas + EPS) p("pagina › etiquetas", `${etq.filas} filas de ${etq.alto} mm ocupan ${altoRejilla.toFixed(1)} mm y el alto útil es ${(alto - mA - mB - fijas).toFixed(1)} mm`);
      }
      if (inf.grupos.length) p("grupos", "Es una hoja de etiquetas: los grupos no se pintan", "aviso");
      if (original.tabla) p("tabla", "Es una hoja de etiquetas: la tabla no se usa; diseña la etiqueta en el detalle", "aviso");
      if (!inf.bandas.detalle?.length) p("bandas", "Hoja de etiquetas sin detalle: el detalle es el diseño de cada etiqueta");
      revisar("pagina › etiquetas › empezarEn", etq.empezarEn, { campos: false });
      revisar("pagina › etiquetas › copias", etq.copias);
    }
    revisar("pagina › marcaAgua › valor", inf.pagina.marcaAgua?.valor, { campos: false });
    // Listas de otra fuente dentro de las bandas.
    const idsListas = new Set<string>();
    const vinculos = new Map<string, string>();
    for (const { donde, lista, conFila } of listasDe(inf)) {
      if (idsListas.has(lista.id)) p(donde, `Lista repetida: ${lista.id}`);
      idsListas.add(lista.id);
      const f = inf.datos[lista.fuente];
      if (!f) {
        p(donde, `La fuente ${lista.fuente} no existe en «datos»`);
        continue;
      }
      if (lista.fuente === inf.recorre) p(donde, `${lista.fuente} ya es lo que recorre el detalle: una lista dentro de una banda es para otra fuente`, "aviso");
      const tablaLista = tablaDe(f);
      if (lista.vinculo) {
        if (!conFila) p(`${donde} › vinculo`, "Esta banda no tiene fila en curso (título, resumen…): la lista no se puede vincular; quita el vínculo o ponla en el detalle o en un grupo");
        if (!campoExiste(tablaLista, lista.vinculo.campo)) p(`${donde} › vinculo`, `${tablaLista}.${lista.vinculo.campo} no existe`);
        revisar(`${donde} › vinculo › valor`, lista.vinculo.valor);
        const antes = vinculos.get(lista.fuente);
        if (antes && antes !== lista.vinculo.campo) p(`${donde} › vinculo`, `${lista.fuente} se vincula por ${antes} en otra lista: una fuente se vincula siempre por el mismo campo`);
        vinculos.set(lista.fuente, lista.vinculo.campo);
      }
      lista.tabla.columnas.forEach((c, i) => revisar(`${donde} › tabla › columnas › ${i}`, c.valor, { lista: { tabla: tablaLista, padre: conFila } }));
    }
    for (const [fuente, campo] of vinculos)
      if (listasDe(inf).some((x) => x.lista.fuente === fuente && !x.lista.vinculo)) p(`datos › ${fuente}`, `${fuente} se usa vinculada (por ${campo}) y sin vincular: usa dos fuentes`);

    const idsInformes = Object.keys(informes ?? {});
    const subParametros = (otro: string): Record<string, { obligatorio?: boolean }> | null => {
      const r = Informe.safeParse((informes ?? {})[otro]);
      return r.success ? r.data.parametros : null;
    };
    for (const { donde, banda } of bandasDe(inf)) {
      const conFilaB = !(donde.endsWith("titulo") || donde.endsWith("cabeceraPagina") || donde.endsWith("piePagina") || donde.endsWith("sinDatos") || donde.endsWith("resumen"));
      (banda.cruzadas ?? []).forEach((cz, j) => {
        const dc = `${donde} › cruzadas › ${j}`;
        const f = cz.fuente ? inf.datos[cz.fuente] : undefined;
        if (cz.fuente && !f) p(dc, `La fuente ${cz.fuente} no existe en «datos»`);
        if (!cz.fuente && !inf.recorre) p(dc, "La tabla cruzada no tiene filas: el informe no recorre ninguna fuente (pon su fuente)");
        const oc = cz.fuente ? { lista: { tabla: f ? tablaDe(f) : null, padre: conFilaB } } : {};
        revisar(`${dc} › filas`, cz.filas, oc);
        revisar(`${dc} › columnas`, cz.columnas, oc);
        revisar(`${dc} › valor`, cz.valor, oc);
        if (cz.calculo !== "cuenta" && !cz.valor) p(dc, `«${cz.calculo}» necesita el valor que se acumula`);
        if (etq && donde.includes("detalle")) p(dc, "En una hoja de etiquetas no se pintan tablas cruzadas", "aviso");
      });
      (banda.subinformes ?? []).forEach((si, j) => {
        const ds = `${donde} › subinformes › ${j}`;
        if (si.informe === id) return p(ds, "Un informe no puede contenerse a sí mismo");
        if (!idsInformes.includes(si.informe)) return p(ds, `El informe ${si.informe} no existe`);
        const prm = subParametros(si.informe);
        if (prm) {
          for (const k of Object.keys(si.parametros)) if (!prm[k]) p(ds, `El informe ${si.informe} no tiene el parámetro ${k}`);
          for (const [k, x] of Object.entries(prm)) if (x.obligatorio && !(k in si.parametros)) p(ds, `Falta el parámetro obligatorio ${k} del informe ${si.informe}`);
          // Bucle: el otro informe (o uno que contiene) contiene a este.
          const contiene = (otro: string, vistos: Set<string>): boolean => {
            if (vistos.has(otro)) return false;
            vistos.add(otro);
            const r = Informe.safeParse((informes ?? {})[otro]);
            if (!r.success) return false;
            return bandasDe(expandirTabla(r.data)).some(({ banda: b }) => (b.subinformes ?? []).some((x) => x.informe === id || contiene(x.informe, vistos)));
          };
          if (contiene(si.informe, new Set())) p(ds, `El informe ${si.informe} contiene (directa o indirectamente) a este: sería un bucle`);
        }
        for (const [k, f] of Object.entries(si.parametros)) revisar(`${ds} › parametros › ${k}`, f, conFilaB ? {} : { campos: false });
        if (etq && donde.includes("detalle")) p(ds, "En una hoja de etiquetas no se pintan subinformes", "aviso");
      });
    }
    for (const { donde, banda } of bandasDe(inf)) {
      const enPagina = donde.endsWith("cabeceraPagina") || donde.endsWith("piePagina");
      const enDetalle = donde.includes("detalle");
      if (etq && !enPagina && !enDetalle) p(donde, "Es una hoja de etiquetas: solo se pintan el detalle (cada etiqueta) y la cabecera y el pie de página", "aviso");
      if (etq && enDetalle && banda.crecer) p(donde, "En una etiqueta el texto no puede crecer: la etiqueta tiene un tamaño fijo", "aviso");
      if (etq && enDetalle && banda.listas?.length) p(donde, "En una hoja de etiquetas no se pintan listas dentro del detalle", "aviso");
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
        if (e.tipo === "codigo") revisar(`${de} › valor`, e.valor, o);
        if (e.tipo === "grafico") {
          const f = e.fuente ? inf.datos[e.fuente] : undefined;
          if (e.fuente && !f) p(de, `La fuente ${e.fuente} no existe en «datos»`);
          const og = e.fuente ? { lista: { tabla: f ? tablaDe(f) : null, padre: !sinFila } } : {};
          if (!e.fuente && !inf.recorre) p(de, "El gráfico no tiene filas: el informe no recorre ninguna fuente (pon la fuente del gráfico)");
          if (!e.fuente && enDetalle) p(de, "En el detalle, el gráfico solo ve su fila: ponlo en la cabecera o el pie de un grupo, en el título o en el resumen", "aviso");
          revisar(`${de} › categoria`, e.categoria, og);
          e.series.forEach((x, j) => {
            if (x.calculo !== "cuenta" && !x.valor) p(`${de} › series › ${j}`, `«${x.calculo}» necesita el valor que se acumula`);
            revisar(`${de} › series › ${j} › valor`, x.valor, og);
          });
          if (e.ancho < 30 || e.alto < 20) p(de, "Un gráfico de menos de 30 × 20 mm apenas se lee", "aviso");
        }
        if (e.tipo === "imagen") {
          if (e.origen === "campo" && !e.valor) p(de, "Una imagen de un campo necesita la fórmula del campo (valor: #FOTO)");
          if (e.origen === "logo" && e.valor) p(de, "La imagen es el logo: la fórmula no se usa (pon origen «campo» para la imagen de un campo)", "aviso");
          revisar(`${de} › valor`, e.valor, o);
        }
        if (e.tipo === "numeroPagina" && !enPagina) p(de, "El número de página solo se puede poner en la cabecera o el pie de página");
        // Maquetación (lo que crea la tabla ya sale bien colocado).
        if (origenTabla && e.id.startsWith("tabla_")) return;
        if (etq && enDetalle) {
          if (e.y + e.alto > etq.alto + EPS || e.x + e.ancho > etq.ancho + EPS) p(de, `«${e.id}» se sale de la etiqueta (${etq.ancho} × ${etq.alto} mm)`, "aviso");
          return;
        }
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

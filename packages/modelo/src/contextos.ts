/**
 * Contextos de datos (CONTEXTOS-DATOS.md, paso 2 del plan de excelencia).
 *
 * Un contexto es un subconjunto de una tabla con nombre propio y su perfil de campos («Artículos de EPIS» = ART_M
 * con ES_EPI = true; importan talla y norma, sobran PVP y tarifa). Se DEDUCE de la estructura (nombres de campos,
 * índices, búsquedas, valores de las estáticas) y de un vocabulario genérico de ERP, sin datos de negocio: lo puede
 * hacer Velella solo y lo puede ver la IA. Lo que no se puede deducir (el valor de un filtro que es un dato, o un campo
 * que no existe) queda en `revisar`.
 */
import type { CampoEsquema, EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import type { App, Contexto, DominioVocabulario, Nodo, Pagina, ReglaLogica } from "./esquemas.js";

// ---------------------------------------------------------------- vocabulario

/**
 * Vocabulario genérico de ERP: por dominio, sus pistas (palabras con que se pide), los trozos de nombre de sus
 * campos típicos y los de sus contrarios. Trozos en mayúsculas: casan con el principio de una parte del id
 * (`TALLA` casa con `TALLA`, `TALLA_EPI`; los de 2 letras, solo enteros).
 */
export const VOCABULARIO_BASE: Record<string, DominioVocabulario> = {
  epi: {
    nombre: "EPI / prevención",
    pistas: ["EPI", "EPIS", "PROTECCION", "PRL", "SEGURIDAD", "PREVENCION"],
    campos: ["EPI", "TALLA", "TAL", "NORMA", "NOR", "EN", "CAT", "CATEGORIA", "CADUC", "CAD", "REPOS", "PER", "VIDA", "UTIL", "ENTREG", "RIESGO", "PRL", "TALL"],
    contrarios: ["PVP", "TARIF", "TAR", "VTA", "TPV", "MARGEN", "MRG", "DTO", "COMIS", "OFERTA", "WEB"],
  },
  venta: {
    nombre: "Venta",
    pistas: ["VENTA", "VENTAS", "VTA", "TIENDA", "TPV", "COMERCIAL", "CATALOGO"],
    campos: ["PVP", "TARIF", "TAR", "DTO", "DESC", "VTA", "MARGEN", "MRG", "TPV", "EAN", "BAR", "OFERTA", "WEB", "COMIS"],
    contrarios: ["EPI", "TALLA", "NORMA", "CADUC", "REPOS", "RIESGO"],
  },
  compra: {
    nombre: "Compra / suministro",
    pistas: ["COMPRA", "COMPRAS", "CMP", "PROVEEDOR", "SUMINISTRO", "SUMINISTROS", "APROVISIONAMIENTO"],
    campos: ["PRV", "PROV", "COSTE", "CST", "PCO", "PLAZO", "LOTE", "MIN", "CMP", "COMPRA"],
    contrarios: ["PVP", "TPV", "VTA", "COMIS"],
  },
  almacen: {
    nombre: "Almacén",
    pistas: ["ALMACEN", "ALM", "STOCK", "EXISTENCIAS", "INVENTARIO", "LOGISTICA"],
    campos: ["ALM", "UBI", "UBICACION", "EXS", "STOCK", "STK", "MIN", "MAX", "LOTE", "CADUC", "UND", "PESO", "VOL"],
    contrarios: ["COMIS", "TPV"],
  },
  mantenimiento: {
    nombre: "Mantenimiento",
    pistas: ["MANTENIMIENTO", "GMAO", "EQUIPO", "EQUIPOS", "MAQUINA", "MAQUINAS", "AVERIA", "AVERIAS", "ACTIVO", "ACTIVOS"],
    campos: ["EQU", "EQUIPO", "MAQ", "PERIOD", "PER", "HORAS", "HOR", "CRIT", "UBI", "SERIE", "MODELO", "MARCA", "GARANT", "REVIS"],
    contrarios: ["PVP", "TARIF", "TPV", "VTA", "COMIS"],
  },
  rrhh: {
    nombre: "Personal",
    pistas: ["EMPLEADO", "EMPLEADOS", "PERSONAL", "TRABAJADOR", "TRABAJADORES", "PLANTILLA", "RRHH"],
    campos: ["PUE", "PUESTO", "DEP", "DEPARTAMENTO", "CAT", "CATEGORIA", "ALTA", "BAJA", "NIF", "DNI", "TEL", "EMAIL", "TURNO", "CONTRATO"],
    contrarios: ["PVP", "TARIF", "TPV", "COSTE"],
  },
};

/** Sin tildes y en mayúsculas. */
export function normalizarPalabra(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

/** Partes de un id o un nombre: «REG_IVA_VTA» → REG, IVA, VTA; «Talla EPI» → TALLA, EPI. */
export function partes(s: string): string[] {
  return normalizarPalabra(s).split(/[^A-Z0-9]+/).filter(Boolean);
}

const VACIAS = new Set(["DE", "DEL", "LA", "LAS", "LOS", "EL", "Y", "PARA", "CON", "POR", "EN", "UN", "UNA", "TODOS", "TODAS", "SOLO", "LISTA", "FICHA", "GESTION"]);

/** Singular sencillo: EPIS → EPI, ARTICULOS → ARTICULO. */
const singular = (p: string) => (p.length > 4 && p.endsWith("ES") ? p.slice(0, -2) : p.length > 3 && p.endsWith("S") ? p.slice(0, -1) : p);

/**
 * La pista de un texto («artículos de EPIS» en ART_M → EPIS): las palabras que no son vacías ni nombran la tabla.
 * Devuelve las raíces (singular) para casar con los nombres de los campos.
 */
export function pistaDeTexto(texto: string, t?: TablaEsquema): string[] {
  const deTabla = new Set(t ? [...partes(t.id), ...partes(t.nombre), ...partes(t.singular ?? "")].map(singular) : []);
  return [...new Set(partes(texto).map(singular).filter((p) => p.length >= 2 && !VACIAS.has(p) && !deTabla.has(p)))];
}

const casa = (parte: string, trozo: string) => (trozo.length <= 2 ? parte === trozo : parte.startsWith(trozo) || singular(parte) === trozo);
const casaAlguna = (s: string, trozos: readonly string[]) => partes(s).some((p) => trozos.some((t) => casa(p, t)));

/** Dominios del vocabulario a los que apunta la pista (EPIS → epi). */
export function dominiosDe(pista: readonly string[], vocabulario: Record<string, DominioVocabulario> = VOCABULARIO_BASE): string[] {
  return Object.entries(vocabulario)
    .filter(([, d]) => d.pistas.some((x) => pista.some((p) => singular(normalizarPalabra(x)) === p || normalizarPalabra(x) === p)))
    .map(([k]) => k);
}

/** Vocabulario base + el de la app (el de la app amplía: suma pistas, campos y contrarios). */
export function vocabularioDe(app?: Pick<App, "vocabulario">): Record<string, DominioVocabulario> {
  const v: Record<string, DominioVocabulario> = JSON.parse(JSON.stringify(VOCABULARIO_BASE));
  for (const [k, d] of Object.entries(app?.vocabulario ?? {})) {
    const b = v[k] ?? { pistas: [], campos: [], contrarios: [] };
    v[k] = { ...(d.nombre || b.nombre ? { nombre: d.nombre ?? b.nombre } : {}), pistas: [...new Set([...b.pistas, ...d.pistas])], campos: [...new Set([...b.campos, ...d.campos])], contrarios: [...new Set([...b.contrarios, ...d.contrarios])] };
  }
  return v;
}

// ---------------------------------------------------------------- qué registros entran

export type TipoClasificador = "busqueda" | "booleano" | "estatica" | "puntero" | "texto" | "campoNuevo";

export interface CandidatoClasificador {
  tipo: TipoClasificador;
  campo?: string;
  busqueda?: string;
  /** Filtro que propone (sin valor si es un dato que hay que revisar). */
  filtros: Contexto["filtros"];
  revisar: Contexto["revisar"];
  puntos: number;
  motivo: string;
}

const TECNICOS = /^(ALT|MOD)_|^EMP(_|$)|_TIM$|^(DIV|EJE|ID)$/;
const CLASIFICA = ["FAM", "FAMILIA", "TIP", "TIPO", "CAT", "CATEGORIA", "SEC", "SECCION", "GRU", "GRUPO", "CLA", "CLASE", "MAR", "MARCA", "SUBFAM", "LIN", "LINEA"];

/** Campo nuevo que se propone cuando la tabla no tiene con qué clasificar: ES_<PISTA>. */
export function campoNuevoDe(pista: readonly string[]): string {
  return `ES_${(pista[0] ?? "GRUPO").replace(/[^A-Z0-9]/g, "").slice(0, 12)}`;
}

/** Candidatos para decir qué registros entran, de más a menos puntos (CONTEXTOS-DATOS §2.2). */
export function candidatosClasificador(t: TablaEsquema, pista: readonly string[], esquema: EsquemaLock | null, dominios: readonly string[] = [], vocabulario = VOCABULARIO_BASE): CandidatoClasificador[] {
  const trozos = [...pista, ...dominios.flatMap((d) => (vocabulario[d]?.pistas ?? []).map((x) => singular(normalizarPalabra(x))))];
  const r: CandidatoClasificador[] = [];
  const conIndice = (campo: string) => t.indices.some((i) => i.partes?.[0] === campo);
  const sumaIndice = (campo: string) => (conIndice(campo) ? 5 : 0);

  // Búsquedas de Velneo sin variables con la pista en el id (no se sabe su tabla: se dice que se compruebe).
  for (const b of esquema?.busquedas ?? []) {
    if (b.variables.length || !casaAlguna(b.id, pista)) continue;
    const deLaTabla = partes(b.id).some((p) => partes(t.id).includes(p));
    r.push({ tipo: "busqueda", busqueda: b.id, filtros: [], revisar: [], puntos: deLaTabla ? 100 : 70, motivo: `La búsqueda ${b.id} de Velneo ya hace este subconjunto${deLaTabla ? "" : " (comprueba que es de esta tabla)"}` });
  }
  for (const c of t.campos) {
    if (TECNICOS.test(c.id) || c.calculado) continue;
    const nombre = `${c.id} ${c.nombre}`;
    if (c.tipo === "booleano") {
      if (casaAlguna(nombre, pista)) r.push({ tipo: "booleano", campo: c.id, filtros: [{ campo: c.id, op: "eq", valor: true }], revisar: [], puntos: 90 + sumaIndice(c.id), motivo: `${c.id} (sí/no) dice si un registro es de «${pista.join(" ")}»` });
      else if (casaAlguna(nombre, trozos)) r.push({ tipo: "booleano", campo: c.id, filtros: [{ campo: c.id, op: "eq", valor: true }], revisar: [], puntos: 80 + sumaIndice(c.id), motivo: `${c.id} (sí/no) es del mismo dominio que «${pista.join(" ")}»` });
      continue;
    }
    if (c.enlace?.tipo === "estatica") {
      const est = esquema?.tablasEstaticas.find((e) => e.id === c.enlace!.tabla);
      const item = est?.items.find((i) => casaAlguna(`${i.id} ${i.nombre}`, pista)) ?? est?.items.find((i) => casaAlguna(`${i.id} ${i.nombre}`, trozos));
      if (item) r.push({ tipo: "estatica", campo: c.id, filtros: [{ campo: c.id, op: "eq", valor: `'${item.id.replace(/'/g, "''")}'` }], revisar: [], puntos: 85 + sumaIndice(c.id), motivo: `${c.id} es «${est!.nombre}» y su valor «${item.nombre}» es el de «${pista.join(" ")}»` });
      continue;
    }
    if (c.enlace && c.enlace.tipo !== "estatica" && c.enlace.tabla !== t.id) {
      const destino = esquema?.tablas.find((x) => x.id === c.enlace!.tabla);
      const esClasificador = casaAlguna(`${c.id} ${c.nombre} ${destino?.id ?? ""} ${destino?.nombre ?? ""}`, CLASIFICA);
      if (esClasificador) {
        r.push({
          tipo: "puntero",
          campo: c.id,
          filtros: [{ campo: c.id, op: "eq", valor: "" }],
          revisar: [{ tipo: "valor", campo: c.id, ...(destino ? { tabla: destino.id } : {}), buscar: pista.join(" ") }],
          puntos: 45 + (casaAlguna(nombre, pista) ? 10 : 0) + sumaIndice(c.id),
          motivo: `${c.id} (${destino?.nombre ?? c.enlace.tabla}) agrupa los registros, pero qué ${(destino?.singular ?? destino?.nombre ?? "valor").toLowerCase()} es la de «${pista.join(" ")}» es un dato: revísalo`,
        });
      }
      continue;
    }
    if (c.tipo === "texto" && c.velneo.longitud > 0 && c.velneo.longitud <= 10 && casaAlguna(c.id, CLASIFICA)) {
      r.push({ tipo: "texto", campo: c.id, filtros: [{ campo: c.id, op: "eq", valor: "" }], revisar: [{ tipo: "valor", campo: c.id, buscar: pista.join(" ") }], puntos: 30 + sumaIndice(c.id), motivo: `${c.id} parece un tipo o clase; su valor para «${pista.join(" ")}» hay que escribirlo` });
    }
  }
  // Sin un clasificador de un solo valor que no sea un dato: se propone crear ES_<PISTA> (con su índice).
  if (!r.some((x) => x.puntos >= 70)) {
    const campo = campoNuevoDe(pista);
    if (!t.campos.some((c) => c.id === campo))
      r.push({ tipo: "campoNuevo", campo, filtros: [{ campo, op: "eq", valor: true }], revisar: [{ tipo: "campoNuevo", campo, indice: `${campo}_NAME` }], puntos: 60, motivo: `${t.id} no tiene nada que diga qué registros son de «${pista.join(" ")}»: se propone el campo ${campo} (sí/no, con índice), que se marca una vez` });
  }
  return r.sort((a, b) => b.puntos - a.puntos);
}

// ---------------------------------------------------------------- qué campos importan

export interface PerfilCampos {
  importan: string[];
  sobran: string[];
  motivos: Record<string, string>;
  puntos: Record<string, number>;
}

const NOMBRE = /^(NAME|NOM|NOMBRE|DSC|DES|DESC|DESCRIPCION|TIT|TITULO)$/;
const CODIGO = /^(ID|REF|COD|CODIGO|NIF|CIF|MAT|SKU|EAN)$/;
const NEUTROS = /^(OBS|OBSERVACIONES|NOTAS|NOT|IMG|IMAGEN|FOTO|DESC_LARGA|DSC_LAR)/;
const aptoFicha = (c: CampoEsquema) => !TECNICOS.test(c.id) || c.id === "ID";

/** Perfil de campos de una tabla en unos dominios (CONTEXTOS-DATOS §2.3). `fijos`: los que pone el contexto. */
export function perfilCampos(t: TablaEsquema, dominios: readonly string[], fijos: readonly string[] = [], vocabulario = VOCABULARIO_BASE, logica: readonly ReglaLogica[] = []): PerfilCampos {
  const propios = dominios.flatMap((d) => vocabulario[d]?.campos ?? []);
  const contrarios = dominios.flatMap((d) => vocabulario[d]?.contrarios ?? []).filter((x) => !propios.includes(x));
  const nombreDom = dominios.map((d) => vocabulario[d]?.nombre ?? d).join(", ");
  const puntos: Record<string, number> = {};
  const motivos: Record<string, string> = {};
  for (const c of t.campos) {
    if (!aptoFicha(c)) {
      puntos[c.id] = -100;
      motivos[c.id] = "Campo técnico o de auditoría (se ve en «Actividad»)";
      continue;
    }
    if (fijos.includes(c.id)) {
      puntos[c.id] = -50;
      motivos[c.id] = "Lo pone el contexto al dar de alta";
      continue;
    }
    if (c.id === "ID" || NOMBRE.test(c.id) || CODIGO.test(c.id)) {
      puntos[c.id] = c.id === "ID" ? 100 : 95;
      motivos[c.id] = "Identificación";
      continue;
    }
    const nombre = `${c.id} ${c.nombre}`;
    if (propios.length && casaAlguna(nombre, propios)) {
      puntos[c.id] = 80;
      motivos[c.id] = `${nombreDom}: ${c.nombre || c.id}`;
    } else if (contrarios.length && casaAlguna(c.id, contrarios)) {
      puntos[c.id] = -30;
      motivos[c.id] = `No es de ${nombreDom}`;
    } else if (NEUTROS.test(c.id) || c.tipo === "imagen" || c.tipo === "textoLargo" || c.tipo === "textoEnriquecido") {
      puntos[c.id] = 10;
      motivos[c.id] = "Complementario (va detrás)";
    } else if (c.enlace) {
      puntos[c.id] = 40;
      motivos[c.id] = "Clasificación";
    } else {
      puntos[c.id] = 20;
    }
  }
  // Reglas de lógica de negocio con efecto sobre campos de esta tabla: mandan sobre el vocabulario.
  for (const r of logica) {
    if (!r.activa || !r.efecto) continue;
    if (r.ambito.tabla && r.ambito.tabla !== t.id) continue;
    if (r.efecto.tipo === "camposSobran") for (const c of r.efecto.campos) if (c in puntos) ((puntos[c] = -40), (motivos[c] = `Regla: ${r.texto}`));
    if (r.efecto.tipo === "camposImportan") for (const c of r.efecto.campos) if (c in puntos) ((puntos[c] = 85), (motivos[c] = `Regla: ${r.texto}`));
    if (r.efecto.tipo === "campoObligatorio" && r.efecto.campo in puntos) ((puntos[r.efecto.campo] = Math.max(puntos[r.efecto.campo]!, 85)), (motivos[r.efecto.campo] = `Regla: ${r.texto}`));
  }
  const orden = t.campos.map((c) => c.id).filter((id) => (puntos[id] ?? 0) > 0);
  orden.sort((a, b) => puntos[b]! - puntos[a]! || t.campos.findIndex((c) => c.id === a) - t.campos.findIndex((c) => c.id === b));
  const importan = orden.filter((id) => puntos[id]! >= 40);
  const sobran = t.campos.map((c) => c.id).filter((id) => (puntos[id] ?? 0) < 0 && (puntos[id] ?? 0) > -100);
  return { importan, sobran, motivos, puntos };
}

/** Campos de la ficha según el perfil: los que importan primero, luego los neutros; sin los que sobran. Máx. 16. */
export function camposPorPerfil(t: TablaEsquema, perfil: Pick<PerfilCampos, "importan" | "sobran">, maximo = 16): string[] {
  const sobran = new Set(perfil.sobran);
  const resto = t.campos.filter((c) => aptoFicha(c) && !c.calculado && !sobran.has(c.id) && !perfil.importan.includes(c.id) && c.tipo !== "objeto" && c.tipo !== "binario").map((c) => c.id);
  return [...new Set([...perfil.importan.filter((id) => t.campos.some((c) => c.id === id)), ...resto])].slice(0, maximo);
}

// ---------------------------------------------------------------- deducir un contexto entero

export interface ContextoDeducido {
  id: string;
  contexto: Contexto;
  candidatos: CandidatoClasificador[];
  dominios: string[];
  perfil: PerfilCampos;
}

const titulo = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const idDe = (s: string) =>
  normalizarPalabra(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^[^a-z]+/, "") || "contexto";

/**
 * «Artículos de EPIS» en ART_M → el contexto entero, con sus puntos y alternativas (CONTEXTOS-DATOS §2). Determinista:
 * solo estructura y vocabulario. `candidato`: forzar otro clasificador de la lista (el editor deja elegirlo).
 */
export function deducirContexto(t: TablaEsquema, texto: string, esquema: EsquemaLock | null, o: { app?: Pick<App, "vocabulario" | "logica">; nombre?: string; candidato?: number } = {}): ContextoDeducido | null {
  const pista = pistaDeTexto(texto, t);
  if (!pista.length) return null;
  const vocabulario = vocabularioDe(o.app);
  const dominios = dominiosDe(pista, vocabulario);
  const candidatos = candidatosClasificador(t, pista, esquema, dominios, vocabulario);
  const elegido = candidatos[o.candidato ?? 0];
  const fijos = elegido?.campo ? [elegido.campo] : [];
  const logica = (o.app?.logica ?? []).filter((r) => !r.ambito.contexto);
  const perfil = perfilCampos(t, dominios, fijos, vocabulario, logica);
  const plural = t.nombre || t.id;
  const nombre = o.nombre?.trim() || `${titulo(plural)} de ${pista.join(" ")}`;
  const contexto: Contexto = {
    nombre,
    ...(t.singular ? { singular: `${titulo(t.singular)} de ${pista.join(" ")}` } : {}),
    tabla: t.id,
    filtros: elegido?.filtros ?? [],
    alta: {},
    campos: { importan: perfil.importan, sobran: perfil.sobran, motivos: Object.fromEntries(Object.entries(perfil.motivos).filter(([k]) => perfil.importan.includes(k) || perfil.sobran.includes(k))) },
    ...(elegido?.tipo === "busqueda" && elegido.busqueda ? { carga: { busqueda: elegido.busqueda } } : {}),
    origen: { tipo: "plantilla", pista: pista.join(" ") },
    revisar: elegido?.revisar ?? [],
  };
  return { id: idDe(nombre), contexto, candidatos, dominios, perfil };
}

// ---------------------------------------------------------------- en las páginas

/** Contextos que aplica una página: los suyos y los de las listas que usa (nodo «lista» o rejilla expandida). */
export function contextosDePagina(app: Pick<App, "listas" | "contextos">, p: Pick<Pagina, "contextos" | "raiz">): string[] {
  const ids = new Set(p.contextos ?? []);
  const ver = (n: Nodo) => {
    const pr = (n.props ?? {}) as { lista?: unknown; listaOrigen?: unknown };
    const lista = n.tipo === "lista" ? pr.lista : n.tipo === "rejilla" ? pr.listaOrigen : undefined;
    const c = typeof lista === "string" ? app.listas?.[lista]?.contexto : undefined;
    if (c) ids.add(c);
    for (const h of n.hijos ?? []) ver(h);
  };
  ver(p.raiz);
  return [...ids].filter((id) => !!app.contextos?.[id]);
}

/** Campos que fija un contexto (los «igual a» de sus filtros y su alta): no se editan en sus fichas. */
export function camposFijados(c: Contexto): string[] {
  return [...new Set([...c.filtros.filter((f) => f.op === "eq").map((f) => f.campo), ...Object.keys(c.alta)])];
}

/** Lo que falta para que el contexto funcione: sus campos nuevos aún no están en el esquema y los valores sin elegir. */
export function pendientesContexto(c: Contexto, esquema: EsquemaLock | null): { campoNuevo: string[]; valores: string[] } {
  const t = esquema?.tablas.find((x) => x.id === c.tabla);
  return {
    campoNuevo: c.revisar.filter((r) => r.tipo === "campoNuevo" && !t?.campos.some((x) => x.id === r.campo)).map((r) => r.campo),
    valores: c.revisar.filter((r) => r.tipo === "valor").map((r) => r.campo),
  };
}

/** Pasos para vDevelop del campo que se propone (CONTEXTOS-DATOS §2.5). */
export function pasosCampoContexto(c: Contexto, campo: string, indice: string | undefined, t: TablaEsquema | undefined, roles: readonly string[] = []): string[] {
  const nombre = t ? (t.campos.find((x) => /^(NAME|NOM|NOMBRE|DSC|DES)$/.test(x.id))?.id ?? null) : null;
  return [
    `En vDevelop, proyecto de DATOS, tabla ${c.tabla}: nuevo campo ${campo} «${c.singular ?? c.nombre}». Tipo booleano. Contenido inicial: 0 (no).`,
    indice ? `Nuevo índice ${indice}: «Acepta repetidas», partes ${campo}${nombre ? ` + ${nombre}` : ""}. Así la lista de «${c.nombre}» filtra y ordena rápido.` : `Un índice con la parte ${campo} para filtrar rápido.`,
    `Marca «Acceso web» en el campo (si no, la API no lo publica).`,
    `En vAdmin, en el perfil de seguridad de ${roles.length ? `cada rol que lo use (${roles.join(", ")})` : "cada rol que lo use"}: lectura y modificación de ${c.tabla}.${campo}.`,
    "Guarda el proyecto: el editor de Velella lo ve solo y el contexto deja de estar en espera.",
    `Luego marca los registros que son de «${c.nombre}»: Velella te genera la página «Clasificar ${c.nombre.toLowerCase()}» (o, si conoces la regla, te da el JS de un proceso que los marca de una vez).`,
  ];
}

/**
 * JS de un proceso Velneo que marca de una vez los registros cuando el desarrollador sabe la regla («son EPI los de
 * las familias 12, 13 y 14»): carga por un índice cuyo primer campo es el criterio, bloquea y pone el campo a sí.
 * `idRef`: «proyecto/TABLA» (lo da el inspector; si no, el desarrollador pone su alias de datos).
 */
export function jsMarcarContexto(c: Contexto, campo: string, criterio: { indice: string; campo: string; valores: string[] }, idRef?: string): string {
  const valores = criterio.valores.map((v) => JSON.stringify(v)).join(", ");
  return [
    `// FWK_MARCAR_${campo} — proceso JavaScript sin origen. Pone ${campo} = sí en los registros de ${c.tabla}`,
    `// con ${criterio.campo} en [${criterio.valores.join(", ")}] (contexto «${c.nombre}»). Se ejecuta una vez desde vDevelop.`,
    'importClass("VRegisterList");',
    `var ID_REF = "${idRef ?? `ALIAS_DATOS/${c.tabla}`}";   // cambia ALIAS_DATOS por el alias de tu proyecto de datos si hace falta`,
    `var INDICE = "${criterio.indice}";                // índice cuyo primer campo es ${criterio.campo}`,
    `var VALORES = [${valores}];`,
    "var marcados = 0;",
    `theRoot.beginTrans("Marcar ${c.nombre}");`,
    "try {",
    "  for (var v = 0; v < VALORES.length; v++) {",
    "    var lista = new VRegisterList(theRoot);",
    "    lista.setTable(ID_REF);",
    "    if (!lista.load(INDICE, [VALORES[v]])) continue;",
    "    for (var i = 0; i < lista.size(); i++) {",
    `      if (lista.readAt(i).fieldToBool("${campo}")) continue;`,
    "      var r = lista.readLockingAt(i);",
    `      r.setField("${campo}", true);`,
    "      if (!r.modifyRegister()) throw new Error(\"No se pudo modificar: \" + r.errorMessage());",
    "      marcados++;",
    "    }",
    "  }",
    "  theRoot.commitTrans();",
    "} catch (e) {",
    "  if (theRoot.existTrans()) theRoot.rollbackTrans();",
    "  throw e;",
    "}",
    'theRoot.setVar("MARCADOS", marcados);',
  ].join("\n");
}

/**
 * Página de trabajo «Clasificar <contexto>» (CONTEXTOS-DATOS §2.5): todos los registros de la tabla (sin el
 * contexto), con búsqueda y filtros, para marcar en bloque el campo que clasifica. Fuera del menú y solo para `roles`.
 */
export function paginaClasificar(id: string, c: Contexto, t: TablaEsquema, campo: string, roles: readonly string[]): Pagina {
  const k = t.campos.some((x) => x.id === "ID") ? "ID" : (t.campos[0]?.id ?? "ID");
  const nombre = t.campos.find((x) => /^(NAME|NOM|NOMBRE|DSC|DES)$/.test(x.id))?.id;
  const codigo = t.campos.find((x) => x.tipo === "texto" && /^(REF|COD|CODIGO)$/.test(x.id))?.id;
  const clasifica = t.campos.filter((x) => x.enlace && x.enlace.tipo !== "estatica" && /^(FAM|TIP|CAT|SEC|GRU|CLA|MAR)/.test(x.id)).map((x) => x.id).slice(0, 2);
  const columnas = [k, ...(codigo ? [codigo] : []), ...(nombre ? [nombre] : []), ...clasifica, campo];
  return {
    id,
    ruta: `/${id.replace(/_/g, "-")}`,
    titulo: `Clasificar ${c.nombre.toLowerCase()}`,
    descripcion: `Marca ${campo} en los registros de ${t.nombre || t.id} que son de «${c.nombre}». Se puede borrar al terminar.`,
    ...(roles.length ? { roles: [...roles] } : {}),
    fuentes: { registros: { tipo: "lista", tabla: t.id, campos: "auto", filtros: [], orden: nombre ? [nombre] : [k], pagina: 50 } },
    raiz: {
      id: "principal",
      tipo: "seccion",
      props: { titulo: `Clasificar ${c.nombre.toLowerCase()}` },
      hijos: [
        { id: "explicacion", tipo: "texto", props: { texto: `Busca los registros que son de «${c.nombre}», márcalos y usa «Modificar campo…» para poner ${campo} a sí.` } },
        {
          id: "rejilla",
          tipo: "rejilla",
          props: {
            fuente: "registros",
            columnas,
            seleccion: "varias",
            modificarEnBloque: [campo],
            busquedaRapida: [nombre, codigo].filter((x): x is string => !!x),
            filtrosUsuario: [...clasifica, campo],
          },
        },
      ],
    },
    manejadores: {},
    conexiones: [],
    variables: {},
  } as unknown as Pagina;
}

// ---------------------------------------------------------------- lógica de negocio: proponer el efecto de una frase

/**
 * Lo que Velella entiende de una regla escrita en frases (CONTEXTOS-DATOS §10.3), sin IA: campos que nombra (por id o
 * por nombre), y palabras clave. El desarrollador lo acepta, lo corrige o deja la regla solo como texto.
 */
export function proponerEfecto(texto: string, t: TablaEsquema | undefined, vocabulario = VOCABULARIO_BASE): ReglaLogica["efecto"] | undefined {
  const n = normalizarPalabra(texto);
  const nombrados = (t?.campos ?? []).filter((c) => {
    const id = normalizarPalabra(c.id);
    const nom = normalizarPalabra(c.nombre ?? "");
    return new RegExp(`(^|[^A-Z0-9_])${id}([^A-Z0-9_]|$)`).test(n) || (nom.length > 3 && n.includes(nom));
  });
  if (/APROBACI|AUTORIZ|NO PUEDE SUPERAR|NO PUEDEN SUPERAR|LIMITE DE|MAXIMO DE|BLOQUE[AO]|NO SE PUEDE (BORRAR|ELIMINAR|MODIFICAR)/.test(n)) return { tipo: "requiereVelneo", que: texto };
  if (/FIRMA/.test(n)) return { tipo: "componente", componente: "firma", obligatorio: /TODA|SIEMPRE|OBLIGATORI/.test(n) };
  if (/ADJUNT|DOCUMENTO|FOTO|FICHERO/.test(n) && /LLEVA|TIENE|ADJUNT/.test(n)) return { tipo: "componente", componente: "ficheros", obligatorio: /TODA|SIEMPRE|OBLIGATORI/.test(n) };
  if (/OBLIGATORI|SIEMPRE (HAY QUE|SE) (PONER|RELLENAR|INDICAR)/.test(n) && nombrados.length) return { tipo: "campoObligatorio", campo: nombrados[0]!.id };
  if (/NO SE VEND/.test(n) && t) {
    const venta = vocabulario.venta?.campos ?? [];
    const campos = t.campos.filter((c) => casaAlguna(c.id, venta)).map((c) => c.id);
    if (campos.length) return { tipo: "camposSobran", campos };
  }
  if (/(NO (SE USA|IMPORTA|HACE FALTA|LLEVA|VA)|SOBRA|NUNCA)/.test(n) && nombrados.length) return { tipo: "camposSobran", campos: nombrados.map((c) => c.id) };
  if (/(IMPORTA|LO PRIMERO|DESTACA|SIEMPRE SE VE|HAY QUE VER)/.test(n) && nombrados.length) return { tipo: "camposImportan", campos: nombrados.map((c) => c.id) };
  return undefined;
}

/** «Dónde ha influido» una regla con efecto: páginas de su tabla donde se cumple o no (para la pestaña Lógica). */
export function cumplimientoRegla(r: ReglaLogica, app: Pick<App, "contextos" | "listas">, paginas: readonly Pagina[]): { pagina: string; cumple: boolean; detalle: string }[] {
  const e = r.efecto;
  if (!e || !r.activa) return [];
  const tabla = r.ambito.tabla ?? (r.ambito.contexto ? app.contextos?.[r.ambito.contexto]?.tabla : undefined);
  if (!tabla) return [];
  const out: { pagina: string; cumple: boolean; detalle: string }[] = [];
  // Listas reutilizables de la tabla: una columna que sobra se ve en todas las páginas que la usan.
  if (e.tipo === "camposSobran")
    for (const [id, l] of Object.entries(app.listas ?? {})) {
      if (l.tabla !== tabla || (r.ambito.contexto && l.contexto !== r.ambito.contexto)) continue;
      const cols = l.columnas.map((x) => (typeof x === "string" ? x : x.campo));
      const estan = e.campos.filter((x) => cols.includes(x));
      out.push({ pagina: `listas/${id}`, cumple: !estan.length, detalle: estan.length ? `La lista «${l.nombre}» enseña ${estan.join(", ")}` : `Lista «${l.nombre}» sin ${e.campos.join(", ")}` });
    }
  for (const p of paginas) {
    // Rejillas y líneas de la tabla (también dentro de fichas de otras tablas).
    if (e.tipo === "camposSobran" && !(r.ambito.contexto && !(p.contextos ?? []).includes(r.ambito.contexto))) {
      const ver = (n: Nodo) => {
        const pr = (n.props ?? {}) as { fuente?: string; tabla?: string; columnas?: unknown[] };
        const deTabla = n.tipo === "subrejilla" ? pr.tabla === tabla : n.tipo === "rejilla" ? (p.fuentes[pr.fuente ?? ""] as { tabla?: string } | undefined)?.tabla === tabla : false;
        if (deTabla) {
          const cols = (pr.columnas ?? []).map((x) => (typeof x === "string" ? x : (x as { campo?: string }).campo));
          const estan = e.campos.filter((x) => cols.includes(x));
          if (estan.length) out.push({ pagina: p.id, cumple: false, detalle: `${n.tipo === "subrejilla" ? "Las líneas" : "La rejilla"} ${n.id} enseña${estan.length > 1 ? "n" : ""} ${estan.join(", ")}` });
        }
        (n.hijos ?? []).forEach(ver);
      };
      ver(p.raiz);
    }
    const fichas: Nodo[] = [];
    const ver = (n: Nodo) => {
      if (n.tipo === "formulario") {
        const f = p.fuentes[(n.props as { fuente?: string } | undefined)?.fuente ?? ""];
        if (f && f.tipo === "registro" && f.tabla === tabla) fichas.push(n);
      }
      for (const h of n.hijos ?? []) ver(h);
    };
    ver(p.raiz);
    if (r.ambito.contexto && !(p.contextos ?? []).includes(r.ambito.contexto)) continue;
    for (const f of fichas) {
      const nodos: Nodo[] = [];
      const todos = (n: Nodo) => (nodos.push(n), (n.hijos ?? []).forEach(todos));
      todos(f);
      const campos = new Set(nodos.map((n) => (n.props as { campo?: unknown } | undefined)?.campo).filter((x): x is string => typeof x === "string"));
      if (e.tipo === "componente") {
        const hay = nodos.some((n) => n.tipo === e.componente);
        out.push({ pagina: p.id, cumple: hay, detalle: hay ? `La ficha lleva ${e.componente}` : `La ficha no tiene ${e.componente}` });
      } else if (e.tipo === "camposSobran") {
        const estan = e.campos.filter((c) => campos.has(c));
        out.push({ pagina: p.id, cumple: !estan.length, detalle: estan.length ? `La ficha enseña ${estan.join(", ")}` : `Sin ${e.campos.join(", ")}` });
      } else if (e.tipo === "camposImportan") {
        const faltan = e.campos.filter((c) => !campos.has(c));
        out.push({ pagina: p.id, cumple: !faltan.length, detalle: faltan.length ? `Faltan ${faltan.join(", ")}` : `Con ${e.campos.join(", ")}` });
      } else if (e.tipo === "campoObligatorio") {
        const n = nodos.find((x) => (x.props as { campo?: unknown } | undefined)?.campo === e.campo);
        const ok = !!n && !!n.obligatorioSi;
        out.push({ pagina: p.id, cumple: ok, detalle: !n ? `La ficha no tiene ${e.campo}` : ok ? `${e.campo} es obligatorio` : `${e.campo} no es obligatorio` });
      }
    }
  }
  return out;
}

/**
 * Valores iniciales de una ficha nueva que pide la lógica de negocio («la fecha de entrega es hoy»): reglas activas
 * con efecto `valorInicial` de esta tabla (o de un contexto de la página). Fórmulas; lo que no se sepa evaluar se
 * deja vacío. Nunca tumba la ficha.
 */
export function valoresInicialesDeLogica(app: Pick<App, "logica" | "contextos">, tabla: string, contextosPagina: readonly string[], evaluar: (formula: string) => unknown): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  for (const x of app.logica ?? []) {
    if (x.activa === false || x.efecto?.tipo !== "valorInicial") continue;
    const ok = x.ambito.contexto ? contextosPagina.includes(x.ambito.contexto) && app.contextos?.[x.ambito.contexto]?.tabla === tabla : x.ambito.tabla === tabla;
    if (!ok) continue;
    try {
      const v = typeof x.efecto.valor === "string" ? evaluar(x.efecto.valor) : x.efecto.valor;
      if (v !== null && v !== undefined && v !== "" && typeof v !== "object") r[x.efecto.campo] = v;
    } catch {
      /* fórmula que no se sabe evaluar */
    }
  }
  return r;
}

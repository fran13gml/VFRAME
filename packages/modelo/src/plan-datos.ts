/**
 * Plan de datos de una página (AUDITORIA-PROPUESTAS §1 y §8): qué pide a Velneo, con qué campos y filtros, para
 * cada rol. El runtime lo usa para pedir (camposUsados, camposLecturaCompleta) y el editor para ENSEÑARLO
 * (planDeDatos, panel «Datos de la página»): lo que ve el desarrollador es exactamente lo que se pide.
 */
import { CAMPOS_SENAL_POR_TIPO } from "./componentes-negocio.js";
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { COMPONENTES_CAMPO, declaracion } from "./componentes.js";
import { Fuente, type App, type Nodo, type Pagina } from "./esquemas.js";
import { subramasDe } from "./eventos/catalogo.js";
import { camposDeInstrucciones } from "./eventos/formulas.js";
import type { Instruccion } from "./eventos/tipos.js";
import { fuentesDiferidas } from "./pestanas.js";
import { propiedadesDe } from "./props.js";
import { formula } from "./valores.js";
import { fuentesPermitidas } from "./visibilidad.js";

/** Campos que la página usa de cada fuente (para `campos: "auto"`). De «FAM.NAME» se pide el puntero FAM. */
export function camposUsados(pagina: Pagina): Map<string, Set<string>> {
  return recogerUsados(pagina).campos;
}

/**
 * Campos de MAESTROS que la página usa de cada fuente: «FAM.NAME» (#FAM.NAME en una fórmula o una columna FAM.NAME).
 * La API de instancia no navega punteros: el servidor los resuelve leyendo los maestros (runtime › maestros).
 */
export function maestrosUsados(pagina: Pagina): Map<string, Set<string>> {
  return recogerUsados(pagina).maestros;
}

function recogerUsados(pagina: Pagina): { campos: Map<string, Set<string>>; maestros: Map<string, Set<string>> } {
  const usados = new Map<string, Set<string>>();
  const maestros = new Map<string, Set<string>>();
  const anadir = (fuente: string, campo: string) => {
    const punto = campo.indexOf(".");
    if (punto > 0) {
      let m = maestros.get(fuente);
      if (!m) maestros.set(fuente, (m = new Set()));
      m.add(campo);
      campo = campo.slice(0, punto);
    }
    let s = usados.get(fuente);
    if (!s) usados.set(fuente, (s = new Set()));
    s.add(campo);
  };
  const camposFormula = (fuente: string, texto: string | undefined) => {
    const f = texto ? formula(texto) : null;
    if (f?.ok) for (const c of f.dependencias.campos) anadir(fuente, c);
  };
  /** Dentro de un formulario: sus campos y los #CAMPO de las condiciones de todo lo que contiene. */
  const recogerFormulario = (fuente: string, n: Nodo) => {
    if (COMPONENTES_CAMPO.has(n.tipo) && typeof n.props?.campo === "string") anadir(fuente, n.props.campo);
    for (const t of [n.visibleSi, n.activoSi, n.soloLecturaSi, n.obligatorioSi, ...(n.estiloSi ?? []).map((e) => e.condicion)]) camposFormula(fuente, t);
    // Fórmulas con #CAMPO de la cabecera: filtros y variables de combos y buscadores; enlace, valores y totales de las líneas.
    const pr = (n.props ?? {}) as Record<string, unknown>;
    // Cualquier propiedad que es una fórmula (etiqueta y valor, textos con datos, contadores…) puede leer #CAMPO.
    const decl = declaracion(n.tipo);
    for (const [k, , meta] of decl ? propiedadesDe(decl.propiedades) : []) if (meta.editor.control === "formula" && typeof pr[k] === "string") camposFormula(fuente, pr[k] as string);
    if (n.tipo === "imagen" && pr.origen !== "recurso" && typeof pr.campo === "string") anadir(fuente, pr.campo);
    // Componentes de negocio que leen un campo de la ficha (estado, firma guardada).
    if (n.tipo === "lineaEstados" && typeof pr.campo === "string" && pr.campo) anadir(fuente, pr.campo);
    if (n.tipo === "firma" && typeof pr.campoImagen === "string" && pr.campoImagen) anadir(fuente, pr.campoImagen);
    const deMapa = (m: unknown) => {
      for (const v of Object.values((m as Record<string, unknown>) ?? {})) if (typeof v === "string") camposFormula(fuente, v);
    };
    if (n.tipo === "combo" || n.tipo === "opciones" || n.tipo === "buscadorMaestro") {
      deMapa(pr.filtros);
      deMapa(pr.variables);
    }
    if (n.tipo === "subrejilla") {
      camposFormula(fuente, typeof pr.valorEnlace === "string" ? pr.valorEnlace : "#ID");
      deMapa(pr.valoresAlta);
      for (const c of (pr.columnas as { totalFormula?: string }[] | undefined) ?? []) camposFormula(fuente, c.totalFormula);
    }
    for (const h of n.hijos ?? []) recogerFormulario(fuente, h);
  };
  /** Fuente cuyo registro ve cada control en sus señales (#CAMPO): la de la ficha que lo contiene o la de la rejilla. */
  const fuenteDeControl = new Map<string, string>();
  /** Variables que una señal añade al registro (#ESTADO_NUEVO, #FIRMA…): no son campos y no se piden a Velneo. */
  const extrasDeControl = new Map<string, Set<string>>();
  const visitar = (n: Nodo, ficha: string | null = null) => {
    if (ficha) fuenteDeControl.set(n.id, ficha);
    const extra = CAMPOS_SENAL_POR_TIPO[n.tipo];
    if (extra) extrasDeControl.set(n.id, new Set(extra.campos.map((c) => c.id)));
    if (n.tipo === "formulario" && n.props) {
      const fuente = String(n.props.fuente);
      fuenteDeControl.set(n.id, fuente);
      recogerFormulario(fuente, n);
      ficha = fuente;
    }
    if (n.tipo === "rejilla" && n.props) {
      const fuente = String(n.props.fuente);
      fuenteDeControl.set(n.id, fuente);
      for (const c of (n.props.columnas as (string | { campo: string })[]) ?? []) anadir(fuente, typeof c === "string" ? c : c.campo);
      for (const af of (n.props.accionesFila as { visibleSi?: string; activoSi?: string }[] | undefined) ?? []) {
        for (const cond of [af.visibleSi, af.activoSi]) {
          const f = cond ? formula(cond) : null;
          if (f?.ok) for (const c of f.dependencias.campos) anadir(fuente, c);
        }
      }
    }
    if (n.tipo === "propio" && n.props?.camposFuentes && typeof n.props.camposFuentes === "object") {
      for (const [f, cs] of Object.entries(n.props.camposFuentes as Record<string, string[]>)) for (const c of cs) anadir(f, c);
    }
    if (n.tipo === "actividad" && typeof n.props?.notas === "string" && n.props.notas) {
      for (const k of ["campoTexto", "campoFecha", "campoAutor"]) if (typeof n.props[k] === "string" && n.props[k]) anadir(n.props.notas, n.props[k] as string);
    }
    if (n.tipo === "tarjetas" && n.props) {
      const fuente = String(n.props.fuente);
      fuenteDeControl.set(n.id, fuente);
      recogerTarjeta(fuente, n, true);
    }
    for (const h of n.hijos ?? []) visitar(h, n.tipo === "tarjetas" && n.props ? String(n.props.fuente) : ficha);
  };
  /** Tarjetas: los #CAMPO de sus huecos, la imagen, el campo de las columnas y, desde cero, lo que pintan sus componentes. */
  const recogerTarjeta = (fuente: string, n: Nodo, raiz: boolean) => {
    const pr = (n.props ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(pr)) {
      if (typeof v !== "string" || !v) continue;
      if (k === "campo" || (raiz && (k === "imagen" || k === "agruparPor"))) anadir(fuente, v);
      else if (v.includes("#")) camposFormula(fuente, v);
    }
    for (const v of Object.values((pr.enlaceParametros as Record<string, unknown>) ?? {})) if (typeof v === "string") camposFormula(fuente, v);
    for (const t of [n.visibleSi, n.activoSi, ...(n.estiloSi ?? []).map((e) => e.condicion)]) camposFormula(fuente, t);
    for (const h of n.hijos ?? []) recogerTarjeta(fuente, h, false);
  };
  visitar(pagina.raiz);

  // Manejadores: los #CAMPO que usan se piden a la fuente del control que los dispara (y a la de quien los llama).
  const fuentesDe = new Map<string, Set<string>>();
  const fuera = new Map<string, Set<string>>();
  const pendientes: [string, string][] = pagina.conexiones.flatMap((cx) => {
    const f = fuenteDeControl.get(cx.control);
    const ex = extrasDeControl.get(cx.control);
    if (ex) fuera.set(cx.manejador, new Set([...(fuera.get(cx.manejador) ?? []), ...ex]));
    return f ? [[cx.manejador, f] as [string, string]] : [];
  });
  while (pendientes.length) {
    const [id, fuente] = pendientes.pop()!;
    const vistas = fuentesDe.get(id) ?? new Set();
    if (vistas.has(fuente) || !pagina.manejadores[id]) continue;
    vistas.add(fuente);
    fuentesDe.set(id, vistas);
    const llamar = (l: readonly Instruccion[]) =>
      l.forEach((i) => {
        if (i.cmd === "ejecutarManejador" && typeof i.manejador === "string") pendientes.push([i.manejador, fuente]);
        if (i.cmd === "comandoPropio" && typeof i.comando === "string") pendientes.push([`CMD_${i.comando}`, fuente]);
        subramasDe(i).forEach((s) => llamar(s.lista));
      });
    llamar(pagina.manejadores[id]!.instrucciones);
  }
  for (const [id, fuentes] of fuentesDe) {
    const ex = fuera.get(id);
    const campos = camposDeInstrucciones(pagina.manejadores[id]!.instrucciones, { rutas: true }).filter((c) => !ex?.has(c));
    for (const f of fuentes) for (const c of campos) anadir(f, c);
  }
  // Vistas de una rejilla: la misma tabla y las mismas columnas → los mismos campos que la fuente principal.
  const vistas = (n: Nodo) => {
    if (n.tipo === "rejilla" && n.props) {
      const base = [...(usados.get(String(n.props.fuente)) ?? []), ...(maestros.get(String(n.props.fuente)) ?? [])];
      for (const v of (n.props.vistas as { fuente: string }[] | undefined) ?? []) for (const c of base) anadir(v.fuente, c);
    }
    for (const h of n.hijos ?? []) vistas(h);
  };
  vistas(pagina.raiz);
  return { campos: usados, maestros };
}

/**
 * Plan de datos (AUDITORIA-PROPUESTAS §1): campos de cada fuente que leen ENTERA los indicadores y los gráficos de
 * la página. Todos piden la unión: con los mismos filtros, la lectura es idéntica y la memoria de la petición la
 * hace una sola vez (antes, un indicador y dos gráficos de la misma fuente eran tres lecturas completas).
 */
const planesLectura = new WeakMap<Pagina, Map<string, string[]>>();
export function camposLecturaCompleta(pagina: Pagina): Map<string, string[]> {
  let plan = planesLectura.get(pagina);
  if (plan) return plan;
  const m = new Map<string, Set<string>>();
  const anadir = (fuente: unknown, campos: unknown[]) => {
    if (typeof fuente !== "string" || !fuente) return;
    const cs = campos.filter((c): c is string => typeof c === "string" && !!c);
    if (!cs.length) return;
    let x = m.get(fuente);
    if (!x) m.set(fuente, (x = new Set()));
    for (const c of cs) x.add(c);
  };
  const visitar = (n: Nodo) => {
    const pr = (n.props ?? {}) as Record<string, unknown>;
    if (n.tipo === "kpi") {
      for (const pre of ["", "comp"]) {
        const k = (x: string) => (pre ? `${pre}${x[0]!.toUpperCase()}${x.slice(1)}` : x);
        if (pr[k("origen")] === "agregado" && pr[k("agregacion")] !== "cuenta") anadir(pr[k("fuente")], [pr[k("campo")]]);
      }
      if (pr.tendenciaFecha) anadir(pr.tendenciaFuente, [pr.tendenciaFecha, pr.tendenciaCampo]);
    }
    if (n.tipo === "grafico" && (pr.origen === undefined || pr.origen === "fuente")) {
      const series = Array.isArray(pr.series) ? (pr.series as { campo?: string }[]) : [];
      anadir(pr.fuente, [pr.dimension, pr.seriePor, pr.campoX, pr.campoY, pr.campoTamano, pr.campoInicio, pr.campoFin, ...series.map((x) => x.campo)]);
    }
    for (const h of n.hijos ?? []) visitar(h);
  };
  visitar(pagina.raiz);
  plan = new Map([...m].map(([f, cs]) => [f, [...cs].sort()]));
  planesLectura.set(pagina, plan);
  return plan;
}


/**
 * Campo con el que identificar registros de forma durable. Si la tabla tiene índice ID y campo ID, ID (convención
 * vERP); si no, null: se usa _dir, que solo vale dentro de una sesión. [VALIDAR] con el inspector (partes de índices).
 */
export function campoClaveDurable(t: TablaEsquema | undefined): string | null {
  if (t?.tieneIndiceId && t.campos.some((c) => c.id === "ID")) return "ID";
  return null;
}

/** Filtro de una llamada: de la propia fuente o impuesto por las reglas de datos de la app (no se puede quitar). */
export interface FiltroPlan {
  campo: string;
  op: string;
  valor?: unknown;
  origen: "fuente" | "regla" | "clave";
}

export interface LlamadaPlan {
  /** Fuente de la página (o la fuente que leen entera los indicadores y gráficos). */
  fuente: string;
  tipo: "lista" | "busqueda" | "registro" | "completa";
  tabla: string | null;
  busqueda?: string;
  campos: string[];
  /** Campos elegidos a mano en la fuente (si no, los que la página usa). */
  camposAMano: boolean;
  filtros: FiltroPlan[];
  orden: string[];
  /** Filas por página (null: un registro; para «completa», el máximo que se lee). */
  tamano: number | null;
  estado: "pide" | "soloTotal" | "noSePide";
  motivo?: string;
  /** Componentes que la usan (ids). */
  usadaPor: string[];
}

export interface AvisoPlan {
  nivel: "aviso" | "info";
  fuente?: string;
  texto: string;
}

export interface PlanDatos {
  rol: string;
  llamadas: LlamadaPlan[];
  avisos: AvisoPlan[];
}

/** Ids de los nodos que usan cada fuente (props.fuente, vistas de rejilla y fórmulas `fuentes.X`). */
function usosDeFuentes(pagina: Pagina): Map<string, string[]> & { enFormulas: Set<string> } {
  const usos = Object.assign(new Map<string, string[]>(), { enFormulas: new Set<string>() });
  const nombres = Object.keys(pagina.fuentes ?? {});
  const anadir = (f: string, id: string) => {
    const l = usos.get(f) ?? [];
    if (!l.includes(id)) l.push(id);
    usos.set(f, l);
  };
  const visitar = (n: Nodo) => {
    const pr = (n.props ?? {}) as Record<string, unknown>;
    if (typeof pr.fuente === "string") anadir(pr.fuente, n.id);
    for (const v of (pr.vistas as { fuente?: string }[] | undefined) ?? []) if (typeof v?.fuente === "string") anadir(v.fuente, n.id);
    const texto = JSON.stringify({ ...pr, visibleSi: n.visibleSi, activoSi: n.activoSi });
    for (const f of nombres)
      if (texto.includes(`fuentes.${f}`)) {
        anadir(f, n.id);
        usos.enFormulas.add(f);
      }
    for (const h of n.hijos ?? []) visitar(h);
  };
  visitar(pagina.raiz);
  // Los manejadores también pueden leer una fuente (fuentes.X en sus fórmulas).
  const manejadores = JSON.stringify(pagina.manejadores ?? {});
  for (const f of nombres)
    if (manejadores.includes(`fuentes.${f}`)) {
      anadir(f, "(manejadores)");
      usos.enFormulas.add(f);
    }
  return usos;
}

/** Lectores completos (indicadores y gráficos) de cada fuente. */
function lectoresCompletos(pagina: Pagina): Map<string, string[]> {
  const m = new Map<string, string[]>();
  const visitar = (n: Nodo) => {
    const pr = (n.props ?? {}) as Record<string, unknown>;
    const usa = (f: unknown) => {
      if (typeof f !== "string" || !f) return;
      const l = m.get(f) ?? [];
      if (!l.includes(n.id)) l.push(n.id);
      m.set(f, l);
    };
    if (n.tipo === "kpi") {
      for (const pre of ["", "comp"]) {
        const k = (x: string) => (pre ? `${pre}${x[0]!.toUpperCase()}${x.slice(1)}` : x);
        if (pr[k("origen")] === "agregado") usa(pr[k("fuente")]);
      }
      if (pr.tendenciaFecha) usa(pr.tendenciaFuente);
    }
    if (n.tipo === "grafico" && (pr.origen === undefined || pr.origen === "fuente")) usa(pr.fuente);
    for (const h of n.hijos ?? []) visitar(h);
  };
  visitar(pagina.raiz);
  return m;
}

/**
 * Listas que SOLO leen enteras los indicadores y gráficos (ninguna rejilla, tarjeta ni fórmula las usa): la página
 * no necesita sus 20 primeras filas. El runtime no las pide (sí calcula sus filtros de usuario y de panel, que los
 * indicadores y gráficos aplican).
 */
export function fuentesSoloEnteras(pagina: Pagina): Set<string> {
  const usos = usosDeFuentes(pagina);
  const lectores = lectoresCompletos(pagina);
  const out = new Set<string>();
  for (const [nombre, f] of Object.entries(pagina.fuentes ?? {})) {
    if ((f as { tipo?: string }).tipo !== "lista" || usos.enFormulas.has(nombre)) continue;
    const quien = usos.get(nombre) ?? [];
    const enteros = lectores.get(nombre) ?? [];
    if (quien.length && quien.every((id) => enteros.includes(id))) out.add(nombre);
  }
  return out;
}

/** Máximo de filas que leen entera una fuente los indicadores y gráficos (como el runtime). */
const MAXIMO_LECTURA_COMPLETA = 20_000;

/**
 * Qué pide la página a Velneo para un rol: cada llamada con su tabla, campos, filtros (los de las reglas de datos
 * marcados), orden y tamaño; lo que no se pide y por qué; y avisos de diseño.
 */
export function planDeDatos(app: App, pagina: Pagina, esquema: EsquemaLock | null, rol: string, query: Record<string, string> = {}): PlanDatos {
  const tabla = (id: string | null | undefined) => (id ? esquema?.tablas.find((t) => t.id === id) : undefined);
  const usados = camposUsados(pagina);
  const usos = usosDeFuentes(pagina);
  const permitidas = fuentesPermitidas(pagina, rol);
  const diferidas = fuentesDiferidas(pagina, query, rol);
  const soloEnteras = fuentesSoloEnteras(pagina);
  const reglasDe = (t: string | null) => {
    const r = t ? app.reglasDatos?.[t] : undefined;
    return r && !(r.exentos ?? []).includes(rol) ? r : null;
  };
  const llamadas: LlamadaPlan[] = [];
  const avisos: AvisoPlan[] = [];

  // En el editor la definición puede estar a medio escribir: cada fuente con sus valores por defecto (como al validar).
  const fuentes = new Map<string, Fuente>();
  for (const [nombre, cruda] of Object.entries(pagina.fuentes ?? {})) {
    const r = Fuente.safeParse(cruda);
    if (r.success) fuentes.set(nombre, r.data);
    else avisos.push({ nivel: "aviso", fuente: nombre, texto: `«${nombre}» no es válida (mira los problemas): no se puede saber qué pide` });
  }
  for (const [nombre, f] of fuentes) {
    const t = f.tipo === "busqueda" ? (f.tabla ?? null) : f.tabla;
    const clave = campoClaveDurable(tabla(t));
    const aMano = f.tipo !== "busqueda" && Array.isArray(f.campos);
    const campos = new Set<string>(aMano ? (f.campos as string[]) : (usados.get(nombre) ?? []));
    if (clave) campos.add(clave);
    const regla = reglasDe(t);
    const filtros: FiltroPlan[] = [
      ...(f.tipo === "lista" ? f.filtros.map((x) => ({ campo: x.campo, op: x.op, valor: x.valor, origen: "fuente" as const })) : []),
      ...(f.tipo === "registro" ? [{ campo: f.campoClave ?? clave ?? "_dir", op: "eq", valor: f.clave, origen: "clave" as const }] : []),
      ...(regla?.filtros ?? []).map((x) => ({ campo: x.campo, op: x.op, valor: x.valor, origen: "regla" as const })),
    ];
    let estado: LlamadaPlan["estado"] = "pide";
    let motivo: string | undefined;
    if (!permitidas.has(nombre)) {
      estado = "noSePide";
      motivo = "Solo la usan componentes que este rol no ve";
    } else if (diferidas.omitir.has(nombre)) {
      estado = "noSePide";
      motivo = "Vista no elegida o pestaña cerrada: se pide al abrirla";
    } else if (soloEnteras.has(nombre)) {
      estado = "noSePide";
      motivo = "Solo la leen entera los indicadores y gráficos (llega aparte): no hace falta su primera página";
    } else if (diferidas.soloTotal.has(nombre)) {
      estado = "soloTotal";
      motivo = "Pestaña cerrada: solo el total (una fila)";
    }
    llamadas.push({
      fuente: nombre,
      tipo: f.tipo,
      tabla: t,
      ...(f.tipo === "busqueda" ? { busqueda: f.busqueda } : {}),
      campos: estado === "soloTotal" ? (clave ? [clave] : []) : [...campos].sort(),
      camposAMano: aMano,
      filtros,
      orden: f.tipo === "lista" ? (f.orden ?? []) : [],
      tamano: f.tipo === "registro" ? null : estado === "soloTotal" ? 1 : f.pagina,
      estado,
      ...(motivo ? { motivo } : {}),
      usadaPor: usos.get(nombre) ?? [],
    });

    // Avisos de diseño de esta fuente
    if (!(usos.get(nombre) ?? []).length) avisos.push({ nivel: "aviso", fuente: nombre, texto: `«${nombre}» no la usa ningún componente: se pide para nada. Bórrala o úsala` });
    if (t && !clave && (f.tipo === "registro" || (f.tipo === "lista" && (usos.get(nombre) ?? []).length)))
      avisos.push({ nivel: "aviso", fuente: nombre, texto: `${t} no tiene clave durable (índice ID): los registros se identifican por _dir, que cambia al regenerar la tabla. [VALIDAR] con el inspector de esquema` });
    if (aMano) {
      const sobran = (f.campos as string[]).filter((c) => c !== clave && !(usados.get(nombre)?.has(c) ?? false));
      if (sobran.length) avisos.push({ nivel: "info", fuente: nombre, texto: `«${nombre}» pide ${sobran.join(", ")}, que no usa ningún componente de la página` });
    }
    if (f.tipo !== "registro" && f.pagina > 100) avisos.push({ nivel: "aviso", fuente: nombre, texto: `«${nombre}» pide ${f.pagina} filas por página: la página tardará más. Con 20–50 y paginación, la primera pantalla sale antes` });
    if (f.tipo === "lista" && !(f.orden ?? []).length && estado === "pide" && !soloEnteras.has(nombre)) avisos.push({ nivel: "info", fuente: nombre, texto: `«${nombre}» no tiene orden: sale en el del índice de la lista de ${t}${tabla(t)?.indiceLista ? ` (${tabla(t)!.indiceLista})` : ""}` });
  }

  // La misma lectura en dos fuentes (misma tabla, filtros y orden): podría ser una.
  const firmas = new Map<string, string>();
  for (const l of llamadas) {
    if (l.tipo !== "lista" || l.estado !== "pide") continue;
    const firma = JSON.stringify([l.tabla, l.filtros, l.orden]);
    const otra = firmas.get(firma);
    if (otra) avisos.push({ nivel: "info", fuente: l.fuente, texto: `«${otra}» y «${l.fuente}» leen lo mismo de ${l.tabla} (mismos filtros y orden): con una sola fuente se pide una vez` });
    else firmas.set(firma, l.fuente);
  }

  // Lecturas completas de indicadores y gráficos (una por fuente, con la unión de campos).
  const completas = camposLecturaCompleta(pagina);
  for (const [fuente, lectores] of lectoresCompletos(pagina)) {
    const f = fuentes.get(fuente);
    if (!f || f.tipo === "registro") continue;
    const base = llamadas.find((l) => l.fuente === fuente);
    const t = f.tipo === "busqueda" ? (f.tabla ?? null) : f.tabla;
    llamadas.push({
      fuente,
      tipo: "completa",
      tabla: t,
      ...(f.tipo === "busqueda" ? { busqueda: f.busqueda } : {}),
      campos: completas.get(fuente) ?? [],
      camposAMano: false,
      filtros: (base?.filtros ?? []).filter((x) => x.origen !== "clave"),
      orden: f.tipo === "lista" ? (f.orden ?? []) : [],
      tamano: MAXIMO_LECTURA_COMPLETA,
      estado: permitidas.has(fuente) ? "pide" : "noSePide",
      ...(permitidas.has(fuente) ? {} : { motivo: "Solo la usan componentes que este rol no ve" }),
      usadaPor: lectores,
    });
  }
  return { rol, llamadas, avisos };
}

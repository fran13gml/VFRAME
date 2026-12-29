/**
 * Revisión del conjunto (IA-APP-COMPLETA.md §4.3.5, fase P3): la app entera, sin IA y siempre igual.
 *   · estructura: el mapa (huérfanas, flechas rotas, parámetros, roles) y el plan (pendientes, fuera del plan);
 *   · validador: errores y avisos de toda la app;
 *   · buenas prácticas de hoy en un ERP web (Odoo 18, Business Central) y WCAG 2.2 AA: cada hallazgo dice el
 *     componente de serie que encaja y trae la petición para la IA;
 *   · tareas de Velneo de TODA la app, con los ficheros JS juntos (lo que pidió la IA y aceptó el desarrollador
 *     queda en app.json › pendientesVelneo hasta que el esquema dice que ya está).
 * Solo estructura: ningún dato de negocio.
 */
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { COMPONENTES_CAMPO } from "./componentes.js";
import type { Nodo, Pagina } from "./esquemas.js";
import { subramasDe } from "./eventos/catalogo.js";
import type { Instruccion } from "./eventos/tipos.js";
import { calcularMapa } from "./mapa.js";
import { estadoPlan, leerPlan } from "./plan.js";
import { estadoTareas, tareasVelneo, type DeclaradoVelneo, type EstadoTarea, type TareaVelneo } from "./ia/tareas-velneo.js";
import { CambioVelneo, ProcesoNecesario } from "./ia/esbozo.js";
import { validarApp, type AppCargada, type Problema } from "./validar.js";
import { expandirPropios } from "./propios.js";
import { cumplimientoRegla } from "./contextos.js";

export type NivelHallazgo = "error" | "mejora" | "info";
export type GrupoRevision = "estructura" | "validador" | "practicas" | "plan" | "propios";

export interface Hallazgo {
  grupo: GrupoRevision;
  nivel: NivelHallazgo;
  /** Clave estable (para no repetir y para las pruebas). */
  clave: string;
  texto: string;
  pagina?: string;
  nodo?: string;
  /** Qué hacer, en una línea; si encaja un componente de serie, cuál. */
  sugerencia?: string;
  /** Petición lista para el chat de la IA. */
  peticionIA?: string;
}

export interface Revision {
  hallazgos: Hallazgo[];
  tareas: TareaVelneo[];
  estados: Map<string, EstadoTarea>;
  resumen: { paginas: number; errores: number; mejoras: number; info: number; tareasPendientes: number };
}

/** Lo que la IA pidió en Velneo y el desarrollador aceptó (app.json › pendientesVelneo), leído con su formato. */
export function declaradoDeApp(app: AppCargada["app"]): DeclaradoVelneo {
  const p = app.pendientesVelneo;
  const procesos = (p?.procesos ?? []).flatMap((x) => {
    const r = ProcesoNecesario.safeParse(x);
    return r.success ? [r.data] : [];
  });
  const cambios = (p?.cambios ?? []).flatMap((x) => {
    const r = CambioVelneo.safeParse(x);
    return r.success ? [r.data] : [];
  });
  return { procesos, cambios } as DeclaradoVelneo;
}

/** Junta lo declarado (sin repetir por id: lo último manda). */
export function mezclarDeclarado(a: DeclaradoVelneo, b: DeclaradoVelneo): DeclaradoVelneo {
  const porId = <T extends { id: string }>(x: readonly T[], y: readonly T[], k: (t: T) => string = (t) => t.id) => [...new Map([...x, ...y].map((t) => [k(t), t])).values()];
  return { procesos: porId(a.procesos, b.procesos), cambios: porId(a.cambios, b.cambios, (t) => `${t.tipo}:${t.tabla ?? ""}:${t.id}`) };
}

const recorrer = (n: Nodo, f: (n: Nodo, padres: Nodo[]) => void, padres: Nodo[] = []) => {
  f(n, padres);
  for (const h of n.hijos ?? []) recorrer(h, f, [...padres, n]);
};
const instrucciones = (l: readonly Instruccion[], f: (i: Instruccion, hermanas: readonly Instruccion[], k: number) => void) =>
  l.forEach((i, k) => {
    if (i.desactivada) return;
    f(i, l, k);
    subramasDe(i).forEach((s) => instrucciones(s.lista, f));
  });

const PALABRAS_FECHA = /agenda|calendari|planific|cita|turno|mantenimiento|preventiv|entrega|reparto|vencimient|visita|reserva/i;
const BORRAN = new Set(["eliminarRegistro", "eliminarFilasRejilla", "eliminarFicha", "eliminarDelDisco"]);
const CONFIRMAN = new Set(["pregunta", "confirmarEscribiendo"]);

export function revisarApp(c: AppCargada, esquema: EsquemaLock | null, problemas: readonly Problema[] = validarApp(c, esquema)): Revision {
  const h: Hallazgo[] = [];
  const anadir = (x: Hallazgo) => {
    if (!h.some((y) => y.clave === x.clave)) h.push(x);
  };
  const tabla = (id: unknown): TablaEsquema | undefined => (typeof id === "string" ? esquema?.tablas.find((t) => t.id === id) : undefined);
  const paginasNormales = c.paginas.filter((p) => p.tipo !== "formulario");

  // ---- estructura: el mapa
  const mapa = calcularMapa(c);
  for (const a of mapa.avisos) anadir({ grupo: "estructura", nivel: a.tipo === "huerfana" ? "mejora" : "error", clave: `mapa:${a.tipo}:${a.pagina ?? ""}:${a.flecha ?? a.texto}`, texto: a.texto, ...(a.pagina ? { pagina: a.pagina } : {}), sugerencia: a.tipo === "huerfana" ? "Ponla en el menú o enlázala desde otra página (o quítala si sobra)" : "Corrígelo en la página o pídeselo a la IA" });

  // ---- plan
  const plan = leerPlan(c.app);
  if (plan) {
    for (const e of estadoPlan(plan, c.paginas, esquema)) {
      for (const p of e.paginas)
        if (p.estado !== "hecha")
          anadir({
            grupo: "plan",
            nivel: "info",
            clave: `plan:${p.plan.id}`,
            texto: `«${p.plan.titulo}» (módulo ${e.modulo.titulo}) está en el plan pero no existe todavía`,
            sugerencia: p.estado === "pendiente" ? "Pulsa «Generar» en el módulo (sin IA)" : p.estado === "esperaVelneo" ? `Antes hay que crear la tabla ${p.plan.tabla} en Velneo (ver «Qué hacer en Velneo»)` : "Pídesela a la IA desde el plan",
          });
    }
    const enPlan = new Set(plan.modulos.flatMap((m) => m.paginas.flatMap((p) => [p.id, `ficha_${p.id}`])));
    const fuera = paginasNormales.filter((p) => !enPlan.has(p.id) && p.ruta !== "/");
    if (fuera.length && plan.modulos.length) anadir({ grupo: "plan", nivel: "info", clave: "plan:fuera", texto: `${fuera.length} página${fuera.length === 1 ? "" : "s"} no ${fuera.length === 1 ? "está" : "están"} en el plan: ${fuera.slice(0, 6).map((p) => p.id).join(", ")}${fuera.length > 6 ? "…" : ""}`, sugerencia: "Añádelas a su módulo para que el plan sea el mapa de la app" });
  }

  // ---- buenas prácticas
  const movil = new Set((plan?.personas ?? []).filter((p) => p.dispositivo === "movil" || p.dispositivo === "ambos").map((p) => p.rol));
  for (const pOriginal of c.paginas) {
    const p: Pagina = expandirPropios(pOriginal, c.app).pagina;
    const donde = { pagina: p.id };
    const rolesPagina = p.roles ?? c.app.roles.map((r) => r.id);
    if (!p.titulo?.trim() && p.tipo !== "formulario") anadir({ grupo: "practicas", nivel: "mejora", clave: `titulo:${p.id}`, ...donde, texto: `La página ${p.id} no tiene título`, sugerencia: "El título es lo que anuncia el lector de pantalla y lo que sale en la pestaña (WCAG 2.4.2)" });
    let hayCalendario = false;
    let hayTarjetas = false;
    recorrer(p.raiz, (n) => {
      if (n.tipo === "calendario") hayCalendario = true;
      if (n.tipo === "tarjetas") hayTarjetas = true;
    });
    recorrer(p.raiz, (n) => {
      const pr = (n.props ?? {}) as Record<string, unknown>;
      const nodo = { ...donde, nodo: n.id };
      if (n.tipo === "rejilla") {
        const f = (p.fuentes ?? {})[String(pr.fuente ?? "")];
        const t = f && "tabla" in f ? tabla(f.tabla) : undefined;
        const columnas = Array.isArray(pr.columnas) ? pr.columnas.length : 0;
        const conBusqueda = Array.isArray(pr.busquedaRapida) ? pr.busquedaRapida.length > 0 : !!pr.busquedaRapida;
        const conFiltros = pr.filtrosUsuario !== false && pr.filtrosUsuario !== undefined;
        if (f?.tipo === "lista" && !conBusqueda && !conFiltros)
          anadir({ grupo: "practicas", nivel: "mejora", clave: `buscar:${p.id}:${n.id}`, ...nodo, texto: `La rejilla ${n.id} (${f.tabla}) no deja buscar ni filtrar`, sugerencia: "Activa la búsqueda rápida y los filtros de columna de la rejilla", peticionIA: `En la página ${p.id}, añade a la rejilla ${n.id} la búsqueda rápida por su campo de nombre o código y los filtros de columna.` });
        if (t?.tipoTabla === "arbolada")
          anadir({ grupo: "practicas", nivel: "mejora", clave: `arbol:${p.id}:${n.id}`, ...nodo, texto: `${t.id} es una tabla arbolada y se enseña como lista plana`, sugerencia: "Usa el componente «Árbol»", peticionIA: `En la página ${p.id}, enseña ${t.id} con el componente árbol (con buscador) en vez de la rejilla ${n.id}, y al elegir un nodo abre su ficha.` });
        const fecha = t?.campos.find((x) => x.tipo === "fecha" || x.tipo === "fechaHora");
        if (fecha && !hayCalendario && PALABRAS_FECHA.test(`${p.titulo ?? ""} ${p.id} ${t?.nombre ?? ""}`))
          anadir({ grupo: "practicas", nivel: "mejora", clave: `calendario:${p.id}:${n.id}`, ...nodo, texto: `«${p.titulo ?? p.id}» trabaja con fechas (${fecha.id}) y solo tiene una lista`, sugerencia: "Añade un «Calendario» (mes, semana, agenda) junto a la rejilla", peticionIA: `En la página ${p.id}, añade un calendario de ${t!.id} por ${fecha.id} junto a la rejilla ${n.id}, con vista agenda en el móvil y que al mover un evento se grabe la fecha nueva.` });
        if (columnas > 5 && !hayTarjetas && rolesPagina.some((r) => movil.has(r)))
          anadir({ grupo: "practicas", nivel: "mejora", clave: `movil:${p.id}:${n.id}`, ...nodo, texto: `La rejilla ${n.id} tiene ${columnas} columnas y la usa un rol que trabaja en el móvil`, sugerencia: "En el móvil, «Tarjetas» con lo esencial se leen mejor que una rejilla ancha", peticionIA: `En la página ${p.id}, añade una vista en tarjetas de la fuente de ${n.id} para el móvil, con lo esencial de cada registro.` });
      }
      if (n.tipo === "formulario") {
        const f = (p.fuentes ?? {})[String(pr.fuente ?? "")];
        const t = f && "tabla" in f ? tabla(f.tabla) : undefined;
        let campos = 0;
        let organizada = false;
        let conEstados = false;
        let conActividad = false;
        let conDocumentos = false;
        recorrer(n, (x) => {
          if (COMPONENTES_CAMPO.has(x.tipo)) campos++;
          if (["pestanas", "acordeon", "pasos", "grupo"].includes(x.tipo)) organizada = true;
          if (x.tipo === "lineaEstados") conEstados = true;
          if (x.tipo === "actividad") conActividad = true;
          if (x.tipo === "documentos") conDocumentos = true;
        });
        if (campos > 15 && !organizada)
          anadir({ grupo: "practicas", nivel: "mejora", clave: `ficha:${p.id}:${n.id}`, ...nodo, texto: `La ficha ${n.id} tiene ${campos} campos seguidos`, sugerencia: "Agrúpalos en «Pestañas», «Acordeón» o cajas de grupo (lo habitual: General, Datos económicos, Logística…)", peticionIA: `En la página ${p.id}, organiza los campos de la ficha ${n.id} en pestañas por tema, dejando lo más usado en la primera.` });
        const estado = t?.campos.find((x) => x.enlace?.tipo === "estatica" && /EST|ESTADO|SIT/.test(x.id) && (esquema?.tablasEstaticas.find((s) => s.id === x.enlace!.tabla)?.items.length ?? 0) >= 3);
        if (estado && !conEstados)
          anadir({ grupo: "practicas", nivel: "mejora", clave: `estados:${p.id}:${n.id}`, ...nodo, texto: `${t!.id} tiene un estado (${estado.id}) y la ficha no lo enseña como línea de estados`, sugerencia: "Añade una «Línea de estados» arriba de la ficha; cada paso puede lanzar el proceso de Velneo que lo cambia", peticionIA: `En la página ${p.id}, añade arriba de la ficha ${n.id} una línea de estados con el campo ${estado.id}; al elegir el siguiente estado, ejecuta el proceso de Velneo que lo cambia (si no existe, descríbelo) y refresca.` });
        const importante = t && esquema && ((t.plurales?.length ?? 0) > 0 || esquema.tablas.filter((x) => x.campos.some((cc) => cc.enlace?.tabla === t.id)).length >= 3);
        if (importante && !conActividad && !conDocumentos && f?.tipo === "registro")
          anadir({ grupo: "practicas", nivel: "info", clave: `historial:${p.id}:${n.id}`, ...nodo, texto: `La ficha de ${t!.nombre} es central en la app y no tiene historial ni documentos`, sugerencia: "Las fichas importantes suelen llevar «Actividad» (quién cambió qué y notas) y «Documentos»", peticionIA: `En la página ${p.id}, añade a la ficha ${n.id} una pestaña «Actividad» con el componente actividad (cambios y notas)${c.app.documentos ? " y otra «Documentos» con el componente documentos" : ""}.` });
      }
      if (n.tipo === "boton" && !String(pr.texto ?? "").trim() && pr.icono)
        anadir({ grupo: "practicas", nivel: "mejora", clave: `icono:${p.id}:${n.id}`, ...nodo, texto: `El botón ${n.id} solo tiene icono`, sugerencia: "Ponle texto (o al menos una descripción): sin él, un lector de pantalla no sabe qué hace (WCAG 4.1.2)" });
    });
    // Borrar sin confirmar (lo que no se deshace se confirma: WCAG 3.3.4 y costumbre de cualquier ERP).
    for (const [id, m] of Object.entries(p.manejadores ?? {})) {
      instrucciones(m.instrucciones ?? [], (i, hermanas, k) => {
        if (!BORRAN.has(i.cmd)) return;
        const antes = hermanas.slice(0, k).some((x) => CONFIRMAN.has(x.cmd));
        if (!antes) anadir({ grupo: "practicas", nivel: "mejora", clave: `confirmar:${p.id}:${id}:${i.cmd}`, ...donde, texto: `El manejador ${id} borra («${i.cmd}») sin preguntar antes`, sugerencia: "Pon una «Pregunta» antes (o «Confirmar escribiendo» si borra mucho)", peticionIA: `En la página ${p.id}, en el manejador ${id}, pide confirmación con una pregunta antes de ${i.cmd}.` });
      });
    }
  }

  // ---- propios sin usar
  const usados = new Set<string>();
  const comandosUsados = new Set<string>();
  for (const p of c.paginas) {
    recorrer(p.raiz, (n) => n.tipo === "propio" && usados.add(String(n.props?.componente)));
    for (const m of Object.values(p.manejadores ?? {})) instrucciones(m.instrucciones ?? [], (i) => i.cmd === "comandoPropio" && comandosUsados.add(String(i.comando)));
  }
  for (const [id, d] of Object.entries(c.app.componentes ?? {})) if (!usados.has(id)) anadir({ grupo: "propios", nivel: "info", clave: `propio:${id}`, texto: `El componente propio «${d.nombre}» no se usa en ninguna página`, sugerencia: "Úsalo o quítalo en «Propios»" });
  for (const [id, d] of Object.entries(c.app.comandos ?? {})) if (!comandosUsados.has(id)) anadir({ grupo: "propios", nivel: "info", clave: `comando:${id}`, texto: `El comando propio ${id} («${d.nombre}») no se usa`, sugerencia: "Úsalo o quítalo en «Propios»" });

  // ---- lógica de negocio: las reglas con efecto que una página no cumple
  for (const r of c.app.logica ?? [])
    for (const x of cumplimientoRegla(r, c.app, c.paginas))
      if (!x.cumple) anadir({ grupo: "practicas", nivel: "mejora", clave: `logica:${r.id}:${x.pagina}`, texto: `«${r.texto}»: ${x.detalle}`, pagina: x.pagina, sugerencia: "Corrígelo en la ficha o vuelve a generarla", peticionIA: `En la página ${x.pagina}, cumple la regla de negocio «${r.texto}».` });

  // ---- validador: cada error/aviso, a su grupo (con su página)
  for (const pr of problemas) {
    const pag = /^(?:paginas|formularios)\/([^.]+)\.json/.exec(pr.donde)?.[1];
    anadir({ grupo: "validador", nivel: pr.nivel === "error" ? "error" : "info", clave: `val:${pr.donde}:${pr.mensaje}`, texto: pr.mensaje, ...(pag ? { pagina: pag } : {}), sugerencia: pr.donde });
  }

  // ---- tareas de Velneo de toda la app
  const declarado = declaradoDeApp(c.app);
  const { tareas } = tareasVelneo(c.app, problemas, declarado);
  const estados = estadoTareas(tareas, c.app, esquema, problemas, declarado);
  const orden: Record<NivelHallazgo, number> = { error: 0, mejora: 1, info: 2 };
  h.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
  return {
    hallazgos: h,
    tareas,
    estados,
    resumen: {
      paginas: paginasNormales.length,
      errores: h.filter((x) => x.nivel === "error").length,
      mejoras: h.filter((x) => x.nivel === "mejora").length,
      info: h.filter((x) => x.nivel === "info").length,
      tareasPendientes: tareas.filter((t) => estados.get(t.clave) !== "hecha").length,
    },
  };
}

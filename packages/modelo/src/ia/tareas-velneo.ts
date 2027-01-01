/**
 * «Qué hay que hacer en Velneo para que funcione» (GENERADOR-IA.md §8). Junta dos fuentes:
 *  - lo que la IA declara que hay que crear (procesos, campos, índices, búsquedas…), con su especificación;
 *  - lo que el VALIDADOR detecta al comparar la definición con el esquema: permisos que le faltan a un rol en el
 *    perfil de seguridad, y objetos que no existen.
 * Un objeto que no existe solo es tarea de Velneo si la IA lo ha declarado; si no, es un error de la IA (se le
 * devuelve para que use lo que hay). Los permisos que faltan siempre son tarea de Velneo: el objeto existe.
 */
import { pasosCampoContexto } from "../contextos.js";
import type { EsquemaLock } from "@velneo-builder/conector";
import type { App } from "../esquemas.js";
import type { Problema } from "../validar.js";
import { pasosProcesoDisco, pasosTabla, scriptDisco, TABLA_FWK_DISCO_TMP, type PiezaVelneo } from "../velneo/piezas.js";
import { pasosTablaNueva } from "../tablas-nuevas.js";

export type TipoTarea = "proceso" | "campo" | "indice" | "busqueda" | "tabla" | "permiso" | "otro";

export interface TareaVelneo {
  /** Clave estable (para no repetir). */
  clave: string;
  tipo: TipoTarea;
  /** Objeto de Velneo: «VTA_PED_SERVIR», «ART_M.PESO», «perfil de admin». */
  objeto: string;
  /** Una línea: «Crear el proceso VTA_PED_SERVIR». */
  titulo: string;
  /** Qué hacer, paso a paso (vDevelop / vAdmin). */
  pasos: string[];
  /** Por qué (el problema del validador o lo que dijo la IA). */
  porque?: string;
  /** Documentación oficial de Velneo en que se apoya (solo doc.velneo.com). */
  doc?: string[];
  /** Fichero que el desarrollador pega en Velneo (p. ej. FWK_DISCO.js con las carpetas de la app). */
  fichero?: PiezaVelneo;
}

/** Lo que la IA declara en el esbozo. */
export interface DeclaradoVelneo {
  procesos: { id: string; objetivo: string; tabla?: string | undefined; js?: string | undefined; entradas: { nombre: string; tipo: string; descripcion?: string | undefined }[]; salidas: { nombre: string; tipo: string; descripcion?: string | undefined }[]; pasos: string[]; doc?: string[] | undefined }[];
  cambios: { tipo: "campo" | "indice" | "busqueda" | "tabla" | "otro"; id: string; tabla?: string | undefined; descripcion: string; pasos?: string[] | undefined; doc?: string[] | undefined }[];
}

/** Solo enlaces a la documentación de Velneo (lo demás que escriba la IA no se enseña como enlace). */
const docs = (l: readonly string[] | undefined) => {
  const v = (l ?? []).filter((u) => /^https:\/\/doc\.velneo\.com\/[^\s?#]*$/.test(u)).slice(0, 5);
  return v.length ? { doc: v } : {};
};

const vars = (l: { nombre: string; tipo: string; descripcion?: string | undefined }[]) => l.map((v) => `${v.nombre} (${v.tipo}${v.descripcion ? `: ${v.descripcion}` : ""})`).join(", ") || "ninguna";

/** Nombre del objeto que menciona un problema del validador (si lo hay). */
const RE_FALTA = [
  { re: /El proceso (\S+) no existe/, tipo: "proceso" as const },
  { re: /La búsqueda (\S+) no existe/, tipo: "busqueda" as const },
  { re: /La tabla (\S+) no existe/, tipo: "tabla" as const },
  { re: /^(\S+) no tiene el campo (\S+)/, tipo: "campo" as const },
  { re: /^(\S+)\.(\S+) no existe/, tipo: "campo" as const },
  { re: /El proceso (\S+) no está en el esquema/, tipo: "proceso" as const },
];

const RE_PERMISO: { re: RegExp; que: (m: RegExpExecArray) => { objeto: string; accion: string } }[] = [
  { re: /No puede leer la tabla (\S+)/, que: (m) => ({ objeto: m[1]!, accion: `leer la tabla ${m[1]} (GET)` }) },
  { re: /No puede ejecutar el proceso (\S+)/, que: (m) => ({ objeto: m[1]!, accion: `ejecutar el proceso ${m[1]}` }) },
  { re: /No puede ejecutar la búsqueda (\S+)/, que: (m) => ({ objeto: m[1]!, accion: `ejecutar la búsqueda ${m[1]}` }) },
  { re: /No puede ((?:dar altas|modificar|eliminar)(?:, (?:dar altas|modificar|eliminar))*) en (\S+)/, que: (m) => ({ objeto: m[2]!, accion: `${m[1]} en la tabla ${m[2]} (${m[1]!.replace("dar altas", "POST").replace("modificar", "PATCH").replace("eliminar", "DELETE")})` }) },
];

/**
 * Reparte los problemas: los que son trabajo en Velneo (tareas) y los que no (restantes). Añade las tareas que la
 * IA declaró aunque el validador no las mencione (p. ej. un índice para que una búsqueda vaya rápida).
 */
export function tareasVelneo(app: App, problemas: readonly Problema[], declarado: DeclaradoVelneo = { procesos: [], cambios: [] }): { tareas: TareaVelneo[]; restantes: Problema[] } {
  const tareas = new Map<string, TareaVelneo>();
  const restantes: Problema[] = [];
  const poner = (t: TareaVelneo) => {
    if (!tareas.has(t.clave)) tareas.set(t.clave, t);
  };
  const procesoDeclarado = new Map(declarado.procesos.map((p) => [p.id, p]));
  const cambioDeclarado = (tipo: string, id: string) => declarado.cambios.find((c) => c.tipo === tipo && (c.id === id || `${c.tabla}.${c.id}` === id));

  // Lo declarado por la IA, en su orden (primero lo que hay que crear).
  for (const p of declarado.procesos)
    poner({
      clave: `proceso:${p.id}`,
      tipo: "proceso",
      objeto: p.id,
      titulo: `Crear el proceso ${p.id}`,
      pasos: p.js
        ? [
            `En vDevelop, proyecto de datos${p.tabla ? ` (tabla ${p.tabla})` : ""}: fichero de script ${p.id}.js con el código que da Velella (botón «Descargar ${p.id}.js»). Para qué: ${p.objetivo}`,
            `Proceso ${p.id} de tipo JavaScript apuntando a ese fichero, sin origen${p.tabla ? " (o con origen ficha de " + p.tabla + " si el script usa theRegisterIn)" : ""}`,
            `Variables locales, no privadas: de entrada ${vars(p.entradas)}; de salida ${vars(p.salidas)}`,
            ...p.pasos.map((x) => `  ${x}`),
            "Marca «Acceso web» en el proceso",
          ]
        : [
            `En vDevelop, proyecto de datos${p.tabla ? ` (tabla ${p.tabla})` : ""}: nuevo proceso ${p.id}. Para qué: ${p.objetivo}`,
            `Variables locales de entrada: ${vars(p.entradas)}. De salida: ${vars(p.salidas)} (las internas, privadas)`,
            ...p.pasos.map((x) => `  ${x}`),
            "Marca «Acceso web» en el proceso",
          ],
      ...(p.js ? { fichero: { nombre: `${p.id}.js`, contenido: p.js } } : {}),
      ...docs(p.doc),
    });
  for (const c of declarado.cambios) {
    const objeto = c.tabla && c.tipo !== "tabla" ? `${c.tabla}.${c.id}` : c.id;
    const titulo = { campo: `Crear el campo ${objeto}`, indice: `Crear el índice ${objeto}`, busqueda: `Crear la búsqueda ${c.id}`, tabla: `Crear la tabla ${c.id}`, otro: c.id }[c.tipo];
    poner({ clave: `${c.tipo}:${objeto}`, tipo: c.tipo, objeto, titulo, pasos: [c.descripcion, ...(c.pasos ?? []), ...(c.tipo === "busqueda" || c.tipo === "tabla" ? ["Marca «Acceso web»"] : [])], ...docs(c.doc) });
  }

  // Contextos de datos que esperan un campo nuevo (CONTEXTOS-DATOS §2.5) y reglas de lógica que hay que hacer cumplir en Velneo.
  for (const [, cx] of Object.entries(app.contextos ?? {}))
    for (const r of cx.revisar)
      if (r.tipo === "campoNuevo")
        poner({ clave: `campo:${cx.tabla}.${r.campo}`, tipo: "campo", objeto: `${cx.tabla}.${r.campo}`, titulo: `Crear el campo ${cx.tabla}.${r.campo} («${cx.nombre}»)`, pasos: pasosCampoContexto(cx, r.campo, r.indice, undefined, app.roles.map((x) => x.id)), porque: `Para saber qué registros son de «${cx.nombre}»` });
  for (const r of app.logica ?? [])
    if (r.activa !== false && r.efecto?.tipo === "requiereVelneo")
      poner({ clave: `logica:${r.id}`, tipo: r.efecto.objeto ? "proceso" : "otro", objeto: r.efecto.objeto ?? r.id, titulo: `Hacer cumplir en Velneo: ${r.texto}`, pasos: [`La regla de negocio «${r.texto}» se hace cumplir en Velneo (trigger anterior de la tabla o un proceso que la web llame), no en la web.`, r.efecto.objeto ? `Crea el proceso ${r.efecto.objeto} y, en la ficha, usa «Ejecutar proceso» en su acción.` : "Pide a la IA el JS del trigger o del proceso: «haz cumplir esta regla en Velneo».", "Cuando exista, ponle su nombre en la regla (pestaña Lógica de negocio) y la tarea se marca sola."], porque: r.texto });

  // Piezas del framework (ficheros: FWK_DISCO y su tabla de paso): siempre son tarea de Velneo, con su guía y su script.
  const delDisco = new Set<Problema>();
  const tablaTmp = app.documentos?.tablaTemporal ?? TABLA_FWK_DISCO_TMP.id;
  for (const p of problemas) {
    if (!p.donde.startsWith("app.json › documentos")) continue;
    if (p.donde.includes("tablaTemporal")) {
      delDisco.add(p);
      poner({ clave: `tabla:${tablaTmp}`, tipo: "tabla", objeto: tablaTmp, titulo: `Crear la tabla ${tablaTmp} (ficheros en tránsito)`, pasos: pasosTabla({ ...TABLA_FWK_DISCO_TMP, id: tablaTmp }), porque: p.mensaje });
    } else if (/FWK_DISCO|CARPETAS|carpeta|proceso/.test(p.mensaje) && /› (proceso|carpetas)/.test(p.donde)) {
      delDisco.add(p);
      poner({ clave: "proceso:FWK_DISCO", tipo: "proceso", objeto: "FWK_DISCO", titulo: "Crear el proceso JavaScript FWK_DISCO (disco del servidor)", pasos: pasosProcesoDisco(app.documentos), porque: p.mensaje, fichero: scriptDisco(app.documentos) });
    }
  }

  // Objetos que no existen y nadie ha declarado: es un error de la IA; pedir permisos para ellos sobra.
  const inexistentes = new Set<string>();
  for (const p of problemas)
    for (const x of RE_FALTA) {
      const m = x.re.exec(p.mensaje);
      if (m && x.tipo !== "campo" && !(x.tipo === "proceso" ? procesoDeclarado.has(m[1]!) : cambioDeclarado(x.tipo, m[1]!))) inexistentes.add(m[1]!);
    }

  // Tablas que el plan necesita y no existen: tarea paso a paso (con su definición, si la hay).
  const defs = new Map((app.plan?.tablasNuevas ?? []).map((t) => [t.id, t]));
  const rolesDeTabla = (id: string) => [...new Set((app.plan?.modulos ?? []).filter((m) => m.paginas.some((p) => p.tabla === id)).flatMap((m) => (m.roles.length ? m.roles : app.roles.map((r) => r.id))))];
  const delPlan = new Set<Problema>();
  for (const p of problemas) {
    const m = p.donde.startsWith("app.json › plan") ? /La tabla (\S+) no está en el esquema/.exec(p.mensaje) : null;
    if (!m) continue;
    delPlan.add(p);
    const id = m[1]!;
    const d = defs.get(id);
    poner(
      d
        ? { clave: `tabla:${id}`, tipo: "tabla", objeto: id, titulo: `Crear la tabla ${id} («${d.nombre}»)`, pasos: pasosTablaNueva(d, rolesDeTabla(id)), porque: "La usa el plan de la app" }
        : {
            clave: `tabla:${id}`,
            tipo: "tabla",
            objeto: id,
            titulo: `Crear la tabla ${id}`,
            pasos: [`El plan usa la tabla ${id}, pero nadie la ha definido todavía. En el Plan, pulsa «Que la IA defina las tablas que faltan» y aquí saldrán sus campos e índices, paso a paso`, "O cambia la página del plan a una tabla que ya exista"],
            porque: "La usa el plan de la app",
          },
    );
  }
  // Las definidas que aún no usa ninguna página también se crean (las pide el plan).
  for (const [id, d] of defs)
    if (!tareas.has(`tabla:${id}`) && problemas.some((p) => p.donde.startsWith("app.json › plan › tablasNuevas") && p.mensaje.includes(id)))
      poner({ clave: `tabla:${id}`, tipo: "tabla", objeto: id, titulo: `Crear la tabla ${id} («${d.nombre}»)`, pasos: pasosTablaNueva(d, rolesDeTabla(id)), porque: "La define el plan de la app" });

  for (const p of problemas) {
    if (delDisco.has(p) || delPlan.has(p)) continue;
    const perm = RE_PERMISO.map((x) => ({ x, m: x.re.exec(p.mensaje) })).find((y) => y.m);
    const rol = /roles › (\S+)/.exec(p.donde)?.[1];
    if (perm && rol && inexistentes.has(perm.x.que(perm.m!).objeto)) continue;
    if (perm && rol) {
      const r = app.roles.find((x) => x.id === rol);
      const q = perm.x.que(perm.m!);
      const clave = `permiso:${rol}`;
      const previa = tareas.get(clave);
      const paso = `Permitir ${q.accion}`;
      if (previa) {
        if (!previa.pasos.includes(paso)) previa.pasos.splice(previa.pasos.length - 1, 0, paso);
      } else
        poner({
          clave,
          tipo: "permiso",
          objeto: `perfil de ${r?.nombre ?? rol}`,
          titulo: `Dar permisos al rol «${r?.nombre ?? rol}» en vAdmin`,
          pasos: [`vAdmin → ruta de la API REST → perfil de seguridad de la clave ${r?.apiKeyEnv ?? "del rol"}`, paso, "Si no quieres darle ese permiso, limita la página o el control con «roles» en Velella"],
          porque: p.mensaje,
        });
      continue;
    }
    const falta = RE_FALTA.map((x) => ({ x, m: x.re.exec(p.mensaje) })).find((y) => y.m);
    if (falta) {
      const id = falta.x.tipo === "campo" ? `${falta.m![1]}.${falta.m![2]}` : falta.m![1]!;
      const declaradaYa = falta.x.tipo === "proceso" ? procesoDeclarado.has(id) : !!cambioDeclarado(falta.x.tipo, id);
      if (declaradaYa) continue; // ya está en la lista, con su especificación
    }
    restantes.push(p);
  }

  const lista = [...tareas.values()];
  // Después de crear o cambiar objetos en Velneo, Velella tiene que volver a leer el esquema.
  if (lista.length)
    lista.push({ clave: "esquema", tipo: "otro", objeto: "esquema", titulo: "Actualizar el esquema en Velella", pasos: ["Cuando esté hecho en Velneo: botón «Actualizar esquema» (en la IA o en Conexión). Velella vuelve a leer tablas, procesos y permisos y comprueba que ya está todo"] });
  return { tareas: lista, restantes };
}

/** Todas las tareas en texto, para copiar y tenerlo delante en vDevelop y vAdmin. */
export function tareasComoTexto(tareas: readonly TareaVelneo[]): string {
  return tareas.map((t, i) => [`${i + 1}. ${t.titulo}`, ...t.pasos.map((p) => `   - ${p}`), ...(t.fichero ? [`   - Fichero para pegar: ${t.fichero.nombre} (descárgalo desde Velella)`] : []), ...(t.porque ? [`   (${t.porque})`] : []), ...(t.doc ?? []).map((u) => `   Documentación: ${u}`)].join("\n")).join("\n\n");
}

export type EstadoTarea = "hecha" | "pendiente" | "aMano";

/**
 * Cómo van las tareas con el esquema actual (tras «Actualizar esquema»): lo creado se busca en el esquema; los
 * permisos, volviendo a pasar el validador; «otro» no se puede comprobar solo.
 */
export function estadoTareas(tareas: readonly TareaVelneo[], app: App, esquema: EsquemaLock | null, problemasActuales: readonly Problema[], declarado: DeclaradoVelneo): Map<string, EstadoTarea> {
  const ahora = new Set(tareasVelneo(app, problemasActuales, declarado).tareas.map((t) => t.clave));
  const out = new Map<string, EstadoTarea>();
  const tabla = (id: string) => esquema?.tablas.find((t) => t.id === id);
  for (const t of tareas) {
    if (t.clave === "esquema") continue;
    const [tb, c] = t.objeto.split(".");
    const hecha =
      t.tipo === "proceso"
        ? !!esquema?.procesos.some((p) => p.id === t.objeto)
        : t.tipo === "busqueda"
          ? !!esquema?.busquedas.some((p) => p.id === t.objeto)
          : t.tipo === "tabla"
            ? !!tabla(t.objeto)
            : t.tipo === "campo"
              ? !!tabla(tb!)?.campos.some((x) => x.id === c)
              : t.tipo === "indice"
                ? !!tabla(tb!)?.indices.some((x) => x.id === c)
                : t.tipo === "permiso"
                  ? !ahora.has(t.clave)
                  : null;
    out.set(t.clave, hecha === null ? "aMano" : hecha ? "hecha" : "pendiente");
  }
  if (tareas.some((t) => t.clave === "esquema")) out.set("esquema", [...out.values()].every((v) => v !== "pendiente") ? "hecha" : "pendiente");
  return out;
}

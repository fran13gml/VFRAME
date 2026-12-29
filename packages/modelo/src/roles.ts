/**
 * Alcance real de cada rol de la app (pestaña Roles del editor): qué páginas y opciones de menú ve, qué tablas,
 * procesos y búsquedas usan esas páginas, qué permite su clave en Velneo (perfil de seguridad de la ruta) y qué
 * falta por hacer en Velneo para que funcione.
 */
import type { EsquemaLock, PermisosRol } from "@velneo-builder/conector";
import type { AppCargada } from "./validar.js";
import { analizarApp, usosDeRol } from "./validar.js";
import { esFormulario } from "./formularios.js";

export type Verbo = "GET" | "POST" | "PATCH" | "DELETE";

export interface TablaDeRol {
  id: string;
  /** Lo que la app necesita: leer siempre; escribir según sus fichas, líneas y comandos. */
  necesita: Verbo[];
  /** Lo que permite su clave (null = sin permisos importados). */
  permite: string[] | null;
  faltan: Verbo[];
}

export interface AlcanceRol {
  id: string;
  nombre: string;
  apiKeyEnv: string;
  /** Páginas que ve y que no ve (por los roles de la página). */
  paginas: { id: string; titulo: string }[];
  ocultas: { id: string; titulo: string }[];
  /** Opciones del menú que ve. */
  menu: { id: string; texto: string; grupo?: string }[];
  tablas: TablaDeRol[];
  procesos: { id: string; permitido: boolean | null }[];
  busquedas: { id: string; permitido: boolean | null }[];
  /** Permisos importados de su clave (null = no se ha leído: falta la clave o el esquema). */
  permisos: PermisosRol | null;
  /** Lo que falta hacer en Velneo para este rol, en pasos. */
  pendientes: string[];
}

const ORDEN: Verbo[] = ["GET", "POST", "PATCH", "DELETE"];
const NOMBRE_VERBO: Record<Verbo, string> = { GET: "leer", POST: "dar altas", PATCH: "modificar", DELETE: "eliminar" };

export function alcanceRoles(c: AppCargada, esquema: EsquemaLock | null): AlcanceRol[] {
  const { porPagina, sinPagina, escrituras } = analizarApp(c, esquema);
  const paginas = c.paginas.filter((p) => !esFormulario(p));
  const titulo = (id: string) => paginas.find((p) => p.id === id)?.titulo ?? id;
  return c.app.roles.map((rol) => {
    const vePagina = (p: { roles?: string[] | undefined }) => !p.roles || p.roles.includes(rol.id);
    const ve = new Set(paginas.filter(vePagina).map((p) => p.id));
    const u = usosDeRol(ve, porPagina, sinPagina);
    const permisos = esquema?.roles[rol.id] ?? null;

    const necesita = new Map<string, Set<Verbo>>();
    const poner = (t: string, v: Verbo) => necesita.set(t, (necesita.get(t) ?? new Set<Verbo>()).add(v));
    for (const t of u.tablas) poner(t, "GET");
    for (const e of escrituras) {
      if (e.roles && !e.roles.includes(rol.id)) continue;
      if (e.pagina && !ve.has(e.pagina)) continue;
      for (const v of e.verbos ?? (["POST", "PATCH", ...(e.eliminar ? (["DELETE"] as const) : [])] as const)) poner(e.tabla, v);
    }
    const tablas: TablaDeRol[] = [...necesita]
      .map(([id, vs]) => {
        const lista = ORDEN.filter((v) => vs.has(v));
        const permite = permisos ? (permisos.tablas[id] ?? []) : null;
        return { id, necesita: lista, permite, faltan: permite ? lista.filter((v) => !permite.includes(v)) : [] };
      })
      .sort((a, b) => a.id.localeCompare(b.id));
    const procesos = [...u.procesos].sort().map((id) => ({ id, permitido: permisos ? permisos.procesos.includes(id) : null }));
    const busquedas = [...u.busquedas].sort().map((id) => ({ id, permitido: permisos ? permisos.busquedas.includes(id) : null }));

    const menu = (c.app.navegacion?.menu ?? [])
      .filter((m) => (m.roles ? m.roles.includes(rol.id) : ve.has(m.pagina)))
      .map((m) => ({ id: m.id, texto: m.texto, ...(m.grupo ? { grupo: m.grupo } : {}) }));

    // Lo que falta en Velneo, en el orden en que se hace.
    const pendientes: string[] = [];
    const lista = (t: TablaDeRol) => `${t.id} (${t.necesita.map((v) => NOMBRE_VERBO[v]).join(", ")})`;
    if (!permisos) {
      pendientes.push(
        `En vAdmin, en la ruta de la API, crea un perfil de seguridad para «${rol.nombre}» que pueda: ${tablas.length ? tablas.map(lista).join("; ") : "(todavía no usa ninguna tabla)"}${procesos.length ? `; ejecutar ${procesos.map((p) => p.id).join(", ")}` : ""}${busquedas.length ? `; búsquedas ${busquedas.map((b) => b.id).join(", ")}` : ""}.`,
        `Genera la credencial (clave) de ese perfil y ponla en el .env de la app como ${rol.apiKeyEnv}=… (nunca en el editor ni en el repositorio).`,
        "Vuelve al editor: el esquema se actualiza solo y aquí verás lo que permite su clave.",
      );
    } else {
      const faltanT = tablas.filter((t) => t.faltan.length);
      if (faltanT.length) pendientes.push(`En el perfil de «${rol.nombre}», permite: ${faltanT.map((t) => `${t.id} (${t.faltan.map((v) => NOMBRE_VERBO[v]).join(", ")})`).join("; ")}.`);
      const faltanP = [...procesos.filter((p) => !p.permitido).map((p) => p.id), ...busquedas.filter((b) => !b.permitido).map((b) => b.id)];
      if (faltanP.length) pendientes.push(`En el perfil de «${rol.nombre}», deja ejecutar: ${faltanP.join(", ")}.`);
    }
    if (c.app.login) pendientes.push(`Asigna el rol a sus usuarios en Velneo: añade «${rol.id}» al campo de roles del usuario (FWK_ROLES en USR_M, separados por comas).`);
    else if (c.app.roles[0]?.id !== rol.id) pendientes.push("La app no tiene login: todos entran con el primer rol. Activa el login para que este rol se use.");

    return {
      id: rol.id,
      nombre: rol.nombre,
      apiKeyEnv: rol.apiKeyEnv,
      paginas: [...ve].map((id) => ({ id, titulo: titulo(id) })),
      ocultas: paginas.filter((p) => !ve.has(p.id)).map((p) => ({ id: p.id, titulo: p.titulo ?? p.id })),
      menu,
      tablas,
      procesos,
      busquedas,
      permisos,
      pendientes,
    };
  });
}

/** Id libre para un rol nuevo a partir de su nombre («Jefe de almacén» → jefe_de_almacen). */
export function idRolDeNombre(nombre: string, existentes: readonly string[]): string {
  const base =
    nombre
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/^(\d)/, "r$1") || "rol";
  let id = base;
  for (let i = 2; existentes.includes(id); i++) id = `${base}_${i}`;
  return id;
}

/** Variable del .env para la clave de un rol. */
export function envDeRol(id: string): string {
  return `VELNEO_KEY_${id.toUpperCase().replace(/[^A-Z0-9_]/g, "_")}`;
}

/** Dónde se usa un rol (para avisar antes de renombrarlo o borrarlo). */
export function usosDelRol(c: AppCargada, rol: string): string[] {
  const r: string[] = [];
  for (const p of c.paginas) {
    if (p.roles?.includes(rol)) r.push(`página ${p.titulo ?? p.id}`);
    const visitar = (n: { id: string; roles?: string[] | undefined; rolesEdicion?: string[] | undefined; hijos?: unknown[] | undefined }) => {
      if (n.roles?.includes(rol) || n.rolesEdicion?.includes(rol)) r.push(`${p.id} › ${n.id}`);
      for (const h of (n.hijos ?? []) as (typeof n)[]) visitar(h);
    };
    visitar(p.raiz as never);
  }
  for (const m of c.app.navegacion?.menu ?? []) if (m.roles?.includes(rol)) r.push(`menú › ${m.texto}`);
  return r;
}

/**
 * Roles que el plan menciona (personas, módulos, inicios) y no existen en la app: se crean al aceptar el plan, con
 * su variable VELNEO_KEY_…; quedan «pendientes en Velneo» en la pestaña Roles hasta que tengan perfil y clave.
 */
export function rolesQueFaltan(app: { roles: { id: string; nombre: string; apiKeyEnv: string }[] }, plan: { personas: { rol: string }[]; modulos: { roles: string[] }[]; inicios?: Record<string, string> | undefined }): { id: string; nombre: string; apiKeyEnv: string }[] {
  const ya = new Set(app.roles.map((r) => r.id));
  const nuevos: string[] = [];
  for (const r of [...plan.personas.map((p) => p.rol), ...plan.modulos.flatMap((m) => m.roles), ...Object.keys(plan.inicios ?? {})]) if (r && !ya.has(r) && !nuevos.includes(r) && /^[a-z][a-z0-9_]*$/.test(r)) nuevos.push(r);
  return nuevos.map((id) => ({ id, nombre: id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, " "), apiKeyEnv: envDeRol(id) }));
}

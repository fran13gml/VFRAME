/**
 * Personalización de informes por el usuario final (INFORMES-DISENO.md §8, I5a): la versión de cada usuario y las
 * compartidas por rol, en el almacén de preferencias (el mismo que las vistas de las rejillas). Lo calcula SIEMPRE el
 * servidor: se limpia contra lo que el informe permite ahora y se aplica sobre una copia de la definición.
 */
import "server-only";
import { clavePreferenciasInforme, esPersonalizable, limpiarPreferenciasInforme, PersonalizacionCompartida, personalizarInforme, type Informe, type PreferenciasInforme } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";
import { USUARIO_COMPARTIDAS } from "./personalizacion";
import { almacenPreferencias } from "./preferencias";
import type { SesionActual } from "./sesion";
import { tablaEsquema } from "./velneo";

export interface InformeDelUsuario {
  informe: Informe;
  /** De dónde salen los cambios: suyos, compartidos para su rol, o ninguno. */
  origen: "propia" | "compartida" | null;
  preferencias: PreferenciasInforme | null;
  compartida: (PersonalizacionCompartida & { vale: boolean }) | null;
}

/** La versión compartida que le toca a un rol: la más reciente que lo incluya (o «*»). */
export function compartidaPara(app: AppEnEjecucion, id: string, rol: string): PersonalizacionCompartida | null {
  const lista = almacenPreferencias().leerTodas(app.dir, USUARIO_COMPARTIDAS)[clavePreferenciasInforme(id)];
  if (!Array.isArray(lista)) return null;
  const validas = lista.map((x) => PersonalizacionCompartida.safeParse(x)).filter((r) => r.success).map((r) => r.data!);
  return validas.filter((x) => x.roles.includes(rol) || x.roles.includes("*")).sort((a, b) => b.fecha.localeCompare(a.fecha))[0] ?? null;
}

/** Tipos de los campos de la fuente que se recorre (para que un filtro numérico compare como número). */
export function tiposDeInforme(app: AppEnEjecucion, informe: Informe): Record<string, string> {
  const f = informe.recorre ? informe.datos[informe.recorre] : undefined;
  const t = f && f.tipo === "lista" ? tablaEsquema(app, f.tabla) : undefined;
  return Object.fromEntries((t?.campos ?? []).map((c) => [c.id, c.tipo]));
}

export function informeDelUsuario(app: AppEnEjecucion, id: string, informe: Informe, sesion: SesionActual): InformeDelUsuario {
  if (!esPersonalizable(informe)) return { informe, origen: null, preferencias: null, compartida: null };
  const propias = limpiarPreferenciasInforme(informe, almacenPreferencias().leerTodas(app.dir, sesion.usuario.id)[clavePreferenciasInforme(id)]);
  const comp = compartidaPara(app, id, sesion.usuario.rol);
  const deComp = comp ? limpiarPreferenciasInforme(informe, comp.preferencias) : null;
  const usar = propias ?? deComp;
  return {
    informe: personalizarInforme(informe, usar, tiposDeInforme(app, informe)),
    origen: propias ? "propia" : deComp ? "compartida" : null,
    preferencias: usar,
    compartida: comp ? { ...comp, vale: !!deComp } : null,
  };
}

/** Lo que necesita el panel «Personalizar» del visor (sin datos de negocio: estructura y la versión del usuario). */
export interface PanelPersonalizar {
  id: string;
  origen: InformeDelUsuario["origen"];
  preferencias: PreferenciasInforme | null;
  compartida: { autor: string; roles: string[]; fecha: string } | null;
  columnas: { valor: string; titulo: string }[];
  filtros: { campo: string; nombre: string; tipo: string }[];
  orden: { campo: string; nombre: string }[];
  textos: { id: string; texto: string }[];
  logo: boolean;
  puedeCompartir: boolean;
  roles: { id: string; nombre: string }[];
}

export function panelPersonalizar(app: AppEnEjecucion, id: string, original: Informe, du: InformeDelUsuario, rol: string): PanelPersonalizar | null {
  const cfg = original.personalizable;
  if (!cfg || !esPersonalizable(original)) return null;
  const f = original.recorre ? original.datos[original.recorre] : undefined;
  const t = f && f.tipo === "lista" ? tablaEsquema(app, f.tabla) : undefined;
  const nombre = (c: string) => t?.campos.find((x) => x.id === c)?.nombre || c;
  const tipo = (c: string) => t?.campos.find((x) => x.id === c)?.tipo ?? "texto";
  const textos: { id: string; texto: string }[] = [];
  const b = original.bandas;
  for (const banda of [b.titulo, b.cabeceraPagina, b.piePagina, b.resumen, b.sinDatos])
    for (const e of banda?.elementos ?? []) if (e.tipo === "texto" && e.valor === undefined && cfg.textos?.includes(e.id) && !textos.some((x) => x.id === e.id)) textos.push({ id: e.id, texto: e.texto ?? "" });
  return {
    id,
    origen: du.origen,
    preferencias: du.preferencias,
    compartida: du.compartida ? { autor: du.compartida.autor, roles: du.compartida.roles, fecha: du.compartida.fecha } : null,
    columnas: cfg.columnas && original.tabla ? original.tabla.columnas.map((c) => ({ valor: c.valor, titulo: c.titulo || c.valor })) : [],
    filtros: (cfg.filtros ?? []).map((c) => ({ campo: c, nombre: nombre(c), tipo: tipo(c) })),
    orden: (cfg.orden ?? []).map((c) => ({ campo: c, nombre: nombre(c) })),
    textos,
    logo: !!cfg.logo,
    puedeCompartir: !!cfg.compartir?.includes(rol),
    roles: app.app.roles.map((r) => ({ id: r.id, nombre: r.nombre })),
  };
}

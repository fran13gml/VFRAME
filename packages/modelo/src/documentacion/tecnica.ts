/**
 * Documentación técnica de una app (INFORMES-Y-DOCUMENTACION.md §4, entrega D1): casi toda automática, sacada de la
 * definición y del esquema de Velneo. Es ESTRUCTURA (nunca datos de negocio ni claves: de un rol solo sale el nombre
 * de su variable de entorno). Un documento con secciones y bloques; `html.ts` lo pinta para leer e imprimir.
 * Se regenera cada vez: nunca se queda viejo.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import type { Instruccion } from "../eventos/tipos.js";
import { textoVelneo } from "../eventos/codigo.js";
import { informesDeApp } from "../informes/esquema.js";
import { calcularMapa } from "../mapa.js";
import { revisarApp } from "../revision.js";
import { alcanceRoles } from "../roles.js";
import type { AppCargada } from "../validar.js";
import { estaRevisado, type AyudaPagina } from "./textos.js";

export type BloqueDoc =
  | { tipo: "parrafo"; texto: string }
  | { tipo: "subtitulo"; texto: string; id?: string }
  | { tipo: "lista"; items: string[] }
  | { tipo: "tabla"; columnas: string[]; filas: string[][] }
  | { tipo: "codigo"; texto: string }
  | { tipo: "aviso"; texto: string }
  /** Imagen de la app (una captura de recursos/): quien pinta decide de dónde sale (runtime, editor, data:). */
  | { tipo: "imagen"; recurso: string; alt: string };

export interface SeccionDoc {
  id: string;
  titulo: string;
  bloques: BloqueDoc[];
}

export interface DocumentoApp {
  titulo: string;
  subtitulo: string;
  generado: string;
  secciones: SeccionDoc[];
}

export interface VersionDoc {
  version: number;
  publicada: string;
  por: string;
  nota: string;
}

const VERBOS: Record<string, string> = { GET: "leer", POST: "crear", PATCH: "modificar", PUT: "modificar", DELETE: "borrar" };
const verbos = (vs: readonly string[]) => vs.map((v) => VERBOS[v] ?? v).join(", ") || "—";
const fecha = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 16).replace("T", " ");
};
const SENALES: Record<string, string> = { alPulsar: "al pulsar", alGuardar: "al guardar", alEliminar: "al eliminar", antesDeGuardar: "antes de guardar", antesDeEliminar: "antes de eliminar", alCargar: "al cargar la página", alNuevo: "al pulsar «Nuevo»", alCambiar: "al cambiar", alCambiarFila: "al cambiar de fila", alDobleClic: "al hacer doble clic", alEscanear: "al escanear" };

function estadoAyuda(a: AyudaPagina | undefined): string {
  if (!a || (!a.texto.trim() && !Object.keys(a.componentes ?? {}).length)) return "—";
  if (a.origen?.tipo === "ia" && !a.origen.revisado) return "borrador de la IA";
  return "sí";
}

export function documentacionTecnica(c: AppCargada, esquema: EsquemaLock | null, o: { versiones?: readonly VersionDoc[]; generado?: string } = {}): DocumentoApp {
  const app = c.app;
  const mapa = calcularMapa(c);
  const roles = alcanceRoles(c, esquema);
  const informes = informesDeApp(app as { informes?: Record<string, unknown> });
  const tituloPagina = (id: string) => c.paginas.find((p) => p.id === id)?.titulo ?? id;
  const tablasUsadas = [...new Set([...mapa.tarjetas.flatMap((t) => t.tablas), ...roles.flatMap((r) => r.tablas.map((t) => t.id)), ...Object.values(informes).flatMap((i) => Object.values(i.datos).flatMap((f) => (f.tipo === "lista" || f.tipo === "registro" ? [f.tabla] : f.tipo === "busqueda" && f.tabla ? [f.tabla] : [])))])].sort();
  const procesos = [...new Set(roles.flatMap((r) => r.procesos.map((p) => p.id)))].sort();
  const busquedas = [...new Set(roles.flatMap((r) => r.busquedas.map((b) => b.id)))].sort();
  const secciones: SeccionDoc[] = [];

  // 1. Resumen
  const login = app.login ? `con login (usuarios de Velneo, procesos FWK_LOGIN*; la sesión se comprueba cada ${app.login.validarCadaMinutos} min)` : "sin login (modo de desarrollo: todos entran con el primer rol)";
  secciones.push({
    id: "resumen",
    titulo: "Resumen",
    bloques: [
      { tipo: "tabla", columnas: ["", ""], filas: [["App", `${app.nombre} (${app.id})`], ["Versión de la definición", `${app.version} · modelo ${app.modelo}`], ["Páginas", String(c.paginas.length)], ["Roles", app.roles.map((r) => r.nombre).join(", ")], ["Tablas de Velneo", String(tablasUsadas.length)], ["Informes", String(Object.keys(informes).length)], ["Entrada", login], ["Zona horaria", app.zonaHoraria], ["Página de inicio", tituloPagina(app.inicio)]] },
      ...(esquema ? [{ tipo: "parrafo" as const, texto: `Esquema de Velneo importado el ${fecha(esquema.generado)}${esquema.origen.titulo ? ` de «${esquema.origen.titulo}»` : ""}${esquema.inspector ? " (con el inspector instalado)" : " (sin inspector: sin relaciones ni plurales)"}.` }] : [{ tipo: "aviso" as const, texto: "Sin esquema de Velneo importado: las secciones de datos y permisos salen incompletas." }]),
    ],
  });

  // 2. Páginas y navegación
  const bloquesPag: BloqueDoc[] = [
    { tipo: "tabla", columnas: ["Página", "Ruta", "La ven", "Tablas", "Menú / inicio", "Ayuda"], filas: mapa.tarjetas.map((t) => [t.pagina.titulo ?? t.pagina.id, `/${t.pagina.ruta ?? t.pagina.id}`, t.pagina.roles?.length ? t.pagina.roles.map((r) => app.roles.find((x) => x.id === r)?.nombre ?? r).join(", ") : "Todos", t.tablas.join(", ") || "—", [t.enMenu ? "menú" : "", t.esInicio ? "inicio" : "", t.huerfana ? "sin entrada" : ""].filter(Boolean).join(" · ") || "—", estadoAyuda(c.paginas.find((p) => p.id === t.pagina.id)?.ayuda)]) },
  ];
  if (mapa.flechas.length) {
    bloquesPag.push({ tipo: "subtitulo", texto: "Saltos entre páginas" });
    bloquesPag.push({ tipo: "tabla", columnas: ["Desde", "Hasta", "Cuándo", "Estado"], filas: mapa.flechas.map((f) => [tituloPagina(f.desde), tituloPagina(f.hasta), f.etiqueta, f.rota ? "ROTO: la página no existe" : f.faltan.length ? `faltan parámetros: ${f.faltan.join(", ")}` : f.rolesSinAcceso.length ? `sin acceso: ${f.rolesSinAcceso.join(", ")}` : "bien"]) });
  }
  for (const a of mapa.avisos) bloquesPag.push({ tipo: "aviso", texto: a.texto });
  for (const p of c.paginas) if (p.descripcion) bloquesPag.push({ tipo: "parrafo", texto: `${p.titulo ?? p.id}: ${p.descripcion}` });
  secciones.push({ id: "paginas", titulo: "Páginas y navegación", bloques: bloquesPag });

  // 3. Roles y permisos
  const bloquesRoles: BloqueDoc[] = [
    { tipo: "parrafo", texto: "Qué página ve cada rol (✓) según la definición. Velneo aplica además el perfil de la clave de cada rol." },
    { tipo: "tabla", columnas: ["Página", ...app.roles.map((r) => r.nombre)], filas: c.paginas.map((p) => [p.titulo ?? p.id, ...roles.map((r) => (r.paginas.some((x) => x.id === p.id) ? "✓" : "—"))]) },
  ];
  for (const r of roles) {
    bloquesRoles.push({ tipo: "subtitulo", texto: `${r.nombre} (${r.id})` });
    bloquesRoles.push({ tipo: "parrafo", texto: `Clave de la API en la variable de entorno ${r.apiKeyEnv} (en el servidor o el agente; nunca en la definición).` });
    if (r.tablas.length) bloquesRoles.push({ tipo: "tabla", columnas: ["Tabla", "Necesita", "Le falta en Velneo"], filas: r.tablas.map((t) => [t.id, verbos(t.necesita), t.permite === null ? "(sin comprobar)" : t.faltan.length ? verbos(t.faltan) : "nada"]) });
    const otros = [...r.procesos.map((p) => `Proceso ${p.id}${p.permitido === false ? " — SIN PERMISO" : ""}`), ...r.busquedas.map((b) => `Búsqueda ${b.id}${b.permitido === false ? " — SIN PERMISO" : ""}`)];
    if (otros.length) bloquesRoles.push({ tipo: "lista", items: otros });
    for (const x of r.pendientes) bloquesRoles.push({ tipo: "aviso", texto: x });
  }
  secciones.push({ id: "roles", titulo: "Roles y permisos", bloques: bloquesRoles });

  // 4. Datos de Velneo
  const bloquesDatos: BloqueDoc[] = [];
  for (const id of tablasUsadas) {
    const t = esquema?.tablas.find((x) => x.id === id);
    bloquesDatos.push({ tipo: "subtitulo", texto: t ? `${t.nombre} (${t.id})` : id });
    if (!t) {
      bloquesDatos.push({ tipo: "aviso", texto: "No está en el esquema importado (o no tiene acceso web)." });
      continue;
    }
    bloquesDatos.push({ tipo: "tabla", columnas: ["Campo", "Nombre", "Tipo", "Enlace"], filas: t.campos.map((f) => [f.id, f.nombre, `${f.tipo}${f.calculado ? " (calculado)" : ""}`, f.enlace ? `${f.enlace.tipo} → ${f.enlace.tabla}` : ""]) });
  }
  if (procesos.length) {
    bloquesDatos.push({ tipo: "subtitulo", texto: "Procesos" });
    bloquesDatos.push({ tipo: "tabla", columnas: ["Proceso", "Variables"], filas: procesos.map((p) => [p, (esquema?.procesos.find((x) => x.id === p)?.variables ?? []).map((v) => `${v.id}: ${v.tipo}`).join(", ") || "—"]) });
  }
  if (busquedas.length) {
    bloquesDatos.push({ tipo: "subtitulo", texto: "Búsquedas" });
    bloquesDatos.push({ tipo: "tabla", columnas: ["Búsqueda", "Variables"], filas: busquedas.map((b) => [b, (esquema?.busquedas.find((x) => x.id === b)?.variables ?? []).map((v) => `${v.id}: ${v.tipo}`).join(", ") || "—"]) });
  }
  if (!bloquesDatos.length) bloquesDatos.push({ tipo: "parrafo", texto: "La app no usa tablas de Velneo todavía." });
  secciones.push({ id: "datos", titulo: "Datos de Velneo", bloques: bloquesDatos });

  // 5. Eventos
  const bloquesEv: BloqueDoc[] = [];
  for (const p of c.paginas) {
    const manejadores = Object.entries(p.manejadores ?? {});
    if (!manejadores.length) continue;
    bloquesEv.push({ tipo: "subtitulo", texto: p.titulo ?? p.id });
    for (const [id, m] of manejadores) {
      const quien = (p.conexiones ?? []).filter((x) => x.manejador === id).map((x) => `${x.control ? `${x.control}${x.subcontrol ? `.${x.subcontrol}` : ""}` : "la página"} · ${SENALES[x.senal] ?? x.senal}`);
      bloquesEv.push({ tipo: "parrafo", texto: `${id}${m.nombre ? ` — ${m.nombre}` : ""}. ${quien.length ? `Se dispara: ${quien.join("; ")}.` : "No lo dispara ninguna señal (lo llama otro manejador o no se usa)."}` });
      bloquesEv.push({ tipo: "codigo", texto: m.lenguaje === "typescript" ? `// TypeScript\n${m.codigo ?? ""}` : textoVelneo(m.instrucciones as readonly Instruccion[]) || "(sin comandos)" });
    }
  }
  if (!bloquesEv.length) bloquesEv.push({ tipo: "parrafo", texto: "La app no tiene eventos." });
  secciones.push({ id: "eventos", titulo: "Eventos", bloques: bloquesEv });

  // 6. Informes
  const inf = Object.entries(informes);
  secciones.push({
    id: "informes",
    titulo: "Informes",
    bloques: inf.length
      ? [{ tipo: "tabla", columnas: ["Informe", "Lo imprimen", "Parámetros", "Datos"], filas: inf.map(([id, i]) => [`${i.nombre} (${id})`, i.roles?.length ? i.roles.join(", ") : "Todos", Object.entries(i.parametros).map(([k, x]) => `${x.etiqueta ?? k}${x.obligatorio ? " *" : ""}`).join(", ") || "—", Object.entries(i.datos).map(([k, f]) => `${k}: ${f.tipo === "proceso" ? `proceso ${f.proceso}` : f.tipo === "busqueda" ? `búsqueda ${f.busqueda}` : `${f.tipo} de ${f.tabla}`}${i.recorre === k ? " (detalle)" : ""}`).join("; ") || "—"]) }]
      : [{ tipo: "parrafo", texto: "La app no tiene informes." }],
  });

  // 7. Piezas de Velneo
  const tareas = revisarApp(c, esquema).tareas;
  const bloquesVel: BloqueDoc[] = tareas.length ? [] : [{ tipo: "parrafo", texto: "No hay nada pendiente de instalar en Velneo." }];
  for (const t of tareas) {
    bloquesVel.push({ tipo: "subtitulo", texto: `${t.titulo}` });
    if (t.porque) bloquesVel.push({ tipo: "parrafo", texto: t.porque });
    if (t.pasos.length) bloquesVel.push({ tipo: "lista", items: t.pasos });
    if (t.fichero) bloquesVel.push({ tipo: "parrafo", texto: `Fichero para pegar: ${t.fichero.nombre}.` });
  }
  secciones.push({ id: "velneo", titulo: "Piezas de Velneo que hay que instalar", bloques: bloquesVel });

  // Guías de usuario (D2): qué hay escrito y para quién.
  const guias = Object.entries(app.guias ?? {});
  secciones.push({
    id: "guias",
    titulo: "Guías de usuario",
    bloques: guias.length
      ? [{ tipo: "tabla", columnas: ["Guía", "Para", "Pasos", "Estado"], filas: guias.map(([id, g]) => [`${g.titulo} (${id})`, g.roles.length ? g.roles.map((r) => app.roles.find((x) => x.id === r)?.nombre ?? r).join(", ") : "Todos", String(g.pasos.length), estaRevisado(g.origen) ? (g.origen?.tipo === "ia" ? "de la IA, revisada" : "escrita") : "borrador de la IA sin revisar"]) }]
      : [{ tipo: "parrafo", texto: "Aún no hay guías de usuario." }],
  });

  // 8. Historial
  const vs = [...(o.versiones ?? [])].sort((a, b) => b.version - a.version);
  secciones.push({
    id: "versiones",
    titulo: "Historial de versiones",
    bloques: vs.length ? [{ tipo: "tabla", columnas: ["Versión", "Publicada", "Por", "Nota"], filas: vs.map((v) => [String(v.version), fecha(v.publicada), v.por, v.nota]) }] : [{ tipo: "parrafo", texto: "Aún no se ha publicado ninguna versión." }],
  });

  return { titulo: `${app.nombre} — Documentación técnica`, subtitulo: `Velella · definición ${app.version}`, generado: o.generado ?? new Date().toISOString(), secciones };
}

/**
 * Piezas que el desarrollador pega en Velneo (DISCO-VIRTUAL.md §9, PLAN-VERSION-INTERNA.md §2). Todo lo que Velella
 * necesita en el servidor se entrega como script JavaScript listo para pegar, con la configuración de la app ya
 * escrita, y con la guía de las tablas que hay que crear a mano, campo a campo.
 */
import type { Documentos } from "../documentos.js";
import { PIEZAS_VELNEO } from "./piezas.generado.js";

export { PIEZAS_VELNEO };

export interface PiezaVelneo {
  /** Nombre del fichero a pegar (FWK_DISCO.js). */
  nombre: string;
  contenido: string;
}

/**
 * FWK_DISCO.js con la lista blanca de carpetas de la app. La senda física de cada carpeta la sabe vAdmin, no Velella:
 * se rellena con `sendas` si se conoce y, si no, se deja una marca bien visible para escribirla.
 */
export function scriptDisco(documentos: Documentos | undefined, sendas: Record<string, string> = {}): PiezaVelneo {
  const base = PIEZAS_VELNEO["FWK_DISCO.js"]!;
  const carpetas = new Set<string>();
  for (const d of Object.values(documentos?.destinos ?? {})) if (d.tipo === "disco") for (const c of Object.keys(d.carpetas)) carpetas.add(c);
  if (!carpetas.size) return { nombre: "FWK_DISCO.js", contenido: base };
  const filas = [...carpetas].map((c) => `  ${c}: ${JSON.stringify(sendas[c] ?? `/opt/velneo/${c}`)}${sendas[c] ? "" : " // ← senda física de la carpeta compartida en vAdmin"}`);
  const bloque = `var CARPETAS = {\n${filas.join(",\n")}\n};`;
  const contenido = base.replace(/var CARPETAS = \{[\s\S]*?\n\};/, bloque);
  return { nombre: "FWK_DISCO.js", contenido };
}

/** Un campo de una tabla que hay que crear a mano en vDevelop. */
export interface CampoTablaVelneo {
  id: string;
  nombre: string;
  tipo: string;
  notas?: string;
}

/** FWK_DISCO_TMP: la tabla de paso de los ficheros (sondeo 9: tipos comprobados contra la API real). */
export const TABLA_FWK_DISCO_TMP: { id: string; nombre: string; campos: CampoTablaVelneo[]; indices: { id: string; tipo: string; partes: string[] }[]; notas: string[] } = {
  id: "FWK_DISCO_TMP",
  nombre: "Ficheros en tránsito (Velella)",
  campos: [
    { id: "ID", nombre: "Código", tipo: "Numérico, autonumérico (clave primaria)" },
    { id: "TOKEN", nombre: "Token", tipo: "Alfa 256, longitud 40", notas: "No uses Alfa 40/64: pasan a mayúsculas y el token no casaría" },
    { id: "NAME", nombre: "Nombre del fichero", tipo: "Alfa UTF-8, longitud 255", notas: "Alfa 128 no admite «_»" },
    { id: "FICHERO", nombre: "Fichero", tipo: "Objeto binario" },
    { id: "ALT_TIM", nombre: "Alta", tipo: "Fecha/hora", notas: "Contenido inicial: ahora (la purga borra lo de más de una hora)" },
  ],
  indices: [{ id: "TOKEN", tipo: "Clave única", partes: ["TOKEN"] }],
  notas: ["En el proyecto de datos, NO en memoria (tiene que durar entre llamadas)", "Perfil de la ruta de la API: alta, lectura y baja"],
};

/** Pasos para crear la tabla, uno por línea (para las tareas de Velneo y la guía). */
export function pasosTabla(t: typeof TABLA_FWK_DISCO_TMP): string[] {
  return [
    `En vDevelop, proyecto de datos: nueva tabla ${t.id} («${t.nombre}»). ${t.notas[0]}`,
    ...t.campos.map((c) => `Campo ${c.id} («${c.nombre}»): ${c.tipo}${c.notas ? `. ${c.notas}` : ""}`),
    ...t.indices.map((i) => `Índice ${i.id}: ${i.tipo}, partes: ${i.partes.join(", ")}. Imprescindible`),
    "Marca «Acceso web» en la tabla",
    ...t.notas.slice(1),
  ];
}

/** Pasos para el proceso JavaScript FWK_DISCO. */
export function pasosProcesoDisco(documentos: Documentos | undefined): string[] {
  const carpetas = Object.values(documentos?.destinos ?? {}).flatMap((d) => (d.tipo === "disco" ? Object.keys(d.carpetas) : []));
  return [
    "En vAdmin › Disco › Carpetas compartidas: una carpeta propia para los documentos" + (carpetas.length ? ` (${carpetas.join(", ")})` : "") + ", sin «Crear instancias» ni «Destino copias». Nunca la carpeta de las instancias",
    "En vDevelop, en el proyecto que ve FWK_DISCO_TMP: fichero de script FWK_DISCO.js. Pega el que da Velella (botón «Descargar FWK_DISCO.js»)",
    "En el script, revisa CARPETAS: cada carpeta con la senda física que tiene en vAdmin",
    "Proceso FWK_DISCO de tipo JavaScript apuntando a ese fichero: sin origen, sin salida, «Acceso web» marcado y sin estilo privado",
    "Variables locales del proceso, no privadas: OPERACION, RUTA, DESTINO, TOKEN, RESULTADO, ERROR (alfa) y MAXIMO (numérica)",
    "El usuario del sistema con el que corre vServer necesita leer y escribir en esas sendas",
    "Perfil de la ruta de la API: permite ejecutar FWK_DISCO",
  ];
}

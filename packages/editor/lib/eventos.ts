/**
 * Ayudantes del editor de eventos: qué registro ve un manejador (#CAMPO), qué variables tiene a mano en sus
 * fórmulas y qué problemas del validador caen en cada línea.
 */
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { buscarNodo, buscarComando, conexionesDe, describirTipo, subramasDe, type Instruccion, type Pagina, type RutaInstruccion } from "@velneo-builder/modelo";
import { tablaDeFuente, tablaFicha, type ProblemaUbicado } from "./contexto";

/** Tabla del registro que trae la señal (ficha o fila de rejilla); también para los llamados con «Interfaz: ejecutar manejador de evento». */
export function tablaDeManejador(pagina: Pagina, id: string, esquema: EsquemaLock | null, vistos = new Set<string>()): TablaEsquema | null {
  if (vistos.has(id)) return null;
  vistos.add(id);
  for (const c of conexionesDe(pagina, id)) {
    if (c.control === "") continue;
    const n = buscarNodo(pagina.raiz, c.control)?.nodo;
    if (!n) continue;
    if (n.tipo === "rejilla") return tablaDeFuente(pagina, n.props?.fuente, esquema);
    if (n.tipo === "formulario") return tablaDeFuente(pagina, n.props?.fuente, esquema);
    const t = tablaFicha(pagina, c.control, esquema);
    if (t) return t;
  }
  // Llamado desde otro manejador: hereda su registro.
  for (const [otro, m] of Object.entries(pagina.manejadores ?? {})) {
    if (llama(m.instrucciones, id)) {
      const t = tablaDeManejador(pagina, otro, esquema, vistos);
      if (t) return t;
    }
  }
  return null;
}

function llama(l: readonly Instruccion[], id: string): boolean {
  return l.some((i) => (i.cmd === "ejecutarManejador" && i.manejador === id) || subramasDe(i).some((s) => llama(s.lista, id)));
}

/** Variables y contexto extra para el autocompletado de las fórmulas de un manejador. */
export function extraDeManejador(pagina: Pagina, id: string): { texto: string; detalle: string }[] {
  const m = pagina.manejadores?.[id];
  if (!m) return [];
  const resultados = new Set<string>();
  const ver = (l: readonly Instruccion[]) =>
    l.forEach((i) => {
      if ((i.cmd === "ejecutarProceso" || i.cmd === "enviarCorreo") && typeof i.resultado === "string" && i.resultado) resultados.add(i.resultado);
      subramasDe(i).forEach((s) => ver(s.lista));
    });
  ver(m.instrucciones);
  return [
    ...Object.entries(m.variables ?? {}).map(([v, d]) => ({ texto: v, detalle: `Local · ${describirTipo(d)}${d.nombre ? ` · ${d.nombre}` : ""}` })),
    ...Object.entries(pagina.variables ?? {}).map(([v, d]) => ({ texto: v, detalle: `De la página · ${describirTipo(d)}${d.nombre ? ` · ${d.nombre}` : ""}` })),
    ...[...resultados].flatMap((r) => [
      { texto: `resultado.${r}.variables.`, detalle: `Variables que devolvió el proceso guardado como «${r}»` },
      { texto: `resultado.${r}.valor`, detalle: `Valor de retorno del proceso «${r}»` },
    ]),
    { texto: "error.mensaje", detalle: "Dentro de «Si falla»: qué ha fallado" },
    { texto: "error.codigo", detalle: "Dentro de «Si falla»: código del error" },
  ];
}

/** Clave de una ruta de instrucción para mapas. */
export const claveRuta = (r: RutaInstruccion) => r.join("/");

/**
 * Problemas de un manejador por línea. `donde` del validador: "… › manejadores › ID › 2:si › cuerpo › 1:set › valor".
 * Devuelve: ruta de la línea → problemas, con el parámetro (si lo hay) en `param`.
 */
export function problemasPorLinea(problemas: readonly ProblemaUbicado[], pagina: Pagina, id: string): Map<string, (ProblemaUbicado & { param: string | null })[]> {
  const out = new Map<string, (ProblemaUbicado & { param: string | null })[]>();
  for (const p of problemas) {
    if (p.pagina !== pagina.id || p.ruta[0] !== "manejadores" || p.ruta[1] !== id) continue;
    const ruta: RutaInstruccion = [];
    let param: string | null = null;
    const resto = p.ruta.slice(2);
    for (let k = 0; k < resto.length; k++) {
      const s = resto[k]!;
      const m = /^(\d+):/.exec(s);
      if (m) ruta.push(Number(m[1]) - 1);
      else if (ruta.length && k + 1 < resto.length && /^\d+:/.test(resto[k + 1]!)) ruta.push(s);
      else {
        param = s;
        break;
      }
    }
    const clave = claveRuta(ruta);
    out.set(clave, [...(out.get(clave) ?? []), { ...p, param }]);
  }
  return out;
}

/** «Dónde corre» en palabras. */
export const DONDE_CORRE = { navegador: "En el navegador", servidor: "En el servidor de Velella", velneo: "En Velneo", agente: "En el agente" } as const;

/** ¿El comando es nuevo (no existe en Velneo)? */
export const esNuevoWeb = (cmd: string) => buscarComando(cmd)?.velneo === null;

/**
 * Lista blanca de comandos de servidor (CODIGO-HIBRIDO.md §4). El navegador ejecuta los manejadores, pero lo que
 * toca el servidor (procesos de Velneo, variables de sesión) solo se hace si la instrucción EXISTE en la definición:
 *   1. la conexión existe y su manejador es el primero de la cadena;
 *   2. el rol puede ver el control (roles de la página, de sus antepasados, del control y de la acción de fila);
 *   3. cada manejador de la cadena lo llama el anterior con «Interfaz: ejecutar manejador de evento»;
 *   4. en la ruta indicada hay una instrucción activa del comando pedido.
 * Qué proceso y qué variables se usan sale de la definición, nunca de la petición.
 */
import type { AccionFila } from "../componentes.js";
import type { Pagina } from "../esquemas.js";
import { caminoA, rolesDelCamino, rolesEfectivos, rolPermitido } from "../visibilidad.js";
import { buscarComando, subramasDe, type RutaInstruccion } from "./catalogo.js";
import type { Instruccion } from "./tipos.js";

export interface PeticionComando {
  conexion: { control: string; subcontrol?: string; senal: string };
  cadena: string[];
  ruta: RutaInstruccion;
}

export type Autorizacion = { ok: true; instruccion: Instruccion } | { ok: false; motivo: string };

/** Instrucción en una ruta, solo si ni ella ni sus antepasadas están desactivadas. */
function instruccionActiva(lista: readonly Instruccion[], ruta: RutaInstruccion): Instruccion | null {
  let actual: readonly Instruccion[] = lista;
  let i: Instruccion | null = null;
  for (let k = 0; k < ruta.length; k++) {
    const paso = ruta[k];
    if (typeof paso !== "number" || !Number.isInteger(paso)) return null;
    i = actual[paso] ?? null;
    if (!i || i.desactivada) return null;
    if (k + 1 < ruta.length) {
      const clave = ruta[++k];
      const sr = subramasDe(i).find((s) => s.clave === clave);
      if (!sr) return null;
      actual = sr.lista;
    }
  }
  return i;
}

function llama(lista: readonly Instruccion[], id: string): boolean {
  return lista.some((i) => !i.desactivada && ((i.cmd === "ejecutarManejador" && i.manejador === id) || (i.cmd === "comandoPropio" && `CMD_${String(i.comando)}` === id) || subramasDe(i).some((s) => llama(s.lista, id))));
}

export function autorizarComando(pagina: Pagina, rol: string, p: PeticionComando, comandos: readonly string[]): Autorizacion {
  const no = (motivo: string): Autorizacion => ({ ok: false, motivo });
  const cx = pagina.conexiones.find(
    (c) => c.control === p.conexion.control && (c.subcontrol ?? "") === (p.conexion.subcontrol ?? "") && c.senal === p.conexion.senal,
  );
  if (!cx || cx.manejador !== p.cadena[0]) return no("La acción no existe en la página");

  if (!rolPermitido(pagina.roles, rol)) return no("No tienes permiso para esta página");
  if (cx.control !== "") {
    const camino = caminoA(pagina.raiz, cx.control);
    if (!camino) return no("La acción no existe en la página");
    const roles = rolesDelCamino(pagina, camino);
    if (!rolPermitido(roles, rol)) return no("No tienes permiso para esta acción");
    if (cx.subcontrol) {
      const nodo = camino.at(-1)!;
      const af = ((nodo.props?.accionesFila as AccionFila[] | undefined) ?? []).find((a) => a.id === cx.subcontrol);
      if (!af) return no("La acción no existe en la página");
      if (!rolPermitido(rolesEfectivos(af.roles, roles), rol)) return no("No tienes permiso para esta acción");
    }
  }

  for (let k = 0; k < p.cadena.length; k++) {
    const m = pagina.manejadores[p.cadena[k]!];
    if (!m) return no("La acción no existe en la página");
    if (k > 0 && !llama(pagina.manejadores[p.cadena[k - 1]!]!.instrucciones, p.cadena[k]!)) return no("La acción no existe en la página");
  }
  const ultimo = pagina.manejadores[p.cadena.at(-1)!]!;
  const i = instruccionActiva(ultimo.instrucciones, p.ruta);
  if (!i || !comandos.includes(i.cmd) || !buscarComando(i.cmd)) return no("La acción no existe en la página");
  return { ok: true, instruccion: i };
}

/**
 * Manejadores que se envían al navegador para un rol: los de conexiones cuyo control puede ver, y los que estos
 * llaman. El resto (y sus procesos) no salen del servidor.
 */
export function manejadoresParaRol(pagina: Pagina, rol: string): { manejadores: Pagina["manejadores"]; conexiones: Pagina["conexiones"] } {
  const conexiones = pagina.conexiones.filter((cx) => {
    if (!rolPermitido(pagina.roles, rol)) return false;
    if (cx.control === "") return true;
    const camino = caminoA(pagina.raiz, cx.control);
    if (!camino) return false;
    const roles = rolesDelCamino(pagina, camino);
    if (!rolPermitido(roles, rol)) return false;
    if (!cx.subcontrol) return true;
    const af = ((camino.at(-1)!.props?.accionesFila as AccionFila[] | undefined) ?? []).find((a) => a.id === cx.subcontrol);
    return !!af && rolPermitido(rolesEfectivos(af.roles, roles), rol);
  });
  const usados = new Set<string>();
  const pendientes = conexiones.map((c) => c.manejador);
  while (pendientes.length) {
    const id = pendientes.pop()!;
    if (usados.has(id) || !pagina.manejadores[id]) continue;
    usados.add(id);
    const ver = (l: readonly Instruccion[]) =>
      l.forEach((i) => {
        if (i.cmd === "ejecutarManejador" && typeof i.manejador === "string") pendientes.push(i.manejador);
        if (i.cmd === "comandoPropio" && typeof i.comando === "string") pendientes.push(`CMD_${i.comando}`);
        subramasDe(i).forEach((s) => ver(s.lista));
      });
    ver(pagina.manejadores[id]!.instrucciones);
  }
  return { manejadores: Object.fromEntries(Object.entries(pagina.manejadores).filter(([id]) => usados.has(id))), conexiones };
}

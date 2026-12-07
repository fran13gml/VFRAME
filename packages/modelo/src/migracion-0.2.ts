/**
 * Migración 0.1 → 0.2: las expresiones v0 pasan a fórmulas con sintaxis Velneo (FORMULAS.md).
 *
 *   "$fila.NAME"                          → "#NAME"
 *   "$param.id"                           → "param.id"
 *   "$resultado.p.variables.TXT"          → "resultado.p.variables.TXT"
 *   "$fuentes.x" / "$error.mensaje"       → "fuentes.x" / "error.mensaje"
 *   "'texto'"                             → "'texto'"
 *   "Hola"                                → "'Hola'"
 *   "TXT = {{$fila.NAME}} €"              → "'TXT = ' + #NAME + ' €'"
 *   "{{$fila.PVP}} €"                     → "'' + #PVP + ' €'"   (empieza por texto para concatenar, como en Velneo)
 *
 * Por qué es obligatoria: en 0.1 `$` señalaba la fila o el contexto; en las fórmulas `$` es una variable de
 * sesión, igual que en Velneo.
 *
 * En 0.2 cualquier texto en un sitio de valor (argumentos, parámetros, filtros, variables de búsqueda, clave
 * de registro, texto de un aviso) es una fórmula. Números, booleanos y null siguen siendo constantes.
 */
import type { AppCruda, Migracion } from "./migraciones.js";

const RE_REF = /^\$(fila|param|resultado|fuentes|error)((?:\.[A-Za-z0-9_]+)+)$/;
const RE_PLANTILLA = /\{\{\s*(\$[A-Za-z0-9_.]+)\s*\}\}/g;

/** Texto como literal de fórmula, con comillas simples. */
export function literalTexto(s: string): string {
  return `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

function referencia(ref: string): string | null {
  const m = RE_REF.exec(ref.trim());
  if (!m) return null;
  const ruta = m[2]!.slice(1);
  return m[1] === "fila" ? `#${ruta}` : `${m[1]}.${ruta}`;
}

/** Convierte un valor 0.1 a fórmula 0.2. Devuelve también un aviso si algo no se pudo convertir. */
export function expresionAFormula(v: string): { formula: string; aviso?: string | undefined } {
  const t = v.trim();
  if (t.startsWith("$")) {
    const r = referencia(t);
    return r ? { formula: r } : { formula: literalTexto(v), aviso: `"${v}" no era una expresión válida; se ha convertido en texto fijo` };
  }
  if (t.length >= 2 && t.startsWith("'") && t.endsWith("'")) return { formula: literalTexto(t.slice(1, -1)) };

  const partes: { tipo: "texto" | "ref"; valor: string }[] = [];
  const malas: string[] = [];
  let ultimo = 0;
  for (const m of v.matchAll(RE_PLANTILLA)) {
    if (m.index! > ultimo) partes.push({ tipo: "texto", valor: v.slice(ultimo, m.index) });
    const r = referencia(m[1]!);
    if (r) partes.push({ tipo: "ref", valor: r });
    else {
      malas.push(m[1]!);
      partes.push({ tipo: "texto", valor: m[0] });
    }
    ultimo = m.index! + m[0].length;
  }
  if (ultimo < v.length) partes.push({ tipo: "texto", valor: v.slice(ultimo) });
  const aviso = malas.length ? `Referencias no válidas convertidas en texto fijo: ${malas.join(", ")}` : undefined;

  if (partes.length === 0) return { formula: "''", aviso };
  if (partes.length === 1 && partes[0]!.tipo === "ref") return { formula: partes[0]!.valor, aviso };
  const trozos = partes.map((p) => (p.tipo === "texto" ? literalTexto(p.valor) : p.valor));
  if (partes[0]!.tipo === "ref") trozos.unshift("''");
  return { formula: trozos.join(" + "), aviso };
}

type Obj = Record<string, unknown>;
const esObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

export const MIGRACION_0_2: Migracion = {
  desde: "0.1",
  hasta: "0.2",
  descripcion: "Expresiones v0 → fórmulas con sintaxis Velneo",
  migrar(entrada: AppCruda) {
    const avisos: string[] = [];

    for (const pag of entrada.paginas) {
      const donde = (s: string) => `${pag.fichero} › ${s}`;
      const conv = (v: unknown, sitio: string): unknown => {
        if (typeof v !== "string") return v;
        const r = expresionAFormula(v);
        if (r.aviso) avisos.push(`${donde(sitio)}: ${r.aviso}`);
        return r.formula;
      };
      const convMapa = (m: unknown, sitio: string) => {
        if (!esObj(m)) return;
        for (const k of Object.keys(m)) m[k] = conv(m[k], `${sitio} › ${k}`);
      };

      const acciones = (lista: unknown, sitio: string): void => {
        if (!Array.isArray(lista)) return;
        lista.forEach((a, i) => {
          if (!esObj(a)) return;
          const s = `${sitio} › ${i + 1}:${String(a.accion)}`;
          if (a.accion === "ejecutarProceso") {
            convMapa(a.argumentos, `${s} › argumentos`);
            acciones(a.siOk, `${s} › siOk`);
            acciones(a.siError, `${s} › siError`);
          } else if (a.accion === "aviso") {
            a.texto = conv(a.texto, `${s} › texto`);
          } else if (a.accion === "navegar") {
            convMapa(a.parametros, `${s} › parametros`);
          }
        });
      };

      const datos = pag.datos;
      if (!esObj(datos)) continue;

      // Fuentes
      if (esObj(datos.fuentes)) {
        for (const [nombre, f] of Object.entries(datos.fuentes)) {
          if (!esObj(f)) continue;
          const s = `fuentes › ${nombre}`;
          if (f.tipo === "registro") f.clave = conv(f.clave, `${s} › clave`);
          if (f.tipo === "busqueda") convMapa(f.variables, `${s} › variables`);
          if (f.tipo === "lista" && Array.isArray(f.filtros)) {
            for (const fl of f.filtros) {
              if (!esObj(fl) || !("valor" in fl)) continue;
              fl.valor = Array.isArray(fl.valor) ? fl.valor.map((x) => conv(x, `${s} › filtros`)) : conv(fl.valor, `${s} › filtros`);
            }
          }
        }
      }

      // Nodos: eventos y acciones de fila de la rejilla
      const visitar = (n: unknown): void => {
        if (!esObj(n)) return;
        const s = `nodo ${String(n.id)}`;
        if (esObj(n.eventos)) for (const [ev, lista] of Object.entries(n.eventos)) acciones(lista, `${s} › eventos › ${ev}`);
        if (n.tipo === "rejilla" && esObj(n.props) && Array.isArray(n.props.accionesFila)) {
          for (const af of n.props.accionesFila) if (esObj(af)) acciones(af.alPulsar, `${s} › accionesFila › ${String(af.id)}`);
        }
        if (Array.isArray(n.hijos)) n.hijos.forEach(visitar);
      };
      visitar(datos.raiz);
    }
    return { app: entrada, avisos };
  },
};

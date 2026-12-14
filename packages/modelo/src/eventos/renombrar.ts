/**
 * Renombrar una variable de página en todas partes (OBJETOS-Y-VENTANAS.md §4.2): su declaración, las fórmulas y
 * los comandos de la propia página y, si es entrada o salida, los sitios de la app que la abren como objeto.
 * Las fórmulas se reescriben con el analizador (solo los identificadores, nunca dentro de un texto entre comillas).
 */
import { declaracion } from "../componentes.js";
import type { Nodo, Pagina } from "../esquemas.js";
import { analizarLexico } from "../formulas/lexico.js";
import type { Operacion } from "../operaciones.js";
import { propiedadesDe } from "../props.js";
import type { AppCargada } from "../validar.js";
import { buscarComando, subramasDe } from "./catalogo.js";
import { manejadoresObjeto, objetoDe } from "./objetos.js";
import type { Instruccion } from "./tipos.js";

/** El mismo texto con el identificador `de` cambiado por `a` (si no es una fórmula válida, se deja como está). */
export function renombrarEnFormula(f: string, de: string, a: string): string {
  let piezas;
  try {
    piezas = analizarLexico(f);
  } catch {
    return f;
  }
  let r = f;
  for (const p of [...piezas].reverse()) {
    if (p.tipo === "nombre" && p.texto === de) r = r.slice(0, p.columna - 1) + a + r.slice(p.columna - 1 + p.longitud);
  }
  return r;
}

const FORMULA = new Set(["formula"]);
const MAPAS_DE_FORMULAS = new Set(["argumentos", "parametrosRuta", "entradasObjeto", "valoresCampos"]);

/** Una instrucción con la variable renombrada (propia de la página). */
function renombrarInstruccion(i: Instruccion, de: string, a: string): Instruccion {
  const n: Instruccion = { ...i };
  const decl = buscarComando(i.cmd);
  const objetoAjeno = i.cmd === "setVariableObjeto" || i.cmd === "getVariableObjeto";
  for (const [k, , meta] of decl ? propiedadesDe(decl.parametros) : []) {
    const v = n[k];
    if (FORMULA.has(meta.editor.control) && typeof v === "string") n[k] = renombrarEnFormula(v, de, a);
    else if (MAPAS_DE_FORMULAS.has(meta.editor.control) && v && typeof v === "object") {
      n[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([x, y]) => [x, typeof y === "string" ? renombrarEnFormula(y, de, a) : y]));
    } else if (meta.editor.control === "salidasObjeto" && v && typeof v === "object") {
      n[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([x, y]) => [x, y === de ? a : y]));
    } else if (v === de && (meta.editor.control === "variable" || (!objetoAjeno && (k === "variable" || k === "elemento")))) n[k] = a;
  }
  for (const s of subramasDe(i)) n[s.clave] = s.lista.map((x) => renombrarInstruccion(x, de, a));
  return n;
}

/** Operaciones para renombrar la variable `de` de la página `paginaId` a `a` en toda la app. */
export function operacionesRenombrarVariable(app: AppCargada, paginaId: string, de: string, a: string): Operacion[] {
  const p = app.paginas.find((x) => x.id === paginaId);
  if (!p || !p.variables[de] || de === a || p.variables[a]) return [];
  const ops: Operacion[] = [];
  const decl = p.variables[de]!;
  // 1. Declaración (mismo orden) y valores iniciales que la usen.
  const variables = Object.fromEntries(
    Object.entries(p.variables).map(([k, d]) => [k === de ? a : k, d.inicial ? { ...d, inicial: renombrarEnFormula(d.inicial, de, a) } : d]),
  );
  ops.push({ op: "cambiarPagina", pagina: p.id, ruta: ["variables"], valor: variables });
  // 2. Manejadores de la página.
  const propios = Object.fromEntries(Object.entries(p.manejadores).map(([k, m]) => [k, { ...m, instrucciones: m.instrucciones.map((i) => renombrarInstruccion(i, de, a)) }]));
  // 3. Componentes: condiciones comunes y propiedades que son fórmulas.
  const nodos = (n: Nodo) => {
    const ruta = (k: string): ["props", string] => ["props", k];
    for (const k of ["visibleSi", "activoSi", "soloLecturaSi", "obligatorioSi"] as const) {
      const v = (n as unknown as Record<string, unknown>)[k];
      if (typeof v === "string" && renombrarEnFormula(v, de, a) !== v) ops.push({ op: "cambiarNodo", pagina: p.id, nodo: n.id, ruta: [k], valor: renombrarEnFormula(v, de, a) });
    }
    if (n.estiloSi?.some((x) => renombrarEnFormula(x.condicion, de, a) !== x.condicion)) {
      ops.push({ op: "cambiarNodo", pagina: p.id, nodo: n.id, ruta: ["estiloSi"], valor: n.estiloSi.map((x) => ({ ...x, condicion: renombrarEnFormula(x.condicion, de, a) })) });
    }
    const d = declaracion(n.tipo);
    for (const [k, , meta] of d ? propiedadesDe(d.propiedades) : []) {
      const v = (n.props ?? {})[k];
      if (meta.editor.control === "formula" && typeof v === "string" && renombrarEnFormula(v, de, a) !== v) ops.push({ op: "cambiarNodo", pagina: p.id, nodo: n.id, ruta: ruta(k), valor: renombrarEnFormula(v, de, a) });
    }
    (n.hijos ?? []).forEach(nodos);
  };
  nodos(p.raiz);
  // 4. Fuentes (filtros, clave, variables de búsqueda): sus valores son fórmulas.
  const fuentes = JSON.parse(JSON.stringify(p.fuentes), (k, v) => (typeof v === "string" && ["valor", "clave"].includes(k) ? renombrarEnFormula(v, de, a) : v)) as Pagina["fuentes"];
  if (JSON.stringify(fuentes) !== JSON.stringify(p.fuentes)) ops.push({ op: "cambiarPagina", pagina: p.id, ruta: ["fuentes"], valor: fuentes });
  // 5. Si es entrada o salida: los sitios que abren esta página como objeto.
  const manejadoresDe = new Map<string, Pagina["manejadores"]>([[p.id, propios]]);
  if (decl.entrada || decl.salida) {
    for (const otra of app.paginas) {
      const base = manejadoresDe.get(otra.id) ?? otra.manejadores;
      let cambiada = false;
      const nuevos = Object.fromEntries(
        Object.entries(base).map(([mid, m]) => {
          const handles = new Set(
            [...manejadoresObjeto(m.instrucciones, (x) => subramasDe(x).map((y) => y.lista))].filter(([, i]) => objetoDe(i).tipo === "pagina" && objetoDe(i).id === p.id).map(([h]) => h),
          );
          const cambiar = (i: Instruccion): Instruccion => {
            let n: Instruccion = i;
            if ((i.cmd === "abrirObjeto" || i.cmd === "crearManejadorObjeto") && objetoDe(i).tipo === "pagina" && objetoDe(i).id === p.id) {
              const ren = (x: unknown) => (x && typeof x === "object" ? Object.fromEntries(Object.entries(x as Record<string, unknown>).map(([k, v]) => [k === de ? a : k, v])) : x);
              n = { ...n, ...(n.entradas ? { entradas: ren(n.entradas) } : {}), ...(n.salidas ? { salidas: ren(n.salidas) } : {}) };
            }
            if ((i.cmd === "setVariableObjeto" || i.cmd === "getVariableObjeto") && handles.has(String(i.manejador)) && i.variable === de) n = { ...n, variable: a };
            for (const s of subramasDe(i)) n = { ...n, [s.clave]: s.lista.map(cambiar) };
            if (JSON.stringify(n) !== JSON.stringify(i)) cambiada = true;
            return n;
          };
          return [mid, { ...m, instrucciones: m.instrucciones.map(cambiar) }];
        }),
      );
      if (cambiada || otra.id === p.id) manejadoresDe.set(otra.id, nuevos);
    }
  }
  for (const [pid, m] of manejadoresDe) {
    const original = app.paginas.find((x) => x.id === pid)!.manejadores;
    if (JSON.stringify(m) !== JSON.stringify(original)) ops.push({ op: "cambiarPagina", pagina: pid, ruta: ["manejadores"], valor: m });
  }
  return ops;
}

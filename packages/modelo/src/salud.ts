/**
 * Salud de la app (UX-EDITOR-Y-APP.md §1.2): un solo indicador con tres niveles, en lugar de «Coherencia N %»
 * y «Sin errores · N avisos».
 *
 * - **bloquea**: errores (del validador y de coherencia). No se publica.
 * - **conviene**: avisos con impacto (botones que no hacen nada, contexto por revisar, roles sin permisos…).
 * - **sugerencia**: buenas prácticas; no cuentan en la nota.
 *
 * Los problemas se agrupan por **causa**, para arreglar de una vez lo que se repite.
 *
 * Deuda: el validador no da un código por problema, así que la causa se deduce del texto con la tabla
 * CAUSAS (de más concreta a más general). Si un mensaje cambia, cae en «Otros avisos», que sigue en
 * «conviene», y no se pierde nada. Resolverla cuando el validador dé códigos (paso U6 o la revisión del validador).
 */
export type NivelSalud = "bloquea" | "conviene" | "sugerencia";

export interface ProblemaSalud {
  nivel: "error" | "aviso";
  mensaje: string;
  donde: string;
  pagina?: string | null;
  nodo?: string | null;
}

export interface ArregloSalud {
  texto: string;
  /** Operaciones normales del editor (con deshacer). Tipadas aparte para no atar este módulo a las operaciones. */
  operaciones: unknown[];
}

export interface EntradaSalud<P extends ProblemaSalud = ProblemaSalud> {
  problema: P;
  arreglo?: ArregloSalud;
}

export interface GrupoSalud<P extends ProblemaSalud = ProblemaSalud> {
  causa: string;
  nivel: NivelSalud;
  entradas: EntradaSalud<P>[];
}

export interface Salud<P extends ProblemaSalud = ProblemaSalud> {
  /** 0–100: 100 − 10 por cada error − 3 por cada aviso que conviene arreglar. Las sugerencias no cuentan. */
  nota: number;
  peor: NivelSalud | "bien";
  cuentas: Record<NivelSalud, number>;
  grupos: GrupoSalud<P>[];
  /** Arreglos claros pendientes, para «Arreglar todo». */
  arreglables: ArregloSalud[];
}

const CAUSAS: { patron: RegExp; causa: string; nivel: Exclude<NivelSalud, "bloquea"> }[] = [
  { patron: /no tiene ese contexto|pierde el contexto|contexto de su lista/i, causa: "Contexto perdido entre páginas", nivel: "conviene" },
  { patron: /contexto/i, causa: "Contextos por revisar", nivel: "conviene" },
  { patron: /regla|lógica de negocio/i, causa: "Lógica de negocio sin cumplir", nivel: "conviene" },
  { patron: /espera a velneo|en velneo hay que|crea(r)? el campo|falta el campo/i, causa: "Espera a Velneo", nivel: "conviene" },
  { patron: /sin permisos importados|no puede entrar|\brol(es)?\b/i, causa: "Roles y permisos", nivel: "conviene" },
  { patron: /no hace nada/i, causa: "Botones sin acción", nivel: "conviene" },
  { patron: /índice/i, causa: "Velocidad: índices de Velneo", nivel: "conviene" },
  { patron: /«si falla»|si el comando falla/i, causa: "Manejo de fallos", nivel: "conviene" },
  { patron: /no está conectado a ninguna señal|no se ejecuta nunca/i, causa: "Manejadores que no se usan", nivel: "sugerencia" },
  { patron: /^.*: mejor |mejor un |sería mejor|conviene usar/i, causa: "Mejoras de campos y controles", nivel: "sugerencia" },
];

export function clasificarProblema(p: ProblemaSalud): { nivel: NivelSalud; causa: string } {
  if (p.nivel === "error") return { nivel: "bloquea", causa: causaDeError(p.mensaje) };
  for (const c of CAUSAS) if (c.patron.test(p.mensaje)) return { nivel: c.nivel, causa: c.causa };
  return { nivel: "conviene", causa: "Otros avisos" };
}

function causaDeError(m: string): string {
  if (/contexto/i.test(m)) return "Contexto perdido entre páginas";
  if (/no existe/i.test(m)) return "Referencias a cosas que no existen";
  if (/señal/i.test(m)) return "Conexiones rotas";
  return "Errores de la definición";
}

const ORDEN: Record<NivelSalud, number> = { bloquea: 0, conviene: 1, sugerencia: 2 };

/**
 * Calcula la salud a partir de los problemas del validador (que ya incluyen los de coherencia) y de los
 * arreglos claros que conoce la coherencia (por mensaje).
 */
export function saludApp<P extends ProblemaSalud>(problemas: P[], arreglos: { mensaje: string; arreglo?: ArregloSalud }[] = []): Salud<P> {
  const porMensaje = new Map<string, ArregloSalud>();
  for (const a of arreglos) if (a.arreglo && !porMensaje.has(a.mensaje)) porMensaje.set(a.mensaje, a.arreglo);
  const grupos = new Map<string, GrupoSalud<P>>();
  const cuentas: Record<NivelSalud, number> = { bloquea: 0, conviene: 0, sugerencia: 0 };
  const vistos = new Set<string>();
  const arreglables: ArregloSalud[] = [];
  for (const p of problemas) {
    const clave = `${p.nivel}|${p.donde}|${p.mensaje}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    const { nivel, causa } = clasificarProblema(p);
    cuentas[nivel]++;
    const k = `${nivel}|${causa}`;
    if (!grupos.has(k)) grupos.set(k, { causa, nivel, entradas: [] });
    const arreglo = porMensaje.get(p.mensaje);
    if (arreglo) arreglables.push(arreglo);
    grupos.get(k)!.entradas.push(arreglo ? { problema: p, arreglo } : { problema: p });
  }
  const lista = [...grupos.values()].sort((a, b) => ORDEN[a.nivel] - ORDEN[b.nivel] || b.entradas.length - a.entradas.length || a.causa.localeCompare(b.causa));
  const nota = Math.max(0, 100 - 10 * cuentas.bloquea - 3 * cuentas.conviene);
  const peor: Salud<P>["peor"] = cuentas.bloquea ? "bloquea" : cuentas.conviene ? "conviene" : "bien";
  return { nota, peor, cuentas, grupos: lista, arreglables };
}

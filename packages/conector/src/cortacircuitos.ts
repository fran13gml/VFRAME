/**
 * Cortacircuitos por ruta de Velneo (AUDITORIA-PROPUESTAS §2).
 *
 * Con Velneo caído, cada usuario y cada fuente esperarían su plazo entero y, al volver, lo saturarían.
 * Tras `umbral` fallos SEGUIDOS de caída (sin respuesta, plazo agotado, 502 o 503), el circuito se abre: las
 * peticiones fallan al momento, sin salir, durante `esperaMs`. Pasado ese tiempo se deja pasar UNA de prueba:
 * si contesta (aunque sea un 4xx, Velneo está vivo), se cierra; si no, vuelve a abrirse.
 *
 * Se comparte entre todos los clientes de la misma ruta (todas las claves de roles): si el vServer está
 * caído, lo está para todos.
 */
export interface OpcionesCortacircuitos {
  /** Fallos seguidos que lo abren. Por defecto 5. */
  umbral?: number;
  /** Tiempo abierto antes de probar otra vez. Por defecto 10 s. */
  esperaMs?: number;
  ahora?: () => number;
}

export type Paso = { ok: true } | { ok: false; reintentarEnMs: number };

export class Cortacircuitos {
  private fallos = 0;
  private abiertoHasta = 0;
  private probando = false;
  readonly umbral: number;
  readonly esperaMs: number;
  private readonly ahora: () => number;

  constructor(op: OpcionesCortacircuitos = {}) {
    this.umbral = op.umbral ?? 5;
    this.esperaMs = op.esperaMs ?? 10_000;
    this.ahora = op.ahora ?? Date.now;
  }

  /** ¿Puede salir una petición? Con el circuito medio abierto, solo una a la vez (la de prueba). */
  pasar(): Paso {
    if (this.fallos < this.umbral) return { ok: true };
    const t = this.ahora();
    if (t < this.abiertoHasta || this.probando) return { ok: false, reintentarEnMs: Math.max(this.abiertoHasta - t, 1000) };
    this.probando = true;
    return { ok: true };
  }

  /** Velneo contestó (con lo que sea): está vivo. */
  exito(): void {
    this.fallos = 0;
    this.probando = false;
  }

  /** Velneo no contestó o dijo que no está disponible. */
  fallo(): void {
    this.fallos += 1;
    this.probando = false;
    if (this.fallos >= this.umbral) this.abiertoHasta = this.ahora() + this.esperaMs;
  }

  /** La petición de prueba terminó sin saber nada (cancelada por el plazo de la página, por ejemplo). */
  liberar(): void {
    this.probando = false;
  }

  get abierto(): boolean {
    return this.fallos >= this.umbral;
  }
}

const compartidos = new Map<string, Cortacircuitos>();

/** El cortacircuitos de una ruta (uno por proceso y por URL base). */
export function cortacircuitosDe(base: string, op: OpcionesCortacircuitos = {}): Cortacircuitos {
  let c = compartidos.get(base);
  if (!c) {
    c = new Cortacircuitos(op);
    compartidos.set(base, c);
  }
  return c;
}

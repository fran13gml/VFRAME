/**
 * Límites de uso del servidor (AUDITORIA-PROPUESTAS §5): frenan a quien prueba contraseñas o lanza miles de
 * escrituras, sin molestar al uso normal. En memoria del proceso (el agente es un solo proceso); si un día hay
 * varios, se cambia el almacén detrás de la misma interfaz.
 *
 * · Login: los FALLOS cuentan por usuario y por dirección. Pasado el umbral, cada fallo más dobla la espera
 *   (30 s, 1 min, 2 min… hasta 15 min). Entrar bien borra los fallos de ese usuario. El mensaje es el mismo exista
 *   o no el usuario (no revela nada).
 * · Escrituras, procesos y exportaciones: ventana deslizante de un minuto por usuario.
 */

export type Permiso = { ok: true } | { ok: false; esperaSegundos: number };

/** Cuenta sucesos por llave en una ventana deslizante. */
export class Ventana {
  private readonly sucesos = new Map<string, number[]>();
  constructor(
    private readonly maximo: number,
    private readonly ms: number,
    private readonly ahora: () => number = Date.now,
  ) {}

  /** Apunta un suceso si cabe; si no, dice cuánto falta para que quepa. */
  intentar(llave: string): Permiso {
    const t = this.ahora();
    const lista = (this.sucesos.get(llave) ?? []).filter((x) => t - x < this.ms);
    if (lista.length >= this.maximo) {
      this.sucesos.set(llave, lista);
      return { ok: false, esperaSegundos: Math.max(1, Math.ceil((lista[0]! + this.ms - t) / 1000)) };
    }
    lista.push(t);
    this.sucesos.set(llave, lista);
    if (this.sucesos.size > 10_000) this.purgar(t);
    return { ok: true };
  }

  private purgar(t: number) {
    for (const [k, v] of this.sucesos) if (!v.some((x) => t - x < this.ms)) this.sucesos.delete(k);
  }
}

export interface OpcionesIntentos {
  /** Fallos sin espera (por llave). */
  gratis: number;
  /** Primera espera, en segundos; se dobla con cada fallo más. */
  esperaInicial: number;
  esperaMaxima: number;
  /** Los fallos más antiguos que esto se olvidan. */
  olvidoMs: number;
}

/** Fallos de login por llave con espera creciente. */
export class Intentos {
  private readonly fallos = new Map<string, { n: number; ultimo: number; hasta: number }>();
  constructor(
    private readonly op: OpcionesIntentos,
    private readonly ahora: () => number = Date.now,
  ) {}

  /** ¿Puede intentarlo ya? */
  puede(llave: string): Permiso {
    const f = this.vigente(llave);
    if (!f || f.hasta <= this.ahora()) return { ok: true };
    return { ok: false, esperaSegundos: Math.ceil((f.hasta - this.ahora()) / 1000) };
  }

  fallo(llave: string): void {
    const t = this.ahora();
    const f = this.vigente(llave) ?? { n: 0, ultimo: t, hasta: 0 };
    f.n += 1;
    f.ultimo = t;
    const exceso = f.n - this.op.gratis;
    f.hasta = exceso > 0 ? t + Math.min(this.op.esperaMaxima, this.op.esperaInicial * 2 ** (exceso - 1)) * 1000 : 0;
    this.fallos.set(llave, f);
    if (this.fallos.size > 10_000) for (const [k] of this.fallos) if (!this.vigente(k)) this.fallos.delete(k);
  }

  acierto(llave: string): void {
    this.fallos.delete(llave);
  }

  private vigente(llave: string) {
    const f = this.fallos.get(llave);
    if (f && this.ahora() - f.ultimo > this.op.olvidoMs && f.hasta <= this.ahora()) {
      this.fallos.delete(llave);
      return undefined;
    }
    return f;
  }
}

const numero = (v: string | undefined, defecto: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : defecto;
};

const INTENTOS = { esperaInicial: 30, esperaMaxima: 900, olvidoMs: 15 * 60_000 };

// Una sola instancia por proceso (también con la recarga en caliente de desarrollo).
const g = globalThis as typeof globalThis & { __vframeLimites?: ReturnType<typeof crearLimites> };
function crearLimites() {
  return {
    loginUsuario: new Intentos({ ...INTENTOS, gratis: numero(process.env.VFRAME_LOGIN_FALLOS, 5) }),
    loginDireccion: new Intentos({ ...INTENTOS, gratis: numero(process.env.VFRAME_LOGIN_FALLOS_DIRECCION, 20) }),
    escrituras: new Ventana(numero(process.env.VFRAME_LIMITE_ESCRITURAS, 300), 60_000),
    procesos: new Ventana(numero(process.env.VFRAME_LIMITE_PROCESOS, 120), 60_000),
    exportaciones: new Ventana(numero(process.env.VFRAME_LIMITE_EXPORTACIONES, 10), 60_000),
    /** Buscador universal: cada búsqueda consulta varias tablas a la vez. */
    busquedas: new Ventana(numero(process.env.VFRAME_LIMITE_BUSQUEDAS, 120), 60_000),
  };
}
// Con la recarga en caliente, una instancia vieja sin los límites nuevos se cambia por una completa.
export const limites = (g.__vframeLimites = g.__vframeLimites && "busquedas" in g.__vframeLimites ? g.__vframeLimites : crearLimites());

/** Texto para el usuario cuando le toca esperar. */
export function textoEspera(segundos: number): string {
  if (segundos < 60) return `${segundos} segundos`;
  const m = Math.ceil(segundos / 60);
  return m === 1 ? "1 minuto" : `${m} minutos`;
}

/** Error de límite (lo lanza el cliente de Velneo controlado; los mensajes de las acciones lo muestran tal cual). */
export class LimiteSuperado extends Error {
  constructor(readonly esperaSegundos: number) {
    super(`Demasiadas operaciones seguidas. Espera ${textoEspera(esperaSegundos)} y vuelve a intentarlo`);
    this.name = "LimiteSuperado";
  }
}

/**
 * Dirección del navegador para el límite de login. Detrás del proxy del cliente, la primera de x-forwarded-for;
 * sin proxy, esa cabecera la puede inventar cualquiera, por eso el límite por usuario es el que de verdad protege.
 */
export function direccionDe(cabeceras: { get(n: string): string | null }): string {
  return cabeceras.get("x-forwarded-for")?.split(",")[0]?.trim() || cabeceras.get("x-real-ip")?.trim() || "local";
}

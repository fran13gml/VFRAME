/**
 * Registro de quién cambia qué (AUDITORIA-PROPUESTAS §5).
 *
 * Cada alta, modificación, baja y proceso que pasa por el cliente de Velneo del runtime deja una línea: fecha,
 * app, usuario, rol, operación, tabla o proceso, clave, NOMBRES de los campos (nunca sus valores: el registro no
 * duplica datos de negocio) y si salió bien. Se envuelve el cliente, así que no hay forma de grabar sin dejar rastro.
 *
 * Destino detrás de una interfaz: por defecto ficheros JSONL de un día en VFRAME_AUDITORIA
 * (o ~/.vframe/auditoria), solo añadir. VFRAME_AUDITORIA=no lo apaga (pruebas, por ejemplo).
 * Antes de grabar se comprueba también el límite de escrituras/procesos por usuario (lib/limites.ts).
 */
import "server-only";
import { appendFileSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ClienteVelneo } from "@velneo-builder/conector";
import { limites, LimiteSuperado, type Ventana } from "./limites";

export interface EntradaAuditoria {
  fecha: string;
  app: string;
  usuario: string;
  rol: string;
  op: "alta" | "modificacion" | "baja" | "proceso" | "nota";
  /** Tabla (o proceso). */
  objeto: string;
  clave?: unknown;
  campos?: string[];
  /** Nota de «Registrar en la auditoría» (objeto = página). */
  texto?: string;
  /** Cuántos registros (altas en bloque). */
  n?: number;
  ok: boolean;
  error?: string;
  ms: number;
}

/** La clave como texto comparable: 3, "3" y { partes: { ID: 3 } } son la misma; las compuestas, sus partes con «|». */
export function textoClave(c: unknown): string {
  if (c && typeof c === "object") {
    const partes = (c as { partes?: Record<string, unknown> }).partes;
    if (partes && typeof partes === "object") return Object.values(partes).map(String).join("|");
    return JSON.stringify(c);
  }
  return String(c);
}

export interface FiltroAuditoria {
  app: string;
  objeto: string;
  clave: unknown;
  /** Días hacia atrás desde hoy. */
  dias: number;
  max: number;
}

export interface DestinoAuditoria {
  apuntar(e: EntradaAuditoria): void;
  /** Historial de un registro (lo más reciente primero), si el destino sabe leer. Para el componente «Actividad». */
  leer?(f: FiltroAuditoria): Promise<EntradaAuditoria[]>;
}

export class AuditoriaFichero implements DestinoAuditoria {
  private creada = false;
  constructor(private readonly dir: string) {}
  apuntar(e: EntradaAuditoria): void {
    try {
      if (!this.creada) {
        mkdirSync(this.dir, { recursive: true, mode: 0o700 });
        this.creada = true;
      }
      appendFileSync(join(this.dir, `auditoria-${e.fecha.slice(0, 10)}.jsonl`), JSON.stringify(e) + "\n", { mode: 0o600 });
    } catch (err) {
      // Que el registro falle no debe impedir trabajar, pero tiene que verse.
      console.error(`[vframe] auditoría: no se pudo apuntar (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  async leer(f: FiltroAuditoria): Promise<EntradaAuditoria[]> {
    const out: EntradaAuditoria[] = [];
    const clave = textoClave(f.clave);
    const hoy = Date.now();
    for (let i = 0; i < Math.min(f.dias, 366) && out.length < f.max; i++) {
      const dia = new Date(hoy - i * 86400000).toISOString().slice(0, 10);
      let texto: string;
      try {
        texto = await readFile(join(this.dir, `auditoria-${dia}.jsonl`), "utf8");
      } catch {
        continue;
      }
      const delDia: EntradaAuditoria[] = [];
      for (const l of texto.split("\n")) {
        // Filtro barato antes de parsear: el objeto tiene que salir en la línea.
        if (!l || !l.includes(f.objeto)) continue;
        try {
          const e = JSON.parse(l) as EntradaAuditoria;
          if (e.app === f.app && e.objeto === f.objeto && e.clave !== undefined && textoClave(e.clave) === clave) delDia.push(e);
        } catch {
          /* línea rota: se ignora */
        }
      }
      out.push(...delDia.reverse());
    }
    return out.slice(0, f.max);
  }
}

const g = globalThis as typeof globalThis & { __vframeAuditoria?: DestinoAuditoria | null };
export function destinoAuditoria(): DestinoAuditoria | null {
  if (g.__vframeAuditoria === undefined) {
    const v = process.env.VFRAME_AUDITORIA;
    g.__vframeAuditoria = v === "no" ? null : new AuditoriaFichero(v || join(homedir(), ".vframe", "auditoria"));
  }
  return g.__vframeAuditoria;
}

export interface Quien {
  app: string;
  usuario: string;
  rol: string;
}

type Limites = { escrituras: Ventana; procesos: Ventana };

/** Cliente que comprueba el límite antes de cada escritura y apunta cada una al terminar. */
export function conAuditoria(c: ClienteVelneo, quien: Quien, destino: DestinoAuditoria | null = destinoAuditoria(), lim: Limites = limites): ClienteVelneo {
  const llave = `${quien.app}|${quien.usuario || `rol:${quien.rol}`}`;
  const controlar = (v: Ventana) => {
    const p = v.intentar(llave);
    if (!p.ok) throw new LimiteSuperado(p.esperaSegundos);
  };
  async function apuntar<T>(datos: Omit<EntradaAuditoria, "fecha" | "app" | "usuario" | "rol" | "ok" | "ms" | "error">, hacer: () => Promise<T>): Promise<T> {
    const t = Date.now();
    const base = { fecha: new Date(t).toISOString(), ...quien, ...datos };
    try {
      const r = await hacer();
      destino?.apuntar({ ...base, ok: true, ms: Date.now() - t });
      return r;
    } catch (e) {
      destino?.apuntar({ ...base, ok: false, error: e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300), ms: Date.now() - t });
      throw e;
    }
  }
  const campos = (x: object) => Object.keys(x).sort();

  const base = c.tablas;
  const tablas = Object.create(base) as typeof base;
  Object.assign(tablas, {
    crear(tabla: string, registro: Parameters<typeof base.crear>[1]) {
      controlar(lim.escrituras);
      return apuntar({ op: "alta", objeto: tabla, campos: campos(registro) }, () => base.crear(tabla, registro));
    },
    crearVarios(tabla: string, registros: Parameters<typeof base.crearVarios>[1]) {
      controlar(lim.escrituras);
      const todos = [...new Set(registros.flatMap((r) => Object.keys(r)))].sort();
      return apuntar({ op: "alta", objeto: tabla, campos: todos, n: registros.length }, () => base.crearVarios(tabla, registros));
    },
    modificar(tabla: string, clave: Parameters<typeof base.modificar>[1], registro: Parameters<typeof base.modificar>[2]) {
      controlar(lim.escrituras);
      return apuntar({ op: "modificacion", objeto: tabla, clave, campos: campos(registro) }, () => base.modificar(tabla, clave, registro));
    },
    eliminar(tabla: string, clave: Parameters<typeof base.eliminar>[1]) {
      controlar(lim.escrituras);
      return apuntar({ op: "baja", objeto: tabla, clave }, () => base.eliminar(tabla, clave));
    },
  });
  const pbase = c.procesos;
  const procesos = Object.create(pbase) as typeof pbase;
  Object.assign(procesos, {
    ejecutar(proceso: string, argumentos?: Parameters<typeof pbase.ejecutar>[1], ...resto: unknown[]) {
      controlar(lim.procesos);
      // De los argumentos, solo los nombres (sus valores pueden ser datos de negocio).
      return apuntar({ op: "proceso", objeto: proceso, campos: campos(argumentos ?? {}) }, () => (pbase.ejecutar as (...a: unknown[]) => ReturnType<typeof pbase.ejecutar>)(proceso, argumentos, ...resto));
    },
  });
  const r = Object.create(c) as ClienteVelneo;
  Object.defineProperty(r, "tablas", { value: tablas, enumerable: true });
  Object.defineProperty(r, "procesos", { value: procesos, enumerable: true });
  return r;
}

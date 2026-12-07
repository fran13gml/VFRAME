/**
 * Motor de acciones (v0): ejecutarProceso, aviso, refrescar, navegar.
 * Garantías: los procesos no se reintentan; un error de Velneo corta la cadena y ejecuta siError.
 */
import { VelneoError, type ClienteVelneo } from "@velneo-builder/conector";
import { aTexto, evaluarValor, VARIABLE_USUARIO, type Accion, type ContextoValores } from "@velneo-builder/modelo";

export interface Aviso {
  tipo: "exito" | "info" | "aviso" | "error";
  texto: string;
}

export interface ResultadoAcciones {
  avisos: Aviso[];
  refrescar: boolean;
  navegar: { pagina: string; parametros: Record<string, string> } | null;
  /** false si algún paso falló. */
  ok: boolean;
}

type Procesos = Pick<ClienteVelneo["procesos"], "ejecutar">;

function aArgumento(v: unknown): string | number | boolean | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  return JSON.stringify(v);
}

export interface OpcionesMotor {
  /** Id del usuario de la sesión; se pasa como FWK_USUARIO (null sin login). */
  usuario?: string | null;
  /** Procesos que tienen la variable FWK_USUARIO (según el esquema). */
  procesosConUsuario?: ReadonlySet<string>;
}

export async function ejecutarAcciones(acciones: readonly Accion[], ctx: ContextoValores, procesos: Procesos, op: OpcionesMotor = {}): Promise<ResultadoAcciones> {
  const r: ResultadoAcciones = { avisos: [], refrescar: false, navegar: null, ok: true };
  await correr(acciones, ctx, procesos, r, op);
  return r;
}

async function correr(acciones: readonly Accion[], ctx: ContextoValores, procesos: Procesos, r: ResultadoAcciones, op: OpcionesMotor): Promise<boolean> {
  for (const a of acciones) {
    switch (a.accion) {
      case "aviso":
        r.avisos.push({ tipo: a.tipo ?? "info", texto: aTexto(evaluarValor(a.texto, ctx)) });
        break;
      case "refrescar":
        r.refrescar = true;
        break;
      case "navegar":
        r.navegar = {
          pagina: a.pagina,
          parametros: Object.fromEntries(Object.entries(a.parametros ?? {}).map(([k, v]) => [k, aTexto(evaluarValor(v, ctx))])),
        };
        break;
      case "ejecutarProceso": {
        const args: Record<string, string | number | boolean | null> = Object.fromEntries(
          Object.entries(a.argumentos ?? {}).map(([k, v]) => [k, aArgumento(evaluarValor(v, ctx))]),
        );
        // Quién lo hace: lo pone el servidor, nunca el navegador ni la definición.
        delete args[VARIABLE_USUARIO];
        if (op.usuario && op.procesosConUsuario?.has(a.proceso)) args[VARIABLE_USUARIO] = op.usuario;
        try {
          const res = await procesos.ejecutar(a.proceso, args);
          if (a.resultado) {
            ctx.resultado = { ...(ctx.resultado ?? {}), [a.resultado]: { valor: res.valorRetorno, variables: res.variables } };
          }
          if (a.siOk && !(await correr(a.siOk, ctx, procesos, r, op))) return false;
        } catch (e) {
          r.ok = false;
          ctx.error =
            e instanceof VelneoError
              ? { mensaje: e.procesoEnCurso ? "El proceso sigue ejecutándose en Velneo; revisa el resultado más tarde" : e.mensaje, codigo: e.status }
              : { mensaje: e instanceof Error ? e.message : String(e), codigo: "error" };
          if (a.siError) await correr(a.siError, ctx, procesos, r, op);
          else r.avisos.push({ tipo: "error", texto: ctx.error.mensaje });
          return false;
        }
        break;
      }
    }
  }
  return true;
}

/**
 * Los agentes junto al vServer de cada cliente hablan con la nube aquí (N2, NUBE-MINIMA.md §13). La conexión la abre
 * siempre el agente. Operaciones: emparejar (con el código), estado (informa y recibe qué servir) y version (descarga
 * una versión firmada, solo de sus despliegues).
 */
import { exigirAgente, demasiadosEmparejar } from "@/lib/agentes/canal";
import { desplieguesDeAgente, destinoAgente, emparejar, guardarInforme, tokenSoporteAgente, type InformeAgente } from "@/lib/agentes/almacen";
import { almacenes } from "@/lib/almacenes";
import { clavePublica } from "@/lib/publicar";
import { conContexto } from "@/lib/sesion";
import { canalesDe } from "@/lib/soporte/almacen";

export const dynamic = "force-dynamic";

const mal = (error: string, status = 400) => Response.json({ ok: false, error }, { status });
const enEspacioDe = <T,>(espacio: string, fn: () => Promise<T>) => conContexto({ modo: "nube", cuenta: null, espacio: { id: espacio, nombre: "" }, permiso: "lectura", testigo: null }, fn);

export const POST = (req: Request) =>
  exigirAgente(req, async (quien, c) => {
    if (c.op === "emparejar") {
      const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "local";
      if (demasiadosEmparejar(ip)) return mal("Demasiados intentos: espera un minuto", 429);
      const r = await emparejar(String(c.codigo ?? ""), String(c.runtime ?? ""));
      if (!r) return mal("Código no válido, caducado o ya usado: pide otro en «Agentes»", 403);
      // La clave pública de firma del espacio: el agente la fija y solo acepta versiones firmadas con su privada.
      const { publica } = await enEspacioDe(r.espacio, () => clavePublica());
      return Response.json({ ok: true, agente: r.agente, credencial: r.credencial, espacio: r.espacio, espacioNombre: r.espacioNombre, nombre: r.nombre, clavePublica: publica });
    }
    const q = quien!;
    if (c.op === "estado") {
      const informe = Array.isArray(c.informe) ? (c.informe as InformeAgente[]) : [];
      await guardarInforme(q.espacio, q.agente, String(c.runtime ?? ""), informe);
      const desp = await desplieguesDeAgente(q.espacio, q.agente);
      const base = (process.env.VFRAME_URL_PUBLICA ?? "").replace(/\/$/, "");
      const despliegues = await Promise.all(
        desp.map(async (d) => {
          const canal = d.version ? (await canalesDe(q.espacio, d.app)).find((x) => x.destino === destinoAgente(q.agente)) : undefined;
          return { ...d, soporte: d.version && base ? { url: base, token: tokenSoporteAgente(q.espacio, q.agente, d.app, d.version), activo: canal?.activo ?? true } : null };
        }),
      );
      return Response.json({ ok: true, despliegues });
    }
    if (c.op === "version") {
      const app = String(c.app ?? "");
      const version = Number(c.version);
      if (!Number.isInteger(version) || version < 1) return mal("Versión no válida");
      // Solo las apps que este agente sirve: un agente no puede leer lo de otros.
      if (!(await desplieguesDeAgente(q.espacio, q.agente)).some((d) => d.app === app)) return mal("Este agente no sirve esa app", 403);
      const paquete = await enEspacioDe(q.espacio, () => almacenes().app(app).versiones.leer(version));
      return paquete ? Response.json({ ok: true, paquete }) : mal("Esa versión no existe", 404);
    }
    return mal("Operación desconocida");
  });

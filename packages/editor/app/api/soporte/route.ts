/**
 * Soporte desde las apps publicadas (E4). Lo llama el SERVIDOR de la app (runtime de producción) con su token de
 * soporte; nunca el navegador. Operaciones: crear, mias, ver, escribir.
 */
import { exigirSoporte, usuarioDe } from "@/lib/soporte/canal";
import { crearDesdeCliente, escribirCliente, listarDeUsuario, verDeUsuario } from "@/lib/soporte/almacen";
import { MOTIVOS, NOMBRE_MOTIVO, type MotivoIncidencia, type RespuestaCliente } from "@/lib/soporte/reglas";
import { avisarSoporte } from "@/lib/correo/avisos";

export const dynamic = "force-dynamic";

const mal = (error: string) => Response.json({ ok: false, error }, { status: 400 });

export const POST = (req: Request) =>
  exigirSoporte(req, async (canal, c) => {
    const usuario = usuarioDe(c);
    if (!usuario) return mal("Falta el usuario");
    const numero = typeof c.numero === "number" && Number.isInteger(c.numero) && c.numero > 0 ? c.numero : null;
    switch (c.op) {
      case "crear": {
        const motivo = MOTIVOS.includes(c.motivo as MotivoIncidencia) ? (c.motivo as MotivoIncidencia) : null;
        const texto = typeof c.texto === "string" ? c.texto.trim() : "";
        if (!motivo || !texto || texto.length > 5000) return mal("Falta qué pasa (entre 1 y 5000 caracteres)");
        const contexto = c.contexto && typeof c.contexto === "object" && !Array.isArray(c.contexto) ? (c.contexto as Record<string, unknown>) : {};
        if (JSON.stringify(contexto).length > 20_000) return mal("Contexto demasiado grande");
        const n = await crearDesdeCliente(canal, { motivo, texto, usuario, rol: typeof c.rol === "string" ? c.rol : "", contexto });
        avisarSoporte(canal.espacio, canal.app, n, { tipo: "nueva", motivo: NOMBRE_MOTIVO[motivo] });
        return Response.json({ ok: true, numero: n });
      }
      case "mias":
        return Response.json({ ok: true, incidencias: await listarDeUsuario(canal, usuario.id) });
      case "ver": {
        if (!numero) return mal("Falta el número");
        const d = await verDeUsuario(canal, usuario.id, numero);
        return d ? Response.json({ ok: true, incidencia: d }) : Response.json({ ok: false, error: "No existe" }, { status: 404 });
      }
      case "escribir": {
        if (!numero) return mal("Falta el número");
        const r: RespuestaCliente = c.respuesta === "resuelto" || c.respuesta === "sigue" ? c.respuesta : "mensaje";
        const texto = typeof c.texto === "string" ? c.texto.slice(0, 5000) : "";
        const res = await escribirCliente(canal, usuario, numero, texto, r);
        if (!res.ok) return Response.json({ ok: false, error: "No existe o no hay texto" }, { status: 404 });
        // «Resuelto» no necesita a nadie; un mensaje o «Sigue pasando», sí.
        if (r !== "resuelto") avisarSoporte(canal.espacio, canal.app, numero, { tipo: "cliente", asignado: res.asignado });
        return Response.json({ ok: true, estado: res.estado });
      }
      default:
        return mal("Operación desconocida");
    }
  });

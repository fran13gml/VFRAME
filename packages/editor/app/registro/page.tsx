/** Registro del espacio (auditoría): quién hizo qué. Solo el propietario. Solo estructura, nunca valores ni claves. */
import { redirect } from "next/navigation";
import { MenuCuenta } from "@/componentes/acceso";
import { registroDe, type EntradaRegistro } from "@/lib/auth/cuentas";
import { enNube, exigirPagina, infoSesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";
export const metadata = { title: "Registro · Velella" };

const ACCIONES: Record<string, string> = {
  "propietario.creado": "Propietario creado",
  "miembro.permiso": "Permiso cambiado",
  "miembro.quitado": "Miembro quitado",
  "invitacion.creada": "Invitación creada",
  "invitacion.usada": "Invitación aceptada",
  conexion: "Conexión de desarrollo cambiada",
  importar: "Apps importadas",
  publicar: "Versión publicada",
  activar: "Versión puesta en marcha",
  "soporte.encendido": "Botón «Ayuda» encendido",
  "soporte.apagado": "Botón «Ayuda» apagado",
  "agente.codigo": "Código para un agente",
  "agente.quitado": "Agente quitado",
  "despliegue.puesto": "App puesta en un agente",
  "despliegue.quitado": "App quitada de un agente",
};

/** El detalle en palabras: nombres de apps, variables y permisos; nunca valores. */
function detalle(e: EntradaRegistro): string {
  const d = e.detalle;
  const partes: string[] = [];
  if (typeof d.app === "string") partes.push(`app ${d.app}`);
  if (Array.isArray(d.apps)) partes.push(`apps ${d.apps.join(", ")}`);
  if (typeof d.version === "number") partes.push(`versión ${d.version}`);
  if (Array.isArray(d.destinos)) partes.push(`en ${d.destinos.join(", ")}`);
  if (Array.isArray(d.variables)) partes.push(d.variables.join(", "));
  if (typeof d.permiso === "string") partes.push(`permiso ${d.permiso}`);
  if (typeof d.email === "string") partes.push(d.email);
  if (typeof d.nota === "string" && d.nota) partes.push(`«${d.nota}»`);
  return partes.join(" · ");
}

export default async function PaginaRegistro() {
  if (!enNube()) redirect("/");
  return exigirPagina("propietario", async (ctx) => {
    const [sesion, filas] = await Promise.all([infoSesion(ctx), registroDe(ctx.espacio!.id)]);
    return (
      <div className="acceso acceso-ancho">
      <main className="acceso-tarjeta">
        <header className="registro-cabecera">
          <a href="/" className="boton-enlace">
            ← Tus apps
          </a>
          <MenuCuenta sesion={sesion} />
        </header>
        <h1>Registro de «{ctx.espacio!.nombre}»</h1>
        <p className="prop-ayuda">Quién ha hecho qué en el espacio: cuentas, permisos, invitaciones, conexiones e importaciones. Solo nombres, nunca valores ni claves.</p>
        {filas.length === 0 ? (
          <p>Aún no hay nada en el registro.</p>
        ) : (
          <table className="registro-tabla">
            <thead>
              <tr>
                <th>Cuándo</th>
                <th>Quién</th>
                <th>Qué</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((e, i) => (
                <tr key={i} data-accion={e.accion}>
                  <td>{new Date(e.cuando).toLocaleString("es-ES", { timeZone: "Europe/Madrid", dateStyle: "short", timeStyle: "short" })}</td>
                  <td>{e.quien ?? "—"}</td>
                  <td>{ACCIONES[e.accion] ?? e.accion}</td>
                  <td>{detalle(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
      </div>
    );
  });
}

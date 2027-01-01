/**
 * Los correos de Velella (NUBE-MINIMA.md §11): invitación, contraseña nueva y avisos de soporte.
 * Los de soporte no llevan nada de lo que escribió el cliente: número, app y motivo, y el enlace al tablero.
 */
import "server-only";
import { destinatariosSoporte } from "../auth/cuentas";
import { enviarCorreo, enviarSinEsperar } from "./correo";

const base = () => (process.env.VFRAME_URL_PUBLICA ?? "").replace(/\/$/, "");

export function correoInvitacion(para: string, espacio: string, invita: string, permiso: string, enlace: string, dias: number) {
  return enviarCorreo({
    para,
    asunto: `${invita} te invita a «${espacio}» en Velella`,
    parrafos: [`${invita} te invita al espacio de trabajo «${espacio}» en Velella, con permiso de ${permiso}.`, `El enlace sirve una sola vez y caduca en ${dias} días. Al abrirlo eliges tu nombre y tu contraseña.`],
    enlace: { texto: "Aceptar la invitación", url: enlace },
    pie: "Si no esperabas esta invitación, ignora este correo: sin el enlace no se crea ninguna cuenta.",
  });
}

export function correoClave(para: string, nombre: string, enlace: string, minutos: number) {
  return enviarCorreo({
    para,
    asunto: "Tu enlace para poner una contraseña nueva en Velella",
    parrafos: [`Hola, ${nombre}.`, `Alguien (seguramente tú) ha pedido poner una contraseña nueva para tu cuenta de Velella. El enlace sirve una sola vez y caduca en ${minutos} minutos.`],
    enlace: { texto: "Poner una contraseña nueva", url: enlace },
    pie: "Si no lo has pedido tú, ignora este correo: tu contraseña sigue siendo la misma.",
  });
}

export type AvisoSoporte = { tipo: "nueva"; motivo: string } | { tipo: "cliente"; asignado: string | null };

/** Aviso al equipo, sin esperar. Nueva: a todos los que la pueden trabajar. El cliente escribe: a quien la tiene asignada (o a todos). */
export function avisarSoporte(espacio: string, app: string, numero: number, aviso: AvisoSoporte) {
  void (async () => {
    const para = await destinatariosSoporte(espacio, aviso.tipo === "cliente" ? aviso.asignado : null);
    const que = aviso.tipo === "nueva" ? `Nueva incidencia INC-${numero} en «${app}» (${aviso.motivo})` : `El cliente ha escrito en INC-${numero} («${app}»)`;
    for (const d of para)
      enviarSinEsperar({
        para: d.email,
        asunto: que,
        parrafos: [`${que}.`, "Lo que escribe el cliente no viaja por correo: ábrela en el tablero de soporte para leerla."],
        enlace: { texto: `Abrir INC-${numero}`, url: `${base()}/soporte?incidencia=${numero}` },
        pie: "Recibes este aviso porque puedes trabajar el soporte de este espacio. Se apaga en «Mi cuenta».",
      });
  })().catch((e: unknown) => console.error(`[velella] aviso de soporte: ${e instanceof Error ? e.message : String(e)}`));
}

/**
 * Al arrancar el servidor: si es un agente (VFRAME_AGENTE), empiezan sus vueltas con la nube (lib/agente.ts).
 * No espera a la primera: el agente sirve lo que ya tiene desde el primer momento.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.VFRAME_AGENTE) {
    const { iniciarAgente } = await import("./lib/agente");
    iniciarAgente();
  }
}

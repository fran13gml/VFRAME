/**
 * Al arrancar el servidor:
 *   · si es un agente (VFRAME_AGENTE), empiezan sus vueltas con la nube (lib/agente.ts). No espera a la primera: el
 *     agente sirve lo que ya tiene desde el primer momento;
 *   · el cartero de los correos (lib/cartero.ts), en el agente y en producción (en desarrollo, con VFRAME_CARTERO=1).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.VFRAME_AGENTE) {
    const { iniciarAgente } = await import("./lib/agente");
    iniciarAgente();
  }
  const { carteroActivo, iniciarCartero } = await import("./lib/cartero");
  if (!carteroActivo() || process.env.VFRAME_VISTA_REMOTA) return;
  if (process.env.VFRAME_AGENTE) {
    const { cargaDeHost, hostsAgente } = await import("./lib/agente");
    iniciarCartero(() =>
      Object.entries(hostsAgente()).flatMap(([host]) => {
        const c = cargaDeHost(host);
        return c.ok ? [{ app: c.app, host }] : [];
      }),
    );
  } else {
    const { cargarApp } = await import("./lib/app");
    iniciarCartero(() => {
      const c = cargarApp();
      return c.ok && !c.app.diseno ? [{ app: c.app, host: null }] : [];
    });
  }
}

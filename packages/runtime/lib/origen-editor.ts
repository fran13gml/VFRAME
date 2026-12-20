/**
 * Orígenes del editor que pueden enmarcar la app y hablar con ella (VFRAME_EDITOR_ORIGIN). En el propio equipo el
 * editor se abre igual con 127.0.0.1 que con localhost: se admiten los dos. Sin variable, ninguno.
 */
export function origenesEditor(valor: string | undefined | null): string[] {
  if (!valor) return [];
  let u: URL;
  try {
    u = new URL(valor);
  } catch {
    return [];
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return [];
  if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") return [u.origin];
  const otro = new URL(u.origin);
  otro.hostname = u.hostname === "localhost" ? "127.0.0.1" : "localhost";
  return [u.origin, otro.origin];
}

/** Manda un mensaje al editor en cualquiera de sus orígenes (al que no coincida, el navegador no se lo entrega). */
export function avisarEditor(origenes: string[], mensaje: unknown) {
  if (window.parent === window) return;
  for (const o of origenes) {
    try {
      window.parent.postMessage(mensaje, o);
    } catch {
      /* sin editor */
    }
  }
}

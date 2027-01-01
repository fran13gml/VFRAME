/**
 * Últimos errores vistos en este navegador (para adjuntarlos al pedir ayuda). Solo en memoria, nunca se guardan:
 * el servidor los limpia de datos antes de mandarlos a la nube.
 */
const MAX = 10;
const lista: string[] = [];

export function anotarErrorNavegador(texto: string) {
  const t = String(texto).slice(0, 300);
  if (!t) return;
  lista.push(`${new Date().toISOString().slice(11, 19)} ${t}`);
  if (lista.length > MAX) lista.splice(0, lista.length - MAX);
}

export const erroresNavegador = (): string[] => [...lista];

let escuchando = false;
export function escucharErroresNavegador() {
  if (escuchando || typeof window === "undefined") return;
  escuchando = true;
  window.addEventListener("error", (e) => anotarErrorNavegador(e.message || "Error"));
  window.addEventListener("unhandledrejection", (e) => anotarErrorNavegador(e.reason instanceof Error ? e.reason.message : String(e.reason ?? "Error")));
}

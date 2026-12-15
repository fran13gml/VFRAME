/**
 * Atajos de teclado de los botones («Ctrl+S», «Supr», «F2», «Alt+N», «Mayús+Supr»). Ctrl también vale con ⌘ en
 * el Mac. Se escriben en español o en inglés; se comparan normalizados.
 */
const TECLAS: Record<string, string> = {
  supr: "Delete", delete: "Delete", del: "Delete",
  intro: "Enter", enter: "Enter",
  esc: "Escape", escape: "Escape",
  insert: "Insert", ins: "Insert",
  inicio: "Home", home: "Home", fin: "End", end: "End",
  espacio: " ", space: " ",
  retroceso: "Backspace", backspace: "Backspace",
};
const MODS: Record<string, "ctrl" | "alt" | "shift"> = { ctrl: "ctrl", control: "ctrl", cmd: "ctrl", "⌘": "ctrl", alt: "alt", opcion: "alt", option: "alt", shift: "shift", mayus: "shift", "mayús": "shift" };

export interface Atajo {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  /** Como `KeyboardEvent.key` (en mayúsculas si es una letra). */
  tecla: string;
}

export function leerAtajo(texto: string): Atajo | null {
  const partes = texto.split("+").map((x) => x.trim()).filter(Boolean);
  if (!partes.length) return null;
  const a: Atajo = { ctrl: false, alt: false, shift: false, tecla: "" };
  for (const [i, p] of partes.entries()) {
    const l = p.toLowerCase();
    if (i < partes.length - 1) {
      const m = MODS[l];
      if (!m || a[m]) return null;
      a[m] = true;
      continue;
    }
    if (TECLAS[l]) a.tecla = TECLAS[l];
    else if (/^f([1-9]|1[0-2])$/i.test(p)) a.tecla = p.toUpperCase();
    else if (/^[a-z0-9]$/i.test(p)) a.tecla = p.toUpperCase();
    else return null;
  }
  // Una letra o cifra sola se escribiría en cualquier campo: necesita Ctrl o Alt.
  if (/^[A-Z0-9]$/.test(a.tecla) && !a.ctrl && !a.alt) return null;
  return a;
}

export const atajoValido = (t: string) => leerAtajo(t) !== null;

const EN_ESPANOL: Record<string, string> = { Delete: "Supr", Enter: "Intro", Escape: "Esc", Home: "Inicio", End: "Fin", Backspace: "Retroceso", " ": "Espacio" };

/** Como se enseña: «Ctrl+S», «Mayús+Supr». */
export function normalizarAtajo(t: string): string {
  const a = leerAtajo(t);
  return a ? `${a.ctrl ? "Ctrl+" : ""}${a.alt ? "Alt+" : ""}${a.shift ? "Mayús+" : ""}${EN_ESPANOL[a.tecla] ?? a.tecla}` : t;
}

/** Para `aria-keyshortcuts` (nombres de tecla en inglés): «Control+S», «Shift+Delete». */
export function atajoAria(t: string): string {
  const a = leerAtajo(t);
  return a ? `${a.ctrl ? "Control+" : ""}${a.alt ? "Alt+" : ""}${a.shift ? "Shift+" : ""}${a.tecla === " " ? "Space" : a.tecla}` : "";
}

/** ¿Esta pulsación es este atajo? */
export function coincideAtajo(a: Atajo, e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): boolean {
  const tecla = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return tecla === a.tecla && a.ctrl === (e.ctrlKey || e.metaKey) && a.alt === e.altKey && a.shift === e.shiftKey;
}

/** Formato de los valores de un informe (es-ES), igual en el servidor, el navegador y el impresor. */
import type { FormatoInforme } from "./esquema.js";

const vacio = (v: unknown) => v === undefined || v === null || v === "";

/** Fecha de Velneo ("2026-12-01", "2026-12-01T10:30:00"…) → partes, sin pasar por la zona horaria del equipo. */
function partesFecha(v: unknown): { a: number; m: number; d: number; h?: number; mi?: number; s?: number } | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return { a: v.getFullYear(), m: v.getMonth() + 1, d: v.getDate(), h: v.getHours(), mi: v.getMinutes(), s: v.getSeconds() };
  const t = String(v);
  const f = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(t);
  if (!f) return null;
  const r: { a: number; m: number; d: number; h?: number; mi?: number; s?: number } = { a: +f[1]!, m: +f[2]!, d: +f[3]! };
  if (f[4] !== undefined) {
    r.h = +f[4];
    r.mi = +f[5]!;
    r.s = f[6] !== undefined ? +f[6] : 0;
  }
  return r;
}
const dos = (n: number) => String(n).padStart(2, "0");

export function formatearValor(v: unknown, f: FormatoInforme | undefined): string {
  const siVacio = f?.vacio ?? "";
  if (vacio(v)) return siVacio;
  if (!f || f.tipo === "texto") {
    if (typeof v === "boolean") return v ? "Sí" : "No";
    if (typeof v === "number") return new Intl.NumberFormat("es-ES", { maximumFractionDigits: 6 }).format(v);
    if (typeof v === "object") return JSON.stringify(v);
    return String(v);
  }
  switch (f.tipo) {
    case "numero":
    case "moneda":
    case "porcentaje": {
      const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
      if (!Number.isFinite(n)) return String(v);
      if (n === 0 && f.ocultarCero) return siVacio;
      const dec = f.decimales ?? (f.tipo === "numero" ? undefined : 2);
      const op: Intl.NumberFormatOptions = { useGrouping: f.miles !== false };
      if (dec !== undefined) Object.assign(op, { minimumFractionDigits: dec, maximumFractionDigits: dec });
      else op.maximumFractionDigits = 6;
      if (f.tipo === "moneda") Object.assign(op, { style: "currency", currency: f.moneda ?? "EUR" });
      if (f.tipo === "porcentaje") op.style = "percent";
      // es-ES no agrupa los números de 4 cifras (1234); un informe sí (1.234), como Velneo.
      if (op.useGrouping) (op as { useGrouping: unknown }).useGrouping = "always";
      try {
        return new Intl.NumberFormat("es-ES", op).format(n);
      } catch {
        op.useGrouping = true;
        return new Intl.NumberFormat("es-ES", op).format(n);
      }
    }
    case "fecha": {
      const p = partesFecha(v);
      return p ? `${dos(p.d)}/${dos(p.m)}/${p.a}` : String(v);
    }
    case "fechaHora": {
      const p = partesFecha(v);
      if (!p) return String(v);
      return `${dos(p.d)}/${dos(p.m)}/${p.a}${p.h !== undefined ? ` ${dos(p.h)}:${dos(p.mi!)}` : ""}`;
    }
    case "hora": {
      const t = String(v);
      const h = /(\d{2}):(\d{2})/.exec(t);
      return h ? `${h[1]}:${h[2]}` : t;
    }
    case "sino":
      return v === true || v === 1 || v === "1" || v === "true" ? "Sí" : "No";
  }
}

/** Escapa texto para HTML. */
export function escaparHtml(t: string): string {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Presentación de valores de Velneo según el tipo semántico del campo (y el formato que elija el usuario). */
import type { CampoEsquema } from "@velneo-builder/conector";
import type { FormatoColumna } from "@velneo-builder/modelo";

const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function formatear(valor: unknown, campo: CampoEsquema | undefined, formato?: FormatoColumna): string {
  if (valor === null || valor === undefined || valor === "") return "";
  switch (campo?.tipo) {
    case "numero": {
      const n = Number(valor);
      if (!Number.isFinite(n)) return String(valor);
      const d = formato?.decimales;
      return d !== undefined
        ? n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d })
        : n.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: Math.max(campo.velneo.decimales, 0) });
    }
    case "booleano":
      return valor ? "Sí" : "No";
    case "fecha":
    case "fechaHora": {
      // Velneo devuelve hora local de la instancia sin zona: se muestra tal cual, solo reordenada.
      const m = RE_FECHA.exec(String(valor));
      if (!m) return String(valor);
      const conHora = campo.tipo === "fechaHora" && !!m[4];
      if (formato?.fecha === "iso") return conHora ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : `${m[1]}-${m[2]}-${m[3]}`;
      if (formato?.fecha === "larga") return `${Number(m[3])} ${MESES[Number(m[2]) - 1]} ${m[1]}${conHora ? ` ${m[4]}:${m[5]}` : ""}`;
      const f = `${m[3]}/${m[2]}/${m[1]}`;
      return conHora ? `${f} ${m[4]}:${m[5]}` : f;
    }
    default:
      return typeof valor === "object" ? JSON.stringify(valor) : String(valor);
  }
}

/** Valor para un CSV que abre el Excel en español: números con coma decimal y sin miles, fechas dd/mm/aaaa. */
export function valorCsv(valor: unknown, campo: CampoEsquema | undefined): string {
  if (valor === null || valor === undefined) return "";
  if (campo?.tipo === "numero") {
    const n = Number(valor);
    return Number.isFinite(n) ? String(n).replace(".", ",") : String(valor);
  }
  if (campo?.tipo === "booleano") return valor ? "Sí" : "No";
  if (campo?.tipo === "fecha" || campo?.tipo === "fechaHora") return formatear(valor, campo);
  return typeof valor === "object" ? JSON.stringify(valor) : String(valor);
}

export function alineacion(campo: CampoEsquema | undefined): "left" | "right" | "center" {
  if (campo?.tipo === "numero") return "right";
  if (campo?.tipo === "booleano" || campo?.tipo === "objeto" || campo?.tipo === "imagen") return "center";
  return "left";
}

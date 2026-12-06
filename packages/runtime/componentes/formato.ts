/** Presentación de valores de Velneo según el tipo semántico del campo. */
import type { CampoEsquema } from "@velneo-builder/conector";

const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/;

export function formatear(valor: unknown, campo: CampoEsquema | undefined): string {
  if (valor === null || valor === undefined || valor === "") return "";
  switch (campo?.tipo) {
    case "numero": {
      const n = Number(valor);
      return Number.isFinite(n)
        ? n.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: Math.max(campo.velneo.decimales, 0) })
        : String(valor);
    }
    case "booleano":
      return valor ? "Sí" : "No";
    case "fecha":
    case "fechaHora": {
      // Velneo devuelve hora local de la instancia sin zona: se muestra tal cual, solo reordenada.
      const m = RE_FECHA.exec(String(valor));
      if (!m) return String(valor);
      const f = `${m[3]}/${m[2]}/${m[1]}`;
      return campo.tipo === "fechaHora" && m[4] ? `${f} ${m[4]}:${m[5]}` : f;
    }
    default:
      return typeof valor === "object" ? JSON.stringify(valor) : String(valor);
  }
}

export function alineacion(campo: CampoEsquema | undefined): "left" | "right" | "center" {
  if (campo?.tipo === "numero") return "right";
  if (campo?.tipo === "booleano" || campo?.tipo === "objeto" || campo?.tipo === "imagen") return "center";
  return "left";
}

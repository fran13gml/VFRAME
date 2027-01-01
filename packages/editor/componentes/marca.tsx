/**
 * Símbolo y logotipo de Velella (IDENTIDAD-VFRAME.md §2–3).
 * Tres piezas iguales: dos esquinas de selección y la V (la misma esquina girada 135°).
 * El grueso crece al encoger para que aguante en tamaños pequeños.
 */
const ESQUINAS = "M16 54 V16 H54 M104 66 V104 H66";
const UVE = "M33.1 46.6 L60 73.4 L86.9 46.6";

export function grosorSimbolo(tam: number): number {
  if (tam <= 16) return 18;
  if (tam <= 32) return 16;
  if (tam <= 48) return 14;
  return 12;
}

export function SimboloVelella(p: { tam?: number; fondo?: "oscuro" | "claro"; titulo?: string }) {
  const tam = p.tam ?? 22;
  const oscuro = (p.fondo ?? "oscuro") === "oscuro";
  const g = grosorSimbolo(tam);
  return (
    <svg
      className="simbolo-velella"
      width={tam}
      height={tam}
      viewBox="0 0 120 120"
      {...(p.titulo ? { role: "img", "aria-label": p.titulo } : { "aria-hidden": true })}
    >
      <path d={ESQUINAS} fill="none" stroke={oscuro ? "#FAFAF9" : "#1F2937"} strokeWidth={g} strokeLinejoin="miter" />
      <path d={UVE} fill="none" stroke={oscuro ? "#FF6B4A" : "#E8532F"} strokeWidth={g} strokeLinejoin="miter" />
    </svg>
  );
}

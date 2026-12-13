"use client";
/** Iconos del editor por nombre (los declara cada componente en su `icono`). */
import { AppWindow, Database, FileText, FormInput, LayoutPanelTop, MousePointerClick, Rows3, SquareDashed, TextCursorInput, Type, type LucideProps, LayoutGrid } from "lucide-react";

const ICONOS: Record<string, React.ComponentType<LucideProps>> = {
  app: AppWindow,
  pagina: FileText,
  seccion: LayoutPanelTop,
  texto: Type,
  rejilla: Rows3,
  formulario: FormInput,
  campo: TextCursorInput,
  boton: MousePointerClick,
  tabla: Database,
  layout: LayoutGrid,
};

export function Icono(p: { nombre: string; size?: number }) {
  const C = ICONOS[p.nombre] ?? SquareDashed;
  return <C size={p.size ?? 15} className="icono" aria-hidden />;
}

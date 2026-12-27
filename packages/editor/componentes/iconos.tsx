"use client";
/** Iconos del editor por nombre (los declara cada componente en su `icono`). */
import { AppWindow, Database, FileText, FormInput, LayoutPanelTop, MousePointerClick, Rows3, SquareDashed, TextCursorInput, Type, type LucideProps, LayoutGrid, Group, MoveHorizontal, TriangleAlert, Tag, Smile, Image, PanelsTopLeft, PanelTop, ChevronsUpDown, ListChecks, ToggleRight, SearchCheck, TableProperties, ChartColumnBig, Gauge, LayoutDashboard, ListFilter, SquareStack, Square, ListCollapse, PictureInPicture2, LayoutTemplate, Footprints, CircleDot, WandSparkles, FolderOpen, Paperclip, CalendarDays, ListTree, History, Signature, GitCommitHorizontal, Puzzle } from "lucide-react";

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
  grupo: Group,
  pestanas: PanelsTopLeft,
  combo: ChevronsUpDown,
  buscadorMaestro: SearchCheck,
  grafico: ChartColumnBig,
  kpi: Gauge,
  tarjetas: LayoutDashboard,
  barraAcciones: PanelTop,
  filtros: ListFilter,
  subrejilla: TableProperties,
  opciones: ListChecks,
  interruptor: ToggleRight,
  pestana: PanelTop,
  subvista: PictureInPicture2,
  pila: SquareStack,
  elementoPila: Square,
  acordeon: ListCollapse,
  seccionAcordeon: Rows3,
  formularioReutilizable: LayoutTemplate,
  pasos: Footprints,
  paso: CircleDot,
  asistente: WandSparkles,
  espaciador: MoveHorizontal,
  aviso: TriangleAlert,
  etiquetaValor: Tag,
  icono: Smile,
  imagen: Image,
  "folder-open": FolderOpen,
  paperclip: Paperclip,
  calendario: CalendarDays,
  lineaEstados: GitCommitHorizontal,
  arbol: ListTree,
  actividad: History,
  firma: Signature,
  propio: Puzzle,
};

export function Icono(p: { nombre: string; size?: number }) {
  const C = ICONOS[p.nombre] ?? SquareDashed;
  return <C size={p.size ?? 15} className="icono" aria-hidden />;
}

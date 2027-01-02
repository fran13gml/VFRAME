/**
 * Lo puro del diseñador de informes (componentes/disenador-informe.tsx): qué bandas hay y en qué orden, dónde vive
 * cada una en la definición, escribir en una ruta sin tocar el resto y crear elementos con su id libre.
 */
import { expandirTabla, formatoDeCampo, type BandaInforme, type ElementoInforme, type Informe } from "@velneo-builder/modelo";
import type { CampoEsquema } from "@velneo-builder/conector";

export type Ruta = (string | number)[];

/** Una banda del lienzo: dónde vive en la definición y si es de la tabla rápida (solo se ve). */
export interface Ranura {
  clave: string;
  nombre: string;
  ruta: Ruta;
  banda: BandaInforme;
  deLaTabla: boolean;
  conFila: boolean;
}

export const vacia = (alto = 8): BandaInforme => ({ alto, elementos: [] });
export const caja = (e: ElementoInforme) => ({ x: e.x, y: e.y, ancho: e.ancho, alto: e.alto });
export type Caja = ReturnType<typeof caja>;

/** Las bandas en el orden en que se pintan. Si la tabla rápida crea una, se enseña la que creará (gris). */
export function ranurasDe(inf: Informe): Ranura[] {
  const ex = inf.tabla ? expandirTabla(inf) : inf;
  const out: Ranura[] = [];
  const una = (clave: string, nombre: string, ruta: Ruta, propia: BandaInforme | undefined, expandida: BandaInforme | undefined, conFila: boolean) => {
    if (propia) out.push({ clave, nombre, ruta, banda: propia, deLaTabla: false, conFila });
    else if (expandida) out.push({ clave, nombre, ruta, banda: expandida, deLaTabla: true, conFila });
  };
  const b = inf.bandas;
  una("titulo", "Título", ["bandas", "titulo"], b.titulo, undefined, false);
  una("cabeceraPagina", "Cabecera de página", ["bandas", "cabeceraPagina"], b.cabeceraPagina, undefined, false);
  una("cabeceraColumnas", "Cabecera de columnas", ["bandas", "cabeceraColumnas"], b.cabeceraColumnas, ex.bandas.cabeceraColumnas, false);
  inf.grupos.forEach((g, i) => una(`grupoCab:${i}`, `Cabecera de ${g.nombre ?? g.id}`, ["grupos", i, "cabecera"], g.cabecera, ex.grupos[i]?.cabecera, true));
  const detalles = b.detalle?.length ? b.detalle : (ex.bandas.detalle ?? []);
  detalles.forEach((d, i) => una(`detalle:${i}`, detalles.length > 1 ? `Detalle ${i + 1}` : "Detalle", ["bandas", "detalle", i], b.detalle?.length ? d : undefined, d, true));
  [...inf.grupos.keys()].reverse().forEach((i) => una(`grupoPie:${i}`, `Pie de ${inf.grupos[i]!.nombre ?? inf.grupos[i]!.id}`, ["grupos", i, "pie"], inf.grupos[i]!.pie, ex.grupos[i]?.pie, true));
  una("resumen", "Resumen", ["bandas", "resumen"], b.resumen, ex.bandas.resumen, false);
  una("piePagina", "Pie de página", ["bandas", "piePagina"], b.piePagina, undefined, false);
  una("sinDatos", "Sin datos", ["bandas", "sinDatos"], b.sinDatos, undefined, false);
  return out;
}

/** Pone `valor` en `ruta` de una copia de `base` y devuelve lo que cambia en su primer nivel. */
export function enRuta(base: Record<string, unknown>, ruta: Ruta, valor: unknown): Record<string, unknown> {
  const n = structuredClone(base) as Record<string, unknown>;
  let o: Record<string | number, unknown> = n;
  ruta.slice(0, -1).forEach((k, i) => {
    const sig = ruta[i + 1];
    if (o[k] === undefined || o[k] === null) o[k] = typeof sig === "number" ? [] : {};
    o = o[k] as Record<string | number, unknown>;
  });
  const ultimo = ruta.at(-1)!;
  if (valor === undefined) {
    if (Array.isArray(o) && typeof ultimo === "number") (o as unknown[]).splice(ultimo, 1);
    else delete o[ultimo];
  } else o[ultimo] = valor;
  return { [ruta[0]!]: n[ruta[0] as string] };
}


export function idNuevo(banda: BandaInforme, base: string): string {
  const usados = new Set(banda.elementos.map((e) => e.id));
  for (let i = 1; ; i++) if (!usados.has(`${base}${i}`)) return `${base}${i}`;
}

export function elementoNuevo(tipo: string, banda: BandaInforme, x: number, y: number, campo?: CampoEsquema): ElementoInforme {
  const pos = (ancho: number, alto: number) => ({ x: Math.max(0, Math.round(x)), y: Math.max(0, Math.min(Math.round(y), Math.max(0, banda.alto - alto))), ancho, alto });
  switch (tipo) {
    case "campo": {
      // Un campo objeto (imagen) se convierte en la imagen de ese campo.
      if (campo!.tipo === "objeto") return { tipo: "imagen", id: idNuevo(banda, campo!.id.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^[^a-z]+/, "") || "imagen"), ...pos(25, Math.min(20, Math.max(5, banda.alto))), origen: "campo", valor: `#${campo!.id}`, ajuste: "encajar" };
      const f = formatoDeCampo(campo);
      const numerico = f && ["numero", "moneda", "porcentaje"].includes(f.tipo);
      return { tipo: "texto", id: idNuevo(banda, campo!.id.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^[^a-z]+/, "") || "campo"), ...pos(numerico ? 25 : 45, 5), valor: `#${campo!.id}`, ...(f ? { formato: f } : {}), ...(numerico ? { estiloPropio: { alineacion: "derecha" as const } } : {}) };
    }
    case "linea":
      return { tipo: "linea", id: idNuevo(banda, "linea"), ...pos(60, 0), grosor: 0.5, trazo: "continuo" };
    case "rectangulo":
      return { tipo: "rectangulo", id: idNuevo(banda, "rect"), ...pos(40, Math.min(10, banda.alto)), grosor: 0.5, radio: 0 };
    case "logo":
      return { tipo: "imagen", id: idNuevo(banda, "logo"), ...pos(30, Math.min(12, banda.alto)), origen: "logo", ajuste: "encajar" };
    case "codigo": {
      const lado = Math.max(5, Math.min(20, banda.alto));
      return { tipo: "codigo", id: idNuevo(banda, "codigo"), ...pos(lado, lado), formato: "qr", valor: campo ? `#${campo.id}` : "#ID", textoLegible: false };
    }
    case "grafico":
      return { tipo: "grafico", id: idNuevo(banda, "grafico"), ...pos(90, Math.max(20, Math.min(60, banda.alto))), grafico: "barras", categoria: campo ? `#${campo.id}` : "#ID", series: [{ nombre: "Cuántos", calculo: "cuenta" }], orden: "categoria", leyenda: true, etiquetas: false };
    case "imagenCampo":
      return { tipo: "imagen", id: idNuevo(banda, "imagen"), ...pos(25, Math.min(20, Math.max(5, banda.alto))), origen: "campo", valor: campo ? `#${campo.id}` : "#IMG", ajuste: "encajar" };
    case "numeroPagina":
      return { tipo: "numeroPagina", id: idNuevo(banda, "paginas"), ...pos(50, 5), plantilla: "Página {pagina} de {paginas}", estiloPropio: { alineacion: "derecha" } };
    default:
      return { tipo: "texto", id: idNuevo(banda, "texto"), ...pos(40, 5), texto: "Texto" };
  }
}


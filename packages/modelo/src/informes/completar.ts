/**
 * Lo que el motor (puro y síncrono) deja pendiente y se dibuja fuera (INFORMES-DISENO.md §16): los códigos de barras
 * y QR como SVG, y las imágenes de campos objeto como data:. Cada sitio pone su «pintor»: el runtime en el servidor
 * (ZXing en Node y la descarga con la clave del rol) y el editor en el navegador (vista previa). El documento sale
 * autocontenido: el impresor no necesita cookie ni red.
 */
import type { FormatoGenerar } from "../codigos/formatos.js";
import type { DocumentoLogico, ElementoResuelto, EspecGrafico } from "./motor.js";

export interface PintoresInforme {
  /** SVG del código. Lanza si el valor no vale para el formato (un EAN con letras, un dígito de control mal). */
  codigo?: (texto: string, formato: FormatoGenerar, textoLegible: boolean) => Promise<string>;
  /** La imagen de un campo objeto como data:image/…;base64, o null si está vacío o no es una imagen. */
  objeto?: (url: string) => Promise<string | null>;
  /** SVG de un gráfico (ECharts: `svgDeGrafico` con el módulo de cada sitio). */
  grafico?: (espec: EspecGrafico) => Promise<string>;
}

/** Tope de lo que se incrusta entre todas las imágenes de campo (caracteres del data:, ≈ bytes × 1,37). */
export const LIMITE_IMAGENES_INFORME = 60 * 1024 * 1024;
/** Imágenes distintas que se descargan como mucho. */
export const MAXIMO_IMAGENES_INFORME = 2000;

type Codigo = Extract<ElementoResuelto, { tipo: "codigo" }>;
type Imagen = Extract<ElementoResuelto, { tipo: "imagen" }>;
type Grafico = Extract<ElementoResuelto, { tipo: "grafico" }>;

/** Base64 de un texto UTF-8, igual en Node y en el navegador. */
export function base64Utf8(texto: string): string {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function elementos(doc: DocumentoLogico): ElementoResuelto[] {
  const bandas = [doc.cabeceraPagina, doc.piePagina, doc.cabeceraColumnas, ...new Set(doc.instancias)];
  return bandas.flatMap((b) => b?.elementos ?? []);
}

/** Dibuja los códigos e incrusta las imágenes de campo de uno o varios documentos (los cambia en su sitio). */
export async function completarDocumentos(docs: readonly DocumentoLogico[], p: PintoresInforme, concurrencia = 4): Promise<void> {
  const codigos = new Map<string, { docs: Set<DocumentoLogico>; els: Codigo[] }>();
  const imagenes = new Map<string, { docs: Set<DocumentoLogico>; els: Imagen[] }>();
  const graficos = new Map<string, { docs: Set<DocumentoLogico>; els: Grafico[] }>();
  for (const doc of docs)
    for (const e of elementos(doc)) {
      if (e.tipo === "codigo" && !e.src && p.codigo) {
        const k = `${e.formato}|${e.textoLegible ? 1 : 0}|${e.texto}`;
        const x = codigos.get(k) ?? { docs: new Set(), els: [] };
        x.docs.add(doc);
        x.els.push(e);
        codigos.set(k, x);
      } else if (e.tipo === "grafico" && !e.src && p.grafico) {
        const k = JSON.stringify(e.espec);
        const x = graficos.get(k) ?? { docs: new Set(), els: [] };
        x.docs.add(doc);
        x.els.push(e);
        graficos.set(k, x);
      } else if (e.tipo === "imagen" && e.objeto && !e.src) {
        const x = imagenes.get(e.objeto) ?? { docs: new Set(), els: [] };
        x.docs.add(doc);
        x.els.push(e);
        imagenes.set(e.objeto, x);
      }
    }
  const avisar = (ds: Iterable<DocumentoLogico>, texto: string) => {
    for (const d of ds) if (!d.avisos.includes(texto)) d.avisos.push(texto);
  };

  for (const { docs: ds, els } of codigos.values()) {
    const e = els[0]!;
    try {
      const svg = await p.codigo!(e.texto, e.formato, e.textoLegible);
      const src = `data:image/svg+xml;base64,${base64Utf8(svg)}`;
      for (const x of els) x.src = src;
    } catch (err) {
      avisar(ds, `No se pudo generar el código ${e.formato} de «${e.texto.slice(0, 40)}»: ${(err as Error).message}`);
    }
  }

  for (const { docs: ds, els } of graficos.values()) {
    try {
      const src = `data:image/svg+xml;base64,${base64Utf8(await p.grafico!(els[0]!.espec))}`;
      for (const x of els) x.src = src;
    } catch (err) {
      avisar(ds, `No se pudo dibujar el gráfico «${els[0]!.espec.titulo ?? ""}»: ${(err as Error).message}`);
    }
  }

  const pendientes = [...imagenes.entries()];
  if (!p.objeto) {
    // Sin quien descargue (vista previa): se quedan como recuadro.
    return;
  }
  if (pendientes.length > MAXIMO_IMAGENES_INFORME) avisar(docs, `El informe tiene ${pendientes.length} imágenes distintas: se ponen las ${MAXIMO_IMAGENES_INFORME} primeras`);
  let total = 0;
  let lleno = false;
  const quitar = (els: Imagen[]) => els.forEach((x) => delete x.objeto);
  for (let i = 0; i < pendientes.length; i += concurrencia) {
    const trozo = pendientes.slice(i, i + concurrencia);
    const res = await Promise.all(
      trozo.map(async ([url, x]) => {
        if (lleno || i >= MAXIMO_IMAGENES_INFORME) return null;
        try {
          return await p.objeto!(url);
        } catch (err) {
          avisar(x.docs, `No se pudo leer una imagen: ${(err as Error).message}`);
          return null;
        }
      }),
    );
    trozo.forEach(([, x], j) => {
      const src = res[j];
      if (src && !lleno && total + src.length <= LIMITE_IMAGENES_INFORME) {
        total += src.length;
        for (const e of x.els) e.src = src;
      } else if (src) {
        lleno = true;
        avisar(docs, `Las imágenes pasan de ${Math.round(LIMITE_IMAGENES_INFORME / 1024 / 1024)} MB: las que faltan no se ponen`);
      }
      if (!src || lleno) quitar(x.els);
    });
  }
}

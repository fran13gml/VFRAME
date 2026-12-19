/** Lee un logo en un canvas (desde un data: URL, para que no quede «manchado») y saca la paleta (ESTILOS.md §5). */
import { paletaDePixeles } from "@velneo-builder/modelo";

export async function paletaDeImagen(url: string): Promise<{ principal: string; acento?: string }> {
  const img = new Image();
  img.decoding = "async";
  await new Promise<void>((ok, mal) => {
    img.onload = () => ok();
    img.onerror = () => mal(new Error("la imagen no se pudo abrir"));
    img.src = url;
  });
  const lado = 96;
  const esc = Math.min(1, lado / Math.max(img.naturalWidth || lado, img.naturalHeight || lado));
  const w = Math.max(1, Math.round((img.naturalWidth || lado) * esc)), h = Math.max(1, Math.round((img.naturalHeight || lado) * esc));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("el navegador no deja leer la imagen");
  g.drawImage(img, 0, 0, w, h);
  const p = paletaDePixeles(g.getImageData(0, 0, w, h).data);
  if (!p) throw new Error("el logo no tiene colores que usar");
  return p;
}

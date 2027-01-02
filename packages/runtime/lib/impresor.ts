/**
 * El impresor: Gotenberg (Chromium) en un contenedor al lado del runtime o del agente (INFORMES-DISENO.md §2.4).
 *   VFRAME_IMPRESOR        dirección del impresor (http://impresor:3000). Sin ella no hay PDF en el servidor: el
 *                          informe se sigue viendo e imprimiendo desde el navegador.
 *   VFRAME_URL_IMPRESION   cómo llega el impresor a este runtime (http://runtime:3000 en Docker). Por defecto,
 *                          http://127.0.0.1:<PORT>.
 * El impresor abre la página del informe con un pase de un solo uso, espera a que el paginador termine
 * (window.vfInformeListo) y la imprime con el tamaño de página del propio informe (@page).
 */
import "server-only";

export const impresorConfigurado = () => !!process.env.VFRAME_IMPRESOR?.trim();

export function urlImpresion(): string {
  const propia = process.env.VFRAME_URL_IMPRESION?.trim();
  return (propia || `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/+$/, "");
}

export class ErrorImpresor extends Error {}

/** PDF de una página del runtime. `cabeceras`: las que Chromium manda al cargarla (X-Forwarded-Host en el agente). */
export async function pdfDeUrl(url: string, cabeceras: Record<string, string>, plazoMs: number): Promise<Uint8Array> {
  const base = process.env.VFRAME_IMPRESOR?.trim().replace(/\/+$/, "");
  if (!base) throw new ErrorImpresor("No hay impresor configurado (VFRAME_IMPRESOR)");
  const f = new FormData();
  f.set("url", url);
  f.set("waitForExpression", "window.vfInformeListo === true");
  f.set("preferCssPageSize", "true");
  f.set("printBackground", "true");
  f.set("emulatedMediaType", "print");
  for (const m of ["marginTop", "marginBottom", "marginLeft", "marginRight"]) f.set(m, "0");
  if (Object.keys(cabeceras).length) f.set("extraHttpHeaders", JSON.stringify(cabeceras));
  let r: Response;
  try {
    r = await fetch(`${base}/forms/chromium/convert/url`, { method: "POST", body: f, signal: AbortSignal.timeout(plazoMs) });
  } catch (e) {
    throw new ErrorImpresor(`El impresor no responde (${(e as Error).name === "TimeoutError" ? "tiempo agotado" : "sin conexión"})`);
  }
  if (!r.ok) {
    const texto = (await r.text().catch(() => "")).slice(0, 300);
    throw new ErrorImpresor(`El impresor respondió ${r.status}${texto ? `: ${texto}` : ""}`);
  }
  return new Uint8Array(await r.arrayBuffer());
}

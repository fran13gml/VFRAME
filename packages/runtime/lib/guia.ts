/**
 * La guía completa del usuario (DOCUMENTACION-DISENO.md §4): la ayuda de las páginas y las guías de SU rol, solo lo
 * revisado, con las capturas de la app (recursos/capturas/, datos de muestra). La misma para verla en el navegador
 * (/vf-guia) y para el PDF del impresor, que la abre con un pase de un solo uso.
 */
import { documentacionUsuario, documentoHtmlApp } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";

/** «Informe» al que se atan los pases de la guía: empieza por «_», así que no puede chocar con un informe de la app. */
export const PASE_GUIA = "_guia";

export function htmlGuia(app: AppEnEjecucion, rol: string, nonce: string | null): string {
  const html = documentoHtmlApp(documentacionUsuario(app, rol, { soloRevisado: true }));
  // El impresor espera a window.vfInformeListo: cuando han cargado (o fallado) todas las capturas.
  const guion = `<script${nonce ? ` nonce="${nonce.replace(/[^A-Za-z0-9+/=]/g, "")}"` : ""}>Promise.all([...document.images].map(function(i){return i.complete?0:new Promise(function(r){i.onload=i.onerror=r})})).then(function(){window.vfInformeListo=true})</script>`;
  return html.replace("</body>", `${guion}</body>`);
}

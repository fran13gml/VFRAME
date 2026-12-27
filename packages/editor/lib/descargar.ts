/** Descarga un texto como fichero (scripts de Velneo para pegar). */
export function descargarTexto(nombre: string, contenido: string, tipo = "text/javascript;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

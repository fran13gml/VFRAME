/** El formato .env (KEY=valor por línea; # comentarios; comillas opcionales). Puro. */
export function leerEnv(texto: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const linea of texto.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(linea);
    if (!m) continue;
    let v = m[2]!.trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]!] = v;
  }
  return out;
}

/** Texto de un .env nuevo con la conexión de desarrollo (los comentarios explican qué es cada cosa). */
export function formatoEnv(vars: Record<string, string>): string {
  const lineas = ["# Conexión de DESARROLLO de esta app (la usa la vista previa del editor). No se sube a git."];
  for (const [k, v] of Object.entries(vars)) {
    if (k === "VELNEO_CERTIFICADO" || k === "NODE_TLS_REJECT_UNAUTHORIZED") lineas.push("# Certificado del vServer sin comprobar (solo esta conexión): solo para pruebas, NUNCA en producción. Mejor: VELNEO_CA.");
    lineas.push(`${k}=${v}`);
  }
  return [...lineas, ""].join("\n");
}

/** Cambia (o quita) una variable en el texto de un .env sin tocar el resto. */
export function ponerEnTextoEnv(texto: string, nombre: string, valor: string | null): string {
  const resto = texto.split(/\r?\n/).filter((l) => !new RegExp(`^\\s*(export\\s+)?${nombre}\\s*=`).test(l));
  while (resto.length && resto.at(-1) === "") resto.pop();
  if (valor !== null) resto.push(`${nombre}=${valor}`);
  return `${resto.join("\n")}\n`;
}

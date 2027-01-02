/** Comprobaciones de los textos de la documentación: páginas, componentes y roles que existen. */
import type { AppCargada } from "../validar.js";
import { ficheroDe } from "../formularios.js";
import { nodosDePagina } from "./usuario.js";

export function validarTextosDocumentacion(c: AppCargada): { nivel: "error" | "aviso"; donde: string; mensaje: string }[] {
  const out: { nivel: "error" | "aviso"; donde: string; mensaje: string }[] = [];
  const paginas = new Map(c.paginas.map((p) => [p.id, p]));
  const roles = new Set(c.app.roles.map((r) => r.id));
  for (const p of c.paginas) {
    const a = p.ayuda;
    if (!a) continue;
    const nodos = nodosDePagina(p);
    for (const id of Object.keys(a.componentes ?? {})) if (!nodos.has(id)) out.push({ nivel: "aviso", donde: `${ficheroDe(p)} › ayuda › componentes`, mensaje: `No hay un componente «${id}» en la página: la nota no se enseña` });
  }
  for (const [id, g] of Object.entries(c.app.guias ?? {})) {
    const donde = `app.json › guias › ${id}`;
    for (const r of g.roles) if (!roles.has(r)) out.push({ nivel: "error", donde, mensaje: `El rol "${r}" no existe en app.json` });
    g.pasos.forEach((x, i) => {
      const p = x.pagina ? paginas.get(x.pagina) : undefined;
      if (x.pagina && !p) out.push({ nivel: "error", donde: `${donde} › paso ${i + 1}`, mensaje: `La página "${x.pagina}" no existe` });
      if (x.componente && !x.pagina) out.push({ nivel: "error", donde: `${donde} › paso ${i + 1}`, mensaje: "Un paso con componente necesita su página" });
      if (p && x.componente && !nodosDePagina(p).has(x.componente)) out.push({ nivel: "error", donde: `${donde} › paso ${i + 1}`, mensaje: `No hay un componente «${x.componente}» en ${x.pagina}` });
      if (p && g.roles.length && p.roles?.length && !g.roles.some((r) => p.roles!.includes(r))) out.push({ nivel: "aviso", donde: `${donde} › paso ${i + 1}`, mensaje: `Los roles de la guía no ven la página ${x.pagina}` });
    });
  }
  return out;
}

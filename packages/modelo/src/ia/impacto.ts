/**
 * La app como un todo (GENERADOR-IA.md §9): qué OTRAS partes de la app se ven afectadas por un cambio y conviene
 * (o hay que) tocar para que todo siga conectado. Determinista: sale del mapa de la app (quién abre a quién), de
 * las tablas que usa cada página y de lo que se va a crear en Velneo. La IA lo recibe para completar su propuesta,
 * y el desarrollador ve lo que quede con un botón para pedirlo.
 */
import { esFormulario, usosDeFormularios } from "../formularios.js";
import type { Fuente, Nodo, Pagina } from "../esquemas.js";
import { calcularMapa } from "../mapa.js";
import { parametrosRuta } from "../rutas.js";
import type { AppCargada } from "../validar.js";
import type { DeclaradoVelneo } from "./tareas-velneo.js";

export interface Impacto {
  clave: string;
  /** «rompe»: sin tocarlo algo deja de funcionar. «conviene»: funciona, pero queda desconectado o incompleto. */
  gravedad: "rompe" | "conviene";
  mensaje: string;
  /** Páginas afectadas (las que habría que tocar). */
  paginas: string[];
  /** Lo que habría que hacer, escrito como petición (para la IA o para el desarrollador). */
  sugerencia: string;
}

const fuentesDe = (p: Pagina) => Object.entries(p.fuentes) as [string, Fuente][];
/** Tabla de la ficha de una página: fuente de un registro cuya clave sale de un parámetro de la ruta. */
function tablaFicha(p: Pagina): string | null {
  if (esFormulario(p) || !parametrosRuta(p.ruta).length) return null;
  const f = fuentesDe(p).find(([, x]) => x.tipo === "registro");
  return f ? (f[1] as { tabla: string }).tabla : null;
}
/** Rejillas de la página sobre una tabla (lista o búsqueda de esa tabla). */
function rejillasSobre(p: Pagina, tabla: string): Nodo[] {
  const ids = new Set(fuentesDe(p).filter(([, f]) => (f.tipo === "lista" && f.tabla === tabla) || (f.tipo === "busqueda" && f.tabla === tabla)).map(([k]) => k));
  const out: Nodo[] = [];
  const ver = (n: Nodo) => {
    if (n.tipo === "rejilla" && ids.has(String(n.props?.fuente ?? ""))) out.push(n);
    for (const h of n.hijos ?? []) ver(h);
  };
  ver(p.raiz);
  return out;
}
const titulo = (p: Pagina) => `«${p.titulo ?? p.id}»`;

export function impactoDeCambios(antes: AppCargada, despues: AppCargada, o: { creadas: readonly string[]; tocadas: readonly string[]; declarado?: DeclaradoVelneo }): Impacto[] {
  const out = new Map<string, Impacto>();
  const poner = (i: Impacto) => out.set(i.clave, i);
  const mapa = calcularMapa(despues);
  const mapaAntes = calcularMapa(antes);
  const pag = (id: string) => despues.paginas.find((p) => p.id === id);
  const nuevas = new Set(o.creadas);
  const cambiadas = new Set([...o.creadas, ...o.tocadas]);
  const llegaPorAccion = new Set((despues.app.navegacion?.acciones ?? []).map((a) => a.pagina));
  const fichaDe = (id: string) => {
    const x = pag(id);
    return x ? tablaFicha(x) : null;
  };

  // 1. Páginas nuevas a las que no se llega.
  for (const t of mapa.tarjetas)
    if (nuevas.has(t.pagina.id) && t.huerfana && !llegaPorAccion.has(t.pagina.id) && !esFormulario(t.pagina))
      poner({
        clave: `huerfana:${t.pagina.id}`,
        gravedad: "conviene",
        mensaje: `Nadie llega a ${titulo(t.pagina)}: no está en el menú, ni en las acciones rápidas, ni la abre ninguna página`,
        paginas: [t.pagina.id],
        sugerencia: `Pon la página ${t.pagina.id} en el menú${t.pagina.carpeta ? ` (grupo ${t.pagina.carpeta})` : ""} o ábrela desde la página que le corresponda`,
      });

  // 2. Fichas y listas de la misma tabla que no están enlazadas.
  for (const id of nuevas) {
    const p = pag(id);
    if (!p) continue;
    const tf = tablaFicha(p);
    if (tf) {
      // Una ficha nueva: las listas que ya existen de esa tabla deberían abrirla.
      for (const q of despues.paginas) {
        if (q.id === p.id || esFormulario(q)) continue;
        const rej = rejillasSobre(q, tf);
        if (!rej.length) continue;
        const yaAbreFicha = mapa.flechas.some((f) => f.desde === q.id && fichaDe(f.hasta) === tf);
        if (!yaAbreFicha)
          poner({
            clave: `enlazar:${q.id}->${p.id}`,
            gravedad: "conviene",
            mensaje: `${titulo(q)} lista ${tf} pero no abre ninguna ficha; ${titulo(p)} es la ficha nueva de esa tabla`,
            paginas: [q.id],
            sugerencia: `En la página ${q.id}, añade a la rejilla ${rej[0]!.id} una acción de fila «Abrir» (y doble clic) que abra la página ${p.id} con ${parametrosRuta(p.ruta)[0]} = #ID`,
          });
      }
    }
    for (const n of fuentesDe(p).filter(([, f]) => f.tipo === "lista" || f.tipo === "busqueda")) {
      const tabla = (n[1] as { tabla?: string }).tabla;
      if (!tabla || !rejillasSobre(p, tabla).length) continue;
      // Una lista nueva: si ya hay una ficha de esa tabla, que la abra.
      const ficha = despues.paginas.find((q) => q.id !== p.id && tablaFicha(q) === tabla);
      if (ficha && !mapa.flechas.some((f) => f.desde === p.id && fichaDe(f.hasta) === tabla))
        poner({
          clave: `enlazar:${p.id}->${ficha.id}`,
          gravedad: "conviene",
          mensaje: `La lista nueva ${titulo(p)} no abre la ficha que ya existe de ${tabla} (${titulo(ficha)})`,
          paginas: [p.id],
          sugerencia: `En la página ${p.id}, que la fila de la rejilla abra la página ${ficha.id} con ${parametrosRuta(ficha.ruta)[0]} = #ID`,
        });
    }
  }

  // 3. Campos nuevos en Velneo: las fichas de esa tabla que dan altas deberían tenerlo (obligatorio: si no, no guardan).
  for (const c of o.declarado?.cambios ?? []) {
    if (c.tipo !== "campo" || !c.tabla) continue;
    const obligatorio = /obligatori|requerid|no (puede|debe) (ir|quedar) vac/i.test(c.descripcion);
    for (const q of despues.paginas) {
      if (cambiadas.has(q.id) || tablaFicha(q) !== c.tabla) continue;
      if (JSON.stringify(q.raiz).includes(`"${c.id}"`)) continue;
      poner({
        clave: `campo:${c.tabla}.${c.id}:${q.id}`,
        gravedad: obligatorio ? "rompe" : "conviene",
        mensaje: obligatorio ? `${c.tabla}.${c.id} será obligatorio: la ficha ${titulo(q)} no lo tiene y sus altas fallarán` : `La ficha ${titulo(q)} de ${c.tabla} no enseña el campo nuevo ${c.id}`,
        paginas: [q.id],
        sugerencia: `Añade el campo ${c.id} a la ficha de la página ${q.id}`,
      });
    }
  }

  // 4. Lo que el mapa ve roto o sin acceso por culpa del cambio (y antes no lo estaba).
  const previos = new Set(mapaAntes.avisos.map((a) => a.texto));
  for (const a of mapa.avisos) {
    if (previos.has(a.texto) || a.tipo === "huerfana") continue;
    const f = mapa.flechas.find((x) => x.id === a.flecha);
    poner({
      clave: `mapa:${a.texto}`,
      gravedad: a.tipo === "roles" ? "conviene" : "rompe",
      mensaje: a.texto,
      paginas: f && f.desde !== "menu" ? [f.desde] : [],
      sugerencia: a.tipo === "rota" ? `Arregla «${a.texto}»: que lleve a una página que exista` : a.tipo === "parametros" ? `Arregla «${a.texto}»: pasa los parámetros que pide` : `Revisa los roles: ${a.texto}`,
    });
  }

  // 5. Formularios reutilizables cambiados: se ven en otras páginas.
  const usos = usosDeFormularios(despues.paginas);
  for (const id of o.tocadas) {
    const p = pag(id);
    if (!p || !esFormulario(p)) continue;
    const donde = [...new Set((usos.get(p.id) ?? []).map((u) => u.pagina))].filter((x) => !cambiadas.has(x));
    if (donde.length)
      poner({
        clave: `formulario:${p.id}`,
        gravedad: "conviene",
        mensaje: `El formulario ${titulo(p)} se usa también en ${donde.join(", ")}: el cambio se verá allí`,
        paginas: donde,
        sugerencia: `Comprueba que el cambio en el formulario ${p.id} encaja en ${donde.join(", ")}`,
      });
  }

  return [...out.values()];
}

/** Texto para la IA: qué más se ve afectado. */
export function impactoComoTexto(l: readonly Impacto[]): string {
  return l.map((i) => `- [${i.gravedad === "rompe" ? "ROMPE" : "conviene"}] ${i.mensaje}. Propuesta: ${i.sugerencia}`).join("\n");
}

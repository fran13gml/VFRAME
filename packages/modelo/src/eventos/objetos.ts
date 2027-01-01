/**
 * Comandos de objetos y ventanas (OBJETOS-Y-VENTANAS.md). Dos niveles sobre el mismo motor:
 *   · Velneo, idéntico: Crear manejador de objeto, Set / Get variable local de objeto, Añadir ficha o lista al
 *     objeto, Disparar objeto.
 *   · Velella: «Abrir objeto» en un paso, con entradas, salidas y ramas (si acepta, si cancela, al recibir).
 * Dentro de la página abierta: Aceptar, Cancelar la ventana y Emitir (avisar sin cerrar).
 * Un objeto es una página (en ventana, panel o vista), un proceso o una búsqueda de Velneo.
 */
import { z } from "zod";
import { prop } from "../props.js";
import { definirComando } from "./catalogo.js";
import type { EsquemaLock } from "@velneo-builder/conector";
import { segmentosRuta } from "../rutas.js";
import type { Instruccion } from "./tipos.js";

const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
const OBJETO = ["Interfaz", "Objeto"] as const;
const VENTANA = ["Interfaz", "Ventana"] as const;

export const TIPOS_OBJETO = ["pagina", "proceso", "busqueda"] as const;
export type TipoObjeto = (typeof TIPOS_OBJETO)[number];
export const MODOS_OBJETO = ["ventana", "panel", "vista"] as const;
/** Salidas especiales de procesos y búsquedas (además de las variables del proceso). */
export const SALIDAS_ESPECIALES = { proceso: ["RETORNO"], busqueda: ["REGISTROS", "TOTAL"] } as const;

/** Qué objeto nombra una instrucción (abrirObjeto o crearManejadorObjeto). */
export function objetoDe(i: Instruccion): { tipo: TipoObjeto; id: string } {
  const tipo = (TIPOS_OBJETO as readonly string[]).includes(s(i, "tipoObjeto")) ? (s(i, "tipoObjeto") as TipoObjeto) : "pagina";
  return { tipo, id: s(i, tipo === "pagina" ? "pagina" : tipo) };
}

/**
 * ¿Pinta y valida esta propiedad para esta instrucción? En «Abrir objeto» y «Crear manejador de objeto» solo cuenta la
 * propiedad del tipo elegido (página, proceso o búsqueda), y el modo, título y tamaño solo con una página.
 */
export function propAplica(i: Instruccion, k: string): boolean {
  if (i.cmd !== "abrirObjeto" && i.cmd !== "crearManejadorObjeto") return true;
  const tipo = objetoDe(i).tipo;
  if (k === "pagina" || k === "proceso" || k === "busqueda") return k === tipo;
  if (k === "modo" || k === "titulo" || k === "tamano") return tipo === "pagina";
  return true;
}

const elObjeto = {
  tipoObjeto: prop.opciones({ etiqueta: "Objeto", opciones: TIPOS_OBJETO, etiquetas: { pagina: "Página", proceso: "Proceso de Velneo", busqueda: "Búsqueda de Velneo" }, defecto: "pagina" }),
  pagina: prop.pagina({ etiqueta: "Página" }),
  proceso: prop.proceso({ etiqueta: "Proceso" }),
  busqueda: prop.busqueda({ etiqueta: "Búsqueda" }),
  modo: prop.opciones({
    etiqueta: "Cómo se abre",
    ayuda: "Ventana: encima, espera a que se cierre. Panel: al lado sin tapar, espera. Vista: al lado y el manejador sigue sin esperar.",
    opciones: MODOS_OBJETO,
    etiquetas: { ventana: "Ventana (modal)", panel: "Panel lateral", vista: "Vista (no espera)" },
    defecto: "ventana",
  }),
  titulo: prop.formula({ etiqueta: "Título", contexto: "evento", ayuda: "Fórmula. Por defecto, el título de la página." }),
  tamano: prop.opciones({ etiqueta: "Tamaño", opciones: ["pequena", "mediana", "grande", "completa"], etiquetas: { pequena: "Pequeña", mediana: "Mediana", grande: "Grande", completa: "Pantalla completa" }, defecto: "mediana" }),
};
const nombreObjeto = (i: Instruccion) => {
  const o = objetoDe(i);
  return `${o.tipo === "pagina" ? "Página" : o.tipo === "proceso" ? "Proceso" : "Búsqueda"} ${o.id || "…"}`;
};
const mapa = (v: unknown) => Object.entries((v as Record<string, unknown>) ?? {});

definirComando({
  id: "abrirObjeto",
  nombre: "Abrir objeto",
  velneo: "Crear manejador de objeto + Set + Disparar + Get",
  carpeta: OBJETO,
  descripcion:
    "Abre una página en una ventana, un panel o una vista, o ejecuta un proceso o una búsqueda de Velneo, dándole sus entradas y recogiendo sus salidas. Con una página: «Si acepta» / «Si cancela» al cerrarse y «Al recibir» cada vez que la página emite. Con un proceso o búsqueda: «Si acepta» si va bien y «Si cancela» si falla.",
  parametros: z.object({
    ...elObjeto,
    entradas: prop.entradasObjeto({ etiqueta: "Entradas" }),
    salidas: prop.salidasObjeto({ etiqueta: "Salidas", ayuda: "Variable del objeto → variable local donde se guarda." }),
    manejador: prop.texto({ etiqueta: "Manejador de objeto", ayuda: "Nombre (MAYÚSCULAS) para seguir hablando con una vista abierta: Set variable de objeto, Get, Cerrar.", avanzada: true }),
  }),
  subramas: [
    { clave: "siAcepta", etiqueta: "Si acepta (o va bien)" },
    { clave: "siCancela", etiqueta: "Si cancela (o falla)" },
    { clave: "alRecibir", etiqueta: "Al recibir (la página emite)" },
  ],
  corre: "navegador",
  espera: true,
  implementacion: "vf.objetos.abrir",
  texto: (i, e) => {
    const ent = mapa(i.entradas).map(([k, v]) => `${k} = ${e.f(v)}`);
    const sal = mapa(i.salidas).map(([k, v]) => `${k} → ${String(v)}`);
    return `Abrir objeto ( ${nombreObjeto(i)}${s(i, "modo") && objetoDe(i).tipo === "pagina" ? `, ${s(i, "modo")}` : ""}${ent.length ? `, ${ent.join(", ")}` : ""} )${sal.length ? ` → ${sal.join(", ")}` : ""}`;
  },
  ts: (i, e) => {
    const o = objetoDe(i);
    const ent = mapa(i.entradas).map(([k, v]) => `${k}: ${e.f(v)}`);
    return `const r = await vf.objetos.abrir({ ${o.tipo}: ${e.cadena(o.id)}${o.tipo === "pagina" ? `, modo: ${e.cadena(s(i, "modo") || "ventana")}` : ""} }, { ${ent.join(", ")} });${mapa(i.salidas)
      .map(([k, v]) => ` ${e.v(String(v))} = r.salidas.${k};`)
      .join("")}`;
  },
});

// ---------------------------------------------------------------- nivel Velneo

const manejadorObjeto = prop.texto({ etiqueta: "Manejador de objeto", requerida: true, min: 1, ayuda: "Nombre en MAYÚSCULAS con el que hablarás con el objeto (Set, Get, Disparar…)." });
/** En los comandos que usan un manejador ya creado: se elige de los creados en este manejador de evento. */
const usarManejador = prop.manejadorObjeto({ etiqueta: "Manejador de objeto", requerida: true, ayuda: "Uno creado antes con «Crear manejador de objeto»." });

definirComando({
  id: "crearManejadorObjeto",
  nombre: "Crear manejador de objeto",
  velneo: "Crear manejador de objeto",
  carpeta: OBJETO,
  descripcion: "Prepara un objeto (página, proceso o búsqueda) con un nombre. Después: Set variable de objeto, Añadir ficha o lista, Disparar objeto y Get variable de objeto.",
  parametros: z.object({ manejador: manejadorObjeto, ...elObjeto }),
  corre: "navegador",
  implementacion: "vf.objetos.crear",
  texto: (i) => `Crear manejador de objeto ( ${s(i, "manejador") || "…"}, ${nombreObjeto(i)}${objetoDe(i).tipo === "pagina" ? `, ${s(i, "modo") || "ventana"}` : ""} )`,
  ts: (i, e) => `const ${s(i, "manejador") || "OBJ"} = vf.objetos.crear({ ${objetoDe(i).tipo}: ${e.cadena(objetoDe(i).id)} });`,
});

definirComando({
  id: "setVariableObjeto",
  nombre: "Set variable local de objeto",
  velneo: "Set variable local de objeto",
  carpeta: OBJETO,
  descripcion: "Da valor a una entrada del objeto antes de dispararlo. Con una vista abierta, se la cambia en el momento.",
  parametros: z.object({
    manejador: usarManejador,
    variable: prop.variableObjeto({ etiqueta: "Variable del objeto", requerida: true, sentido: "entrada" }),
    valor: prop.formula({ etiqueta: "Valor", contexto: "evento", requerida: true }),
  }),
  corre: "navegador",
  implementacion: "vf.objetos.set",
  texto: (i, e) => `Set variable local de objeto ( ${s(i, "manejador")}, ${s(i, "variable")}, ${e.f(i.valor)} )`,
  ts: (i, e) => `${s(i, "manejador")}.set(${e.cadena(s(i, "variable"))}, ${e.f(i.valor)});`,
});

const anadir = (id: string, nombre: string, que: string) =>
  definirComando({
    id,
    nombre,
    velneo: nombre,
    carpeta: OBJETO,
    descripcion: `Pasa ${que} a la página del objeto: va a su variable de entrada de tipo ${que === "una ficha" ? "registro" : "lista de registros"}.`,
    parametros: z.object({ manejador: usarManejador, valor: prop.formula({ etiqueta: que === "una ficha" ? "Ficha" : "Lista", contexto: "evento", requerida: true }) }),
    corre: "navegador",
    implementacion: `vf.objetos.${id}`,
    texto: (i, e) => `${nombre} ( ${s(i, "manejador")}, ${e.f(i.valor)} )`,
    ts: (i, e) => `${s(i, "manejador")}.${id === "anadirFichaObjeto" ? "anadirFicha" : "anadirLista"}(${e.f(i.valor)});`,
  });
anadir("anadirFichaObjeto", "Añadir ficha al objeto", "una ficha");
anadir("anadirListaObjeto", "Añadir lista al objeto", "una lista");

definirComando({
  id: "dispararObjeto",
  nombre: "Disparar objeto",
  velneo: "Disparar objeto",
  carpeta: OBJETO,
  descripcion: "Abre o ejecuta el objeto. Una ventana o un panel esperan a que se cierren; una vista no espera. «Variable de OK» = 1 si se aceptó o fue bien, 0 si no.",
  parametros: z.object({
    manejador: usarManejador,
    ok: prop.variable({ etiqueta: "Variable de OK", ayuda: "Opcional: 1 si se aceptó o fue bien, 0 si se canceló o falló.", ambito: "local" }),
  }),
  creaVariables: ["ok"],
  subramas: [{ clave: "siOk", etiqueta: "Si va bien" }, { clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  espera: true,
  implementacion: "vf.objetos.disparar",
  texto: (i) => `Disparar objeto ( ${s(i, "manejador")}${i.ok ? `, ${s(i, "ok")}` : ""} )`,
  ts: (i, e) => `${i.ok ? `${e.v(s(i, "ok"))} = ` : ""}await ${s(i, "manejador")}.disparar();`,
});

definirComando({
  id: "getVariableObjeto",
  nombre: "Get variable local de objeto",
  velneo: "Get variable local de objeto",
  carpeta: OBJETO,
  descripcion: "Lee una salida del objeto (al cerrarse, o lo último que emitió una vista) y la guarda en una variable.",
  parametros: z.object({
    manejador: usarManejador,
    variable: prop.variableObjeto({ etiqueta: "Variable del objeto", requerida: true, sentido: "salida" }),
    destino: prop.variable({ etiqueta: "Guardar en", requerida: true, ambito: "local" }),
  }),
  creaVariables: ["destino"],
  corre: "navegador",
  implementacion: "vf.objetos.get",
  texto: (i) => `Get variable local de objeto ( ${s(i, "manejador")}, ${s(i, "variable")}, ${s(i, "destino")} )`,
  ts: (i, e) => `${e.v(s(i, "destino"))} = ${s(i, "manejador")}.get(${e.cadena(s(i, "variable"))});`,
});

definirComando({
  id: "cerrarObjeto",
  nombre: "Cerrar objeto",
  velneo: null,
  carpeta: OBJETO,
  descripcion: "Cierra una vista o un panel abiertos con un manejador de objeto (como si el usuario cancelara).",
  parametros: z.object({ manejador: usarManejador }),
  corre: "navegador",
  implementacion: "vf.objetos.cerrar",
  texto: (i) => `Cerrar objeto ( ${s(i, "manejador")} )`,
  ts: (i) => `${s(i, "manejador")}.cerrar();`,
});

// ---------------------------------------------------------------- dentro de la ventana

definirComando({
  id: "aceptarVentana",
  nombre: "Interfaz: aceptar",
  alias: ["Aceptar (cerrar devolviendo)"],
  velneo: "Interfaz: aceptar",
  carpeta: VENTANA,
  descripcion: "Cierra la página abierta como objeto y devuelve sus variables de salida a quien la abrió (entra por «Si acepta»).",
  parametros: z.object({}),
  corre: "navegador",
  implementacion: "vf.ventana.aceptar",
  texto: () => "Interfaz: aceptar",
  ts: () => "vf.ventana.aceptar();",
});

definirComando({
  id: "cancelarVentana",
  nombre: "Interfaz: cancelar",
  alias: ["Cancelar la ventana"],
  velneo: "Interfaz: cancelar",
  carpeta: VENTANA,
  descripcion: "Cierra la página abierta como objeto sin aceptar (quien la abrió entra por «Si cancela»).",
  parametros: z.object({}),
  corre: "navegador",
  implementacion: "vf.ventana.cancelar",
  texto: () => "Interfaz: cancelar",
  ts: () => "vf.ventana.cancelar();",
});

definirComando({
  id: "emitir",
  nombre: "Emitir",
  velneo: null,
  carpeta: VENTANA,
  descripcion: "Sin cerrarse, manda sus variables de salida a quien la abrió, que lo recibe en «Al recibir». P. ej. un buscador en un panel que va añadiendo líneas.",
  parametros: z.object({}),
  corre: "navegador",
  implementacion: "vf.ventana.emitir",
  texto: () => "Emitir",
  ts: () => "vf.ventana.emitir();",
});

definirComando({
  id: "emitirSenal",
  nombre: "Emitir señal del formulario",
  velneo: null,
  carpeta: VENTANA,
  descripcion: "En un formulario reutilizable: dispara una de sus señales propias («Al guardar», «Al elegir»…); quien lo usa la conecta a sus manejadores.",
  parametros: z.object({
    senal: prop.texto({ etiqueta: "Señal", requerida: true, min: 1, ayuda: "Id de una señal declarada en el formulario." }),
  }),
  corre: "navegador",
  implementacion: "vf.formulario.emitir",
  texto: (i) => `Emitir señal ( ${String(i.senal ?? "")} )`,
  ts: (i, e) => `vf.formulario.emitir(${e.cadena(String(i.senal ?? ""))});`,
});

// ---------------------------------------------------------------- interfaz de los objetos (validador, editor, IA)

export interface PaginaInterfaz {
  id: string;
  ruta: string;
  variables?: Record<string, { tipo?: string | undefined; entrada?: boolean | undefined; salida?: boolean | undefined; obligatoria?: boolean | undefined; tabla?: string | undefined }>;
}

export interface InterfazObjeto {
  /** Lo que se le puede dar: nombre → tipo y si es obligatorio. */
  entradas: { nombre: string; tipo: string; obligatoria: boolean; parametroRuta?: boolean }[];
  /** Lo que devuelve. */
  salidas: { nombre: string; tipo: string }[];
}

/** Entradas y salidas de un objeto, a partir de la definición (páginas) o del esquema (procesos y búsquedas). */
export function interfazObjeto(tipo: TipoObjeto, id: string, paginas: readonly PaginaInterfaz[], esquema: EsquemaLock | null): InterfazObjeto | null {
  if (tipo === "pagina") {
    const p = paginas.find((x) => x.id === id);
    if (!p) return null;
    const vars = Object.entries(p.variables ?? {});
    return {
      entradas: [
        ...segmentosRuta(p.ruta)
          .filter((s) => s.parametro)
          .map((s) => ({ nombre: s.parametro!, tipo: "texto", obligatoria: !s.opcional, parametroRuta: true })),
        ...vars.filter(([, d]) => d.entrada).map(([k, d]) => ({ nombre: k, tipo: d.tipo ?? "texto", obligatoria: d.obligatoria === true })),
      ],
      salidas: vars.filter(([, d]) => d.salida).map(([k, d]) => ({ nombre: k, tipo: d.tipo ?? "texto" })),
    };
  }
  if (!esquema) return null;
  const x = tipo === "proceso" ? esquema.procesos.find((p) => p.id === id) : esquema.busquedas.find((b) => b.id === id);
  if (!x) return null;
  const vars = x.variables.filter((v) => v.id !== "FWK_USUARIO").map((v) => ({ nombre: v.id, tipo: String((v as { tipo?: string }).tipo ?? "texto") }));
  return {
    entradas: vars.map((v) => ({ ...v, obligatoria: false })),
    salidas: tipo === "proceso" ? [...vars, { nombre: "RETORNO", tipo: "texto" }] : [
      { nombre: "REGISTROS", tipo: "listaRegistros" },
      { nombre: "TOTAL", tipo: "numero" },
    ],
  };
}

/** Manejadores de objeto creados en una lista de instrucciones (con sus subramas): nombre → instrucción que lo crea. */
export function manejadoresObjeto(instrucciones: readonly Instruccion[], subramas: (i: Instruccion) => readonly Instruccion[][]): Map<string, Instruccion> {
  const r = new Map<string, Instruccion>();
  const ver = (l: readonly Instruccion[]) => {
    for (const i of l) {
      if ((i.cmd === "crearManejadorObjeto" || i.cmd === "abrirObjeto") && typeof i.manejador === "string" && i.manejador) r.set(i.manejador, i);
      for (const sl of subramas(i)) ver(sl);
    }
  };
  ver(instrucciones);
  return r;
}

export interface UsoObjeto {
  /** Página desde la que se abre o ejecuta. */
  pagina: string;
  manejador: string;
  /** Comando que lo usa y entradas que le da. */
  cmd: string;
  entradas: string[];
  salidas: string[];
}

/** «¿Quién usa este objeto?»: todos los sitios de la app que abren esta página o ejecutan este proceso o búsqueda. */
export function usosDeObjeto(
  paginas: readonly { id: string; manejadores: Record<string, { instrucciones: readonly Instruccion[] }> }[],
  tipo: TipoObjeto,
  id: string,
  subramas: (i: Instruccion) => readonly Instruccion[][],
): UsoObjeto[] {
  const usos: UsoObjeto[] = [];
  for (const p of paginas) {
    for (const [mid, man] of Object.entries(p.manejadores ?? {})) {
      // Lo que se le da con Set variable de objeto, por manejador de objeto.
      const sets = new Map<string, Set<string>>();
      const gets = new Map<string, Set<string>>();
      const ver = (l: readonly Instruccion[]) => {
        for (const i of l) {
          const h = typeof i.manejador === "string" ? i.manejador : "";
          if (i.cmd === "setVariableObjeto") (sets.get(h) ?? sets.set(h, new Set()).get(h)!).add(String(i.variable ?? ""));
          if (i.cmd === "getVariableObjeto") (gets.get(h) ?? gets.set(h, new Set()).get(h)!).add(String(i.variable ?? ""));
          for (const sl of subramas(i)) ver(sl);
        }
      };
      ver(man.instrucciones);
      const recorrer = (l: readonly Instruccion[]) => {
        for (const i of l) {
          if (i.cmd === "abrirObjeto" || i.cmd === "crearManejadorObjeto") {
            const o = objetoDe(i);
            if (o.tipo === tipo && o.id === id) {
              const h = typeof i.manejador === "string" ? i.manejador : "";
              usos.push({
                pagina: p.id,
                manejador: mid,
                cmd: i.cmd,
                entradas: [...Object.keys((i.entradas as Record<string, unknown>) ?? {}), ...(sets.get(h) ?? [])],
                salidas: [...Object.keys((i.salidas as Record<string, unknown>) ?? {}), ...(gets.get(h) ?? [])],
              });
            }
          }
          for (const sl of subramas(i)) recorrer(sl);
        }
      };
      recorrer(man.instrucciones);
    }
  }
  return usos;
}

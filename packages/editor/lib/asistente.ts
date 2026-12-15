/**
 * Asistente de formularios en el editor: dónde va lo que genera el modelo (`generarContenido`).
 *   · formulario reutilizable nuevo (recomendado): su contenido, con la tabla asociada;
 *   · página nueva: fuente registro + ficha con el contenido, Guardar/Eliminar y, si se pide, «Volver»;
 *   · dentro de una ficha existente: al final de ella.
 * Lógica pura: se prueba en test/asistente.test.ts. Todo es definición normal, editable después.
 */
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { campoClaveTabla, generarContenido, idLibre, rutaFormulario, type Nodo, type Operacion, type Pagina, type PlanAsistente } from "@velneo-builder/modelo";
import { idsOcupados } from "./contexto";
import { idDeTitulo, propuestaPagina, rutaDeId } from "./plantillas";

export type DestinoAsistente =
  | { tipo: "formulario"; titulo: string }
  | { tipo: "pagina"; titulo: string; carpeta?: string }
  | { tipo: "ficha"; pagina: string; nodo: string };

export interface BotonesAsistente {
  textoGuardar: string;
  permitirEliminar: boolean;
  /** Página nueva: botón «Volver» (a la página anterior). */
  volver: boolean;
}

export interface ResultadoCreacion {
  ops: Operacion[];
  etiqueta: string;
  seleccionar: { tipo: "pagina"; pagina: string } | { tipo: "nodo"; pagina: string; nodo: string };
  avisos: string[];
  /** Página o formulario creado (para enseñarlo antes de crear). */
  pagina?: Pagina;
}

function todosLosIds(paginas: readonly Pagina[]): Set<string> {
  const s = new Set<string>();
  const ver = (n: Nodo) => {
    s.add(n.id);
    (n.hijos ?? []).forEach(ver);
  };
  for (const p of paginas) ver(p.raiz);
  return s;
}

/** Quién crea y quién modifica (campos de vERP). */
function valoresUsuario(t: TablaEsquema) {
  const tiene = (id: string) => t.campos.some((c) => c.id === id && !c.calculado);
  return {
    ...(tiene("ALT_USR") ? { valoresAlta: { ALT_USR: "usuario.id", ...(tiene("MOD_USR") ? { MOD_USR: "usuario.id" } : {}) } } : {}),
    ...(tiene("MOD_USR") ? { valoresModificacion: { MOD_USR: "usuario.id" } } : {}),
  };
}

export function operacionesAsistente(paginas: readonly Pagina[], esquema: EsquemaLock | null, plan: PlanAsistente, destino: DestinoAsistente, botones: BotonesAsistente): ResultadoCreacion {
  const tabla = esquema?.tablas.find((t) => t.id === plan.tabla);
  if (!tabla) throw new Error(`La tabla ${plan.tabla} no está en el esquema`);
  const idsPaginas = paginas.map((p) => p.id);
  const pasos = plan.forma === "pasos";
  const fichaProps = (): Record<string, unknown> => ({
    ...(pasos ? {} : botones.textoGuardar.trim() && botones.textoGuardar.trim() !== "Guardar" ? { textoGuardar: botones.textoGuardar.trim() } : {}),
    ...(botones.permitirEliminar && plan.uso === "edicion" ? { permitirEliminar: true, confirmarEliminar: "¿Eliminar este registro? No se puede deshacer." } : {}),
  });

  if (destino.tipo === "ficha") {
    const pagina = paginas.find((p) => p.id === destino.pagina);
    if (!pagina) throw new Error(`No existe la página ${destino.pagina}`);
    const r = generarContenido(plan, tabla, esquema, idsOcupados(pagina));
    const buscar = (n: Nodo): Nodo | null => (n.id === destino.nodo ? n : (n.hijos ?? []).map(buscar).find((x) => x) ?? null);
    const ficha = buscar(pagina.raiz);
    if (!ficha) throw new Error(`No existe el nodo ${destino.nodo}`);
    const base = (ficha.hijos ?? []).length;
    const ops: Operacion[] = r.nodos.map((nodo, i) => ({ op: "insertarNodo", pagina: pagina.id, padre: ficha.id, posicion: base + i, nodo }));
    if (ficha.tipo === "formulario") for (const [k, v] of Object.entries(fichaProps())) if (ficha.props?.[k] === undefined) ops.push({ op: "cambiarNodo", pagina: pagina.id, nodo: ficha.id, ruta: ["props", k], valor: v });
    return { ops, etiqueta: `Asistente: ${tabla.nombre} en ${ficha.id}`, seleccionar: { tipo: "nodo", pagina: pagina.id, nodo: r.nodos[0]?.id ?? ficha.id }, avisos: r.avisos };
  }

  // Ids únicos en toda la app: un formulario reutilizable se puede poner en cualquier página sin chocar.
  const ocupados = todosLosIds(paginas);
  if (destino.tipo === "formulario") {
    const titulo = destino.titulo.trim() || tabla.nombre;
    const id = idLibre(idDeTitulo(titulo), idsPaginas);
    const raiz = `${id}Raiz`;
    const r = generarContenido(plan, tabla, esquema, [...ocupados, raiz]);
    const pagina: Pagina = {
      id,
      tipo: "formulario",
      ruta: rutaFormulario(id, true),
      titulo,
      tabla: tabla.id,
      descripcion: `${tabla.nombre}: ${plan.campos.length} campos${pasos ? " por pasos" : ""} (asistente).`,
      fuentes: {},
      variables: {},
      manejadores: {},
      conexiones: [],
      raiz: { id: raiz, tipo: "layout", props: { tipo: "vertical" }, hijos: r.nodos },
    };
    return { ops: [{ op: "crearPagina", pagina }], etiqueta: `Asistente: formulario ${id}`, seleccionar: { tipo: "pagina", pagina: id }, avisos: r.avisos, pagina };
  }

  // Página nueva con su ficha.
  const titulo = destino.titulo.trim() || tabla.nombre;
  const { id } = propuestaPagina(titulo, idsPaginas, "ficha");
  const clave = campoClaveTabla(tabla);
  const ruta = plan.uso === "alta" ? rutaDeId(id) : plan.uso === "consulta" ? `${rutaDeId(id)}/:clave` : `${rutaDeId(id)}/:clave?`;
  const r = generarContenido(plan, tabla, esquema, [...ocupados, "principal", "ficha", "volver"]);
  const hijos: Nodo[] = [];
  const manejadores: Pagina["manejadores"] = {};
  const conexiones: Pagina["conexiones"] = [];
  if (botones.volver) {
    hijos.push({ id: "volver", tipo: "boton", props: { texto: "‹ Volver", variante: "secundario" } });
    manejadores.VOLVER_AL_PULSAR = { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "volver" }] } as Pagina["manejadores"][string];
    conexiones.push({ control: "volver", senal: "alPulsar", manejador: "VOLVER_AL_PULSAR" } as Pagina["conexiones"][number]);
  }
  if (plan.uso !== "consulta") {
    // Tras guardar: aviso; en edición, quedarse en el registro (con su clave en la dirección); en solo alta, otra alta vacía.
    manejadores.FICHA_AL_GUARDAR = {
      lenguaje: "velneo",
      variables: {},
      instrucciones: [
        { cmd: "notificar", texto: plan.uso === "alta" ? "'Dado de alta'" : "'Guardado'", tipo: "exito" },
        plan.uso === "alta" ? { cmd: "navegar", pagina: id, reemplazar: true } : { cmd: "navegar", pagina: id, parametros: { clave: `#${clave}` }, reemplazar: true },
      ],
    } as Pagina["manejadores"][string];
    conexiones.push({ control: "ficha", senal: "alGuardar", manejador: "FICHA_AL_GUARDAR" } as Pagina["conexiones"][number]);
  }
  hijos.push({ id: "ficha", tipo: "formulario", props: { fuente: "registro", ...fichaProps(), ...(plan.uso === "consulta" ? {} : valoresUsuario(tabla)) }, hijos: r.nodos });
  const pagina = {
    id,
    ruta,
    titulo,
    ...(destino.carpeta ? { carpeta: destino.carpeta } : {}),
    fuentes: { registro: { tipo: "registro", tabla: tabla.id, clave: plan.uso === "alta" ? "''" : "param.clave", campoClave: clave } },
    variables: {},
    manejadores,
    conexiones,
    raiz: { id: "principal", tipo: "seccion", props: { titulo }, hijos },
  } as unknown as Pagina;
  return { ops: [{ op: "crearPagina", pagina }], etiqueta: `Asistente: página ${id}`, seleccionar: { tipo: "pagina", pagina: id }, avisos: r.avisos, pagina };
}

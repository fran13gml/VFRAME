/**
 * Componentes de negocio (P3, IA-APP-COMPLETA.md §6), pensados con lo que traen hoy los ERP web (Odoo 18,
 * Business Central, Retool, FlutterFlow) y con WCAG 2.2 AA:
 *   · Calendario: registros por fecha (mes, semana, día, agenda); mover por arrastre o con el teclado (2.5.7);
 *   · Línea de estados: el estado de un documento (borrador → confirmado → servido), como la barra de Odoo;
 *   · Árbol: tablas arboladas (familias, cuentas, ubicaciones) con el patrón «tree» de WAI-ARIA;
 *   · Actividad: historial de la ficha (quién cambió qué, de la auditoría de Velella) y notas en una tabla de Velneo;
 *   · Firma: firma manuscrita (firma electrónica simple) para albaranes y partes de trabajo.
 * Lo que hacen al pulsar, mover, elegir o firmar lo decide el manejador conectado, como en todo Velella.
 */
import { z } from "zod";
import type { TablaEsquema } from "@velneo-builder/conector";
import { definirComponente } from "./componentes.js";
import { prop } from "./props.js";

const tablaSenal = (campos: [string, string, string][]) =>
  ({
    id: "",
    nombre: "",
    indiceLista: "",
    tieneIndiceId: false,
    indices: [],
    campos: campos.map(([id, nombre, tipo]) => ({ id, nombre, tipo, velneo: { tipo: tipo === "numero" ? 6 : 0, longitud: 0, decimales: 0 }, calculado: true, punteroCompuesto: null, enlace: null })),
  }) as unknown as TablaEsquema;

/** Lo que añaden las señales del calendario al registro: #FECHA (día pulsado) y, al mover, #FECHA_NUEVA y #FIN_NUEVA. */
export const CAMPOS_SENAL_CALENDARIO = tablaSenal([
  ["FECHA", "Día pulsado (aaaa-mm-dd)", "texto"],
  ["HORA", "Hora pulsada (hh:mm), en semana y día", "texto"],
  ["FECHA_NUEVA", "Nuevo inicio", "texto"],
  ["FIN_NUEVA", "Nuevo fin", "texto"],
]);
export const CAMPOS_SENAL_ESTADOS = tablaSenal([
  ["ESTADO_NUEVO", "Estado elegido", "texto"],
  ["ESTADO_ANTERIOR", "Estado que tenía", "texto"],
]);
export const CAMPOS_SENAL_ACTIVIDAD = tablaSenal([["TEXTO", "Texto de la nota", "texto"]]);
export const CAMPOS_SENAL_FIRMA = tablaSenal([
  ["FIRMA", "La firma (imagen PNG, data:image/png;base64,…)", "texto"],
  ["FIRMANTE", "Nombre de quien firma", "texto"],
  ["FECHA_FIRMA", "Fecha y hora de la firma", "texto"],
]);

/** Variables que añade al registro la señal de cada tipo (no son campos de la tabla). */
export const CAMPOS_SENAL_POR_TIPO: Record<string, TablaEsquema> = {
  calendario: CAMPOS_SENAL_CALENDARIO,
  lineaEstados: CAMPOS_SENAL_ESTADOS,
  actividad: CAMPOS_SENAL_ACTIVIDAD,
  firma: CAMPOS_SENAL_FIRMA,
};

/** Junta los campos de una tabla con los de la señal (para validar #CAMPO en los manejadores). */
export function conCamposSenal(t: TablaEsquema | null, extra: TablaEsquema): TablaEsquema {
  return t ? { ...t, campos: [...t.campos, ...extra.campos.filter((c) => !t.campos.some((x) => x.id === c.id))] } : extra;
}

export const VISTAS_CALENDARIO = ["mes", "semana", "dia", "agenda"] as const;
const NOMBRES_VISTA = { mes: "Mes", semana: "Semana", dia: "Día", agenda: "Agenda" };

export const Calendario = definirComponente({
  tipo: "calendario",
  nombre: "Calendario",
  categoria: "datos",
  descripcion:
    "Los registros de una fuente por fecha: mes, semana, día o agenda. Para mantenimientos, entregas, citas, turnos o vencimientos. Se mueven arrastrando (o con Alt+flechas) y se pulsa un día para crear.",
  icono: "calendario",
  hijos: false,
  senales: [
    { id: "alPulsarEvento", nombre: "Al pulsar un evento", velneo: "Doble clic en un ítem", descripcion: "Al pulsar un registro del calendario. #CAMPO es su registro.", registro: "fila" },
    { id: "alPulsarDia", nombre: "Al pulsar un día u hora", descripcion: "Al pulsar un hueco libre (p. ej. para dar de alta). #FECHA es el día (aaaa-mm-dd) y #HORA la hora en semana y día.", registro: "ninguno" },
    {
      id: "alMover",
      nombre: "Al mover un evento",
      descripcion: "Al arrastrar un registro a otro día u hora (o con Alt+flechas). #CAMPO es el registro; #FECHA_NUEVA y #FIN_NUEVA, sus fechas nuevas. Conecta «Modificar registro» para grabarlo.",
      registro: "fila",
      cancelable: true,
    },
  ],
  propiedades: z.object({
    fuente: prop.fuente({ etiqueta: "Fuente", tipos: ["lista"], grupo: "Datos" }),
    campoInicio: prop.campo({ etiqueta: "Campo de inicio", ayuda: "Fecha o fecha y hora. Mejor si tiene índice en Velneo: se filtra por él.", de: { propFuente: "fuente" }, grupo: "Datos" }),
    campoFin: prop.campo({ etiqueta: "Campo de fin (opcional)", de: { propFuente: "fuente" }, grupo: "Datos" }),
    titulo: prop.formula({ etiqueta: "Texto del evento", ayuda: "#CAMPO del registro (p. ej. #NAME).", contexto: "fila", requerida: true, grupo: "Datos" }),
    detalle: prop.formula({ etiqueta: "Detalle", ayuda: "Segunda línea (agenda y ventana del evento).", contexto: "fila", grupo: "Datos" }),
    color: prop.formula({ etiqueta: "Color", ayuda: "Fórmula que da exito, aviso, error, info o neutro. P. ej. choose(#EST = 'P', 'aviso', 'exito').", contexto: "fila", grupo: "Aspecto" }),
    vista: prop.opciones({ etiqueta: "Vista al abrir", opciones: VISTAS_CALENDARIO, etiquetas: NOMBRES_VISTA, defecto: "mes", grupo: "Aspecto" }),
    vistaMovil: prop.opciones({ etiqueta: "Vista en el móvil", ayuda: "En pantallas estrechas (agenda se lee mejor).", opciones: VISTAS_CALENDARIO, etiquetas: NOMBRES_VISTA, defecto: "agenda", grupo: "Aspecto" }),
    horaInicio: prop.numero({ etiqueta: "Primera hora", min: 0, max: 23, entero: true, defecto: 7, grupo: "Aspecto" }),
    horaFin: prop.numero({ etiqueta: "Última hora", min: 1, max: 24, entero: true, defecto: 20, grupo: "Aspecto" }),
    finDeSemana: prop.booleano({ etiqueta: "Enseñar sábado y domingo", defecto: true, grupo: "Aspecto" }),
    maximoRegistros: prop.numero({ etiqueta: "Máximo de registros por vista", min: 10, max: 2000, entero: true, defecto: 500, grupo: "Datos" }),
    enlacePagina: prop.pagina({ etiqueta: "Al pulsar un evento, ir a", grupo: "Al pulsar" }),
    enlaceParametros: prop.parametrosRuta({ etiqueta: "Parámetros", propPagina: "enlacePagina", grupo: "Al pulsar" }),
  }),
  plantilla: () => ({ vista: "mes", titulo: "#NAME" }),
});

export const LineaEstados = definirComponente({
  tipo: "lineaEstados",
  nombre: "Línea de estados",
  categoria: "presentacion",
  descripcion:
    "El estado de un documento como una línea de pasos (borrador → confirmado → servido), como en Odoo. Va en una ficha; pulsar un estado dispara un manejador (p. ej. el proceso de Velneo que lo cambia).",
  icono: "lineaEstados",
  hijos: false,
  senales: [
    {
      id: "alElegirEstado",
      nombre: "Al elegir un estado",
      descripcion: "Al pulsar un estado. #ESTADO_NUEVO es el elegido y #ESTADO_ANTERIOR el que tenía; #CAMPO, la ficha. Lo normal: «Ejecutar proceso» que lo cambia en Velneo y «Interfaz: refrescar».",
      registro: "ficha",
      cancelable: true,
    },
  ],
  propiedades: z.object({
    campo: prop.campo({ etiqueta: "Campo del estado", de: "ficha", grupo: "Datos" }),
    valor: prop.formula({ etiqueta: "…o fórmula del estado", ayuda: "Si el estado no es un campo de la ficha.", contexto: "ficha", grupo: "Datos" }),
    estados: prop.texto({
      etiqueta: "Estados, en orden",
      ayuda: "valor:texto separados por comas (B:Borrador,C:Confirmado,S:Servido). Vacío: los de la tabla estática del campo.",
      grupo: "Datos",
    }),
    aparte: prop.texto({ etiqueta: "Estados aparte", ayuda: "Los que no son un paso (anulado, bloqueado): valores separados por comas. Se ven como una etiqueta.", grupo: "Datos" }),
    pulsar: prop.opciones({ etiqueta: "Se puede pulsar", opciones: ["siguiente", "todos", "ninguno"], etiquetas: { siguiente: "Solo el siguiente", todos: "Cualquiera", ninguno: "Ninguno (solo ver)" }, defecto: "siguiente", grupo: "Comportamiento" }),
    confirmar: prop.booleano({ etiqueta: "Pedir confirmación", defecto: true, grupo: "Comportamiento" }),
  }),
  plantilla: () => ({ pulsar: "siguiente", confirmar: true }),
});

export const Arbol = definirComponente({
  tipo: "arbol",
  nombre: "Árbol",
  categoria: "datos",
  descripcion: "Una tabla arbolada de Velneo (familias, plan de cuentas, ubicaciones, centros de coste) como árbol desplegable, con buscador y teclado.",
  icono: "arbol",
  hijos: false,
  senales: [{ id: "alElegir", nombre: "Al elegir un nodo", velneo: "Doble clic en un ítem", descripcion: "Al elegir una rama u hoja. #CAMPO es su registro.", registro: "fila" }],
  propiedades: z.object({
    fuente: prop.fuente({ etiqueta: "Fuente", tipos: ["lista"], grupo: "Datos" }),
    campoPadre: prop.campo({ etiqueta: "Campo del padre", ayuda: "El puntero de la tabla a sí misma. Vacío: el que encuentre Velella.", de: { propFuente: "fuente" }, grupo: "Datos" }),
    titulo: prop.formula({ etiqueta: "Texto del nodo", contexto: "fila", requerida: true, grupo: "Datos" }),
    detalle: prop.formula({ etiqueta: "Detalle (a la derecha)", ayuda: "P. ej. un código o un total.", contexto: "fila", grupo: "Datos" }),
    icono: prop.icono({ etiqueta: "Icono de las hojas", grupo: "Aspecto" }),
    abiertos: prop.numero({ etiqueta: "Niveles abiertos al empezar", min: 0, max: 10, entero: true, defecto: 1, grupo: "Aspecto" }),
    buscador: prop.booleano({ etiqueta: "Con buscador", defecto: true, grupo: "Aspecto" }),
    maximoRegistros: prop.numero({ etiqueta: "Máximo de registros", min: 10, max: 5000, entero: true, defecto: 2000, grupo: "Datos" }),
    enlacePagina: prop.pagina({ etiqueta: "Al elegir, ir a", grupo: "Al elegir" }),
    enlaceParametros: prop.parametrosRuta({ etiqueta: "Parámetros", propPagina: "enlacePagina", grupo: "Al elegir" }),
  }),
  plantilla: () => ({ titulo: "#NAME", abiertos: 1, buscador: true }),
});

export const Actividad = definirComponente({
  tipo: "actividad",
  nombre: "Actividad",
  categoria: "relaciones",
  descripcion:
    "El historial de la ficha en una línea de tiempo: quién la cambió y cuándo (auditoría de Velella, sin valores) y las notas de una tabla de Velneo, con caja para escribir una nota.",
  icono: "actividad",
  hijos: false,
  senales: [{ id: "alEnviarNota", nombre: "Al escribir una nota", descripcion: "Al enviar una nota. #TEXTO es lo escrito; #CAMPO, la ficha. Conecta «Crear registro» en la tabla de notas y «Interfaz: refrescar».", registro: "ficha" }],
  propiedades: z.object({
    cambios: prop.booleano({ etiqueta: "Ver los cambios (auditoría)", ayuda: "Altas, modificaciones y procesos hechos desde Velella, con los campos tocados. Lo cambiado en vClient no está.", defecto: true, grupo: "Datos" }),
    diasCambios: prop.numero({ etiqueta: "Días de cambios", min: 1, max: 365, entero: true, defecto: 90, grupo: "Datos" }),
    notas: prop.fuente({ etiqueta: "Notas: fuente", ayuda: "Lista de la tabla de notas filtrada por esta ficha.", tipos: ["lista"], grupo: "Notas" }),
    campoTexto: prop.campo({ etiqueta: "Campo del texto", de: { propFuente: "notas" }, grupo: "Notas" }),
    campoFecha: prop.campo({ etiqueta: "Campo de la fecha", de: { propFuente: "notas" }, grupo: "Notas" }),
    campoAutor: prop.campo({ etiqueta: "Campo del autor", de: { propFuente: "notas" }, grupo: "Notas" }),
    escribir: prop.booleano({ etiqueta: "Caja para escribir", defecto: true, grupo: "Notas" }),
  }),
  plantilla: () => ({ cambios: true, escribir: true }),
});

export const Firma = definirComponente({
  tipo: "firma",
  nombre: "Firma",
  categoria: "campos",
  descripcion:
    "Firma manuscrita con el dedo, el lápiz o el ratón (firma electrónica simple), con el nombre de quien firma. Para albaranes, partes de trabajo y entregas. «Al firmar» la guarda (p. ej. «Guardar fichero en campo»).",
  icono: "firma",
  hijos: false,
  senales: [
    {
      id: "alFirmar",
      nombre: "Al firmar",
      descripcion: "Al aceptar la firma. #FIRMA es la imagen (PNG), #FIRMANTE el nombre y #FECHA_FIRMA cuándo; #CAMPO, la ficha. Lo normal: «Guardar fichero en campo» con #FIRMA.",
      registro: "ficha",
    },
  ],
  propiedades: z.object({
    etiqueta: prop.texto({ etiqueta: "Etiqueta", defecto: "Firma del cliente" }),
    pedirNombre: prop.booleano({ etiqueta: "Pedir el nombre de quien firma", defecto: true }),
    texto: prop.texto({ etiqueta: "Texto legal", ayuda: "Lo que acepta al firmar (p. ej. «Recibo la mercancía en buen estado»).", multilinea: true }),
    campoImagen: prop.campo({ etiqueta: "Ver la firma guardada (campo)", ayuda: "Campo imagen u objeto de la ficha donde se guarda: si ya hay firma, se enseña.", de: "ficha" }),
  }),
  plantilla: () => ({ etiqueta: "Firma del cliente", pedirNombre: true }),
});

/** Tipos de este lote (para el validador y la IA). */
export const COMPONENTES_NEGOCIO = ["calendario", "lineaEstados", "arbol", "actividad", "firma"] as const;

/** Estados de una línea de estados: los escritos («B:Borrador,C:Confirmado») o los de la tabla estática. */
export function leerEstados(texto: string | undefined, estatica?: { id: string; nombre: string }[]): { valor: string; texto: string }[] {
  const t = (texto ?? "").trim();
  if (!t) return (estatica ?? []).map((i) => ({ valor: i.id, texto: i.nombre }));
  return t
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const i = x.indexOf(":");
      return i < 0 ? { valor: x, texto: x } : { valor: x.slice(0, i).trim(), texto: x.slice(i + 1).trim() || x.slice(0, i).trim() };
    });
}

/** El puntero de una tabla a sí misma (padre de un árbol). */
export function campoPadreDe(t: TablaEsquema): string | null {
  return t.campos.find((c) => c.enlace?.tabla === t.id && c.enlace.tipo !== "estatica")?.id ?? null;
}

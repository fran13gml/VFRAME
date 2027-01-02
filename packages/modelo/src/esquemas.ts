/**
 * Estructura del modelo de aplicación v1 (claude/MODELO-APLICACION.md), validada con Zod.
 *
 * v0 del paquete: cubre lo necesario para la primera página de prueba (fuentes lista/registro/búsqueda,
 * nodos genéricos, acciones ejecutarProceso / aviso / refrescar / navegar). El resto del formato se añade
 * sin cambiar lo existente.
 */
import { z } from "zod";
import { AyudaPagina, GuiaApp } from "./documentacion/textos.js";
import { CorreosApp } from "./correos/esquema.js";
import { TemaApp } from "./tema.js";
import { Posicion, Tamano } from "./maquetacion.js";
import { Conexion, idMayusculas, Instruccion, Manejador, VariablePagina } from "./eventos/tipos.js";
import { DeclaracionVariable } from "./eventos/variables.js";
import { VERSION_MODELO } from "./migraciones.js";
import { Documentos } from "./documentos.js";
import { PlanApp } from "./plan-esquema.js";

const idNodo = z.string().regex(/^[a-z][a-zA-Z0-9_]*$/, "id: minúscula inicial, letras, números y _");
const idVelneo = z.string().regex(/^[A-Za-z0-9_]+$/, "identificador Velneo: letras, números y _");

/** Expresión o valor literal: "$fila.NAME", "$param.id", "'texto'", 3, true. */
export const ValorExpresion = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type ValorExpresion = z.infer<typeof ValorExpresion>;

// ---------------------------------------------------------------- App

const nombreEnv = z.string().regex(/^[A-Z][A-Z0-9_]*$/, "nombre de variable de entorno en mayúsculas");

export const VariableSesion = z.object({
  tipo: z.enum(["texto", "numero", "fecha", "booleano"]),
  nombre: z.string().optional(),
  opcional: z.boolean().default(false),
});

export const Rol = z.object({
  id: idNodo,
  nombre: z.string().min(1),
  /** NOMBRE de la variable de entorno con la credencial, nunca la credencial. */
  apiKeyEnv: z.string().regex(/^[A-Z][A-Z0-9_]*$/, "nombre de variable de entorno en mayúsculas"),
});

/** Grupo del menú: "Ventas" o "Ventas/Clientes" (anidado). ENTRADA-Y-NAVEGACION.md §4. */
export const GrupoMenu = z
  .string()
  .regex(/^[^/\s](?:[^/]*[^/\s])?(?:\/[^/\s](?:[^/]*[^/\s])?)*$/, "grupo: nombres separados por / (p. ej. Ventas/Clientes)");

export const ElementoMenu = z.object({
  id: idNodo,
  texto: z.string().min(1),
  /** Icono de Lucide en kebab-case (shopping-cart, users…). */
  icono: z.string().optional(),
  pagina: idNodo,
  /** Grupo del menú lateral; sin grupo, arriba del todo. */
  grupo: GrupoMenu.optional(),
  /** Parámetros de la ruta de la página (texto fijo). */
  parametros: z.record(z.string(), z.string()).optional(),
  roles: z.array(idNodo).optional(),
});

/**
 * Acción rápida del buscador universal (Ctrl+K): «Nuevo pedido», «Inventario RFID»… Abre una página con parámetros.
 * La pueden generar el asistente, los conceptos o la IA como cualquier otra parte de la definición.
 */
export const AccionRapida = z.object({
  id: idNodo,
  texto: z.string().min(1),
  icono: z.string().optional(),
  /** Otras palabras con las que se encuentra («alta», «crear»…). */
  palabras: z.array(z.string().min(1)).optional(),
  pagina: idNodo,
  parametros: z.record(z.string(), z.string()).optional(),
  roles: z.array(idNodo).optional(),
});

/**
 * Tabla que el buscador universal busca: lo escrito va a un campo (contiene) o a una variable de una búsqueda de
 * Velneo (índice de palabras…). Cada resultado abre `pagina` con la clave del registro en `parametro`.
 */
export const BuscadorTabla = z.object({
  id: idNodo,
  /** Título del grupo de resultados: «Clientes». */
  texto: z.string().min(1),
  icono: z.string().optional(),
  tabla: idVelneo,
  campo: idVelneo.optional(),
  busqueda: idVelneo.optional(),
  variable: idVelneo.optional(),
  /** Lo que se ve de cada resultado: el primero en grande, el segundo debajo. */
  columnas: z.array(idVelneo).min(1).max(3),
  pagina: idNodo,
  /** Parámetro de la ruta de `pagina` que recibe la clave. */
  parametro: z.string().min(1),
  /** Mínimo de letras antes de buscar en esta tabla. */
  minimo: z.number().int().min(1).max(10).default(2),
  roles: z.array(idNodo).optional(),
});

/**
 * Carpeta del editor: "Ventas" o "Ventas/Clientes". Solo organiza (como las carpetas de vDevelop):
 * no cambia rutas, menú ni permisos.
 */
export const RutaCarpeta = z
  .string()
  .regex(/^[^/\s](?:[^/]*[^/\s])?(?:\/[^/\s](?:[^/]*[^/\s])?)*$/, "carpeta: nombres separados por / (p. ej. Ventas/Clientes), sin espacios al principio o al final");

export const OperadorFiltro = z.enum(["eq", "ne", "gt", "gte", "lt", "lte", "between", "contains", "notContains", "empty", "notEmpty"]);

export const FiltroFuente = z.object({
  campo: idVelneo,
  op: OperadorFiltro,
  valor: z.union([ValorExpresion, z.tuple([ValorExpresion, ValorExpresion])]).optional(),
});

/**
 * Regla de datos de una tabla (AUDITORIA-PROPUESTAS §4): aislamiento por diseño. El servidor la aplica SIEMPRE, en
 * toda lectura y escritura de esa tabla (listas, fichas, combos, indicadores, gráficos, líneas, exportar, imágenes,
 * búsquedas con tabla), sin que ninguna página pueda saltársela. Típico: `EMP = sesion.EMPRESA`.
 * Los valores son fórmulas con `usuario` y la sesión (`$EMPRESA`, `sesion.X`): nada que venga del navegador.
 * Si un valor queda vacío (p. ej. sin sesión), la regla no deja ver ni grabar nada (falla cerrada).
 */
export const ReglaDatos = z.object({
  /** Filtros que se suman a cualquier lectura (AND) y que todo registro leído o grabado debe cumplir. */
  filtros: z.array(FiltroFuente).default([]),
  /** Valores que se ponen en toda alta (ganan a lo que se escriba). */
  alta: z.record(idVelneo, ValorExpresion).default({}),
  /** Roles a los que no se aplica (p. ej. un administrador de todas las empresas). */
  exentos: z.array(z.string()).default([]),
  /** Para qué es (se enseña en el editor). */
  descripcion: z.string().optional(),
});
export type ReglaDatos = z.infer<typeof ReglaDatos>;

/**
 * Contexto de datos (CONTEXTOS-DATOS.md): un subconjunto de una tabla con nombre propio («Artículos de EPIS» =
 * ART_M con ES_EPI = true) y su perfil de campos. Es la maquinaria de una regla de datos, pero LOCAL: solo se aplica
 * en las páginas que lo declaran (`Pagina.contextos`) o que usan una lista con él. No es seguridad.
 */
export const Contexto = z.object({
  nombre: z.string().min(1),
  singular: z.string().optional(),
  tabla: idVelneo,
  /** Qué registros entran: se suman (AND) a cualquier lectura de la tabla en la página; las altas nacen dentro. */
  filtros: z.array(FiltroFuente).default([]),
  /** Valores extra al dar de alta (los «igual a» de los filtros se ponen solos). */
  alta: z.record(idVelneo, ValorExpresion).default({}),
  /** Perfil de campos: qué importa y qué sobra en este contexto, con el porqué. */
  campos: z
    .object({
      importan: z.array(idVelneo).default([]),
      sobran: z.array(idVelneo).default([]),
      motivos: z.record(idVelneo, z.string()).default({}),
    })
    .default({ importan: [], sobran: [], motivos: {} }),
  /** Búsqueda de Velneo que ya hace este subconjunto (opcional): las listas del contexto la usan. */
  carga: z.object({ busqueda: idVelneo }).optional(),
  descripcion: z.string().max(500).optional(),
  /** Palabra de la que se dedujo («EPIS») y quién lo hizo. */
  origen: z.object({ tipo: z.enum(["manual", "plantilla", "ia"]), pista: z.string().optional() }).optional(),
  /**
   * Lo que Velella no ha podido decidir solo: el valor de un filtro que es un dato («qué familia es la de EPIS») o
   * un campo que hay que crear en Velneo. Mientras haya algo, sus páginas no se publican.
   */
  revisar: z
    .array(
      z.discriminatedUnion("tipo", [
        z.object({ tipo: z.literal("valor"), campo: idVelneo, tabla: idVelneo.optional(), buscar: z.string().optional() }),
        z.object({ tipo: z.literal("campoNuevo"), campo: idVelneo, indice: idVelneo.optional() }),
      ]),
    )
    .default([]),
});
export type Contexto = z.infer<typeof Contexto>;

/** Un dominio de negocio del vocabulario (CONTEXTOS-DATOS §3): sus pistas, sus campos típicos y sus contrarios. */
export const DominioVocabulario = z.object({
  nombre: z.string().optional(),
  pistas: z.array(z.string()).default([]),
  campos: z.array(z.string()).default([]),
  contrarios: z.array(z.string()).default([]),
});
export type DominioVocabulario = z.infer<typeof DominioVocabulario>;

/** Efecto de una regla de lógica de negocio: lo que Velella aplica (y la revisión comprueba) sin IA. */
export const EfectoLogica = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("camposImportan"), campos: z.array(idVelneo).min(1) }),
  z.object({ tipo: z.literal("camposSobran"), campos: z.array(idVelneo).min(1) }),
  z.object({ tipo: z.literal("campoObligatorio"), campo: idVelneo }),
  z.object({ tipo: z.literal("valorInicial"), campo: idVelneo, valor: ValorExpresion }),
  z.object({ tipo: z.literal("cargaInicial"), filtros: z.array(FiltroFuente).min(1), orden: z.array(z.string()).default([]), explicacion: z.string().optional() }),
  z.object({ tipo: z.literal("componente"), componente: z.enum(["firma", "ficheros", "actividad"]), obligatorio: z.boolean().default(false) }),
  z.object({ tipo: z.literal("accionPrincipal"), texto: z.string().min(1), proceso: idVelneo.optional() }),
  /** Hay que hacerlo cumplir en Velneo (trigger o proceso): la regla queda pendiente hasta que el inspector lo ve. */
  z.object({ tipo: z.literal("requiereVelneo"), que: z.string().min(1), objeto: idVelneo.optional() }),
]);
export type EfectoLogica = z.infer<typeof EfectoLogica>;

/** Regla de lógica de negocio del desarrollador (CONTEXTOS-DATOS §10): Velella la tiene en cuenta al generar. */
export const ReglaLogica = z.object({
  id: z.string().regex(/^[a-z][a-zA-Z0-9_]*$/),
  texto: z.string().min(1).max(500),
  ambito: z.object({ tabla: idVelneo.optional(), contexto: z.string().optional(), rol: z.string().optional() }).default({}),
  efecto: EfectoLogica.optional(),
  activa: z.boolean().default(true),
  origen: z.object({ tipo: z.enum(["manual", "ia"]) }).optional(),
});
export type ReglaLogica = z.infer<typeof ReglaLogica>;

export const App = z.object({
  modelo: z.literal(VERSION_MODELO),
  id: z.string().regex(/^[a-z0-9-]+$/),
  nombre: z.string().min(1),
  version: z.string(),
  inicio: idNodo,
  roles: z.array(Rol).min(1),
  navegacion: z
    .object({
      menu: z.array(ElementoMenu).default([]),
      /** Inicio distinto por rol (rol → página). Sin él, `inicio`. */
      inicioPorRol: z.record(idNodo, idNodo).optional(),
      /** Acciones rápidas del buscador universal. */
      acciones: z.array(AccionRapida).optional(),
      /** Tablas que busca el buscador universal (registros). */
      buscador: z.array(BuscadorTabla).optional(),
    })
    .optional(),
  /** Carpetas del editor (también las vacías). Cada página dice en cuál está con `carpeta`. */
  carpetas: z.array(RutaCarpeta).optional(),
  /** Tema (ESTILOS.md): un sistema de diseño (opcional) + retoques; formato antiguo (base, colorPrincipal) aceptado. */
  tema: TemaApp.optional(),
  /** Zona horaria IANA de la instancia (Velneo devuelve fechas en hora local sin zona). */
  zonaHoraria: z.string().default("Europe/Madrid"),
  /**
   * Login de usuarios (VISION-PRODUCTO §11). Sin este apartado la app funciona sin login, con el primer rol
   * (modo de desarrollo). Con él: pantalla de entrada y procesos FWK_LOGIN_INICIO / FWK_LOGIN / FWK_SESION_VALIDA.
   */
  login: z
    .object({
      /**
       * Variable de entorno con la clave para los procesos FWK_LOGIN* / FWK_SESION*. Si se omite, se usa la del
       * rol principal (el primero de `roles`): un enganche menos en vServer. Con una clave propia (perfil que
       * solo puede ejecutar esos procesos), la pantalla de entrada no usa una clave con acceso a datos.
       */
      apiKeyEnv: nombreEnv.optional(),
      /** Cada cuánto se pregunta a Velneo si el usuario sigue activo (FWK_SESION_VALIDA). */
      validarCadaMinutos: z.number().int().min(1).max(60).default(5),
      /** La sesión caduca tras este tiempo sin uso. */
      caducidadHoras: z.number().min(0.25).max(720).default(8),
    })
    .optional(),
  /** Variables de sesión, equivalentes a las variables globales de Velneo: `$EMPRESA` en las fórmulas. */
  sesion: z
    .object({
      variables: z.record(idVelneo, VariableSesion).default({}),
      /** Proceso que devuelve sus valores al entrar (variables con el mismo nombre). */
      inicio: idVelneo.default("FWK_SESION_INICIO"),
      /**
       * Elegir empresa al entrar (ENTRADA-Y-NAVEGACION.md §3): `proceso` devuelve en EMPRESAS las del usuario
       * (JSON [{id, nombre}]); si hay varias, el usuario elige. La elegida va a `inicio` en `variable` y queda en la
       * sesión. Solo vale una de la lista que dio Velneo.
       */
      empresas: z
        .object({
          proceso: idVelneo.default("FWK_SESION_EMPRESAS"),
          variable: idVelneo.default("EMPRESA"),
        })
        .optional(),
    })
    .optional(),
  /** Reglas de datos por tabla: aislamiento que ninguna página se puede saltar (ver ReglaDatos). */
  reglasDatos: z.record(idVelneo, ReglaDatos).optional(),
  /** Ficheros: disco del servidor y gestor documental (documentos.ts, DISCO-VIRTUAL.md). */
  documentos: Documentos.optional(),
  /** Plan de la app (IA-APP-COMPLETA.md §4): personas, módulos y páginas. El runtime lo ignora. */
  plan: PlanApp.optional(),
  /**
   * Componentes propios de esta app (IA-APP-COMPLETA.md §6): compuestos (hechos con los de serie) o HTML aislado
   * (marco sin red ni claves). Se usan con un nodo «propio». Los crea el desarrollador o la IA cuando falta algo.
   */
  componentes: z.lazy(() => z.record(idNodo, ComponentePropio)).optional(),
  /**
   * Listas reutilizables (LISTAS-OBJETO.md): una rejilla con su tabla, columnas, carga inicial obligatoria,
   * búsqueda, filtros y vistas. Las páginas la usan con un nodo «lista»; si cambia, cambia en todas.
   */
  listas: z.lazy(() => z.record(idNodo, Lista)).optional(),
  /**
   * Informes (INFORMES-DISENO.md): motor por bandas con grupos, totales y paginador propio. Se validan con su
   * esquema en el validador (informes/esquema.ts); aquí solo se guardan.
   */
  informes: z.record(idNodo, z.unknown()).optional(),
  /** Guías de usuario por rol (D2): tareas paso a paso; salen en «Ayuda» y en la guía de usuario. */
  guias: z.record(idNodo, GuiaApp).optional(),
  /** Correos que la app envía por el servidor de correo del cliente (COMUNICACIONES-APPS.md). */
  correos: CorreosApp.optional(),
  /** Contextos de datos (CONTEXTOS-DATOS.md): subconjuntos de una tabla con su perfil de campos. */
  contextos: z.record(idNodo, Contexto).optional(),
  /** Ampliación del vocabulario de negocio (dominio → pistas, campos típicos y contrarios). */
  vocabulario: z.record(idNodo, DominioVocabulario).optional(),
  /** Lógica de negocio del desarrollador: reglas que Velella tiene en cuenta al generar y revisar. */
  logica: z.array(ReglaLogica).optional(),
  /** Comandos propios: secuencias de comandos con parámetros, que se usan como uno más («Comando propio»). */
  comandos: z.lazy(() => z.record(idMayusculas, ComandoPropio)).optional(),
  /**
   * Lo que la IA pidió hacer en Velneo y el desarrollador aceptó (procesos con su JS, campos, índices…), hasta que
   * el esquema dice que ya está. Formato de esbozo (ProcesoNecesario, CambioVelneo); la revisión lo junta todo.
   */
  pendientesVelneo: z.object({ procesos: z.array(z.unknown()).default([]), cambios: z.array(z.unknown()).default([]) }).optional(),
});
export type App = z.infer<typeof App>;

// ---------------------------------------------------------------- Fuentes


export const FuenteLista = z.object({
  tipo: z.literal("lista"),
  tabla: idVelneo,
  campos: z.union([z.literal("auto"), z.array(idVelneo)]).default("auto"),
  filtros: z.array(FiltroFuente).default([]),
  orden: z.array(z.string().regex(/^-?[A-Za-z0-9_]+$/)).default([]),
  pagina: z.number().int().min(1).max(500).default(20),
  /** «Buscar primero»: no se pide nada a Velneo hasta que el usuario busca o filtra en su rejilla. */
  esperarBusqueda: z.boolean().optional(),
});

export const FuenteRegistro = z.object({
  tipo: z.literal("registro"),
  tabla: idVelneo,
  clave: ValorExpresion,
  campoClave: idVelneo.optional(),
  campos: z.union([z.literal("auto"), z.array(idVelneo)]).default("auto"),
});

/** Cómo se pregunta al usuario una variable de una búsqueda (FILTROS-REJILLA §8). */
export const PreguntaBusqueda = z
  .object({
    etiqueta: z.string().optional(),
    control: z.enum(["texto", "numero", "fecha", "fechaHora", "hora", "sino", "opciones"]).optional(),
    obligatoria: z.boolean().optional(),
    /** Fórmula con el valor inicial (p. ej. currentDate()). */
    inicial: z.string().optional(),
    opciones: z.array(z.object({ valor: z.union([z.string(), z.number()]), texto: z.string() }).strict()).optional(),
  })
  .strict();
export type PreguntaBusqueda = z.infer<typeof PreguntaBusqueda>;

export const FuenteBusqueda = z.object({
  tipo: z.literal("busqueda"),
  busqueda: idVelneo,
  /** Tabla de los registros que devuelve (la API no la dice; hasta el inspector la elige el desarrollador). */
  tabla: idVelneo.optional(),
  /** Variables FIJAS (fórmulas): nunca vienen del navegador. */
  variables: z.record(z.string(), ValorExpresion).default({}),
  /** Variables que se preguntan al usuario. Sin esto, se preguntan todas las no fijas con el control deducido. */
  preguntar: z.record(z.string(), PreguntaBusqueda).optional(),
  /** Parejas desde-hasta que se ven como un solo control. Sin esto, se deducen por el nombre. */
  rangos: z.array(z.object({ desde: z.string(), hasta: z.string(), etiqueta: z.string().optional() }).strict()).optional(),
  /** Buscar al abrir la página (si no falta ninguna obligatoria) o esperar al primer Intro. */
  buscarAlAbrir: z.boolean().default(true),
  pagina: z.number().int().min(1).max(500).default(20),
});

export const Fuente = z.discriminatedUnion("tipo", [FuenteLista, FuenteRegistro, FuenteBusqueda]);
export type Fuente = z.infer<typeof Fuente>;
export type FuenteLista = z.infer<typeof FuenteLista>;

// ---------------------------------------------------------------- Acciones

export type Accion =
  | { accion: "ejecutarProceso"; proceso: string; argumentos?: Record<string, ValorExpresion>; resultado?: string; siOk?: Accion[]; siError?: Accion[] }
  | { accion: "aviso"; tipo?: "exito" | "info" | "aviso" | "error"; texto: string }
  | { accion: "refrescar"; fuentes?: string[] }
  | { accion: "navegar"; pagina: string; parametros?: Record<string, ValorExpresion> };

export const Accion: z.ZodType<Accion> = z.lazy(() =>
  z.discriminatedUnion("accion", [
    z.object({
      accion: z.literal("ejecutarProceso"),
      // "" = todavía sin elegir: es un borrador válido (se guarda) y el validador lo señala como error.
      proceso: z.union([idVelneo, z.literal("")]),
      argumentos: z.record(idVelneo, ValorExpresion).optional(),
      resultado: idNodo.optional(),
      siOk: z.array(Accion).optional(),
      siError: z.array(Accion).optional(),
    }),
    z.object({ accion: z.literal("aviso"), tipo: z.enum(["exito", "info", "aviso", "error"]).optional(), texto: z.string() }),
    z.object({ accion: z.literal("refrescar"), fuentes: z.array(idNodo).optional() }),
    z.object({ accion: z.literal("navegar"), pagina: z.union([idNodo, z.literal("")]), parametros: z.record(z.string(), ValorExpresion).optional() }),
  ]),
) as z.ZodType<Accion>;

// ---------------------------------------------------------------- Nodos y páginas

/** Variantes visuales de `estiloSi` (los colores concretos los pone el tema; estilos por instancia: aplazado). */
export const VARIANTES = ["destacado", "exito", "aviso", "error", "apagado"] as const;
export type Variante = (typeof VARIANTES)[number];

/** `estiloSi`: lista de { condicion, variante }; gana la primera que se cumple, como en Velneo. */
export const EstiloCondicional = z.object({ condicion: z.string().min(1), variante: z.enum(VARIANTES) });
export type EstiloCondicional = z.infer<typeof EstiloCondicional>;

/**
 * Propiedades comunes de todos los nodos (CATALOGO-COMPONENTES §2):
 *   roles / rolesEdicion       → SEGURIDAD, en el servidor (sin el rol no se envía, no se piden sus datos,
 *                                 sus acciones se rechazan). Si faltan, se heredan del nodo padre / la página.
 *   visibleSi, activoSi, soloLecturaSi, obligatorioSi, estiloSi → PANTALLA (fórmulas). No son seguridad.
 */
export interface PropiedadesComunes {
  roles?: string[];
  rolesEdicion?: string[];
  visibleSi?: string;
  activoSi?: string;
  soloLecturaSi?: string;
  obligatorioSi?: string;
  estiloSi?: EstiloCondicional[];
  /** Ancho / alto en el layout que lo contiene (LIENZO.md §4). */
  tamano?: Tamano;
  /** Posición dentro de un layout «libre». */
  posicion?: Posicion;
  /**
   * Sección de una ficha ERP (formulario con disposición «erp», UX-EDITOR-Y-APP.md §2.1): «identificacion» va en la
   * fila de arriba, «importa» (por defecto) en el cuerpo y «mas» plegado en «Más datos». Fuera de una ficha ERP no hace nada.
   */
  seccion?: SeccionFicha;
}

export const SECCIONES_FICHA = ["identificacion", "importa", "mas"] as const;
export type SeccionFicha = (typeof SECCIONES_FICHA)[number];

const propiedadesComunes = {
  roles: z.array(idNodo).optional(),
  rolesEdicion: z.array(idNodo).optional(),
  visibleSi: z.string().min(1).optional(),
  activoSi: z.string().min(1).optional(),
  soloLecturaSi: z.string().min(1).optional(),
  obligatorioSi: z.string().min(1).optional(),
  estiloSi: z.array(EstiloCondicional).optional(),
  tamano: Tamano.optional(),
  posicion: Posicion.optional(),
  seccion: z.enum(SECCIONES_FICHA).optional(),
};

export interface Nodo extends PropiedadesComunes {
  id: string;
  tipo: string;
  props?: Record<string, unknown>;
  hijos?: Nodo[];
}

export const Nodo: z.ZodType<Nodo> = z.lazy(() =>
  z.object({
    id: idNodo,
    tipo: z.string().min(1),
    props: z.record(z.string(), z.unknown()).optional(),
    hijos: z.array(Nodo).optional(),
    ...propiedadesComunes,
  }),
) as z.ZodType<Nodo>;

/** Señal propia de un formulario reutilizable: la emite su código y la conecta quien lo usa. */
export const SenalFormulario = z.object({
  id: z.string().regex(/^[a-z][a-zA-Z0-9]*$/, "Empieza por minúscula; solo letras y cifras"),
  nombre: z.string().min(1),
  descripcion: z.string().optional(),
});
export type SenalFormulario = z.infer<typeof SenalFormulario>;

export const Pagina = z.object({
  id: idNodo,
  /**
   * `formulario`: formulario reutilizable (LIENZO.md §4, COMPONENTES-LOTE-V1.md §2 septies). Se guarda en
   * `formularios/<id>.json`, sin ruta (en memoria lleva `/_formulario/<id>`), no sale en el menú y se usa dentro
   * de páginas (subvista, pestaña, pila, acordeón) o se abre como objeto.
   */
  tipo: z.enum(["pagina", "formulario"]).optional(),
  /** Formulario: tabla asociada (opcional). Dentro de una ficha de esa tabla trabaja sobre el mismo registro. */
  tabla: z.string().optional(),
  /** Formulario: señales propias que emite («Al guardar», «Al elegir»…). */
  senales: z.array(SenalFormulario).optional(),
  /** Formulario: para qué sirve (lo ve quien lo usa). */
  descripcion: z.string().optional(),
  /** Ayuda para el usuario final (D2): texto y notas por componente; sale en «Ayuda» y en la guía de usuario. */
  ayuda: AyudaPagina.optional(),
  ruta: z
    .string()
    .regex(/^\/[a-z0-9\-/:_]*(\?)?$/, "ruta: empieza por / (p. ej. /articulos, /articulos/:clave o /articulo/:clave? con el parámetro opcional al final)"),
  titulo: z.string().optional(),
  /** Carpeta del editor donde está la página ("Ventas/Clientes"). Solo organiza. */
  carpeta: RutaCarpeta.optional(),
  roles: z.array(idNodo).optional(),
  /** Contextos de datos a través de los que la página mira sus tablas (uno por tabla): el servidor los aplica. */
  contextos: z.array(idNodo).optional(),
  fuentes: z.record(idNodo, Fuente).default({}),
  raiz: Nodo,
  /** Manejadores de evento de la página (como los subobjetos de un formulario de vDevelop). */
  manejadores: z.record(idMayusculas, Manejador).default({}),
  /** Conexiones de evento: control + señal → manejador. */
  conexiones: z.array(Conexion).default([]),
  /** Variables de página: duran mientras la página está abierta. */
  variables: z.record(idMayusculas, VariablePagina).default({}),
});
export type Pagina = z.infer<typeof Pagina>;

export type ElementoMenu = z.infer<typeof ElementoMenu>;
export type AccionRapida = z.infer<typeof AccionRapida>;
export type BuscadorTabla = z.infer<typeof BuscadorTabla>;


// ---------------------------------------------------------------- componentes y comandos propios (de la app)

export const TIPOS_PROPIEDAD_PROPIA = ["texto", "numero", "booleano", "formula", "fuente", "campo", "opciones", "icono"] as const;

export const PropiedadPropia = z.object({
  tipo: z.enum(TIPOS_PROPIEDAD_PROPIA),
  etiqueta: z.string().min(1),
  ayuda: z.string().optional(),
  requerida: z.boolean().default(false),
  defecto: z.union([z.string(), z.number(), z.boolean()]).optional(),
  /** opciones: los valores posibles. */
  opciones: z.array(z.string().min(1)).optional(),
  /** campo: la propiedad (de tipo fuente) de cuya tabla sale el campo. */
  deFuente: z.string().optional(),
  /** fuente (componente HTML): campos que lee de sus registros. Solo esos se piden a Velneo y se le pasan. */
  campos: z.array(z.string().regex(/^[A-Za-z0-9_]+$/)).max(60).optional(),
});
export type PropiedadPropia = z.infer<typeof PropiedadPropia>;

export const SenalPropia = z.object({
  id: z.string().regex(/^[a-z][a-zA-Z0-9]*$/, "Empieza por minúscula; solo letras y cifras"),
  nombre: z.string().min(1),
  descripcion: z.string().default(""),
  /** Compuesto: la señal de un componente de dentro que se ofrece fuera (p. ej. { nodo: "boton", senal: "alPulsar" }). */
  desde: z.object({ nodo: idNodo, senal: z.string().min(1) }).optional(),
  /** HTML: variables que trae (#NOMBRE en el manejador), en MAYÚSCULAS. */
  variables: z.array(idMayusculas).default([]),
});
export type SenalPropia = z.infer<typeof SenalPropia>;

const BasePropio = {
  nombre: z.string().min(1),
  descripcion: z.string().default(""),
  icono: z.string().optional(),
  propiedades: z.record(z.string().regex(/^[a-z][a-zA-Z0-9]*$/), PropiedadPropia).default({}),
  senales: z.array(SenalPropia).default([]),
  /** Quién lo hizo y para qué (la petición a la IA, si salió de ella). */
  origen: z.object({ tipo: z.enum(["ia", "manual"]), peticion: z.string().max(2000).optional(), fecha: z.string().optional() }).optional(),
};

export const ComponentePropio = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("compuesto"),
    ...BasePropio,
    /** Lo que se pinta: componentes de serie. {{propiedad}} en un texto se cambia por su valor. */
    contenido: Nodo,
    /** Manejadores internos (p. ej. un botón que abre otra página) y sus conexiones a componentes de dentro. */
    manejadores: z.record(idMayusculas, Manejador).default({}),
    conexiones: z.array(Conexion).default([]),
  }),
  z.object({
    tipo: z.literal("html"),
    ...BasePropio,
    /** HTML, CSS y JS del componente. Corre en un marco aislado: sin red, sin cookies ni claves, sin tocar la app. */
    html: z.string().max(200_000).default(""),
    css: z.string().max(100_000).default(""),
    js: z.string().max(200_000).default(""),
    alto: z.number().int().min(40).max(2000).default(320),
    /** Propiedad (de tipo fuente) cuyos registros recibe en vframe.datos. */
    datos: z.string().optional(),
  }),
]);
export type ComponentePropio = z.infer<typeof ComponentePropio>;

export const ParametroComando = z.object({
  tipo: DeclaracionVariable.shape.tipo,
  etiqueta: z.string().optional(),
  requerido: z.boolean().default(false),
});

export const ComandoPropio = z.object({
  nombre: z.string().min(1),
  descripcion: z.string().default(""),
  /** Entradas: variables locales que llegan con valor. */
  parametros: z.record(idMayusculas, ParametroComando).default({}),
  /** Variable local cuyo valor se devuelve a quien lo usa (opcional). */
  salida: idMayusculas.optional(),
  variables: z.record(idMayusculas, DeclaracionVariable).default({}),
  instrucciones: z.array(Instruccion).default([]),
  origen: z.object({ tipo: z.enum(["ia", "manual"]), peticion: z.string().max(2000).optional(), fecha: z.string().optional() }).optional(),
});
export type ComandoPropio = z.infer<typeof ComandoPropio>;


// ---------------------------------------------------------------- Listas reutilizables (LISTAS-OBJETO.md)

const ordenLista = z.array(z.string().regex(/^-?[A-Za-z0-9_]+$/)).default([]);
const explicacionCarga = z.string().max(120).optional();

/**
 * Cómo se carga la lista al abrirla. Obligatorio: una lista nunca pide «toda la tabla» sin decirlo.
 * - filtro: filtros con fórmulas (fechas relativas, usuario, sesión, entradas) y orden.
 * - busqueda: un objeto búsqueda de Velneo con sus variables.
 * - indice: por un índice (con el kit FWK_LISTA; sin él, se ordena y filtra por sus campos, `campos`).
 * - buscarPrimero: no pide nada hasta que el usuario busca o filtra.
 * - todo: la tabla entera, paginada (tablas pequeñas).
 */
export const CargaLista = z.discriminatedUnion("modo", [
  z.object({ modo: z.literal("filtro"), filtros: z.array(FiltroFuente).default([]), orden: ordenLista, explicacion: explicacionCarga }),
  z.object({
    modo: z.literal("busqueda"),
    busqueda: idVelneo,
    variables: z.record(z.string(), ValorExpresion).default({}),
    preguntar: z.record(z.string(), PreguntaBusqueda).optional(),
    buscarAlAbrir: z.boolean().default(true),
    explicacion: explicacionCarga,
  }),
  z.object({
    modo: z.literal("indice"),
    indice: idVelneo,
    /** Campos del índice, en orden (los pone el editor desde el esquema): sin el kit, se ordena y filtra por ellos. */
    campos: z.array(idVelneo).default([]),
    desde: ValorExpresion.optional(),
    hasta: ValorExpresion.optional(),
    invertir: z.boolean().default(false),
    explicacion: explicacionCarga,
  }),
  z.object({ modo: z.literal("buscarPrimero"), orden: ordenLista, explicacion: explicacionCarga }),
  z.object({ modo: z.literal("todo"), orden: ordenLista, explicacion: explicacionCarga }),
]);
export type CargaLista = z.infer<typeof CargaLista>;

export const ColumnaLista = z.union([
  z.string().regex(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+){0,3}$/),
  // total: el pie de la lista (importes y cantidades, UX §2.2). Mismos valores que en la rejilla, sin «fórmula».
  z.object({ campo: z.string().regex(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+){0,3}$/), titulo: z.string().optional(), ancho: z.number().optional(), total: z.enum(["suma", "media", "cuenta", "minimo", "maximo"]).optional() }),
]);

export const Lista = z.object({
  nombre: z.string().min(1),
  tabla: idVelneo,
  /** Contexto de datos de la lista: cada página que la usa mira su tabla a través de él. */
  contexto: z.string().optional(),
  descripcion: z.string().max(500).optional(),
  /** Campo clave de la tabla (para abrir la ficha de una fila). Por defecto ID. */
  campoClave: idVelneo.optional(),
  /** Parámetros que le pasa cada página que la usa: en las fórmulas de la carga, `entradas.NOMBRE`. */
  entradas: z.record(z.string().regex(/^[A-Z][A-Z0-9_]*$/), z.object({ tipo: z.enum(["texto", "numero", "fecha", "booleano"]).default("texto"), obligatoria: z.boolean().default(false), nombre: z.string().optional() })).default({}),
  columnas: z.array(ColumnaLista).min(1),
  carga: CargaLista,
  /** Búsqueda rápida (caja sobre la rejilla) en estos campos. */
  buscar: z.array(idVelneo).default([]),
  /** Filtros que el usuario tiene a mano (el control sale del tipo del campo). */
  filtros: z.array(idVelneo).default([]),
  /** Pestañas sobre la lista, cada una con su carga. */
  vistas: z.array(z.object({ id: idNodo, nombre: z.string().min(1), carga: CargaLista, roles: z.array(z.string()).optional() })).default([]),
  fila: z
    .object({
      /** Página (ficha) que se abre al pulsar «Abrir» o con doble clic, con la clave de la fila. */
      abrir: idNodo.optional(),
      seleccion: z.enum(["ninguna", "una", "varias"]).optional(),
      exportar: z.boolean().optional(),
    })
    .default({}),
  pagina: z.number().int().min(5).max(500).default(50),
  /** Última medida de la carga inicial hecha en el editor (cuántos registros trae y cuánto tardó). */
  medida: z.object({ registros: z.number(), exacto: z.boolean().default(true), ms: z.number(), fecha: z.string() }).optional(),
  origen: z.object({ tipo: z.enum(["manual", "plantilla", "ia"]), peticion: z.string().optional() }).optional(),
});
export type Lista = z.infer<typeof Lista>;

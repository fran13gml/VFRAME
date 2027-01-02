/**
 * Piezas que el desarrollador pega en Velneo (DISCO-VIRTUAL.md §9, PLAN-VERSION-INTERNA.md §2). Todo lo que Velella
 * necesita en el servidor se entrega como script JavaScript listo para pegar, con la configuración de la app ya
 * escrita, y con la guía de las tablas que hay que crear a mano, campo a campo.
 */
import type { Documentos } from "../documentos.js";
import { PIEZAS_VELNEO } from "./piezas.generado.js";

export { PIEZAS_VELNEO };

export interface PiezaVelneo {
  /** Nombre del fichero a pegar (FWK_DISCO.js). */
  nombre: string;
  contenido: string;
}

/**
 * FWK_DISCO.js con la lista blanca de carpetas de la app. La senda física de cada carpeta la sabe vAdmin, no Velella:
 * se rellena con `sendas` si se conoce y, si no, se deja una marca bien visible para escribirla.
 */
export function scriptDisco(documentos: Documentos | undefined, sendas: Record<string, string> = {}): PiezaVelneo {
  const base = PIEZAS_VELNEO["FWK_DISCO.js"]!;
  const carpetas = new Set<string>();
  for (const d of Object.values(documentos?.destinos ?? {})) if (d.tipo === "disco") for (const c of Object.keys(d.carpetas)) carpetas.add(c);
  if (!carpetas.size) return { nombre: "FWK_DISCO.js", contenido: base };
  const filas = [...carpetas].map((c) => `  ${c}: ${JSON.stringify(sendas[c] ?? `/opt/velneo/${c}`)}${sendas[c] ? "" : " // ← senda física de la carpeta compartida en vAdmin"}`);
  const bloque = `var CARPETAS = {\n${filas.join(",\n")}\n};`;
  const contenido = base.replace(/var CARPETAS = \{[\s\S]*?\n\};/, bloque);
  return { nombre: "FWK_DISCO.js", contenido };
}

/** Un campo de una tabla que hay que crear a mano en vDevelop. */
export interface CampoTablaVelneo {
  id: string;
  nombre: string;
  tipo: string;
  notas?: string;
}

/** FWK_DISCO_TMP: la tabla de paso de los ficheros (sondeo 9: tipos comprobados contra la API real). */
export const TABLA_FWK_DISCO_TMP: { id: string; nombre: string; campos: CampoTablaVelneo[]; indices: { id: string; tipo: string; partes: string[] }[]; notas: string[] } = {
  id: "FWK_DISCO_TMP",
  nombre: "Ficheros en tránsito (Velella)",
  campos: [
    { id: "ID", nombre: "Código", tipo: "Numérico, autonumérico (clave primaria)" },
    { id: "TOKEN", nombre: "Token", tipo: "Alfa 256, longitud 40", notas: "No uses Alfa 40/64: pasan a mayúsculas y el token no casaría" },
    { id: "NAME", nombre: "Nombre del fichero", tipo: "Alfa UTF-8, longitud 255", notas: "Alfa 128 no admite «_»" },
    { id: "FICHERO", nombre: "Fichero", tipo: "Objeto binario" },
    { id: "ALT_TIM", nombre: "Alta", tipo: "Fecha/hora", notas: "Contenido inicial: ahora (la purga borra lo de más de una hora)" },
  ],
  indices: [{ id: "TOKEN", tipo: "Clave única", partes: ["TOKEN"] }],
  notas: ["En el proyecto de datos, NO en memoria (tiene que durar entre llamadas)", "Perfil de la ruta de la API: alta, lectura y baja"],
};

/** Pasos para crear la tabla, uno por línea (para las tareas de Velneo y la guía). */
export function pasosTabla(t: typeof TABLA_FWK_DISCO_TMP): string[] {
  return [
    `En vDevelop, proyecto de datos: nueva tabla ${t.id} («${t.nombre}»). ${t.notas[0]}`,
    ...t.campos.map((c) => `Campo ${c.id} («${c.nombre}»): ${c.tipo}${c.notas ? `. ${c.notas}` : ""}`),
    ...t.indices.map((i) => `Índice ${i.id}: ${i.tipo}, partes: ${i.partes.join(", ")}. Imprescindible`),
    "Marca «Acceso web» en la tabla",
    ...t.notas.slice(1),
  ];
}

/** Pasos para el proceso JavaScript FWK_DISCO. */
export function pasosProcesoDisco(documentos: Documentos | undefined): string[] {
  const carpetas = Object.values(documentos?.destinos ?? {}).flatMap((d) => (d.tipo === "disco" ? Object.keys(d.carpetas) : []));
  return [
    "En vAdmin › Disco › Carpetas compartidas: una carpeta propia para los documentos" + (carpetas.length ? ` (${carpetas.join(", ")})` : "") + ", sin «Crear instancias» ni «Destino copias». Nunca la carpeta de las instancias",
    "En vDevelop, en el proyecto que ve FWK_DISCO_TMP: fichero de script FWK_DISCO.js. Pega el que da Velella (botón «Descargar FWK_DISCO.js»)",
    "En el script, revisa CARPETAS: cada carpeta con la senda física que tiene en vAdmin",
    "Proceso FWK_DISCO de tipo JavaScript apuntando a ese fichero: sin origen, sin salida, «Acceso web» marcado y sin estilo privado",
    "Variables locales del proceso, no privadas: OPERACION, RUTA, DESTINO, TOKEN, RESULTADO, ERROR (alfa) y MAXIMO (numérica)",
    "El usuario del sistema con el que corre vServer necesita leer y escribir en esas sendas",
    "Perfil de la ruta de la API: permite ejecutar FWK_DISCO",
  ];
}

// ---------------------------------------------------------------- login contra la tabla de usuarios (VELNEO-LOGIN-PROCESOS.md)

/** Dónde está cada cosa de los usuarios en la solución. Por defecto, vERP (USR_M). */
export interface ConfigLogin {
  /** idRef de la tabla de usuarios: «alias del proyecto de datos/USR_M». */
  tabla: string;
  indiceUsuario: string;
  indiceId: string;
  campoId: string;
  campoNombre: string;
  campoClave: string;
  /** auto · claro · un algoritmo de theApp.calculateHash (Sha2_256…). */
  modoClave: string;
}

export const LOGIN_VERP: ConfigLogin = { tabla: "verp_dat/USR_M", indiceUsuario: "NAME", indiceId: "ID", campoId: "ID", campoNombre: "NAME", campoClave: "PWD", modoClave: "auto" };

/** Los 7 campos FWK_* que se añaden a la tabla de usuarios (decisión de Frankie: directamente en USR_M). */
export const CAMPOS_USUARIOS: CampoTablaVelneo[] = [
  { id: "FWK_ACTIVO", nombre: "Acceso web", tipo: "Booleano", notas: "Contenido inicial: No. Sin él, el usuario no entra en las apps web" },
  { id: "FWK_METODO", nombre: "Método de acceso", tipo: "Alfa 40, longitud 16", notas: "Vacío o «velneo»: usuario y contraseña de vERP" },
  { id: "FWK_ROLES", nombre: "Roles web", tipo: "Alfa 40, longitud 128", notas: "Roles de la app separados por comas (admin,almacen); los mismos id que en la app" },
  { id: "FWK_EMPRESA", nombre: "Empresa web", tipo: "Alfa 40, longitud 16", notas: "Empresa con la que entra (variable de sesión EMPRESA). Mismo tipo que el código de empresa de vERP" },
  { id: "FWK_SUJETO", nombre: "Identidad externa", tipo: "Alfa 256, longitud 128", notas: "Para Microsoft o Google más adelante; ahora vacío" },
  { id: "FWK_INTENTOS", nombre: "Intentos fallidos", tipo: "Numérico entero", notas: "Contenido inicial: 0" },
  { id: "FWK_BLOQ_HASTA", nombre: "Bloqueado hasta", tipo: "Fecha/hora", notas: "Vacío: no bloqueado" },
];

export interface VariableProceso {
  id: string;
  tipo: "Alfa" | "Booleana" | "Numérica";
  uso: string;
}

/** Los procesos del login y sus variables locales (todas NO privadas: la API las recibe y las devuelve). */
export const PROCESOS_LOGIN: Record<"FWK_LOGIN_INICIO" | "FWK_LOGIN" | "FWK_SESION_VALIDA" | "FWK_SESION_INICIO", { que: string; variables: VariableProceso[] }> = {
  FWK_LOGIN_INICIO: { que: "qué método de acceso tiene el usuario", variables: [{ id: "USUARIO", tipo: "Alfa", uso: "entrada" }, { id: "METODO", tipo: "Alfa", uso: "salida" }] },
  FWK_LOGIN: {
    que: "comprueba usuario y contraseña",
    variables: [
      { id: "USUARIO", tipo: "Alfa", uso: "entrada" },
      { id: "CLAVE", tipo: "Alfa", uso: "entrada (el script la vacía al terminar)" },
      { id: "OK", tipo: "Booleana", uso: "salida" },
      { id: "ID_USUARIO", tipo: "Alfa", uso: "salida" },
      { id: "NOMBRE", tipo: "Alfa", uso: "salida" },
      { id: "ROLES", tipo: "Alfa", uso: "salida" },
      { id: "MENSAJE", tipo: "Alfa", uso: "salida" },
    ],
  },
  FWK_SESION_VALIDA: { que: "si el usuario de una sesión abierta sigue pudiendo entrar", variables: [{ id: "ID_USUARIO", tipo: "Alfa", uso: "entrada" }, { id: "OK", tipo: "Booleana", uso: "salida" }] },
  FWK_SESION_INICIO: { que: "los valores iniciales de las variables de sesión", variables: [{ id: "ID_USUARIO", tipo: "Alfa", uso: "entrada" }, { id: "ROL", tipo: "Alfa", uso: "entrada" }] },
};
export type ProcesoLogin = keyof typeof PROCESOS_LOGIN;

/** Los procesos que necesita una app con login (FWK_SESION_INICIO solo si declara variables de sesión). */
export function procesosLoginDe(app: { login?: unknown; sesion?: { variables?: Record<string, unknown>; inicio?: string } }): string[] {
  if (!app.login) return [];
  const hayVariables = Object.keys(app.sesion?.variables ?? {}).length > 0;
  return ["FWK_LOGIN_INICIO", "FWK_LOGIN", "FWK_SESION_VALIDA", ...(hayVariables ? [app.sesion?.inicio ?? "FWK_SESION_INICIO"] : [])];
}

/** Variables locales de un proceso del login, con las de sesión de la app en FWK_SESION_INICIO. */
export function variablesProcesoLogin(id: ProcesoLogin, variablesSesion: Record<string, { tipo?: string }> = {}): VariableProceso[] {
  const base = PROCESOS_LOGIN[id].variables;
  if (id !== "FWK_SESION_INICIO") return base;
  return [...base, ...Object.entries(variablesSesion).map(([v, d]) => ({ id: v, tipo: (d.tipo === "numero" ? "Numérica" : d.tipo === "booleano" ? "Booleana" : "Alfa") as VariableProceso["tipo"], uso: "salida (variable de sesión)" }))];
}

const cadena = (s: string) => JSON.stringify(s);

function conConfig(base: string, c: ConfigLogin): string {
  const bloque = [
    "// <<< configuración (Velella la rellena con los datos de tu app; revísala)",
    `var TABLA_USUARIOS = ${cadena(c.tabla)};   // idRef de la tabla de usuarios: «alias del proyecto de datos/USR_M»`,
    `var INDICE_USUARIO = ${cadena(c.indiceUsuario)};            // índice (clave única) por el que se busca el usuario que escribe en la web`,
    `var INDICE_ID = ${cadena(c.indiceId)};                   // índice por el código del usuario`,
    `var CAMPO_ID = ${cadena(c.campoId)};                    // código estable del usuario (lo que la web guarda en la sesión)`,
    `var CAMPO_NOMBRE = ${cadena(c.campoNombre)};              // lo que la web enseña como nombre del usuario`,
    `var CAMPO_CLAVE = ${cadena(c.campoClave)};                // contraseña de vERP`,
    `var MODO_CLAVE = ${cadena(c.modoClave)};                // auto · claro · Sha2_256 · Sha2_512 · Sha1 · Md5 … (ver claveCorrecta)`,
    "var MAX_INTENTOS = 5;                   // fallos seguidos antes de bloquear",
    "var MINUTOS_BLOQUEO = 15;",
    "// >>> fin de la configuración",
  ].join("\n");
  return base.replace(/\/\/ <<< configuración[\s\S]*?\/\/ >>> fin de la configuración/, bloque);
}

/** De dónde sale cada variable de sesión en FWK_SESION_INICIO: EMPRESA de FWK_EMPRESA, EJERCICIO del año; el resto, a rellenar. */
function bloqueVariables(variables: string[]): string {
  const filas = variables.map((v) =>
    v === "EMPRESA" ? `  EMPRESA: "FWK_EMPRESA"` : v === "EJERCICIO" ? `  EJERCICIO: function () { return new Date().getFullYear(); }` : `  ${v}: "" // ← id del campo de la tabla de usuarios de donde sale`,
  );
  return ["// <<< variables (Velella las escribe con las variables de sesión de tu app)", "// Cada variable de sesión y de dónde sale: el id de un campo de la tabla de usuarios, o una función.", "var VARIABLES = {", filas.join(",\n"), "};", "// >>> fin de las variables"].join("\n");
}

/** Los scripts del login con la configuración de la app ya escrita (solo los que necesita). */
export function scriptsLogin(app: { login?: unknown; sesion?: { variables?: Record<string, unknown>; inicio?: string } }, c: Partial<ConfigLogin> = {}): PiezaVelneo[] {
  const conf = { ...LOGIN_VERP, ...c };
  return procesosLoginDe(app).map((id) => {
    const fichero = id === (app.sesion?.inicio ?? "FWK_SESION_INICIO") && !PIEZAS_VELNEO[`${id}.js`] ? "FWK_SESION_INICIO.js" : `${id}.js`;
    let contenido = conConfig(PIEZAS_VELNEO[fichero]!, conf);
    if (fichero === "FWK_SESION_INICIO.js") contenido = contenido.replace(/\/\/ <<< variables[\s\S]*?\/\/ >>> fin de las variables/, bloqueVariables(Object.keys(app.sesion?.variables ?? {})));
    return { nombre: `${id}.js`, contenido };
  });
}

/** Pasos para los campos FWK_* en la tabla de usuarios. */
export function pasosCamposUsuarios(tabla = "USR_M"): string[] {
  return [
    `En vDevelop, proyecto de datos de vERP: abre la tabla ${tabla} y añade estos campos. Son los de Velella: no toques los de vERP`,
    ...CAMPOS_USUARIOS.map((c) => `Campo ${c.id} («${c.nombre}»): ${c.tipo}${c.notas ? `. ${c.notas}` : ""}`),
    "Al actualizar vERP a una versión nueva, comprueba que los campos FWK_* siguen ahí",
    "Tu usuario, para probar: Acceso web = Sí y Roles web = el id de un rol de la app (p. ej. admin)",
  ];
}

/** Pasos para un proceso del login. */
export function pasosProcesoLogin(id: ProcesoLogin, variablesSesion: Record<string, { tipo?: string }> = {}): string[] {
  const vars = variablesProcesoLogin(id, variablesSesion);
  return [
    `En vDevelop, proyecto de datos: fichero de script ${id}.js. Pega el que da Velella (botón «Descargar ${id}.js»)`,
    `Proceso ${id} de tipo JavaScript apuntando a ese fichero: sin origen, sin salida, «Acceso web» marcado y sin estilo privado`,
    `Variables locales, todas NO privadas: ${vars.map((v) => `${v.id} (${v.tipo.toLowerCase()}, ${v.uso})`).join(" · ")}`,
    "En vAdmin, ruta de la API: el perfil que usa el login (el del rol principal, o el de login propio) permite ejecutarlo",
    "Después: «Actualizar esquema» en Velella",
  ];
}

// ---------------------------------------------------------------- correos (COMUNICACIONES-APPS.md §3.1 y §3.2)

/** FWK_CORREO_COLA: la bandeja de salida. Tipos como los de FWK_DISCO_TMP (sondeo 9: Alfa 40 pasa a mayúsculas). */
export const TABLA_FWK_CORREO_COLA: typeof TABLA_FWK_DISCO_TMP = {
  id: "FWK_CORREO_COLA",
  nombre: "Correos de Velella (bandeja de salida)",
  campos: [
    { id: "ID", nombre: "Código", tipo: "Numérico, autonumérico (clave primaria)" },
    { id: "APP", nombre: "App", tipo: "Alfa 256, longitud 64", notas: "Id de la app de Velella (en minúsculas: no uses Alfa 40, que las pasa a mayúsculas)" },
    { id: "PLANTILLA", nombre: "Plantilla", tipo: "Alfa 256, longitud 64", notas: "Id de la plantilla en la app (mayúsculas y minúsculas importan)" },
    { id: "PARA", nombre: "Para", tipo: "Alfa UTF-8, longitud 1024", notas: "Direcciones separadas por comas" },
    { id: "CC", nombre: "CC", tipo: "Alfa UTF-8, longitud 1024" },
    { id: "CCO", nombre: "CCO", tipo: "Alfa UTF-8, longitud 1024" },
    { id: "TABLA", nombre: "Tabla del registro", tipo: "Alfa 40, longitud 64", notas: "Opcional: el registro del que sale la plantilla (PED_M)" },
    { id: "CLAVE", nombre: "Clave del registro", tipo: "Alfa UTF-8, longitud 128" },
    { id: "DATOS", nombre: "Datos", tipo: "Texto", notas: "Opcional: objeto JSON con valores sueltos (datos.X en la plantilla)" },
    { id: "ESTADO", nombre: "Estado", tipo: "Alfa 40, longitud 16", notas: "PENDIENTE · ENVIANDO · ENVIADO · ERROR · DESCARTADO" },
    { id: "INTENTOS", nombre: "Intentos", tipo: "Numérico entero", notas: "Contenido inicial: 0" },
    { id: "PROX_TIM", nombre: "Próximo intento", tipo: "Fecha/hora", notas: "Contenido inicial: ahora" },
    { id: "ERROR", nombre: "Último error", tipo: "Alfa UTF-8, longitud 512", notas: "Sin el contenido del correo" },
    { id: "ORIGEN", nombre: "Origen", tipo: "Alfa 40, longitud 16", notas: "VELNEO o WEB" },
    { id: "ALT_TIM", nombre: "Alta", tipo: "Fecha/hora", notas: "Contenido inicial: ahora" },
    { id: "ENV_TIM", nombre: "Enviado", tipo: "Fecha/hora" },
  ],
  indices: [
    { id: "ESTADO", tipo: "Normal (con repetidos)", partes: ["ESTADO", "PROX_TIM"] },
    { id: "APP", tipo: "Normal (con repetidos)", partes: ["APP", "ESTADO"] },
  ],
  notas: ["En el proyecto de datos, NO en memoria (es el registro de los correos)", "Perfil de la ruta de la API que usa el cartero (el rol de los correos): alta, lectura y modificación"],
};

/** FWK_CORREO.js con el idRef de la bandeja de salida (del inspector) o una marca bien visible para escribirlo. */
export function scriptCorreo(idRefCola: string | null | undefined): PiezaVelneo {
  const base = PIEZAS_VELNEO["FWK_CORREO.js"]!;
  const linea = idRefCola ? `var TABLA_COLA = ${JSON.stringify(idRefCola)};   // idRef de la bandeja de salida` : `var TABLA_COLA = "mi_dat/FWK_CORREO_COLA";   // ← alias de TU proyecto de datos/FWK_CORREO_COLA`;
  return { nombre: "FWK_CORREO.js", contenido: base.replace(/var TABLA_COLA = .*$/m, linea) };
}

/** Variables del proceso FWK_CORREO (todas NO privadas). */
export const VARIABLES_FWK_CORREO: VariableProceso[] = [
  ...["APP", "PLANTILLA", "PARA", "CC", "CCO", "TABLA", "CLAVE", "DATOS"].map((id) => ({ id, tipo: "Alfa" as const, uso: "entrada" })),
  { id: "ID", tipo: "Alfa", uso: "salida (la fila)" },
  { id: "ERROR", tipo: "Alfa", uso: "salida" },
];

export function pasosProcesoCorreo(app: string): string[] {
  return [
    "En vDevelop, en el proyecto de datos de FWK_CORREO_COLA: fichero de script FWK_CORREO.js. Pega el que da Velella (botón «Descargar FWK_CORREO.js»)",
    "En el script, revisa TABLA_COLA: «alias del proyecto de datos/FWK_CORREO_COLA»",
    "Proceso FWK_CORREO de tipo JavaScript apuntando a ese fichero: sin origen, sin salida y sin estilo privado",
    `Variables locales, todas NO privadas: ${VARIABLES_FWK_CORREO.map((v) => `${v.id} (${v.tipo.toLowerCase()}, ${v.uso})`).join(" · ")}`,
    `Llámalo desde un trigger o un proceso con APP = "${app}", PLANTILLA = el id de la plantilla, PARA, y TABLA y CLAVE del registro`,
    "Después: «Actualizar esquema» en Velella",
  ];
}

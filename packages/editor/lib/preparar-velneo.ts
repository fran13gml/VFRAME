/**
 * «Preparar Velneo» (NUBE-MINIMA.md §12): todo lo que la solución Velneo necesita para una app, en pasos ordenados y
 * comprobados EN VIVO contra la instancia (conexión y permisos de cada clave) y contra el esquema recién leído
 * (procesos, sus variables, tablas y campos). Cada paso que falta trae cómo hacerlo, los campos bien definidos y el
 * fichero JS para pegar. Solo estructura: no se lee ningún dato de negocio.
 */
import "server-only";
import {
  CAMPOS_USUARIOS,
  LOGIN_VERP,
  PIEZAS_VELNEO,
  PROCESOS_LOGIN,
  pasosCamposUsuarios,
  pasosProcesoDisco,
  pasosProcesoLogin,
  pasosTabla,
  procesosLoginDe,
  scriptDisco,
  scriptsLogin,
  TABLA_FWK_DISCO_TMP,
  TABLA_FWK_CORREO_COLA,
  CAMPOS_COLA_CORREO,
  VARIABLES_FWK_CORREO,
  pasosProcesoCorreo,
  scriptCorreo,
  variablesProcesoLogin,
  type CampoTablaVelneo,
  type Documentos,
  type PiezaVelneo,
  type ProcesoLogin,
} from "@velneo-builder/modelo";
import type { EsquemaLock } from "@velneo-builder/conector";
import { almacenes } from "./almacenes";
import { diagnosticarApp, type DiagnosticoApp } from "./conexion";

export type EstadoPaso = "ok" | "aviso" | "error" | "pendiente";

export interface PasoPreparar {
  id: string;
  grupo: string;
  titulo: string;
  estado: EstadoPaso;
  mensaje: string;
  /** Cómo se hace, en orden. */
  pasos?: string[];
  /** Campos de una tabla que hay que crear a mano. */
  campos?: CampoTablaVelneo[];
  /** Ficheros JS para pegar en vDevelop, con la configuración de la app. */
  ficheros?: PiezaVelneo[];
}

export interface Preparacion {
  pasos: PasoPreparar[];
  listos: number;
  total: number;
  /** Cuándo se leyó el esquema con el que se comprueba (null: nunca). */
  esquemaDe: string | null;
}

interface AppMinima {
  id?: string;
  correos?: { tabla?: string; plantillas?: Record<string, unknown> };
  roles: { id: string; nombre: string; apiKeyEnv: string }[];
  login?: { apiKeyEnv?: string };
  sesion?: { variables?: Record<string, { tipo?: string }>; inicio?: string };
  documentos?: Documentos;
}

const NOMBRE_TABLA_USUARIOS = "USR_M";

/** Los pasos, a partir del diagnóstico en vivo y del esquema. Puro (se prueba sin Velneo). */
export function pasosPreparar(app: AppMinima, esquema: EsquemaLock | null, d: DiagnosticoApp): PasoPreparar[] {
  const out: PasoPreparar[] = [];

  // 1. Conexión con la ruta de la API.
  if (d.sinEmpezar) out.push({ id: "conexion", grupo: "Conexión", titulo: "Conexión con la API de Velneo", estado: "error", mensaje: d.sinEmpezar, pasos: ["En «Probar conexión» → «Cambiar la conexión»: la dirección de la ruta Apirest instancia (https://servidor:puerto/ruta) y la clave de cada rol"] });
  else if (d.conexion) {
    const mal = d.conexion.pasos.find((p) => p.estado === "error");
    out.push({
      id: "conexion",
      grupo: "Conexión",
      titulo: "Conexión con la API de Velneo",
      estado: d.conexion.ok ? (d.certificadoSinComprobar ? "aviso" : "ok") : "error",
      mensaje: mal ? `${mal.titulo}: ${mal.mensaje}` : d.certificadoSinComprobar ? "Conecta, pero sin comprobar el certificado del vServer: vale para pruebas, nunca para producción (indica su certificado con VELNEO_CA)" : "La ruta responde y acepta la clave del rol principal",
      ...(mal ? { pasos: ["En vAdmin: la ruta «Apirest instancia» publicada, con HTTPS y la IP de este servidor permitida", "La clave de la ruta en el .env de la app (Probar conexión → Cambiar la conexión)"] } : {}),
    });
  }
  const conecta = !!d.conexion?.ok;

  // 2. Cada rol: su clave y sus permisos.
  for (const r of d.roles) out.push({ id: `rol-${r.id}`, grupo: "Roles", titulo: `Rol «${r.nombre}»`, estado: r.estado, mensaje: r.mensaje, ...(r.estado !== "ok" ? { pasos: ["En vAdmin, ruta de la API: un perfil para este rol con las tablas, procesos y búsquedas que usa la app", `Su clave en el .env de la app (${app.roles.find((x) => x.id === r.id)?.apiKeyEnv ?? "VELNEO_KEY_…"})`, "Después: «Actualizar esquema»"] } : {}) });

  // 3. Inspector de esquema.
  out.push({
    id: "inspector",
    grupo: "Piezas",
    titulo: "FWK_INSPECTOR · inspector de esquema",
    estado: esquema?.inspector ? "ok" : "pendiente",
    mensaje: esquema?.inspector ? "Instalado: Velella conoce maestros, plurales e índices" : "Sin él, Velella no sabe a qué maestro apunta cada puntero ni qué plurales hay",
    ...(esquema?.inspector
      ? {}
      : {
          pasos: [
            "En vDevelop, proyecto de datos: fichero de script FWK_INSPECTOR.js (el que da Velella) y proceso JavaScript FWK_INSPECTOR apuntando a él, con «Acceso web», sin origen y sin estilo privado",
            "Variables locales, no privadas: RESULTADO y ERROR (alfa), PARTE, TAM_PARTE y PARTES (numéricas)",
            "En vAdmin: el perfil de diseño de la ruta permite ejecutarlo",
            "Después: «Actualizar esquema»",
          ],
          ficheros: [{ nombre: "FWK_INSPECTOR.js", contenido: PIEZAS_VELNEO["FWK_INSPECTOR.js"]! }],
        }),
  });

  // 4. Login contra la tabla de usuarios (solo si la app tiene login).
  if (app.login) {
    const tabla = esquema?.tablas.find((t) => t.id === NOMBRE_TABLA_USUARIOS);
    const conf = { ...LOGIN_VERP, ...(tabla?.idRef ? { tabla: tabla.idRef } : {}) };
    const faltanCampos = tabla ? CAMPOS_USUARIOS.filter((c) => !tabla.campos.some((x) => x.id === c.id)).map((c) => c.id) : [];
    out.push({
      id: "campos-usuarios",
      grupo: "Login",
      titulo: `Campos FWK_* en ${NOMBRE_TABLA_USUARIOS}`,
      estado: !tabla ? "aviso" : faltanCampos.length ? "pendiente" : "ok",
      mensaje: !tabla
        ? `El esquema no ve la tabla ${NOMBRE_TABLA_USUARIOS}: el perfil de diseño no la lee, así que no se puede comprobar. Si aún no has creado los campos, créalos`
        : faltanCampos.length
          ? `Faltan ${faltanCampos.length === CAMPOS_USUARIOS.length ? "todos los campos" : faltanCampos.join(", ")}`
          : "Están los 7 campos",
      ...(tabla && !faltanCampos.length ? {} : { pasos: pasosCamposUsuarios(NOMBRE_TABLA_USUARIOS), campos: CAMPOS_USUARIOS }),
    });
    const scripts = scriptsLogin(app, conf);
    const sinPermiso = new Set(d.login?.faltan ?? []);
    for (const id of procesosLoginDe(app)) {
      const clave = (id in PROCESOS_LOGIN ? id : "FWK_SESION_INICIO") as ProcesoLogin;
      const pr = esquema?.procesos.find((p) => p.id === id);
      const necesarias = variablesProcesoLogin(clave, app.sesion?.variables ?? {}).map((v) => v.id);
      const faltanVars = pr ? necesarias.filter((v) => !pr.variables.some((x) => x.id === v)) : [];
      const estado: EstadoPaso = !pr ? "pendiente" : faltanVars.length ? "error" : conecta && sinPermiso.has(id) ? "error" : "ok";
      out.push({
        id: `login-${id}`,
        grupo: "Login",
        titulo: `${id} · ${PROCESOS_LOGIN[clave].que}`,
        estado,
        mensaje: !pr
          ? "No está en el esquema: créalo y «Actualizar esquema»"
          : faltanVars.length
            ? `Le faltan variables locales (o son privadas): ${faltanVars.join(", ")}`
            : conecta && sinPermiso.has(id)
              ? "Existe, pero la clave del login no lo puede ejecutar: permítelo en su perfil de vAdmin"
              : "Instalado, con sus variables y permiso",
        ...(estado === "ok" ? {} : { pasos: pasosProcesoLogin(clave, app.sesion?.variables ?? {}), ficheros: scripts.filter((s) => s.nombre === `${id}.js`) }),
      });
    }
    if (tabla && !tabla.idRef) out.push({ id: "login-tabla", grupo: "Login", titulo: "Dónde está la tabla de usuarios", estado: "aviso", mensaje: `Los scripts buscan ${conf.tabla}. Sin el inspector no se sabe el alias del proyecto de datos: revísalo en TABLA_USUARIOS de cada script` });
  }

  // 5. Documentos en el disco del servidor (solo si la app los usa).
  const doc = app.documentos;
  if (doc) {
    const tablaTmp = doc.tablaTemporal ?? TABLA_FWK_DISCO_TMP.id;
    const t = esquema?.tablas.find((x) => x.id === tablaTmp);
    const conToken = !!t?.indices.some((i) => i.id === "TOKEN");
    out.push({
      id: "tabla-temporal",
      grupo: "Documentos",
      titulo: `${tablaTmp} · ficheros en tránsito`,
      estado: t ? (conToken ? "ok" : "error") : "pendiente",
      mensaje: t ? (conToken ? "Creada, con su índice TOKEN" : "Falta el índice TOKEN (clave única)") : "Hay que crearla a mano en el proyecto de datos: tabla, campos e índice",
      ...(t && conToken ? {} : { pasos: pasosTabla({ ...TABLA_FWK_DISCO_TMP, id: tablaTmp }), campos: TABLA_FWK_DISCO_TMP.campos }),
    });
    const disco = Object.values(doc.destinos ?? {}).find((x) => x.tipo === "disco");
    if (disco && disco.tipo === "disco") {
      const proceso = disco.proceso || "FWK_DISCO";
      const hay = !!esquema?.procesos.some((p) => p.id === proceso);
      const carpetas = Object.keys(disco.carpetas);
      const vistas = new Set((esquema?.disco?.carpetas ?? []).filter((c) => c.existe && !c.instancias).map((c) => c.nombre));
      const faltan = carpetas.filter((c) => !vistas.has(c));
      out.push({
        id: "fwk-disco",
        grupo: "Documentos",
        titulo: `${proceso} · disco del servidor`,
        estado: !hay ? "pendiente" : faltan.length ? "error" : "ok",
        mensaje: !hay ? "Hay que pegar el script en un proceso JavaScript" : faltan.length ? `El script no tiene (o no encuentra) las carpetas: ${faltan.join(", ")}` : `Instalado, con las carpetas ${carpetas.join(", ")}`,
        ...(hay && !faltan.length ? {} : { pasos: pasosProcesoDisco(doc), ficheros: [scriptDisco(doc)] }),
      });
    }
  }
  // 6. Correos (solo si la app tiene plantillas): la bandeja de salida y, para Velneo, FWK_CORREO.
  if (app.correos) {
    const tablaCola = app.correos.tabla ?? TABLA_FWK_CORREO_COLA.id;
    const t = esquema?.tablas.find((x) => x.id === tablaCola);
    const faltan = t ? CAMPOS_COLA_CORREO.filter((c) => !t.campos.some((x) => x.id === c)) : [];
    out.push({
      id: "cola-correo",
      grupo: "Correos",
      titulo: `${tablaCola} · bandeja de salida de los correos`,
      estado: !t ? "pendiente" : faltan.length ? "error" : "ok",
      mensaje: !t ? "Hay que crearla a mano en el proyecto de datos: tabla, campos e índices" : faltan.length ? `Le faltan campos: ${faltan.join(", ")}` : "Creada, con todos sus campos",
      ...(t && !faltan.length ? {} : { pasos: pasosTabla({ ...TABLA_FWK_CORREO_COLA, id: tablaCola }), campos: TABLA_FWK_CORREO_COLA.campos }),
    });
    const pr = esquema?.procesos.find((p) => p.id === "FWK_CORREO");
    const faltanVars = pr ? VARIABLES_FWK_CORREO.map((v) => v.id).filter((v) => !pr.variables.some((x) => x.id === v)) : [];
    out.push({
      id: "fwk-correo",
      grupo: "Correos",
      titulo: "FWK_CORREO · poner un correo en la bandeja desde Velneo",
      // Opcional: sin él, los correos que pide la web salen igual; lo necesitan los triggers y procesos de Velneo.
      estado: !pr ? "aviso" : faltanVars.length ? "error" : "ok",
      mensaje: !pr
        ? "Para que un trigger o un proceso de Velneo envíe correos (p. ej. al dar de alta un pedido). Lo que pide la web no lo necesita. Si no ves el proceso, puede que no tenga «Acceso web»: es normal"
        : faltanVars.length
          ? `Le faltan variables locales (o son privadas): ${faltanVars.join(", ")}`
          : "Instalado, con sus variables",
      ...(pr && !faltanVars.length ? {} : { pasos: pasosProcesoCorreo(app.id ?? "mi_app"), ficheros: [scriptCorreo(t?.idRef)] }),
    });
  }
  return out;
}

/** Comprueba la app ahora mismo (conexión y claves en vivo) con el esquema guardado. */
export async function prepararVelneo(id: string): Promise<Preparacion> {
  const a = almacenes().app(id);
  const [def, esquema, d] = await Promise.all([a.definicion.cargar(), a.esquema.leer(), diagnosticarApp(id)]);
  const pasos = pasosPreparar(def.app as unknown as AppMinima, esquema, d);
  return { pasos, listos: pasos.filter((p) => p.estado === "ok").length, total: pasos.length, esquemaDe: esquema?.generado ?? null };
}

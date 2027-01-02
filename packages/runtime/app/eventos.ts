"use server";
/**
 * Comandos de servidor de los manejadores de evento (CODIGO-HIBRIDO.md §4).
 * El navegador ejecuta el manejador y, cuando llega a «Ejecutar proceso» o «Modificar variable de sesión»,
 * pide aquí esa instrucción concreta (conexión + cadena de manejadores + ruta). Solo se ejecuta si existe en la
 * definición y el rol puede ver el control (autorizarComando). Proceso y variable salen de la definición;
 * del navegador solo llegan los valores ya calculados de los argumentos.
 */
import { codigoError, mensajeError } from "@/lib/errores";
import { VelneoError } from "@velneo-builder/conector";
import {
  autorizarComando,
  caminoA,
  campoClaveDurable,
  camposLeeProcesar,
  COMANDOS_DATOS,
  compilarFormula,
  LIMITE_LOCALIZADOR,
  LOTE_PROCESAR,
  esComandoDatos,
  objetoDe,
  peticionDatos,
  peticionFilas,
  peticionProcesar,
  rolesDelCamino,
  rolPermitido,
  VARIABLE_USUARIO,
  type PeticionComando,
  type RespuestaDatos,
  type ValoresDatos, contextosDePagina,
  datosDePlantilla,
  direcciones,
  informesDeApp,
  MAXIMO_DESTINATARIOS_WEB,
  type ContextoValores,
  type Instruccion,
} from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import { ponerEnCola } from "@/lib/cartero";
import { destinoAuditoria } from "@/lib/auditoria";
import { limites, textoEspera } from "@/lib/limites";
import { ejecutarDatos, ejecutarFilas, eliminarClaves, grabarCambios, leerFichas } from "@/lib/comandos-datos";
import { buscarPagina } from "@/lib/app";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { almacenPreferencias } from "@/lib/preferencias";
import { vistaRejilla } from "@/lib/vista-rejilla";
import { cambiarVariableSesion, sesionActual } from "@/lib/sesion";
import { ejecutarBusqueda } from "@/lib/reglas";
import { clienteVelneo, reglasDe } from "@/lib/velneo";

type Primitivo = string | number | boolean | null;
export type RespuestaComando =
  | {
      ok: true;
      valor: unknown;
      variables: Record<string, unknown>;
      registros?: unknown[];
      total?: number;
      datos?: RespuestaDatos;
      pdf?: { nombre: string; base64: string };
      /** «Procesar rejilla»: fichas leídas (con su clave), si hay más y el total. */
      procesar?: { fichas: { clave: string | number; registro: Record<string, unknown> }[]; hayMas: boolean; total: number | null };
    }
  | { ok: false; mensaje: string; codigo: string | number };

const esPrimitivo = (v: unknown): v is Primitivo => v === null || ["string", "number", "boolean"].includes(typeof v);

export async function comandoServidor(
  entrada: PeticionComando & {
    pagina: string;
    argumentos?: Record<string, unknown>;
    valor?: unknown;
    datos?: ValoresDatos;
    texto?: string;
    filas?: { fuente?: unknown; claves?: unknown; valores?: Record<string, unknown> };
    /** «Procesar rejilla»: fase, fuente, claves o desplazamiento, cambios; y con «todas», dónde está el usuario. */
    procesar?: { fase?: unknown; fuente?: unknown; claves?: unknown; offset?: unknown; cambios?: unknown; eliminar?: unknown; camino?: unknown; query?: unknown };
  },
): Promise<RespuestaComando> {
  const no = (mensaje: string, codigo: string | number = "permiso"): RespuestaComando => ({ ok: false, mensaje, codigo });
  const carga = await appDeLaPeticion();
  if (!carga.ok) return no("La app tiene errores de definición", "definicion");
  const app = carga.app;
  const pagina = app.paginas.find((p) => p.id === entrada.pagina);
  if (!pagina) return no("La acción no existe en la página");
  const sesion = await sesionActual(app);
  if (!sesion) return no("Tu sesión ha caducado. Vuelve a entrar", "sesion");
  const rol = sesion.usuario.rol;
  // Usuario y sesión: dan sus valores a las reglas de datos de la app.
  const ctxReglas = { usuario: { rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre }, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria, contextosDatos: contextosDePagina(app.app, pagina) };

  const peticion: PeticionComando = {
    conexion: { control: String(entrada.conexion?.control ?? ""), senal: String(entrada.conexion?.senal ?? ""), ...(entrada.conexion?.subcontrol ? { subcontrol: String(entrada.conexion.subcontrol) } : {}) },
    cadena: Array.isArray(entrada.cadena) ? entrada.cadena.map(String) : [],
    ruta: Array.isArray(entrada.ruta) ? entrada.ruta.map((x) => (typeof x === "number" ? x : String(x))) : [],
  };
  const a = autorizarComando(pagina, rol, peticion, ["ejecutarProceso", "setSesion", "abrirObjeto", "crearManejadorObjeto", "registrarAuditoria", "modificarFilasRejilla", "eliminarFilasRejilla", "procesarRejilla", "imprimirInforme", "localizar", "enviarCorreo", ...COMANDOS_DATOS]);
  if (!a.ok) return no(a.motivo);
  const i = a.instruccion;

  if (i.cmd === "enviarCorreo") return enviarCorreoWeb(app, i, entrada.argumentos ?? {}, rol, ctxReglas);

  if (esComandoDatos(i.cmd)) {
    // Estructura de la definición; del navegador, solo los valores (saneados y solo los de la definición).
    const pd = peticionDatos(i, entrada.datos && typeof entrada.datos === "object" ? entrada.datos : {});
    if (!pd.ok) return no(pd.motivo, "valor");
    try {
      const datos = await ejecutarDatos(clienteVelneo(app, rol, ctxReglas), reglasDe(app, rol, ctxReglas), app.esquema?.tablas ?? [], pd.peticion);
      return { ok: true, valor: null, variables: {}, datos };
    } catch (e) {
      return { ok: false, mensaje: mensajeError(e, "No se pudo hablar con Velneo"), codigo: codigoError(e) ?? "error" };
    }
  }

  if (i.cmd === "localizar") {
    // Como un «Cargar lista» con la estructura de la definición; del navegador, solo lo escrito.
    const tabla = String(i.tabla ?? "");
    const t = app.esquema?.tablas.find((x) => x.id === tabla);
    const clave = campoClaveDurable(t);
    const columnas = Array.isArray(i.columnas) && i.columnas.length ? (i.columnas as string[]) : [String(i.campoBusqueda ?? "")].filter(Boolean);
    const escrito = String((entrada.datos as { texto?: unknown } | undefined)?.texto ?? "").slice(0, 200);
    const desdeBusqueda = i.origen === "busqueda";
    const variable = String(i.variableTexto ?? "");
    const pseudo = desdeBusqueda
      ? { cmd: "cargarLista", origen: "busqueda", busqueda: i.busqueda, tablaBusqueda: tabla, variables: { [variable]: "texto" }, variable: "L", limite: LIMITE_LOCALIZADOR }
      : { cmd: "cargarLista", tabla, filtros: [{ campo: i.campoBusqueda, op: "contains", valor: "texto" }], orden: i.orden ?? [], campos: [...new Set([...columnas, ...(clave ? [clave] : [])])], variable: "L", limite: LIMITE_LOCALIZADOR };
    const pd = peticionDatos(pseudo, desdeBusqueda ? { variables: { [variable]: escrito } } : { filtros: [escrito] });
    if (!pd.ok) return no(pd.motivo, "valor");
    try {
      const datos = await ejecutarDatos(clienteVelneo(app, rol, ctxReglas), reglasDe(app, rol, ctxReglas), app.esquema?.tablas ?? [], pd.peticion);
      return { ok: true, valor: null, variables: {}, datos };
    } catch (e) {
      return { ok: false, mensaje: mensajeError(e, "No se pudo buscar en Velneo"), codigo: codigoError(e) ?? "error" };
    }
  }

  if (i.cmd === "modificarFilasRejilla" || i.cmd === "eliminarFilasRejilla") {
    // Rejilla, fuente permitida y tabla, de la definición; del navegador, las claves y los valores.
    const pf = peticionFilas(pagina, i, entrada.filas && typeof entrada.filas === "object" ? entrada.filas : {});
    if (!pf.ok) return no(pf.motivo, "valor");
    try {
      const r = await ejecutarFilas(clienteVelneo(app, rol, ctxReglas), app.esquema?.tablas ?? [], pf.peticion);
      return { ok: true, valor: r.hechas, variables: {} };
    } catch (e) {
      return { ok: false, mensaje: mensajeError(e, "No se pudo grabar en Velneo"), codigo: codigoError(e) ?? "error" };
    }
  }

  if (i.cmd === "procesarRejilla") {
    // Rejilla, tabla y campos, de la definición; del navegador, claves, desplazamiento y valores de esos campos.
    const enviado = entrada.procesar && typeof entrada.procesar === "object" ? entrada.procesar : {};
    const pp = peticionProcesar(pagina, i, enviado);
    if (!pp.ok) return no(pp.motivo, "valor");
    const q = pp.peticion;
    const tablas = app.esquema?.tablas ?? [];
    const t = tablas.find((x) => x.id === q.tabla);
    const clave = campoClaveDurable(t);
    if (!clave) return no(`${q.tabla} no tiene clave durable (ID): sus fichas no se pueden procesar`, "valor");
    const quien = `${app.app.id}|${sesion.usuario.id || `rol:${rol}`}`;
    try {
      if (q.fase === "grabar") {
        // Un bloque de 500 cuenta como una escritura para el límite por usuario (como un alta masiva).
        const permiso = limites.escrituras.intentar(quien);
        if (!permiso.ok) return no(`Demasiadas escrituras seguidas. Espera ${textoEspera(permiso.esperaSegundos)}`, "limite");
        const c = clienteVelneo(app, rol, ctxReglas, { enBloque: true });
        const r = q.cambios.length ? await grabarCambios(c, tablas, q.tabla, q.cambios) : { hechas: 0 };
        const b = q.eliminar.length ? await eliminarClaves(c, tablas, q.tabla, q.eliminar) : { hechas: 0 };
        return { ok: true, valor: r.hechas + b.hechas, variables: {} };
      }
      // Campos que se leen: los #CAMPO que usa la subrama (sin navegar) y los que graba, más la clave.
      const campos = [...new Set([clave, ...camposLeeProcesar(i, (f) => { const c = compilarFormula(f); return c.ok ? c.dependencias.campos : []; })])].filter((c) => !t || t.campos.some((x) => x.id === c));
      if (q.claves) {
        const fichas = await leerFichas(clienteVelneo(app, rol, ctxReglas), tablas, q.tabla, q.claves, campos);
        return { ok: true, valor: null, variables: {}, procesar: { fichas, hayMas: false, total: fichas.length } };
      }
      // «Todas»: lo que ve el usuario en esa rejilla (vista, filtros, orden, panel), recalculado aquí.
      const camino = typeof enviado.camino === "string" ? enviado.camino.slice(0, 500) : "";
      const encontrada = buscarPagina(app, camino);
      if (!encontrada || encontrada.pagina.id !== pagina.id) return no("La página no coincide");
      const ruta = caminoA(pagina.raiz, String(i.control));
      const nodo = ruta?.at(-1);
      if (!ruta || !nodo || nodo.tipo !== "rejilla" || !rolPermitido(rolesDelCamino(pagina, ruta), rol)) return no("No tienes permiso para esa rejilla");
      const query = Object.fromEntries(
        Object.entries(enviado.query && typeof enviado.query === "object" ? (enviado.query as Record<string, unknown>) : {})
          .filter((e): e is [string, string] => typeof e[1] === "string" && !e[0].startsWith("_"))
          .slice(0, 200),
      );
      // Leer «todas» es como exportar: pocas veces por minuto (solo cuenta el primer bloque).
      if (q.offset === 0) {
        const permiso = limites.exportaciones.intentar(quien);
        if (!permiso.ok) return no(`Demasiadas lecturas masivas seguidas. Espera ${textoEspera(permiso.esperaSegundos)}`, "limite");
      }
      const vista = vistaRejilla(app, sesion, pagina, encontrada.param, nodo, query, almacenPreferencias().leerTodas(app.dir, sesion.usuario.id));
      if (!vista || vista.fuente !== q.fuente) return no("La rejilla ha cambiado de vista: vuelve a intentarlo", "valor");
      const p = await vista.leer(campos, q.offset, LOTE_PROCESAR);
      const fichas = p.registros.map((registro) => ({ clave: registro[clave] as string | number, registro })).filter((f) => typeof f.clave === "string" || typeof f.clave === "number");
      return { ok: true, valor: null, variables: {}, procesar: { fichas, hayMas: p.hayMas, total: p.total } };
    } catch (e) {
      return { ok: false, mensaje: mensajeError(e, q.fase === "grabar" ? "No se pudo grabar en Velneo" : "No se pudieron leer las fichas"), codigo: codigoError(e) ?? "error" };
    }
  }

  if (i.cmd === "registrarAuditoria") {
    // Quién y cuándo los pone el servidor; el texto, recortado. Cuenta como escritura para el límite (no se inunda el registro).
    const permiso = limites.escrituras.intentar(`${app.app.id}|${sesion.usuario.id || `rol:${rol}`}`);
    if (!permiso.ok) return no(textoEspera(permiso.esperaSegundos), "limite");
    destinoAuditoria()?.apuntar({
      fecha: new Date().toISOString(),
      app: app.app.id,
      usuario: sesion.usuario.id,
      rol,
      op: "nota",
      objeto: pagina.id,
      texto: String(entrada.texto ?? "").slice(0, 500),
      ok: true,
      ms: 0,
    });
    return { ok: true, valor: null, variables: {} };
  }

  if (i.cmd === "setSesion") {
    const v = entrada.valor;
    if (!esPrimitivo(v)) return no("Valor no válido", "valor");
    return (await cambiarVariableSesion(app, String(i.variable), v)) ? { ok: true, valor: v, variables: {} } : no(`La variable de sesión ${String(i.variable)} no está declarada`, "valor");
  }

  // Proceso o búsqueda como objeto (OBJETOS-Y-VENTANAS.md): el objeto sale de la definición; las variables, solo
  // las que existen en el esquema de Velneo (con «Set variable de objeto» las elige el manejador).
  let proceso: string;
  const args: Record<string, Primitivo> = {};
  const poner = (k: string) => {
    const v = entrada.argumentos?.[k];
    if (k !== VARIABLE_USUARIO) args[k] = esPrimitivo(v) ? v : v === undefined ? null : JSON.stringify(v);
  };
  if (i.cmd === "abrirObjeto" || i.cmd === "crearManejadorObjeto") {
    const o = objetoDe(i);
    if (o.tipo === "pagina" || !o.id) return no("Ese objeto no se ejecuta en el servidor");
    const variables = (o.tipo === "proceso" ? app.esquema?.procesos.find((x) => x.id === o.id) : app.esquema?.busquedas.find((x) => x.id === o.id))?.variables ?? [];
    for (const k of Object.keys(entrada.argumentos ?? {})) if (variables.some((v) => v.id === k)) poner(k);
    if (o.tipo === "busqueda") {
      try {
        // Una variable vacía no se envía (la búsqueda la toma como no indicada).
        const vars = Object.fromEntries(Object.entries(args).filter((e): e is [string, string | number | boolean] => e[1] !== null && e[1] !== ""));
        // Con reglas de datos, una búsqueda como objeto no se ejecuta (no se sabe de qué tabla son sus registros).
        const r = await ejecutarBusqueda(clienteVelneo(app, rol, ctxReglas), reglasDe(app, rol, ctxReglas), o.id, null, vars, { limite: 500 });
        return { ok: true, valor: null, variables: {}, registros: r.registros, total: r.total ?? r.registros.length };
      } catch (e) {
        return { ok: false, mensaje: mensajeError(e, "No se pudo ejecutar la búsqueda"), codigo: codigoError(e) ?? "error" };
      }
    }
    proceso = o.id;
  } else {
    // ejecutarProceso: solo las variables que declara la instrucción; FWK_USUARIO lo pone el servidor.
    for (const k of Object.keys((i.argumentos as Record<string, unknown> | undefined) ?? {})) poner(k);
    proceso = String(i.proceso);
  }
  const conUsuario = app.esquema?.procesos.find((p) => p.id === proceso)?.variables.some((v) => v.id === VARIABLE_USUARIO);
  if (sesion.conLogin && conUsuario) args[VARIABLE_USUARIO] = sesion.usuario.id;
  try {
    const r = await clienteVelneo(app, rol, ctxReglas).procesos.ejecutar(proceso, args);
    if (i.cmd === "imprimirInforme") return pdfDeInforme(r.variables ?? {}, String(i.variablePdf || "PDF"), proceso);
    return { ok: true, valor: r.valorRetorno ?? null, variables: r.variables ?? {} };
  } catch (e) {
    if (e instanceof VelneoError) {
      if (e.procesoEnCurso) return { ok: false, mensaje: "El proceso sigue ejecutándose en Velneo; revisa el resultado más tarde", codigo: e.status };
      return { ok: false, mensaje: mensajeError(e, "No se pudo ejecutar el proceso"), codigo: e.status };
    }
    return { ok: false, mensaje: e instanceof Error ? e.message : "No se pudo ejecutar el proceso", codigo: "error" };
  }
}

/**
 * «Enviar correo» (COMUNICACIONES-APPS.md §3.4): no envía, pone la fila en la bandeja de salida (origen WEB).
 * La plantilla sale de la definición; del navegador, solo los valores ya calculados, que aquí se revisan:
 * direcciones bien escritas (10 como mucho), datos que la plantilla usa, y que el usuario PUEDE leer el registro
 * (con sus reglas de datos) y ver el informe adjunto: nadie se manda por correo lo que no puede ver.
 */
async function enviarCorreoWeb(app: AppEnEjecucion, i: Instruccion, a: Record<string, unknown>, rol: string, ctxReglas: ContextoValores): Promise<RespuestaComando> {
  const no = (mensaje: string, codigo: string = "correo"): RespuestaComando => ({ ok: false, mensaje, codigo });
  const id = String(i.plantilla ?? "");
  const pl = app.app.correos?.plantillas[id];
  if (!pl) return no(`La plantilla de correo ${id} no existe`);
  const t = (k: string) => (typeof a[k] === "string" ? (a[k] as string) : a[k] === null || a[k] === undefined ? "" : String(a[k])).slice(0, 2000);
  let total = 0;
  try {
    for (const k of ["PARA", "CC", "CCO"]) total += direcciones(t(k), k, MAXIMO_DESTINATARIOS_WEB).length;
  } catch (e) {
    return no(e instanceof Error ? e.message : String(e), "valor");
  }
  if (!direcciones(t("PARA")).length) return no("Falta a quién se envía (Para)", "valor");
  if (total > MAXIMO_DESTINATARIOS_WEB) return no(`Como mucho ${MAXIMO_DESTINATARIOS_WEB} destinatarios en total`, "valor");
  // Datos: un objeto con valores simples, solo lo que usa la plantilla.
  let datos: Record<string, unknown> = {};
  try {
    const x = t("DATOS") ? JSON.parse(t("DATOS")) : {};
    if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error();
    const usa = new Set(datosDePlantilla(pl));
    datos = Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([k, v]) => usa.has(k) && (v === null || ["string", "number", "boolean"].includes(typeof v))));
  } catch {
    return no("Los datos del correo no valen", "valor");
  }
  const clave = t("CLAVE").trim().slice(0, 128);
  if (pl.adjunto) {
    const inf = informesDeApp(app.app)[pl.adjunto.informe];
    if (!inf || !rolPermitido(inf.roles, rol)) return no("No tienes permiso para ver el informe que va adjunto");
  }
  try {
    // El registro: que exista y que ESTE usuario lo pueda leer (clave de su rol y sus reglas de datos).
    if (pl.tabla && clave) {
      const te = app.esquema?.tablas.find((x) => x.id === pl.tabla);
      const cc = campoClaveDurable(te);
      if (!cc) return no(`No se sabe cuál es la clave de ${pl.tabla}`);
      const valor = te?.campos.find((x) => x.id === cc)?.tipo === "numero" && /^-?\d+$/.test(clave) ? Number(clave) : clave;
      await clienteVelneo(app, rol, ctxReglas).tablas.leer(pl.tabla, { partes: { [cc]: valor } }, { campos: [cc] });
    }
    const fila = await ponerEnCola(app, { plantilla: id, para: t("PARA"), cc: t("CC"), cco: t("CCO"), tabla: pl.tabla && clave ? pl.tabla : "", clave: pl.tabla ? clave : "", datos: Object.keys(datos).length ? JSON.stringify(datos) : "" });
    return { ok: true, valor: fila, variables: { ID: fila } };
  } catch (e) {
    if (e instanceof VelneoError && e.status === 404) return no("No puedes ver ese registro (o no existe)", "404");
    return { ok: false, mensaje: mensajeError(e, "No se pudo poner el correo en la bandeja de salida"), codigo: codigoError(e) ?? "error" };
  }
}

/** El PDF del informe: base64 (con o sin «data:») que empieza por %PDF; solo vuelve el PDF, no las demás variables. */
function pdfDeInforme(variables: Record<string, unknown>, variable: string, proceso: string): RespuestaComando {
  const v = variables[variable];
  if (typeof v !== "string" || !v) return { ok: false, mensaje: `El proceso ${proceso} no ha dejado el PDF en la variable ${variable}`, codigo: "informe" };
  const base64 = v.replace(/^data:[^,]*;base64,/, "").replace(/\s+/g, "");
  if (!base64.startsWith("JVBER")) return { ok: false, mensaje: `La variable ${variable} no tiene un PDF en base64`, codigo: "informe" };
  return { ok: true, valor: null, variables: {}, pdf: { nombre: `${proceso.toLowerCase()}.pdf`, base64 } };
}

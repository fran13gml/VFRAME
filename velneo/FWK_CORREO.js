// FWK_CORREO — pone un correo en la bandeja de salida de Velella (claude/COMUNICACIONES-APPS.md).
//
// NO envía nada: da de alta una fila PENDIENTE en FWK_CORREO_COLA. El cartero de Velella (el agente o el servidor
// de la app, en casa del cliente) la lee por la API, rellena la plantilla de la app y la envía por el servidor de
// correo del cliente, con reintentos. Así el desarrollador Velneo no toca la tabla a mano.
//
// Instalación (el asistente «Preparar Velneo» de Velella da estos mismos pasos):
//   - En el PROYECTO DE DATOS donde está FWK_CORREO_COLA: fichero de script FWK_CORREO.js con este contenido y
//     proceso JavaScript FWK_CORREO apuntando a él, sin origen, sin salida y sin estilo privado. «Acceso web» solo
//     si también lo vas a llamar por la API (la web de Velella escribe en la tabla directamente: no lo necesita).
//   - Variables locales, ninguna privada:
//       APP, PLANTILLA, PARA, CC, CCO, TABLA, CLAVE, DATOS (alfa, entrada) · ID, ERROR (alfa, salida).
//
// Uso, desde un trigger o un proceso (por ejemplo, el trigger «tras alta» de los pedidos):
//     Set ( APP, "pedidos" )                       ← id de la app en Velella (el de su app.json)
//     Set ( PLANTILLA, "pedidoNuevo" )             ← id de la plantilla en esa app
//     Set ( PARA, #CLT.EMAIL )                     ← direcciones separadas por comas
//     Set ( TABLA, "PED_M" )  y  Set ( CLAVE, #ID ) ← el registro del que salen los #CAMPO de la plantilla
//     Set ( DATOS, "{""total"":" + #TOT + "}" )     ← opcional: valores sueltos (datos.total en la plantilla)
//     Ejecutar proceso ( FWK_CORREO )               → ID (la fila) o ERROR
//   Si el trigger tiene una transacción abierta, la fila entra en ELLA: si el pedido no se graba, no hay correo.
//
// Escrito en ES5 (motor de scripts de Velneo). Lo marcado [VALIDAR] se comprueba en la instancia.

importClass("VRegister");

// <<< configuración (Velella la rellena con los datos de tu app; revísala)
var TABLA_COLA = "mi_dat/FWK_CORREO_COLA";   // idRef de la bandeja de salida: «alias del proyecto de datos/FWK_CORREO_COLA»
// >>> fin de la configuración

var ID_APP = /^[a-z0-9-]{1,64}$/;
var ID = /^[a-z][a-zA-Z0-9_]{0,63}$/;
var ID_TABLA = /^[A-Z][A-Z0-9_]{0,63}$/;

function texto(id) { return String(theRoot.varToString(id) || "").replace(/^\s+|\s+$/g, ""); }
function fallo(m) { throw new Error(m); }

function correoNuevo() {
  var app = texto("APP"), plantilla = texto("PLANTILLA"), para = texto("PARA");
  var tabla = texto("TABLA"), clave = texto("CLAVE"), datos = texto("DATOS");
  if (!ID_APP.test(app)) fallo("APP: el id de la app de Velella (minúsculas, números y -), el de su app.json");
  if (!ID.test(plantilla)) fallo("PLANTILLA: el id de la plantilla en la app");
  if (!para) fallo("PARA: falta a quién se envía");
  if (para.length > 1024 || texto("CC").length > 1024 || texto("CCO").length > 1024) fallo("PARA, CC y CCO: como mucho 1024 caracteres cada uno");
  if (tabla && !ID_TABLA.test(tabla)) fallo("TABLA: el id de la tabla (p. ej. PED_M)");
  if (tabla && !clave) fallo("CLAVE: con TABLA hace falta la clave del registro");
  if (datos) {
    try { var d = JSON.parse(datos); if (d === null || typeof d !== "object" || d instanceof Array) fallo("x"); }
    catch (e) { fallo("DATOS tiene que ser un objeto JSON: {\"total\": 12.5}"); }
  }

  var reg = new VRegister(theRoot);
  reg.setTable(TABLA_COLA, true);
  var ahora = new Date();
  reg.setField("APP", app);
  reg.setField("PLANTILLA", plantilla);
  reg.setField("PARA", para);
  reg.setField("CC", texto("CC"));
  reg.setField("CCO", texto("CCO"));
  reg.setField("TABLA", tabla);
  reg.setField("CLAVE", clave);
  reg.setField("DATOS", datos);
  reg.setField("ESTADO", "PENDIENTE");
  reg.setField("INTENTOS", 0);
  reg.setField("PROX_TIM", ahora);   // [VALIDAR] un Date de JavaScript se guarda en la hora local de la instancia
  reg.setField("ALT_TIM", ahora);
  reg.setField("ORIGEN", "VELNEO");

  // Dentro de la transacción de quien llama (trigger o proceso) si la hay; si no, una propia y corta.
  var propia = !theRoot.existTrans();   // [VALIDAR] que un proceso JS lanzado desde un trigger ve su transacción
  if (propia) theRoot.beginTrans("Velella correo");
  var ok = reg.addRegister();
  if (propia) { if (ok) theRoot.commitTrans(); else theRoot.rollbackTrans(); }
  if (!ok) fallo("No se pudo dar de alta en " + TABLA_COLA + " (¿existe la tabla y el idRef es el bueno?)");
  return String(reg.fieldToString("ID") || "");   // [VALIDAR] el autonumérico ya está puesto tras addRegister
}

try {
  theRoot.setVar("ID", correoNuevo());
  theRoot.setVar("ERROR", "");
} catch (e) {
  theRoot.setVar("ID", "");
  theRoot.setVar("ERROR", String(e && e.message ? e.message : e));
}

// FWK_SESION_INICIO — valores iniciales de las variables de sesión de la app
//
// Login de las apps de Velella contra la tabla de usuarios de Velneo (claude/VELNEO-LOGIN-PROCESOS.md,
// claude/VISION-PRODUCTO.md §11). Lo llama la API de instancia con la clave del login: no lo uses desde vClient.
//
// Instalación (el asistente «Preparar Velneo» de Velella da estos mismos pasos):
//   - En el PROYECTO DE DATOS: fichero de script FWK_SESION_INICIO.js con este contenido y proceso JavaScript FWK_SESION_INICIO
//     apuntando a él, con «Acceso web», sin origen, sin salida y sin estilo privado.
//   - Variables locales:
//       ID_USUARIO, ROL (alfa, entrada; ROL llega ya comprobado por Velella) y una variable de salida por cada
//       variable de sesión de la app, con el mismo nombre (EMPRESA → $EMPRESA en las fórmulas). Ninguna privada.
//   - Perfil de la ruta de la API que usa el login: permite ejecutarlo.
// Escrito en ES5 (motor de scripts de Velneo). Lo marcado [VALIDAR] se comprueba en la instancia.

importClass("VRegister");
importClass("VRegisterList");

function texto(id) { return String(theRoot.varToString(id) || ""); }

// Carga la ficha del usuario por un índice. El código es numérico en vERP: si lo parece, se busca como número.
// Los alfabéticos de USR_M suelen guardarse en mayúsculas: si no aparece tal cual, se prueba en mayúsculas.
function cargar(indice, valor) {
  var lista = new VRegisterList(theRoot);
  lista.setTable(TABLA_USUARIOS);
  var clave = /^\d+$/.test(valor) && indice === INDICE_ID ? Number(valor) : valor;
  if (lista.load(indice, [clave]) && lista.size() > 0) return lista;
  if (typeof clave === "string" && clave !== clave.toUpperCase()) {
    lista.clear();
    if (lista.load(indice, [clave.toUpperCase()]) && lista.size() > 0) return lista;
  }
  return null;
}

function rolesDe(reg) { return String(reg.fieldToString("FWK_ROLES") || "").replace(/^\s+|\s+$/g, ""); }

function bloqueado(reg) {
  if (reg.isFieldEmpty("FWK_BLOQ_HASTA")) return false;
  var hasta = reg.fieldToDateTime("FWK_BLOQ_HASTA");  // [VALIDAR] llega como Date de JavaScript
  return !!hasta && hasta.getTime && hasta.getTime() > Date.now();
}

// <<< configuración (Velella la rellena con los datos de tu app; revísala)
var TABLA_USUARIOS = "verp_dat/USR_M";   // idRef de la tabla de usuarios: «alias del proyecto de datos/USR_M»
var INDICE_USUARIO = "NAME";            // índice (clave única) por el que se busca el usuario que escribe en la web
var INDICE_ID = "ID";                   // índice por el código del usuario
var CAMPO_ID = "ID";                    // código estable del usuario (lo que la web guarda en la sesión)
var CAMPO_NOMBRE = "NAME";              // lo que la web enseña como nombre del usuario
var CAMPO_CLAVE = "PWD";                // contraseña de vERP
var MODO_CLAVE = "auto";                // auto · claro · Sha2_256 · Sha2_512 · Sha1 · Md5 … (ver claveCorrecta)
var MAX_INTENTOS = 5;                   // fallos seguidos antes de bloquear
var MINUTOS_BLOQUEO = 15;
// >>> fin de la configuración
// <<< variables (Velella las escribe con las variables de sesión de tu app)
// Cada variable de sesión y de dónde sale: el id de un campo de la tabla de usuarios, o una función.
var VARIABLES = {
  EMPRESA: "FWK_EMPRESA",
  EJERCICIO: function () { return new Date().getFullYear(); }
};
// >>> fin de las variables

function rolEsSuyo(reg, rol) {
  var lista = rolesDe(reg).toLowerCase().split(/[,;\s]+/);
  for (var i = 0; i < lista.length; i++) if (lista[i] && lista[i] === String(rol).toLowerCase()) return true;
  return false;
}

try {
  var id = texto("ID_USUARIO").replace(/^\s+|\s+$/g, "");
  var lista = id ? cargar(INDICE_ID, id) : null;
  var r = lista ? lista.readAt(0) : null;
  // Velneo también desconfía: sin usuario o con un rol que no es suyo, las variables quedan vacías.
  var vale = !!r && rolEsSuyo(r, texto("ROL"));
  for (var nombre in VARIABLES) {
    if (!VARIABLES.hasOwnProperty(nombre)) continue;
    var origen = VARIABLES[nombre];
    var valor = "";
    if (vale) valor = typeof origen === "function" ? origen(r) : origen ? r.fieldToString(origen) : "";
    theRoot.setVar(nombre, valor);  // [VALIDAR] setVar convierte el texto si la variable es numérica
  }
} catch (e) { /* variables vacías: la web entra con ellas vacías */ }

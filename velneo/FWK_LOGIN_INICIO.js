// FWK_LOGIN_INICIO — qué método de acceso tiene un usuario
//
// Login de las apps de Velella contra la tabla de usuarios de Velneo (claude/VELNEO-LOGIN-PROCESOS.md,
// claude/VISION-PRODUCTO.md §11). Lo llama la API de instancia con la clave del login: no lo uses desde vClient.
//
// Instalación (el asistente «Preparar Velneo» de Velella da estos mismos pasos):
//   - En el PROYECTO DE DATOS: fichero de script FWK_LOGIN_INICIO.js con este contenido y proceso JavaScript FWK_LOGIN_INICIO
//     apuntando a él, con «Acceso web», sin origen, sin salida y sin estilo privado.
//   - Variables locales:
//       USUARIO (alfa, entrada) · METODO (alfa, salida). Ninguna privada.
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

// Por defecto «velneo», también si el usuario no existe: así no se descubre qué usuarios hay.
theRoot.setVar("METODO", "velneo");
try {
  var usuario = texto("USUARIO").replace(/^\s+|\s+$/g, "");
  var lista = usuario ? cargar(INDICE_USUARIO, usuario) : null;
  if (lista) {
    var m = String(lista.readAt(0).fieldToString("FWK_METODO") || "").replace(/^\s+|\s+$/g, "");
    if (m) theRoot.setVar("METODO", m.toLowerCase());
  }
} catch (e) { /* cualquier fallo: «velneo», y FWK_LOGIN dirá que no */ }

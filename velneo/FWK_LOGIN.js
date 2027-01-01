// FWK_LOGIN — comprueba usuario y contraseña
//
// Login de las apps de Velella contra la tabla de usuarios de Velneo (claude/VELNEO-LOGIN-PROCESOS.md,
// claude/VISION-PRODUCTO.md §11). Lo llama la API de instancia con la clave del login: no lo uses desde vClient.
//
// Instalación (el asistente «Preparar Velneo» de Velella da estos mismos pasos):
//   - En el PROYECTO DE DATOS: fichero de script FWK_LOGIN.js con este contenido y proceso JavaScript FWK_LOGIN
//     apuntando a él, con «Acceso web», sin origen, sin salida y sin estilo privado.
//   - Variables locales:
//       USUARIO, CLAVE (alfa, entrada; CLAVE se vacía al terminar) ·
//       OK (booleana) · ID_USUARIO, NOMBRE, ROLES, MENSAJE (alfa, salida). Ninguna privada.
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

var GENERICO = "Usuario o contraseña incorrectos";

// Cálculo de un hash con el motor de Velneo (theApp.calculateHash). [VALIDAR] si el algoritmo se pasa como texto o
// con la enumeración de VApp: se prueban las dos.
function hash(algoritmo, valor) {
  try { var h = theApp.calculateHash(algoritmo, valor); if (h) return String(h).toLowerCase(); } catch (e) { /* sigue */ }
  try { if (typeof VApp !== "undefined" && VApp[algoritmo] !== undefined) return String(theApp.calculateHash(VApp[algoritmo], valor)).toLowerCase(); } catch (e2) { /* sin él */ }
  return null;
}

// Cómo guarda vERP la contraseña: en «auto» se deduce de su forma. Un hash hexadecimal se compara con el hash de lo
// escrito (nunca con lo escrito tal cual: quien conociera el hash no podría entrar con él). En claro, igualdad exacta.
var POR_LONGITUD = { 32: ["Md5", "Md4"], 40: ["Sha1"], 56: ["Sha2_224"], 64: ["Sha2_256", "Sha3_256", "Blake2s_256", "Blake2b_256"], 96: ["Sha2_384"], 128: ["Sha2_512", "Blake2b_512"] };
function claveCorrecta(guardada, escrita) {
  var g = String(guardada || "").replace(/^\s+|\s+$/g, "");
  if (!g || !escrita) return false;
  var algoritmos = MODO_CLAVE === "claro" ? [] : MODO_CLAVE !== "auto" ? [MODO_CLAVE] : (/^[0-9a-fA-F]+$/.test(g) && POR_LONGITUD[g.length]) || [];
  if (!algoritmos.length) return g === escrita;
  for (var i = 0; i < algoritmos.length; i++) if (hash(algoritmos[i], escrita) === g.toLowerCase()) return true;
  return false;
}

theRoot.setVar("OK", false);
theRoot.setVar("ID_USUARIO", "");
theRoot.setVar("NOMBRE", "");
theRoot.setVar("ROLES", "");
theRoot.setVar("MENSAJE", GENERICO);
var escrita = texto("CLAVE");
try {
  var usuario = texto("USUARIO").replace(/^\s+|\s+$/g, "");
  if (usuario && escrita) {
    // Transacción corta: se lee la ficha bloqueada para llevar la cuenta de fallos y se cierra aquí mismo.
    theRoot.beginTrans("Velella login");
    var lista = cargar(INDICE_USUARIO, usuario);
    if (lista) {
      var r = typeof lista.readLockingAt === "function" ? lista.readLockingAt(0) : lista.readAt(0);
      if (bloqueado(r)) {
        theRoot.setVar("MENSAJE", "Demasiados intentos fallidos. Prueba de nuevo en unos minutos");
      } else if (claveCorrecta(r.fieldToString(CAMPO_CLAVE), escrita)) {
        if (r.fieldToInt("FWK_INTENTOS") !== 0) { r.setField("FWK_INTENTOS", 0); r.modifyRegister(); }
        if (r.fieldToBool("FWK_ACTIVO") && rolesDe(r)) {
          theRoot.setVar("OK", true);
          theRoot.setVar("ID_USUARIO", String(r.fieldToString(CAMPO_ID)));
          theRoot.setVar("NOMBRE", String(r.fieldToString(CAMPO_NOMBRE) || r.fieldToString(CAMPO_ID)));
          theRoot.setVar("ROLES", rolesDe(r));
          theRoot.setVar("MENSAJE", "");
        } else {
          theRoot.setVar("MENSAJE", "Tu usuario no tiene acceso a la web. Pídeselo al administrador");
        }
      } else {
        var n = r.fieldToInt("FWK_INTENTOS") + 1;
        if (n >= MAX_INTENTOS) {
          r.setField("FWK_BLOQ_HASTA", new Date(Date.now() + MINUTOS_BLOQUEO * 60000));
          n = 0;
        }
        r.setField("FWK_INTENTOS", n);
        r.modifyRegister();
      }
    }
    theRoot.commitTrans();
  }
} catch (e) {
  try { if (theRoot.existTrans()) theRoot.rollbackTrans(); } catch (e2) { /* sin transacción abierta */ }
  theRoot.setVar("OK", false);
  theRoot.setVar("MENSAJE", GENERICO);
}
// Que la contraseña no vuelva en la respuesta de la API.
theRoot.setVar("CLAVE", "");

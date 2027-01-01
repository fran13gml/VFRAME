// FWK_DISCO — disco del servidor para Velella (claude/DISCO-VIRTUAL.md).
//
// Proceso JavaScript de Velneo 38 que corre en el vServer (3.er plano, lanzado por la API de instancia). Lee y escribe
// en la SENDA FÍSICA de las carpetas compartidas declaradas abajo, y pasa los ficheros a/desde la tabla FWK_DISCO_TMP,
// que la API sí sabe leer y escribir (campo objeto binario FICHERO).
//
// Instalación:
//   - Proceso JavaScript FWK_DISCO con «Acceso web», sin estilo privado y sin origen, en un proyecto que vea la tabla
//     FWK_DISCO_TMP.
//   - Variables locales (no privadas):
//       OPERACION, RUTA, DESTINO, TOKEN, RESULTADO, ERROR  (alfanuméricas)
//       MAXIMO                                              (numérica: máximo de entradas al listar; 0 = 500)
//   - Rellenar CARPETAS con las carpetas compartidas que Velella puede usar y su senda física (la de vAdmin).
//   - Permitido solo en el perfil de la ruta que usa Velella.
//
// OPERACION: carpetas · listar · atributos · bajar · subir · mover · borrar · crearDirectorio · entorno
// RUTA:      «CARPETA/sub/fichero.pdf» (empieza por el nombre de la carpeta compartida, como en el SDV)
// RESULTADO: JSON. ERROR: vacío si va bien.
//
// Seguridad: solo se toca lo que hay dentro de las carpetas de CARPETAS. Nunca rutas absolutas, «..», «\» ni
// caracteres de control: lo que pida quien llama no puede salirse de ellas. Los permisos por rol los pone Velella.
// Escrito en ES5 (motor de scripts de Velneo). Lo marcado [VALIDAR] se comprueba con el sondeo 9.

importClass("VFile");
importClass("VDir");
importClass("VRegister");
importClass("VRegisterList");

// ---------------------------------------------------------------- configuración
var CARPETAS = {
  VFRAME: "/opt/velneo/VFRAME"
};
var TABLA_TMP_ID = "FWK_DISCO_TMP";   // se busca en los proyectos que ve el proceso
var MAXIMO_LISTAR = 500;
var INDICE_TOKEN = "TOKEN";         // id del índice único por TOKEN en FWK_DISCO_TMP
var MAXIMO_BYTES = 32 * 1024 * 1024;  // lo que la API sirve de un campo objeto

// ---------------------------------------------------------------- utilidades
function texto(id) { return String(theRoot.varToString(id) || ""); }
function numero(id) { try { return Number(theRoot.varToDouble(id) || 0); } catch (e) { return 0; } }
function fallo(msg) { var e = new Error(msg); e.vframe = true; throw e; }
function fecha(d) {
  if (!d) return null;
  if (typeof d.toISOString === "function") { try { return d.toISOString(); } catch (e) { /* fecha no válida */ } }
  return String(d);
}

// ¿Es la carpeta de datos de las instancias? Allí están los proyectos (.vca, .vcd) y las bases de datos: un error de
// ruta o un borrado tocaría la solución. Se mira la senda y si hay proyectos en la raíz. [VALIDAR] con más vServers.
var instanciasVistas = {};
function esDeInstancias(senda) {
  if (instanciasVistas.hasOwnProperty(senda)) return instanciasVistas[senda];
  var si = /\/Velneo-vServer\/DataBase(\/|$)/i.test(senda);
  if (!si) {
    try {
      var d = new VDir(senda);
      if (d.exists() && d.load(["*.vca", "*.vcd", "*.vin"], VDir.FilterFiles | VDir.FilterDirs, 0)) si = d.count() > 0;
    } catch (e) { /* sin permiso para listar: lo decidirá la operación */ }
  }
  instanciasVistas[senda] = si;
  return si;
}

// «VFRAME/a/b.pdf» → { carpeta, relativa: "a/b.pdf", fisica: "/opt/velneo/VFRAME/a/b.pdf" }
function resolver(ruta, permitirRaiz) {
  var r = String(ruta || "");
  if (!r) fallo("Falta RUTA");
  if (/[\x00-\x1f\\]/.test(r)) fallo("Ruta no válida");
  if (r.charAt(0) === "/" || /^[A-Za-z]:/.test(r)) fallo("La ruta empieza por el nombre de la carpeta compartida, no por /");
  var partes = r.split("/");
  var carpeta = partes.shift();
  if (!CARPETAS.hasOwnProperty(carpeta)) fallo("Carpeta no permitida: " + carpeta);
  var limpias = [];
  for (var i = 0; i < partes.length; i++) {
    var p = partes[i];
    if (p === "") continue;
    if (p === "." || p === "..") fallo("Ruta no válida");
    limpias.push(p);
  }
  if (!limpias.length && !permitirRaiz) fallo("La ruta apunta a la carpeta, no a un fichero");
  var base = CARPETAS[carpeta].replace(/\/+$/, "");
  if (esDeInstancias(base)) fallo("La carpeta " + carpeta + " tiene ficheros de instancias de Velneo: Velella no la usa (DISCO-VIRTUAL.md §8.3)");
  var relativa = limpias.join("/");
  return { carpeta: carpeta, relativa: relativa, ruta: carpeta + (relativa ? "/" + relativa : ""), fisica: base + (relativa ? "/" + relativa : ""), base: base };
}

function indicesTmp() {
  try {
    importClass("VTableInfo");
    var lista = new VRegisterList(theRoot); lista.setTable(idRefTablaTmp());
    var info = lista.tableInfo();
    var out = [];
    for (var i = 0; i < info.indexCount(); i++) out.push(String(info.indexId(i)));
    return out;
  } catch (e) { return "no disponible: " + e.message; }
}

// Bytes de un VByteArray. En Velneo 38 no tiene size() (sondeo 9); se prueba length() y count(). [VALIDAR] cuál existe.
// Tamaño de un VByteArray. En v38 no tiene length() ni size(), y count() es el de Qt, que CUENTA APARICIONES y pide
// un argumento (sondeo 9, 2026-12-28): llamarlo sin argumento lanza «Unable to determine callable overload». Nunca se
// usa count(). Si no hay forma de saberlo, -1 y quien llama mira el tamaño del fichero en disco.
function tamano(ba) {
  var nombres = ["length", "size"];
  for (var i = 0; i < nombres.length; i++) if (typeof ba[nombres[i]] === "function") return Number(ba[nombres[i]]());
  if (typeof ba.length === "number") return ba.length;
  return -1;
}

function padreDe(fisica) { return fisica.substring(0, fisica.lastIndexOf("/")); }
function nombreDe(ruta) { return ruta.substring(ruta.lastIndexOf("/") + 1); }

function asegurarPadre(destino) {
  var padre = padreDe(destino.fisica);
  if (padre.length <= destino.base.length) return;
  var d = new VDir(destino.base);
  if (!d.mkpath(padre.substring(destino.base.length + 1))) fallo("No se pudo crear la carpeta " + padre.substring(destino.base.length + 1));
}

var tablaTmp = null;
function idRefTablaTmp() {
  if (tablaTmp) return tablaTmp;
  var p = theRoot.objectInfo().projectInfo();
  var vistos = [p];
  try { var s = p.solutionInfo().projectsInfos(); for (var a = 0; a < s.length; a++) vistos.push(s[a]); } catch (e) { /* sin solución */ }
  for (var i = 0; i < vistos.length; i++) {
    var n = vistos[i].allTableCount();
    for (var j = 0; j < n; j++) {
      var t = vistos[i].allTableInfo(j);
      if (String(t.id()) === TABLA_TMP_ID) return (tablaTmp = String(t.idRef()));
    }
  }
  fallo("No encuentro la tabla " + TABLA_TMP_ID + " desde el proyecto del proceso");
}

// Fichas de FWK_DISCO_TMP con ese TOKEN (lista cargada; vacía si no hay). Primero por el índice TOKEN; si no aparece
// (índice con otro id, o sin regenerar), recorre la tabla por la clave ID: es pequeña, solo hay transferencias en
// curso. Lee SIN bloquear: para borrar, borrarPorToken vuelve a leer bloqueando dentro de su transacción.
function fichaPorToken(token) {
  var idRef = idRefTablaTmp();
  var pistas = [];
  var lista = new VRegisterList(theRoot);
  var ok = lista.setTable(idRef);
  try {
    var cargo = lista.load(INDICE_TOKEN, [token]);
    pistas.push("índice " + INDICE_TOKEN + ": " + (cargo ? lista.size() : "no carga"));
    if (cargo && lista.size() > 0) return lista.readAt(0);
  } catch (e) { pistas.push("índice " + INDICE_TOKEN + ": " + e.message); }
  try {
    var todas = new VRegisterList(theRoot);
    todas.setTable(idRef);
    var cargoTodas = todas.load("ID", []);
    var n = cargoTodas ? todas.size() : 0;
    pistas.push("recorrido por ID: " + (cargoTodas ? n + " fichas" : "no carga"));
    for (var i = 0; i < n; i++) {
      var r = todas.readAt(i);
      if (String(r.fieldToString("TOKEN")) === token) return r;
    }
  } catch (e2) { pistas.push("recorrido: " + e2.message); }
  fallo("No hay fichero con ese TOKEN en " + TABLA_TMP_ID + " (" + (ok ? "" : "setTable falló; ") + pistas.join("; ") + ")");
}

// Borra la ficha de paso: transacción corta que se abre, bloquea, borra y se cierra aquí mismo (nunca un bloqueo
// que quede abierto mientras se escribe el disco). Si no se puede, la purga de Velella la recoge.
function borrarPorToken(token) {
  try {
    theRoot.beginTrans("VFRAME borrar ficha de paso");
    var lista = new VRegisterList(theRoot);
    lista.setTable(idRefTablaTmp());
    var ok = false;
    if (lista.load(INDICE_TOKEN, [token]) && lista.size() > 0) {
      var reg = typeof lista.readLockingAt === "function" ? lista.readLockingAt(0) : lista.readAt(0); // [VALIDAR] readLockingAt
      ok = !!reg.deleteRegister();
    }
    if (ok) theRoot.commitTrans(); else theRoot.rollbackTrans();
    return ok;
  } catch (e) {
    try { if (theRoot.existTrans()) theRoot.rollbackTrans(); } catch (e2) { /* sin transacción */ }
    return false;
  }
}

function entrada(ruta, info) {
  return {
    ruta: ruta,
    nombre: nombreDe(ruta),
    directorio: !!info.isDir(),
    soloLectura: !info.isWritable(),
    bytes: info.isDir() ? 0 : Number(info.size()),
    modificado: fecha(info.lastModified())
  };
}

// ---------------------------------------------------------------- operaciones
var OPERACIONES = {
  carpetas: function () {
    var out = [];
    for (var c in CARPETAS) {
      if (!CARPETAS.hasOwnProperty(c)) continue;
      var existe = !!new VDir(CARPETAS[c]).exists();
      out.push({ nombre: c, existe: existe, instancias: existe && esDeInstancias(CARPETAS[c]) });
    }
    return out;
  },

  listar: function () {
    var r = resolver(texto("RUTA"), true);
    var d = new VDir(r.fisica);
    if (!d.exists()) fallo("No existe: " + r.ruta);
    var maximo = numero("MAXIMO") > 0 ? Math.min(numero("MAXIMO"), 5000) : MAXIMO_LISTAR;
    d.load(VDir.FilterDirs | VDir.FilterFiles | VDir.FilterNoDotAndDotDot, VDir.SortDirsFirst | VDir.SortName | (VDir.SortIgnoreCase || 0));
    var out = [];
    var n = d.count();
    for (var i = 0; i < n && out.length < maximo; i++) {
      var info = d.entryAt(i);
      out.push(entrada(r.ruta + "/" + String(info.fileName()), info));
    }
    return { ruta: r.ruta, entradas: out, cortado: n > out.length, total: n };
  },

  atributos: function () {
    var r = resolver(texto("RUTA"), true);
    var f = new VFile(r.fisica);
    var d = new VDir(r.fisica);
    if (!f.exists() && !d.exists()) fallo("No existe: " + r.ruta);
    return entrada(r.ruta, f.info());
  },

  bajar: function () {
    var r = resolver(texto("RUTA"));
    var token = texto("TOKEN");
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(token)) fallo("TOKEN no válido");
    var f = new VFile(r.fisica);
    if (!f.exists()) fallo("No existe: " + r.ruta);
    if (f.size() > MAXIMO_BYTES) fallo("El fichero pesa " + Math.round(f.size() / 1048576) + " MB; el máximo es " + MAXIMO_BYTES / 1048576 + " MB");
    if (!f.open(VFile.OpenModeReadOnly)) fallo("No se pudo abrir: " + r.ruta);
    var bytes = f.size();
    var datos = f.readAll();
    f.close();

    var reg = new VRegister(theRoot);
    reg.setTable(idRefTablaTmp(), true);
    reg.setField("TOKEN", token);
    reg.setField("NAME", nombreDe(r.ruta));
    reg.setFieldByteArray("FICHERO", datos); // [VALIDAR] nombre exacto de la función en v38
    theRoot.beginTrans("VFRAME bajar");
    var ok = reg.addRegister();
    if (ok) theRoot.commitTrans(); else theRoot.rollbackTrans();
    if (!ok) fallo("No se pudo dar de alta en " + TABLA_TMP_ID);
    return { token: token, nombre: nombreDe(r.ruta), bytes: bytes };
  },

  subir: function () {
    var r = resolver(texto("RUTA"));
    var token = texto("TOKEN");
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(token)) fallo("TOKEN no válido");
    var reg = fichaPorToken(token);
    var datos = reg.fieldToByteArray("FICHERO"); // [VALIDAR] nombre exacto de la función en v38

    asegurarPadre(r);
    var f = new VFile(r.fisica);
    if (!f.open(VFile.OpenModeWriteOnly | VFile.OpenModeTruncate)) fallo("No se pudo escribir: " + r.ruta + " (¿permisos del usuario de vServer?)");
    var escritos = Number(f.write(datos));
    f.close();
    var esperados = tamano(datos);
    if (esperados >= 0 && escritos < esperados) { f.remove(); fallo("Escritura incompleta: " + r.ruta); }
    // Lo que hay de verdad en disco (write puede devolver -1 en algunas versiones).
    var enDisco = new VFile(r.fisica).size();
    if (escritos < 0 && enDisco <= 0) { f.remove(); fallo("Escritura incompleta: " + r.ruta); }

    var borrada = borrarPorToken(token);
    return { ruta: r.ruta, bytes: enDisco, fichaBorrada: borrada };
  },

  mover: function () {
    var origen = resolver(texto("RUTA"));
    var destino = resolver(texto("DESTINO"));
    var f = new VFile(origen.fisica);
    if (!f.exists()) fallo("No existe: " + origen.ruta);
    if (new VFile(destino.fisica).exists()) fallo("Ya existe: " + destino.ruta);
    asegurarPadre(destino);
    if (!f.rename(destino.fisica)) fallo("No se pudo mover a " + destino.ruta);
    return { ruta: destino.ruta };
  },

  borrar: function () {
    var r = resolver(texto("RUTA"));
    var f = new VFile(r.fisica);
    if (f.exists() && !f.info().isDir()) {
      if (!f.remove()) fallo("No se pudo borrar: " + r.ruta);
      return { ruta: r.ruta };
    }
    var padre = new VDir(padreDe(r.fisica));
    if (new VDir(r.fisica).exists()) {
      if (!padre.rmdir(nombreDe(r.fisica))) fallo("La carpeta no está vacía o no se puede borrar: " + r.ruta);
      return { ruta: r.ruta };
    }
    fallo("No existe: " + r.ruta);
  },

  // Diagnóstico para el sondeo 9: qué funciones existen de verdad en este vServer.
  entorno: function () {
    function tiene(o, nombres) { var r = {}; for (var i = 0; i < nombres.length; i++) r[nombres[i]] = typeof o[nombres[i]] === "function"; return r; }
    var c = null; for (var k in CARPETAS) if (CARPETAS.hasOwnProperty(k)) { c = CARPETAS[k]; break; }
    var f = new VFile(c + "/.vframe-sonda");
    return {
      VFile: tiene(f, ["exists", "open", "readAll", "write", "close", "remove", "rename", "size", "info"]),
      VDir: tiene(new VDir(c), ["exists", "load", "count", "entryAt", "mkpath", "rmdir"]),
      VFileInfo: tiene(new VDir(c).exists() ? f.info() : {}, ["fileName", "isDir", "isWritable", "size", "lastModified"]),
      VRegister: tiene(new VRegister(theRoot), ["setTable", "setField", "setFieldByteArray", "fieldToByteArray", "addRegister", "deleteRegister"]),
      VRegisterList: tiene(new VRegisterList(theRoot), ["setTable", "load", "size", "readAt"]),
      raiz: tiene(theRoot, ["beginTrans", "commitTrans", "rollbackTrans", "existTrans"]),
      constantes: { OpenModeReadOnly: VFile.OpenModeReadOnly, OpenModeWriteOnly: VFile.OpenModeWriteOnly, OpenModeTruncate: VFile.OpenModeTruncate, FilterDirs: VDir.FilterDirs, FilterFiles: VDir.FilterFiles, FilterNoDotAndDotDot: VDir.FilterNoDotAndDotDot, SortDirsFirst: VDir.SortDirsFirst },
      tablaTmp: idRefTablaTmp(),
      indicesTmp: indicesTmp(),
      VRegisterListExtra: tiene(new VRegisterList(theRoot), ["readLockingAt", "listSize"]),
      VByteArray: (function () { try { importClass("VByteArray"); return tiene(new VByteArray(), ["length", "size", "count", "toBase64"]); } catch (e) { return "no disponible: " + e.message; } })()
    };
  },

  crearDirectorio: function () {
    var r = resolver(texto("RUTA"));
    if (!new VDir(r.base).mkpath(r.relativa)) fallo("No se pudo crear: " + r.ruta);
    return { ruta: r.ruta };
  }
};

// ---------------------------------------------------------------- entrada y salida
theRoot.setVar("ERROR", "");
theRoot.setVar("RESULTADO", "");
try {
  var op = OPERACIONES[texto("OPERACION")];
  if (!op) fallo("OPERACION desconocida: " + texto("OPERACION"));
  theRoot.setVar("RESULTADO", JSON.stringify(op()));
} catch (e) {
  try { if (theRoot.existTrans()) theRoot.rollbackTrans(); } catch (e2) { /* sin transacción abierta */ }
  theRoot.setVar("ERROR", String(e && e.message ? e.message : e));
}

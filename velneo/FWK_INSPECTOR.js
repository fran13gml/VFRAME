// FWK_INSPECTOR — inspector de esquema de VFRAME (contrato 1.0, claude/INSPECTOR-ESQUEMA-CONTRATO.md).
//
// Proceso JavaScript de Velneo 38. Devuelve la ESTRUCTURA de la solución (nunca datos de negocio,
// salvo los ítems de las tablas estáticas): tablas, campos con su enlace (tabla maestra), plurales,
// subtipo de los campos objeto, índices con sus partes, búsquedas, procesos y tablas estáticas.
//
// Instalación (ver PLAN-VERSION-INTERNA.md §3):
//   - Proceso JavaScript FWK_INSPECTOR con «Acceso web» y SIN estilo privado, en un proyecto que vea
//     las tablas de la solución (el de datos o uno de aplicación que lo herede).
//   - Variables locales:
//       OPERACION          Alfanumérica   entrada: "huella" | "esquema"   (vacía = "esquema")
//       PROYECTOS          Alfanumérica   entrada: alias separados por comas; vacía = todos
//       INCLUIR_HEREDADAS  Booleana       entrada: incluir tablas de proyectos heredados (vERP…)
//       PARTE              Numérica       entrada: trozo pedido, 1..PARTES (0 o vacía = 1)
//       RESULTADO          Alfanumérica   salida: JSON (o el trozo PARTE del JSON)
//       PARTES             Numérica       salida: número total de trozos
//       ERROR              Alfanumérica   salida: texto si falla del todo; vacía si va bien
//   - Permitido solo en el perfil de DISEÑO de la ruta (el del editor), nunca en los perfiles de los roles.
//
// Escrito en ES5 (el motor de scripts de Velneo no admite let/const, flechas ni plantillas).
// Todo lo que no se puede leer va a "avisos": un fallo parcial no tumba el resultado.
// [VALIDAR] marca lo no documentado por Velneo; el resultado lleva datos crudos para comprobarlo.

var CONTRATO = "1.0";
var TAM_PARTE = 30000; // [VALIDAR] tamaño máximo de una variable de salida; si cabe más, subirlo

var avisos = [];
function aviso(codigo, objeto, mensaje) {
  avisos.push({ codigo: codigo, objeto: objeto, mensaje: String(mensaje) });
}
function intenta(codigo, objeto, fn, porDefecto) {
  try {
    return fn();
  } catch (e) {
    aviso(codigo, objeto, e);
    return porDefecto;
  }
}

// ---------- Tipos ----------
var TIPOS_TABLA = ["maestra", "historica", "submaestra", "arbolada", "extension"];
var TIPOS_INDICE = ["clave_unica", "palabras", "multiples_claves", "acepta_repetidas", "trozos_palabras"];
var TIPOS_ENLACE = [null, "maestro", "estatica", "indirecto_real", "indirecto_virtual", "singular_plural_posicion", "singular_plural_indice", "hermano_contiguo", "maestro_extension"];

function tipoSemantico(tipo, subtipo, decimales) {
  if (tipo >= 0 && tipo <= 5) return "texto";
  if (tipo === 6) return "numero";
  if (tipo === 7) return "fecha";
  if (tipo === 8) return "hora";
  if (tipo === 9) return "fechaHora";
  if (tipo === 10) return "booleano";
  if (tipo === 11) {
    if (subtipo === 0) return "imagen";
    if (subtipo === 1) return "textoLargo";
    if (subtipo === 2) return "textoEnriquecido";
    if (subtipo === 3) return "binario";
    if (subtipo === 4) return "formula";
    return "binario";
  }
  if (tipo >= 12 && tipo <= 15) return "formula";
  if (tipo === 18) return "punteroVirtual";
  return "desconocido";
}

// ---------- Proyectos ----------
function proyectosDeLaSolucion() {
  var principal = theApp.mainProjectInfo();
  var lista = intenta("SOLUCION", "", function () { return principal.solutionInfo().projectsInfos(); }, null);
  if (!lista || !lista.length) lista = [principal];
  return lista;
}

function datosProyecto(p) {
  var hereda = [];
  intenta("HERENCIA", p.alias(), function () {
    for (var i = 0; i < p.legacyProjectCount(); i++) hereda.push(String(p.legacyProjectId(i)));
  });
  return {
    alias: String(p.alias()),
    id: String(p.id()),
    nombre: String(p.name()),
    tipo: p.type() === 0 ? "datos" : "aplicacion",
    version: String(intenta("VERSION", p.alias(), function () { return p.version(); }, "")),
    guardado: String(intenta("GUARDADO", p.alias(), function () { return p.saved(); }, "")),
    historia: Number(intenta("HISTORIA", p.alias(), function () { return p.history(); }, 0)),
    hereda: hereda
  };
}

// ---------- Tablas ----------
function aliasDe(idRef) {
  var i = String(idRef).indexOf("/");
  return i < 0 ? "" : String(idRef).substring(0, i);
}

function objetoTabla(t) {
  // VObjectInfo de la tabla, para índices, partes y privacidad.
  return intenta("OBJETO_TABLA", t.idRef(), function () {
    var p = theApp.projectInfo(aliasDe(t.idRef()));
    var o = p.objectInfo(VObjectInfo.TypeTable, t.id());
    return o && !o.isNull() ? o : null;
  }, null);
}

function partesIndice(oTabla, idIndice, camposTabla) {
  // [VALIDAR] ruta TypeIndex → TypeIndexPart. Se devuelven las propiedades crudas para comprobarlo,
  // y como "campo" la primera propiedad cuyo valor es un campo de la tabla.
  if (!oTabla) return null;
  return intenta("INDICE_SIN_PARTES", oTabla.idRef() + "#" + idIndice, function () {
    var oi = oTabla.subObjectInfo(VObjectInfo.TypeIndex, idIndice);
    if (!oi || oi.isNull()) return null;
    var partes = [];
    for (var j = 0; j < oi.subObjectCount(VObjectInfo.TypeIndexPart); j++) {
      var op = oi.subObjectInfo(VObjectInfo.TypeIndexPart, j);
      var props = {};
      var campo = null;
      for (var k = 0; k < op.propertyCount(); k++) {
        var valor = String(op.propertyData(k));
        props[String(op.propertyName(k))] = valor;
        var id = valor.indexOf("/") >= 0 ? valor.substring(valor.lastIndexOf("/") + 1) : valor;
        if (campo === null && camposTabla[id]) campo = id;
      }
      partes.push({ campo: campo, propiedades: props });
    }
    return partes;
  }, null);
}

function describirTabla(t, heredada) {
  var idRef = String(t.idRef());
  var oTabla = objetoTabla(t);
  var campos = [];
  var hayCampo = {};
  for (var i = 0; i < t.fieldCount(); i++) hayCampo[String(t.fieldId(i))] = true;

  for (var n = 0; n < t.fieldCount(); n++) {
    (function (n) {
      var id = String(t.fieldId(n));
      var tipo = t.fieldType(n);
      var subtipo = tipo === 11 ? intenta("SUBTIPO_OBJETO", idRef + "." + id, function () { return t.fieldObjectType(n); }, null) : null;
      var decimales = tipo === 6 ? intenta("DECIMALES", idRef + "." + id, function () { return t.fieldDecimals(n); }, null) : null;
      var tipoEnlace = intenta("ENLACE", idRef + "." + id, function () { return t.fieldBindType(n); }, 0);
      var enlace = null;
      if (tipoEnlace) {
        var destino = intenta("ENLACE_DESTINO", idRef + "." + id, function () { return String(t.fieldBoundedTableId(n)); }, "");
        // [VALIDAR] si fieldBoundedTableId da el id o el idRef; si da el id, se completa con el alias de la tabla destino.
        if (destino && destino.indexOf("/") < 0) {
          var info = intenta("ENLACE_DESTINO_INFO", idRef + "." + id, function () { return t.fieldBoundedTableInfo(n); }, null);
          destino = info ? String(info.idRef()) : aliasDe(idRef) + "/" + destino;
        }
        enlace = { tipo: TIPOS_ENLACE[tipoEnlace] || "desconocido", tabla: destino || null, velneo: tipoEnlace };
      }
      var privado = false;
      if (oTabla) privado = !!intenta("PRIVADO_CAMPO", idRef + "." + id, function () {
        var of = oTabla.subObjectInfo(VObjectInfo.TypeField, id);
        return of && !of.isNull() && of.isPrivate();
      }, false);
      var longitud = tipo >= 0 && tipo <= 5 ? intenta("LONGITUD", idRef + "." + id, function () { return t.fieldBufferLen(n); }, null) : null;
      campos.push({
        id: id,
        nombre: String(t.fieldName(n)),
        comentarios: String(intenta("COMENTARIOS", idRef + "." + id, function () { return t.fieldComments(n); }, "")),
        tipo: tipoSemantico(tipo, subtipo, decimales),
        velneo: { tipo: tipo, subtipoObjeto: subtipo, enlace: tipoEnlace },
        longitud: longitud, // [VALIDAR] bytes del buffer frente a caracteres
        decimales: decimales,
        conSigno: tipo === 6 ? !!intenta("SIGNO", idRef + "." + id, function () { return t.fieldIsSigned(n); }, false) : null,
        min: tipo === 6 ? intenta("MIN", idRef + "." + id, function () { return t.fieldMinimumValue(n); }, null) : null,
        max: tipo === 6 ? intenta("MAX", idRef + "." + id, function () { return t.fieldMaximumValue(n); }, null) : null,
        calculado: (tipo >= 12 && tipo <= 15) || tipo === 18 || (tipo === 11 && subtipo === 4),
        privado: privado,
        enlace: enlace,
        campoPadre: intenta("CAMPO_PADRE", idRef + "." + id, function () { var p = String(t.fieldParentFieldId(n)); return p || null; }, null)
      });
    })(n);
  }

  var indices = [];
  for (var x = 0; x < t.indexCount(); x++) {
    var idIndice = String(t.indexId(x));
    indices.push({
      id: idIndice,
      nombre: String(t.indexName(x)),
      tipo: TIPOS_INDICE[t.indexType(x)] || "desconocido",
      partes: partesIndice(oTabla, idIndice, hayCampo)
    });
  }

  var plurales = [];
  intenta("PLURALES", idRef, function () {
    for (var y = 0; y < t.pluralCount(); y++) {
      var tablaPlural = String(t.pluralBoundedTableId(y));
      if (tablaPlural.indexOf("/") < 0) {
        var ip = intenta("PLURAL_INFO", idRef + "#" + t.pluralId(y), function () { return t.pluralBoundedTableInfo(y); }, null);
        tablaPlural = ip ? String(ip.idRef()) : aliasDe(idRef) + "/" + tablaPlural;
      }
      plurales.push({ id: String(t.pluralId(y)), nombre: String(t.pluralName(y)), tabla: tablaPlural, indice: String(t.pluralBoundedIndexId(y)) });
    }
  });

  // Clave para leer sin _dir: el índice ID si existe; si no, el primer índice de clave única.
  var clave = [];
  for (var c = 0; c < indices.length; c++) if (indices[c].id === "ID") clave = ["ID"];
  if (!clave.length) for (var d = 0; d < indices.length; d++) {
    if (indices[d].tipo === "clave_unica" && indices[d].partes && indices[d].partes.length === 1 && indices[d].partes[0].campo) { clave = [indices[d].partes[0].campo]; break; }
  }

  return {
    idRef: idRef,
    id: String(t.id()),
    proyecto: aliasDe(idRef),
    heredada: heredada,
    nombre: String(t.name()),
    nombreSingular: String(intenta("SINGULAR", idRef, function () { return t.singleName(); }, "")),
    tipo: TIPOS_TABLA[t.type()] || "desconocido",
    enMemoria: !!t.isInMemory(),
    privada: oTabla ? !!intenta("PRIVADA", idRef, function () { return oTabla.isPrivate(); }, false) : false,
    comentarios: String(intenta("COMENTARIOS", idRef, function () { return t.comments(); }, "")),
    clave: clave,
    campos: campos,
    indices: indices,
    plurales: plurales
  };
}

// ---------- Objetos (búsquedas, procesos, estáticas) ----------
var IO = ["ninguna", "ficha", "lista"];

function variablesDe(o, codigo) {
  var vars = [];
  intenta(codigo, o.idRef(), function () {
    for (var i = 0; i < o.subObjectCount(VObjectInfo.TypeVariable); i++) {
      var v = o.subObjectInfo(VObjectInfo.TypeVariable, i);
      vars.push({ id: String(v.id()), nombre: String(v.name()), privada: !!v.isPrivate() });
    }
  });
  return vars;
}

function recorrerObjetos(p, tipo, fn) {
  var n = intenta("OBJETOS", p.alias(), function () { return p.objectCount(tipo); }, 0);
  for (var i = 0; i < n; i++) {
    var o = intenta("OBJETO", p.alias(), function () { return p.objectInfo(tipo, i); }, null);
    if (o && !o.isNull()) intenta("OBJETO", o.idRef(), function () { fn(o); });
  }
}

// ---------- Esquema ----------
function construir(filtro, conHeredadas) {
  var proyectos = proyectosDeLaSolucion();
  var propios = {};
  for (var i = 0; i < proyectos.length; i++) propios[String(proyectos[i].alias())] = true;
  var elegidos = [];
  for (var j = 0; j < proyectos.length; j++) {
    if (!filtro.length || filtro.indexOf(String(proyectos[j].alias())) >= 0) elegidos.push(proyectos[j]);
  }

  var tablas = {};
  var vistosProyectos = {};
  var listaProyectos = [];
  function anotarProyecto(p) {
    var a = String(p.alias());
    if (vistosProyectos[a]) return;
    vistosProyectos[a] = true;
    listaProyectos.push(datosProyecto(p));
  }

  for (var k = 0; k < elegidos.length; k++) {
    var p = elegidos[k];
    anotarProyecto(p);
    var total = conHeredadas ? p.allTableCount() : p.tableCount();
    for (var m = 0; m < total; m++) {
      var t = conHeredadas ? p.allTableInfo(m) : p.tableInfo(m);
      var ref = String(t.idRef());
      if (tablas[ref]) continue;
      var heredada = !propios[aliasDe(ref)];
      if (heredada) intenta("PROYECTO_HEREDADO", aliasDe(ref), function () { anotarProyecto(theApp.projectInfo(aliasDe(ref))); });
      tablas[ref] = intenta("TABLA", ref, function () { return describirTabla(t, heredada); }, null);
    }
  }

  var busquedas = [], procesos = [], estaticas = [];
  for (var q = 0; q < elegidos.length; q++) {
    var pr = elegidos[q];
    recorrerObjetos(pr, VObjectInfo.TypeQuery, function (o) {
      busquedas.push({ idRef: String(o.idRef()), id: String(o.id()), nombre: String(o.name()), tablaSalida: String(o.outputTableIdRef()) || null, privada: !!o.isPrivate(), accesoWeb: !!o.isAccessibleFromWeb(), variables: variablesDe(o, "VARIABLES_BUSQUEDA") });
    });
    recorrerObjetos(pr, VObjectInfo.TypeProcess, function (o) {
      procesos.push({
        idRef: String(o.idRef()), id: String(o.id()), nombre: String(o.name()),
        entrada: { tipo: IO[o.inputType()] || "ninguna", tabla: String(o.inputTableIdRef()) || null },
        salida: { tipo: IO[o.outputType()] || "ninguna", tabla: String(o.outputTableIdRef()) || null },
        variables: variablesDe(o, "VARIABLES_PROCESO"),
        privado: !!o.isPrivate(), accesoWeb: !!o.isAccessibleFromWeb()
      });
    });
    recorrerObjetos(pr, VObjectInfo.TypeStaticTable, function (o) {
      var ref = String(o.idRef());
      var items = [];
      var n = theApp.staticTableItemCount(ref);
      for (var s = 0; s < n; s++) items.push({ id: String(theApp.staticTableItemId(ref, s)), nombre: String(theApp.staticTableItemName(ref, s)) });
      estaticas.push({ idRef: ref, nombre: String(o.name()), items: items });
    });
  }

  function porIdRef(a, b) { return a.idRef < b.idRef ? -1 : a.idRef > b.idRef ? 1 : 0; }
  var listaTablas = [];
  for (var r in tablas) if (tablas[r]) listaTablas.push(tablas[r]);
  listaTablas.sort(porIdRef);
  busquedas.sort(porIdRef);
  procesos.sort(porIdRef);
  estaticas.sort(porIdRef);
  listaProyectos.sort(function (a, b) { return a.alias < b.alias ? -1 : a.alias > b.alias ? 1 : 0; });

  var solucion = intenta("SOLUCION", "", function () {
    var s = theApp.mainProjectInfo().solutionInfo();
    return { nombre: String(s.name()), version: String(s.version()), build: Number(s.buildNumber()) };
  }, { nombre: "", version: "", build: 0 });

  return { solucion: solucion, proyectos: listaProyectos, tablas: listaTablas, tablasEstaticas: estaticas, busquedas: busquedas, procesos: procesos };
}

// JSON canónico: claves ordenadas, sin espacios. Es lo que se firma con la huella.
function canonico(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v === undefined ? null : v);
  if (v instanceof Array) {
    var a = [];
    for (var i = 0; i < v.length; i++) a.push(canonico(v[i]));
    return "[" + a.join(",") + "]";
  }
  var claves = [];
  for (var k in v) if (v.hasOwnProperty(k)) claves.push(k);
  claves.sort();
  var partes = [];
  for (var j = 0; j < claves.length; j++) partes.push(JSON.stringify(claves[j]) + ":" + canonico(v[claves[j]]));
  return "{" + partes.join(",") + "}";
}

// ---------- Entrada y salida ----------
function ultimoGuardado(proyectos) {
  var u = "";
  for (var i = 0; i < proyectos.length; i++) if (proyectos[i].guardado > u) u = proyectos[i].guardado;
  return u;
}

function principal() {
  var operacion = String(theRoot.varToString("OPERACION") || "esquema").toLowerCase();
  var textoProyectos = String(theRoot.varToString("PROYECTOS") || "");
  var filtro = [];
  var trozos = textoProyectos.split(",");
  for (var i = 0; i < trozos.length; i++) if (trozos[i].replace(/\s/g, "")) filtro.push(trozos[i].replace(/\s/g, ""));
  var conHeredadas = !!theRoot.varToBool("INCLUIR_HEREDADAS");
  var parte = theRoot.varToInt("PARTE") || 1;

  if (operacion !== "huella" && operacion !== "esquema") throw new Error("OPERACION debe ser 'huella' o 'esquema'");

  // v0: la huella recalcula el esquema entero (deuda: cachear si tarda más de ~1 s).
  var esquema = construir(filtro, conHeredadas);
  var huella = "sha256:" + theApp.calculateHash("Sha2_256", canonico(esquema));

  var salida;
  if (operacion === "huella") {
    var resumen = [];
    for (var p = 0; p < esquema.proyectos.length; p++) {
      var pr = esquema.proyectos[p];
      resumen.push({ alias: pr.alias, guardado: pr.guardado, historia: pr.historia });
    }
    salida = { contrato: CONTRATO, huella: huella, proyectos: resumen };
  } else {
    salida = {
      contrato: CONTRATO,
      // Fijo entre llamadas (si cambiara, los trozos de PARTE no casarían): el último guardado de los proyectos.
      generado: ultimoGuardado(esquema.proyectos),
      huella: huella,
      solucion: esquema.solucion,
      proyectos: esquema.proyectos,
      tablas: esquema.tablas,
      tablasEstaticas: esquema.tablasEstaticas,
      busquedas: esquema.busquedas,
      procesos: esquema.procesos,
      avisos: avisos
    };
  }

  var texto = JSON.stringify(salida);
  var partes = Math.max(1, Math.ceil(texto.length / TAM_PARTE));
  if (parte < 1 || parte > partes) throw new Error("PARTE fuera de rango: hay " + partes);
  theRoot.setVar("RESULTADO", texto.substring((parte - 1) * TAM_PARTE, parte * TAM_PARTE));
  theRoot.setVar("PARTES", partes);
  theRoot.setVar("ERROR", "");
}

try {
  principal();
} catch (e) {
  theRoot.setVar("RESULTADO", "");
  theRoot.setVar("PARTES", 0);
  theRoot.setVar("ERROR", String(e && e.message ? e.message : e));
}

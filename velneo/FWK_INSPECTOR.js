// FWK_INSPECTOR — inspector de esquema de Velella (contrato 1.1, claude/INSPECTOR-ESQUEMA-CONTRATO.md).
// 1.1 (2026-12-29): cada tabla trae sus triggers y sus actualizaciones (sondeo 11, HALLAZGOS-TRIGGERS.md),
//     y cada campo su contenido inicial (fórmula de Velneo).
// 1.2 (2026-12-29): más rápido.
//     - OPERACION "huella" ya no recorre las tablas: solo los proyectos (fecha de guardado e historia), en ~1 s.
//       Si no cambia, Velella no relee nada.
//     - OPERACION "esquema:N/M" describe solo el trozo N de M de las tablas (Velella pide los M trozos a la vez).
//       Los objetos (búsquedas, procesos, estáticas) van en el trozo 1. "esquema" a secas = todo, como antes.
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
//       TAM_PARTE          Numérica       entrada (opcional): caracteres por trozo; 0 = 2.000.000
//       RESULTADO          Alfanumérica   salida: JSON (o el trozo PARTE del JSON)
//       PARTES             Numérica       salida: número total de trozos
//       ERROR              Alfanumérica   salida: texto si falla del todo; vacía si va bien
//   - Permitido solo en el perfil de DISEÑO de la ruta (el del editor), nunca en los perfiles de los roles.
//
// Escrito en ES5 (vale para el motor antiguo y para el nuevo de Velneo 35+).
// En los procesos lanzados por la API de instancia, el motor nuevo NO define `theApp` (hallazgo del
// 2026-12-20): todo se alcanza desde `theRoot.objectInfo().projectInfo()`, la huella se calcula con un
// SHA-256 propio y las tablas estáticas se dejan a la API (`data/static-tables`).
// Todo lo que no se puede leer va a "avisos": un fallo parcial no tumba el resultado.
// [VALIDAR] marca lo no documentado por Velneo; el resultado lleva datos crudos para comprobarlo.

var CONTRATO = "1.2";
// Tamaño de cada trozo de RESULTADO. Se puede pedir con la variable de entrada TAM_PARTE (numérica);
// 0 = este valor. Cada trozo recorre la solución entera (≈20 s con vERP), así que conviene pocos trozos.
var TAM_PARTE_DEFECTO = 2000000; // [VALIDAR] tamaño máximo de una variable de salida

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

// ---------- Entorno ----------
var importadas = {};
function importar(clase) {
  try { importClass(clase); importadas[clase] = true; } catch (e) { importadas[clase] = String(e); }
}
importar("VObjectInfo");
importar("VTableInfo");
importar("VProjectInfo");
var APP = typeof theApp !== "undefined" ? theApp : null;

function proyectoPrincipal() {
  if (APP) return APP.mainProjectInfo();
  return theRoot.objectInfo().projectInfo();
}

// Todos los proyectos alcanzables (los de la solución y los heredados, recursivamente), por alias.
var proyectosPorAlias = null;
function buscarProyecto(alias) {
  if (!proyectosPorAlias) {
    proyectosPorAlias = {};
    var pendientes = proyectosDeLaSolucion().slice(0);
    while (pendientes.length) {
      var p = pendientes.shift();
      var a = String(p.alias());
      if (proyectosPorAlias[a]) continue;
      proyectosPorAlias[a] = p;
      intenta("HERENCIA", a, function () {
        for (var i = 0; i < p.legacyProjectCount(); i++) pendientes.push(p.legacyProjectInfo(i));
      });
    }
  }
  if (proyectosPorAlias[alias]) return proyectosPorAlias[alias];
  if (APP) return APP.projectInfo(alias);
  throw new Error("Proyecto no alcanzable: " + alias);
}

// SHA-256 en JavaScript (UTF-8, hexadecimal en minúsculas): mismo resultado que calculateHash("Sha2_256").
function sha256(texto) {
  if (APP) return String(APP.calculateHash("Sha2_256", texto));
  var utf8 = unescape(encodeURIComponent(texto));
  var K = [], H = [], primos = [], n = 2;
  while (primos.length < 64) {
    var esPrimo = true;
    for (var d = 2; d * d <= n; d++) if (n % d === 0) { esPrimo = false; break; }
    if (esPrimo) primos.push(n);
    n++;
  }
  for (var i = 0; i < 64; i++) {
    if (i < 8) H[i] = (Math.pow(primos[i], 1 / 2) * 4294967296) | 0;
    K[i] = (Math.pow(primos[i], 1 / 3) * 4294967296) | 0;
  }
  var palabras = [], lon = utf8.length * 8;
  for (var j = 0; j < utf8.length; j++) palabras[j >> 2] |= (utf8.charCodeAt(j) & 0xff) << ((3 - (j % 4)) * 8);
  palabras[lon >> 5] |= 0x80 << (24 - (lon % 32));
  palabras[(((lon + 64) >> 9) << 4) + 15] = lon;
  function rot(x, r) { return (x >>> r) | (x << (32 - r)); }
  for (var b = 0; b < palabras.length; b += 16) {
    var w = [], a = H.slice(0);
    for (var t = 0; t < 64; t++) {
      if (t < 16) w[t] = palabras[b + t] | 0;
      else {
        var s0 = rot(w[t - 15], 7) ^ rot(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rot(w[t - 2], 17) ^ rot(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var t1 = (a[7] + (rot(a[4], 6) ^ rot(a[4], 11) ^ rot(a[4], 25)) + ((a[4] & a[5]) ^ (~a[4] & a[6])) + K[t] + w[t]) | 0;
      var t2 = ((rot(a[0], 2) ^ rot(a[0], 13) ^ rot(a[0], 22)) + ((a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]))) | 0;
      a = [(t1 + t2) | 0].concat(a.slice(0, 7));
      a[4] = (a[4] + t1) | 0;
    }
    for (var h = 0; h < 8; h++) H[h] = (H[h] + a[h]) | 0;
  }
  var hex = "";
  for (var q = 0; q < 8; q++) hex += ("00000000" + (H[q] >>> 0).toString(16)).slice(-8);
  return hex;
}

// ---------- Referencias ----------
// Velneo a veces da «idProyecto/OBJETO» (p. ej. «4ek4uta3.vcd/ALM_M») en vez de «alias/OBJETO», y «/» si no hay.
function aliasDeId(idProyecto) {
  var ps = proyectosDeLaSolucion();
  for (var i = 0; i < ps.length; i++) if (String(ps[i].id()) === idProyecto) return String(ps[i].alias());
  if (proyectosPorAlias) for (var a in proyectosPorAlias) if (String(proyectosPorAlias[a].id()) === idProyecto) return a;
  return idProyecto;
}
function normalizarRef(ref) {
  var r = String(ref || "").replace("@", "/"); // las propiedades de objeto usan «idProyecto@ID»
  var i = r.indexOf("/");
  if (i < 0) return r || null;
  if (i === r.length - 1) return null;
  return aliasDeId(r.substring(0, i)) + r.substring(i);
}
function fechaISO(v) {
  if (v && typeof v.toISOString === "function") { try { return v.toISOString(); } catch (e) { /* fecha no válida */ } }
  return String(v || "");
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
  var principal = proyectoPrincipal();
  var lista = intenta("SOLUCION", "", function () { return principal.solutionInfo().projectsInfos(); }, null);
  if (!lista || !lista.length) lista = [principal];
  return lista;
}

function datosProyecto(p) {
  var hereda = [];
  intenta("HERENCIA", p.alias(), function () {
    for (var i = 0; i < p.legacyProjectCount(); i++) hereda.push(aliasDeId(String(p.legacyProjectId(i))));
  });
  return {
    alias: String(p.alias()),
    id: String(p.id()),
    nombre: String(p.name()),
    tipo: p.type() === 0 ? "datos" : "aplicacion",
    version: String(intenta("VERSION", p.alias(), function () { return p.version(); }, "")),
    guardado: fechaISO(intenta("GUARDADO", p.alias(), function () { return p.saved(); }, "")),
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
    var p = buscarProyecto(aliasDe(t.idRef()));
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

// ---------- Lógica de la tabla: triggers y actualizaciones (sondeo 11) ----------
var MAX_LINEAS_TRIGGER = 80;
var MAX_TEXTO_LINEA = 200;
function textoCorto(v) {
  var s = String(v === null || v === undefined ? "" : v);
  return s.length > MAX_TEXTO_LINEA ? s.substring(0, MAX_TEXTO_LINEA) + "…" : s;
}
function propiedadesDe(o) {
  var r = {};
  intenta("PROPIEDADES", "", function () {
    for (var k = 0; k < o.propertyCount(); k++) r[String(o.propertyName(k))] = String(o.propertyData(k));
  });
  return r;
}
// Instrucciones como texto, con su nivel. Los Rem van aparte (son la intención); las desactivadas no se ejecutan.
function lineasTrigger(o, nivel, salida, rems) {
  if (nivel > 12 || salida.length >= MAX_LINEAS_TRIGGER) return;
  var n = intenta("INSTRUCCIONES", "", function () { return o.subObjectCount(VObjectInfo.TypeInstruction); }, 0);
  for (var i = 0; i < n && salida.length < MAX_LINEAS_TRIGGER; i++) {
    var ins = intenta("INSTRUCCION", "", function () { return o.subObjectInfo(VObjectInfo.TypeInstruction, i); }, null);
    if (!ins || ins.isNull()) continue;
    var texto = String(intenta("INSTRUCCION_TEXTO", "", function () { return ins.instructionDescription(); }, "") || "");
    var props = propiedadesDe(ins);
    if (/^Rem\b/.test(texto)) {
      var c = props["Comentario (opcional)"] || texto.replace(/^Rem\s*\(\s*/, "").replace(/\s*\)\s*$/, "");
      if (c && rems.length < 20) rems.push(textoCorto(c));
      continue;
    }
    if (props["Desactivada"] === "true" || /^Libre\b/.test(texto)) continue;
    salida.push({ n: nivel, t: textoCorto(texto) });
    lineasTrigger(ins, nivel + 1, salida, rems);
  }
}
function triggersDe(oTabla, idRef) {
  var r = [];
  if (!oTabla) return r;
  var n = intenta("TRIGGERS", idRef, function () { return oTabla.subObjectCount(VObjectInfo.TypeTrigger); }, 0);
  for (var i = 0; i < n; i++) {
    var tr = intenta("TRIGGER", idRef + "#" + i, function () { return oTabla.subObjectInfo(VObjectInfo.TypeTrigger, i); }, null);
    if (!tr || tr.isNull()) continue;
    var lineas = [], rems = [];
    lineasTrigger(tr, 0, lineas, rems);
    r.push({ id: String(tr.id()), tipo: propiedadesDe(tr)["Tipo"] || "", rems: rems, lineas: lineas });
  }
  return r;
}
// Actualizaciones: «Campo enlazado» (campo de esta tabla que apunta al registro que se actualiza) y componentes
// (campo destino, Modo 0 = acumulado / 1 = absoluto, fórmula, condición).
function actualizacionesDe(oTabla, idRef) {
  var r = [];
  if (!oTabla) return r;
  var n = intenta("ACTUALIZACIONES", idRef, function () { return oTabla.subObjectCount(VObjectInfo.TypeUpdate); }, 0);
  for (var i = 0; i < n; i++) {
    var u = intenta("ACTUALIZACION", idRef + "#" + i, function () { return oTabla.subObjectInfo(VObjectInfo.TypeUpdate, i); }, null);
    if (!u || u.isNull()) continue;
    var pu = propiedadesDe(u);
    var comps = [];
    var nc = intenta("COMPONENTES", idRef + "#" + i, function () { return u.subObjectCount(VObjectInfo.TypeUpdateComponent); }, 0);
    for (var k = 0; k < nc; k++) {
      var c = intenta("COMPONENTE", idRef + "#" + i + "." + k, function () { return u.subObjectInfo(VObjectInfo.TypeUpdateComponent, k); }, null);
      if (!c || c.isNull()) continue;
      var pc = propiedadesDe(c);
      comps.push({ campo: pc["Campo"] || "", modo: pc["Modo"] || "", formula: textoCorto(pc["Fórmula"] || ""), condicion: textoCorto(pc["Condición para modificar"] || "") });
    }
    r.push({ id: String(u.id()), nombre: String(intenta("NOMBRE", idRef, function () { return u.name(); }, "")), campoEnlazado: pu["Campo enlazado"] || "", componentes: comps });
  }
  return r;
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
        enlace = { tipo: TIPOS_ENLACE[tipoEnlace] || "desconocido", tabla: normalizarRef(destino), velneo: tipoEnlace };
        // Enlace a tabla estática: fieldBoundedTableId llega vacío (sondeo 8). Se busca en las propiedades del campo.
        if (!enlace.tabla && oTabla) {
          var props = intenta("ENLACE_ESTATICA", idRef + "." + id, function () {
            var of = oTabla.subObjectInfo(VObjectInfo.TypeField, id);
            var r = {};
            if (of && !of.isNull()) for (var k = 0; k < of.propertyCount(); k++) r[String(of.propertyName(k))] = String(of.propertyData(k));
            return r;
          }, {});
          // Sondeo 8b: la propiedad «Tabla estática enlazada» vale «idProyecto@ID» (p. ej. «4ek4uta3.vcd@AGE_AVA»).
          var v = props["Tabla estática enlazada"] || "";
          if (!v) for (var nombreProp in props) if (/est[aá]tica|static/i.test(nombreProp) && props[nombreProp]) { v = props[nombreProp]; break; }
          if (v) enlace.tabla = normalizarRef(v);
          else enlace.propiedades = props; // para ver dónde lo guarda Velneo si cambia
        }
      }
      var privado = false;
      var contenidoInicial = null;
      if (oTabla) intenta("PRIVADO_CAMPO", idRef + "." + id, function () {
        var of = oTabla.subObjectInfo(VObjectInfo.TypeField, id);
        if (!of || of.isNull()) return;
        privado = !!of.isPrivate();
        // Contenido inicial del campo (fórmula, p. ej. currentDate()). [VALIDAR] nombre exacto de la propiedad.
        for (var k = 0; k < of.propertyCount(); k++) {
          if (/contenido inicial|initial/i.test(String(of.propertyName(k)))) {
            var v = String(of.propertyData(k) || "");
            if (v.replace(/\s/g, "")) contenidoInicial = v.length > 300 ? v.substring(0, 300) : v;
            break;
          }
        }
      });
      // fieldBufferLen da BYTES (sondeo 8: NAME de Alfa256 = 160); la longitud en caracteres sale del schema de la API.
      var buffer = tipo >= 0 && tipo <= 5 ? intenta("LONGITUD", idRef + "." + id, function () { return t.fieldBufferLen(n); }, null) : null;
      campos.push({
        id: id,
        nombre: String(t.fieldName(n)),
        comentarios: String(intenta("COMENTARIOS", idRef + "." + id, function () { return t.fieldComments(n); }, "")),
        tipo: tipoSemantico(tipo, subtipo, decimales),
        velneo: { tipo: tipo, subtipoObjeto: subtipo, enlace: tipoEnlace, buffer: buffer },
        longitud: null,
        decimales: decimales,
        conSigno: tipo === 6 ? !!intenta("SIGNO", idRef + "." + id, function () { return t.fieldIsSigned(n); }, false) : null,
        min: tipo === 6 ? intenta("MIN", idRef + "." + id, function () { return t.fieldMinimumValue(n); }, null) : null,
        max: tipo === 6 ? intenta("MAX", idRef + "." + id, function () { return t.fieldMaximumValue(n); }, null) : null,
        calculado: (tipo >= 12 && tipo <= 15) || tipo === 18 || (tipo === 11 && subtipo === 4),
        privado: privado,
        contenidoInicial: contenidoInicial,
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
    plurales: plurales,
    triggers: triggersDe(oTabla, idRef),
    actualizaciones: actualizacionesDe(oTabla, idRef)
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
function construir(filtro, conHeredadas, trozo, trozos) {
  trozo = trozo || 1;
  trozos = trozos || 1;
  var posicion = 0; // posición de la tabla en el recorrido (estable): decide su trozo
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
      if (tablas.hasOwnProperty(ref)) continue;
      var heredada = !propios[aliasDe(ref)];
      if (heredada) intenta("PROYECTO_HEREDADO", aliasDe(ref), function () { anotarProyecto(buscarProyecto(aliasDe(ref))); });
      var mia = (posicion++ % trozos) === trozo - 1;
      tablas[ref] = mia ? intenta("TABLA", ref, function () { return describirTabla(t, heredada); }, null) : null;
    }
  }

  var busquedas = [], procesos = [], estaticas = [];
  for (var q = 0; q < elegidos.length && trozo === 1; q++) {
    var pr = elegidos[q];
    recorrerObjetos(pr, VObjectInfo.TypeQuery, function (o) {
      busquedas.push({ idRef: String(o.idRef()), id: String(o.id()), nombre: String(o.name()), tablaSalida: normalizarRef(o.outputTableIdRef()), privada: !!o.isPrivate(), accesoWeb: !!o.isAccessibleFromWeb(), variables: variablesDe(o, "VARIABLES_BUSQUEDA") });
    });
    recorrerObjetos(pr, VObjectInfo.TypeProcess, function (o) {
      procesos.push({
        idRef: String(o.idRef()), id: String(o.id()), nombre: String(o.name()),
        entrada: { tipo: IO[o.inputType()] || "ninguna", tabla: normalizarRef(o.inputTableIdRef()) },
        salida: { tipo: IO[o.outputType()] || "ninguna", tabla: normalizarRef(o.outputTableIdRef()) },
        variables: variablesDe(o, "VARIABLES_PROCESO"),
        privado: !!o.isPrivate(), accesoWeb: !!o.isAccessibleFromWeb()
      });
    });
    if (APP) recorrerObjetos(pr, VObjectInfo.TypeStaticTable, function (o) {
      var ref = String(o.idRef());
      var items = [];
      var n = APP.staticTableItemCount(ref);
      for (var s = 0; s < n; s++) items.push({ id: String(APP.staticTableItemId(ref, s)), nombre: String(APP.staticTableItemName(ref, s)) });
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
    var s = proyectoPrincipal().solutionInfo();
    return { nombre: String(s.name()), version: String(s.version()), build: Number(s.buildNumber()) };
  }, { nombre: "", version: "", build: 0 });

  return { solucion: solucion, proyectos: listaProyectos, tablas: listaTablas, tablasEstaticas: estaticas, busquedas: busquedas, procesos: procesos };
}

// Huella rápida: solo los proyectos alcanzables (alias, fecha de guardado, historia) y cuántas tablas hay.
// No describe ninguna tabla: tarda ~1 s. [VALIDAR] que guardar un cambio en vDevelop cambie la fecha o la historia.
function huellaRapida(filtro, conHeredadas) {
  var proyectos = proyectosDeLaSolucion();
  var lista = [], vistos = {}, pendientes = proyectos.slice(0), tablas = 0;
  for (var j = 0; j < proyectos.length; j++) {
    if (filtro.length && filtro.indexOf(String(proyectos[j].alias())) < 0) continue;
    tablas += Number(intenta("TABLAS", proyectos[j].alias(), function () { return conHeredadas ? proyectos[j].allTableCount() : proyectos[j].tableCount(); }, 0));
  }
  while (pendientes.length) {
    var p = pendientes.shift();
    var a = String(p.alias());
    if (vistos[a]) continue;
    vistos[a] = true;
    var d = datosProyecto(p);
    lista.push({ alias: d.alias, guardado: d.guardado, historia: d.historia, version: d.version });
    intenta("HERENCIA", a, function () {
      for (var i = 0; i < p.legacyProjectCount(); i++) pendientes.push(p.legacyProjectInfo(i));
    });
  }
  lista.sort(function (x, y) { return x.alias < y.alias ? -1 : x.alias > y.alias ? 1 : 0; });
  return { huella: "proyectos:" + sha256(canonico({ proyectos: lista, tablas: tablas, contrato: CONTRATO })), proyectos: lista, tablas: tablas };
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
  var TAM_PARTE = TAM_PARTE_DEFECTO;
  try { TAM_PARTE = theRoot.varToInt("TAM_PARTE") || TAM_PARTE_DEFECTO; } catch (e) { /* variable no creada: valor por defecto */ }

  // "esquema:N/M" = trozo N de M (por tablas); "esquema" = todo.
  var trozo = 1, trozos = 1;
  var mt = /^esquema:(\d+)\/(\d+)$/.exec(operacion);
  if (mt) {
    trozo = parseInt(mt[1], 10);
    trozos = parseInt(mt[2], 10);
    if (trozos < 1 || trozo < 1 || trozo > trozos) throw new Error("Trozo fuera de rango: " + operacion);
    operacion = "esquema";
  }
  if (operacion !== "huella" && operacion !== "esquema") throw new Error("OPERACION debe ser 'huella', 'esquema' o 'esquema:N/M'");

  var rapida = huellaRapida(filtro, conHeredadas);
  var salida;
  if (operacion === "huella") {
    salida = { contrato: CONTRATO, huella: rapida.huella, proyectos: rapida.proyectos, tablas: rapida.tablas };
  } else {
    var esquema = construir(filtro, conHeredadas, trozo, trozos);
    salida = {
      contrato: CONTRATO,
      trozo: trozo,
      trozos: trozos,
      // Fijo entre llamadas (si cambiara, los trozos no casarían): el último guardado de los proyectos.
      generado: ultimoGuardado(esquema.proyectos),
      huella: rapida.huella,
      solucion: esquema.solucion,
      proyectos: esquema.proyectos,
      tablas: esquema.tablas,
      tablasEstaticas: esquema.tablasEstaticas,
      busquedas: esquema.busquedas,
      procesos: esquema.procesos,
      avisos: avisos,
      // Diagnóstico del motor: qué hay disponible en esta ejecución.
      entorno: { theApp: !!APP, importadas: importadas }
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

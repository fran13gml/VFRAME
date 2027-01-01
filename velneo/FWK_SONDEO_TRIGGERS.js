// FWK_SONDEO_TRIGGERS — sondeo 11 de Velella: qué triggers (eventos de tabla) tiene cada tabla y qué hacen.
//
// Proceso JavaScript de Velneo 38, de PRUEBA. Devuelve ESTRUCTURA, nunca datos de negocio:
// por tabla, sus triggers con su id, nombre, propiedades (momento: antes/tras alta, modificación, baja…),
// sus instrucciones como texto (instructionDescription) y los objetos que usan (procesos, tablas, campos).
// Sirve para validar [VALIDAR] cómo da Velneo esta información antes de meterla en FWK_INSPECTOR.
// Versión 2 (sondeo 11b): también las ACTUALIZACIONES de cada tabla (TypeUpdate y sus componentes
// TypeUpdateComponent): la otra lógica automática de Velneo, la que mueve existencias, acumulados, saldos…
//
// Instalación (mismos pasos que FWK_INSPECTOR):
//   - Proceso JavaScript FWK_SONDEO_TRIGGERS con «Acceso web» y SIN estilo privado, en el mismo proyecto
//     que FWK_INSPECTOR. Pegar este fichero entero como script.
//   - Variables locales (las mismas que el inspector, así vale su script .ps1 con -Proceso):
//       OPERACION          Alfanumérica   entrada: "huella" (prueba rápida) | "esquema" (todo)
//       PROYECTOS          Alfanumérica   entrada: alias separados por comas; vacía = todos
//       INCLUIR_HEREDADAS  Booleana       entrada: incluir tablas de proyectos heredados (vERP…)
//       PARTE              Numérica       entrada: trozo pedido, 1..PARTES
//       RESULTADO          Alfanumérica   salida: JSON (o el trozo PARTE)
//       PARTES             Numérica       salida: número de trozos
//       ERROR              Alfanumérica   salida: texto si falla del todo
//     Opcional: TABLAS (Alfanumérica, entrada): ids separados por comas para mirar solo esas.
//   - Permitido solo en el perfil de DISEÑO de la ruta. Borrarlo cuando acabe el sondeo.
//
// Escrito en ES5.

var MAX_INSTRUCCIONES = 200; // por trigger
var MAX_TEXTO = 400; // caracteres por valor
var TAM_PARTE = 2000000;

var avisos = [];
function aviso(codigo, objeto, e) {
  avisos.push({ codigo: codigo, objeto: objeto, mensaje: String(e && e.message ? e.message : e) });
}
function intenta(codigo, objeto, fn, porDefecto) {
  try { return fn(); } catch (e) { aviso(codigo, objeto, e); return porDefecto; }
}
function corto(v) {
  var s = String(v);
  return s.length > MAX_TEXTO ? s.substring(0, MAX_TEXTO) + "…" : s;
}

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
function proyectosDeLaSolucion() {
  var principal = proyectoPrincipal();
  var lista = intenta("SOLUCION", "", function () { return principal.solutionInfo().projectsInfos(); }, null);
  if (!lista || !lista.length) lista = [principal];
  return lista;
}
// Todos los proyectos alcanzables (los de la solución y los heredados), por alias.
function todosLosProyectos() {
  var porAlias = {}, orden = [];
  var pendientes = proyectosDeLaSolucion().slice(0);
  while (pendientes.length) {
    var p = pendientes.shift();
    var a = String(p.alias());
    if (porAlias[a]) continue;
    porAlias[a] = p;
    orden.push(p);
    intenta("HERENCIA", a, function () {
      for (var i = 0; i < p.legacyProjectCount(); i++) pendientes.push(p.legacyProjectInfo(i));
    });
  }
  return orden;
}

function propiedades(o) {
  var r = {};
  intenta("PROPIEDADES", o.idRef ? String(o.idRef()) : "", function () {
    for (var k = 0; k < o.propertyCount(); k++) {
      var nombre = String(o.propertyName(k));
      var valor = intenta("PROPIEDAD", nombre, function () { return corto(o.propertyData(k)); }, "?");
      // Si la propiedad apunta a otro objeto (un proceso, un campo…), su referencia.
      var ref = intenta("PROPIEDAD_OBJETO", nombre, function () {
        var po = o.propertyObjectInfo(k);
        return po && !po.isNull() ? String(po.idRef()) : null;
      }, null);
      r[nombre] = ref ? { valor: valor, objeto: ref } : valor;
    }
  });
  return r;
}

// Instrucciones: subobjetos TypeInstruction, en orden, con su texto legible y su anidamiento [VALIDAR].
function instrucciones(o, nivel, salida) {
  if (nivel > 12 || salida.length >= MAX_INSTRUCCIONES) return;
  var n = intenta("INSTRUCCIONES", String(o.idRef()), function () { return o.subObjectCount(VObjectInfo.TypeInstruction); }, 0);
  for (var i = 0; i < n && salida.length < MAX_INSTRUCCIONES; i++) {
    var ins = intenta("INSTRUCCION", String(o.idRef()) + "#" + i, function () { return o.subObjectInfo(VObjectInfo.TypeInstruction, i); }, null);
    if (!ins || ins.isNull()) continue;
    salida.push({
      nivel: nivel,
      texto: intenta("INSTRUCCION_TEXTO", String(o.idRef()) + "#" + i, function () { return corto(ins.instructionDescription()); }, null),
      propiedades: salida.length < 40 ? propiedades(ins) : undefined // las primeras, para ver la forma
    });
    instrucciones(ins, nivel + 1, salida);
  }
}

function usados(o) {
  return intenta("USADOS", String(o.idRef()), function () {
    var lista = o.objectsUsed();
    var r = [];
    if (!lista) return r;
    for (var i = 0; i < lista.length && i < 100; i++) {
      var u = lista[i];
      r.push(u && u.idRef ? { idRef: String(u.idRef()), tipo: u.type ? u.type() : null } : String(u));
    }
    return r;
  }, null);
}

function describirTrigger(t) {
  var lista = [];
  instrucciones(t, 0, lista);
  return {
    id: String(t.id()),
    idRef: String(t.idRef()),
    nombre: intenta("NOMBRE", String(t.idRef()), function () { return String(t.name()); }, null),
    comentarios: intenta("COMENTARIOS", String(t.idRef()), function () { return corto(t.comments()); }, null),
    tipo: t.type(),
    propiedades: propiedades(t),
    subtipos: intenta("SUBTIPOS", String(t.idRef()), function () { return String(t.subObjectTypes()); }, null),
    instrucciones: lista,
    usa: usados(t)
  };
}

// Actualizaciones de la tabla: propiedades de cada una y de cada componente (campo destino, operación, fórmula…).
function describirActualizacion(u) {
  var comps = [];
  var n = intenta("COMPONENTES", String(u.idRef()), function () { return u.subObjectCount(VObjectInfo.TypeUpdateComponent); }, 0);
  for (var k = 0; k < n; k++) {
    var c = intenta("COMPONENTE", String(u.idRef()) + "#" + k, function () { return u.subObjectInfo(VObjectInfo.TypeUpdateComponent, k); }, null);
    if (c && !c.isNull()) comps.push({ id: String(c.id()), nombre: intenta("NOMBRE", "", function () { return String(c.name()); }, null), propiedades: propiedades(c) });
  }
  return {
    id: String(u.id()),
    idRef: String(u.idRef()),
    nombre: intenta("NOMBRE", String(u.idRef()), function () { return String(u.name()); }, null),
    comentarios: intenta("COMENTARIOS", String(u.idRef()), function () { return corto(u.comments()); }, null),
    propiedades: propiedades(u),
    subtipos: intenta("SUBTIPOS", String(u.idRef()), function () { return String(u.subObjectTypes()); }, null),
    componentes: comps
  };
}

function construir(filtroProyectos, filtroTablas, conHeredadas, soloContar) {
  var tablas = [], total = 0, totalAct = 0, vistas = {};
  var proyectos = todosLosProyectos();
  for (var p = 0; p < proyectos.length; p++) {
    var pr = proyectos[p];
    var alias = String(pr.alias());
    if (filtroProyectos.length && filtroProyectos.indexOf(alias) < 0) continue;
    var n = conHeredadas ? pr.allTableCount() : pr.tableCount();
    for (var i = 0; i < n; i++) {
      var ti = conHeredadas ? pr.allTableInfo(i) : pr.tableInfo(i);
      var idRef = String(ti.idRef());
      if (vistas[idRef]) continue;
      vistas[idRef] = true;
      if (filtroTablas.length && filtroTablas.indexOf(String(ti.id())) < 0) continue;
      var oTabla = intenta("OBJETO_TABLA", idRef, function () {
        var origen = null;
        var aliasT = idRef.substring(0, idRef.indexOf("/"));
        for (var q = 0; q < proyectos.length; q++) if (String(proyectos[q].alias()) === aliasT) origen = proyectos[q];
        var o = (origen || pr).objectInfo(VObjectInfo.TypeTable, String(ti.id()));
        return o && !o.isNull() ? o : null;
      }, null);
      if (!oTabla) continue;
      var nt = intenta("TRIGGERS", idRef, function () { return oTabla.subObjectCount(VObjectInfo.TypeTrigger); }, 0);
      var na = intenta("ACTUALIZACIONES", idRef, function () { return oTabla.subObjectCount(VObjectInfo.TypeUpdate); }, 0);
      if (!nt && !na) continue;
      total += nt;
      totalAct += na;
      if (soloContar) continue;
      var acts = [];
      for (var a = 0; a < na; a++) {
        var u = intenta("ACTUALIZACION", idRef + "#" + a, function () { return oTabla.subObjectInfo(VObjectInfo.TypeUpdate, a); }, null);
        if (u && !u.isNull()) acts.push(intenta("DESCRIBIR_ACT", idRef + "#" + a, function () { return describirActualizacion(u); }, null));
      }
      var triggers = [];
      for (var j = 0; j < nt; j++) {
        var t = intenta("TRIGGER", idRef + "#" + j, function () { return oTabla.subObjectInfo(VObjectInfo.TypeTrigger, j); }, null);
        if (t && !t.isNull()) triggers.push(intenta("DESCRIBIR", idRef + "#" + j, function () { return describirTrigger(t); }, null));
      }
      tablas.push({ tabla: idRef, nombre: String(ti.name()), triggers: triggers, actualizaciones: acts });
    }
  }
  return { tablas: tablas, total: total, totalAct: totalAct };
}

function lista(nombreVar) {
  var texto = "";
  try { texto = String(theRoot.varToString(nombreVar) || ""); } catch (e) { /* variable no creada */ }
  var r = [], trozos = texto.split(",");
  for (var i = 0; i < trozos.length; i++) if (trozos[i].replace(/\s/g, "")) r.push(trozos[i].replace(/\s/g, ""));
  return r;
}

function principal() {
  var operacion = String(theRoot.varToString("OPERACION") || "esquema").toLowerCase();
  var conHeredadas = !!theRoot.varToBool("INCLUIR_HEREDADAS");
  var parte = theRoot.varToInt("PARTE") || 1;
  var huella = operacion === "huella";
  var r = construir(lista("PROYECTOS"), lista("TABLAS"), conHeredadas, huella);
  var salida = huella
    ? { sondeo: 11, triggers: r.total, actualizaciones: r.totalAct, tipoTrigger: VObjectInfo.TypeTrigger, tipoActualizacion: VObjectInfo.TypeUpdate, avisos: avisos.length }
    : { sondeo: 11, triggers: r.total, actualizaciones: r.totalAct, tablasConLogica: r.tablas.length, tablas: r.tablas, avisos: avisos, entorno: { theApp: !!APP, importadas: importadas } };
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

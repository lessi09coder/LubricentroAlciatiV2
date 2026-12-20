// Puente entre la página y el servicio. Solo corre en Google Apps Script.

function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('Stock de filtros')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(nombre) {
  return HtmlService.createHtmlOutputFromFile(nombre).getContent();
}

function servicio_() {
  return crearServicio(crearRepoPlanilla(SpreadsheetApp.getActive()),
    function () { return new Date(); }, function () { return Utilities.getUuid(); });
}

// Las acciones que escriben esperan su turno, para que dos personas no se pisen.
function conCandado_(accion) {
  var candado = LockService.getScriptLock();
  candado.waitLock(10000);
  try {
    var resultado = accion(servicio_());
    SpreadsheetApp.flush(); // escribir todo antes de soltar el candado
    return resultado;
  } finally { candado.releaseLock(); }
}

function entrar(codigo, clave) { return conCandado_(function (s) { return s.entrar(codigo, clave); }); }
function salir(token) { return conCandado_(function (s) { return s.salir(token); }); }
function listarFiltros(token) { return servicio_().listarFiltros(token); }
function historial(token, filtroId) { return servicio_().historial(token, filtroId); }
function movimientosEntre(token, desde, hasta) { return servicio_().movimientosEntre(token, desde, hasta); }
function crearFiltro(token, datos) { return conCandado_(function (s) { return s.crearFiltro(token, datos); }); }
function corregirFiltro(token, id, datos) { return conCandado_(function (s) { return s.corregirFiltro(token, id, datos); }); }
function borrarFiltro(token, id) { return conCandado_(function (s) { return s.borrarFiltro(token, id); }); }
function ingresar(token, id, cantidad) { return conCandado_(function (s) { return s.ingresar(token, id, cantidad); }); }
function usar(token, id, cantidad) { return conCandado_(function (s) { return s.usar(token, id, cantidad); }); }
function ajustar(token, id, real, motivo) { return conCandado_(function (s) { return s.ajustar(token, id, real, motivo); }); }
function deshacer(token, movimientoId) { return conCandado_(function (s) { return s.deshacer(token, movimientoId); }); }

// Correr UNA vez desde el editor después de pegar filtros a mano en la hoja Filtros.
function inicializarAltas() {
  var hoja = SpreadsheetApp.getActive().getSheetByName('Filtros');
  if (hoja && hoja.getLastRow() > 1) {
    var ids = hoja.getRange(2, 1, hoja.getLastRow() - 1, 1).getValues();
    var cambio = false;
    ids.forEach(function (fila) { if (!fila[0]) { fila[0] = Utilities.getUuid(); cambio = true; } });
    if (cambio) hoja.getRange(2, 1, ids.length, 1).setValues(ids);
  }
  var r = conCandado_(function (s) { return s.inicializarAltas(); });
  Logger.log('Filtros inicializados: ' + r.filtros);
  return r;
}

// Correr UNA vez desde el editor al empezar: crea las 4 hojas con sus columnas.
function prepararPlanilla() {
  var ss = SpreadsheetApp.getActive();
  var repo = crearRepoPlanilla(ss);
  ['Usuarios', 'Filtros', 'Movimientos', 'Sesiones'].forEach(function (t) { repo.leer(t); });
  ss.getSheetByName('Usuarios').getRange('C:C').setNumberFormat('@'); // la clave como texto, para no perder el 0 inicial
  Logger.log('Planilla lista');
}

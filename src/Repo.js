// Repositorio de tablas: en memoria (pruebas) o sobre la planilla de Google.

var COLUMNAS = {
  Usuarios: ['codigo', 'nombre', 'clave', 'activo', 'intentos_fallidos', 'bloqueado_hasta'],
  Filtros: ['id', 'codigo', 'tipo', 'marca', 'cantidad', 'minimo', 'borrado', 'creado', 'actualizado'],
  Movimientos: ['id', 'fecha', 'usuario', 'filtro_id', 'tipo', 'cantidad', 'motivo', 'detalle', 'deshecho_por'],
  Sesiones: ['token', 'usuario', 'vence']
};

var CLAVES = { Usuarios: 'codigo', Filtros: 'id', Movimientos: 'id', Sesiones: 'token' };

function copiarFila_(fila) {
  var copia = {};
  for (var k in fila) copia[k] = fila[k] instanceof Date ? new Date(fila[k].getTime()) : fila[k];
  return copia;
}

function comprobarTabla_(tabla) {
  if (!COLUMNAS[tabla]) throw new Error('Tabla desconocida: ' + tabla);
}

function crearRepoMemoria(datosIniciales) {
  var datos = {};
  Object.keys(COLUMNAS).forEach(function (t) {
    datos[t] = ((datosIniciales && datosIniciales[t]) || []).map(copiarFila_);
  });
  function buscar(tabla, id) {
    var clave = CLAVES[tabla];
    for (var i = 0; i < datos[tabla].length; i++) if (String(datos[tabla][i][clave]) === String(id)) return i;
    return -1;
  }
  return {
    leer: function (tabla) { comprobarTabla_(tabla); return datos[tabla].map(copiarFila_); },
    agregar: function (tabla, fila) { comprobarTabla_(tabla); datos[tabla].push(copiarFila_(fila)); },
    actualizar: function (tabla, id, cambios) {
      comprobarTabla_(tabla);
      var i = buscar(tabla, id);
      if (i < 0) throw new Error('No existe ' + tabla + ' ' + id);
      for (var k in cambios) datos[tabla][i][k] = cambios[k];
    },
    eliminar: function (tabla, id) {
      if (tabla !== 'Sesiones') throw new Error('Solo se eliminan sesiones');
      var i = buscar(tabla, id);
      if (i >= 0) datos[tabla].splice(i, 1);
    }
  };
}

// Sheets interpreta lo que se escribe (0451 → 451, 7/12 → fecha, =x → fórmula).
// Un apóstrofo adelante lo guarda como texto literal; al leer, Sheets lo saca.
function aCelda_(valor) {
  if (valor == null) return '';
  return (typeof valor === 'string' && valor !== '') ? "'" + valor : valor;
}

function crearRepoPlanilla(spreadsheet) {
  function hoja(tabla) {
    comprobarTabla_(tabla);
    var h = spreadsheet.getSheetByName(tabla);
    if (!h) {
      h = spreadsheet.insertSheet(tabla);
      h.getRange(1, 1, 1, COLUMNAS[tabla].length).setValues([COLUMNAS[tabla]]);
      h.setFrozenRows(1);
    }
    return h;
  }
  function valores(tabla) {
    var h = hoja(tabla);
    var v = h.getDataRange().getValues();
    return { hoja: h, encabezados: v[0].map(String), filas: v.slice(1) };
  }
  function aObjeto(encabezados, fila) {
    var o = {};
    encabezados.forEach(function (c, i) { if (c) o[c] = fila[i]; });
    return o;
  }
  return {
    leer: function (tabla) {
      var d = valores(tabla);
      return d.filas
        .filter(function (f) { return f.some(function (x) { return x !== '' && x != null; }); })
        .map(function (f) { return aObjeto(d.encabezados, f); });
    },
    agregar: function (tabla, fila) {
      var d = valores(tabla);
      d.hoja.appendRow(d.encabezados.map(function (c) { return aCelda_(fila[c]); }));
    },
    actualizar: function (tabla, id, cambios) {
      var d = valores(tabla);
      var col = d.encabezados.indexOf(CLAVES[tabla]);
      for (var i = 0; i < d.filas.length; i++) {
        if (String(d.filas[i][col]) === String(id)) {
          var nueva = d.encabezados.map(function (c, j) { return aCelda_(c in cambios ? cambios[c] : d.filas[i][j]); });
          d.hoja.getRange(i + 2, 1, 1, nueva.length).setValues([nueva]);
          return;
        }
      }
      throw new Error('No existe ' + tabla + ' ' + id);
    },
    eliminar: function (tabla, id) {
      if (tabla !== 'Sesiones') throw new Error('Solo se eliminan sesiones');
      var d = valores(tabla);
      var col = d.encabezados.indexOf(CLAVES[tabla]);
      for (var i = d.filas.length - 1; i >= 0; i--) {
        if (String(d.filas[i][col]) === String(id)) d.hoja.deleteRow(i + 2);
      }
    }
  };
}

if (typeof module !== 'undefined') module.exports = {
  COLUMNAS: COLUMNAS, crearRepoMemoria: crearRepoMemoria, crearRepoPlanilla: crearRepoPlanilla
};

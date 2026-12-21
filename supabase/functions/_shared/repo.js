// Repositorio de tablas en memoria. El servicio trabaja siempre sobre esto.

export var COLUMNAS = {
  Usuarios: ['codigo', 'nombre', 'clave', 'activo', 'intentos_fallidos', 'bloqueado_hasta'],
  Filtros: ['id', 'codigo', 'tipo', 'marca', 'cantidad', 'minimo', 'borrado', 'creado', 'actualizado'],
  Movimientos: ['id', 'fecha', 'usuario', 'filtro_id', 'tipo', 'cantidad', 'motivo', 'detalle', 'deshecho_por'],
  Sesiones: ['token', 'usuario', 'vence']
};

export var CLAVES = { Usuarios: 'codigo', Filtros: 'id', Movimientos: 'id', Sesiones: 'token' };

function copiarFila_(fila) {
  var copia = {};
  for (var k in fila) copia[k] = fila[k] instanceof Date ? new Date(fila[k].getTime()) : fila[k];
  return copia;
}

function comprobarTabla_(tabla) {
  if (!COLUMNAS[tabla]) throw new Error('Tabla desconocida: ' + tabla);
}

export function crearRepoMemoria(datosIniciales) {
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

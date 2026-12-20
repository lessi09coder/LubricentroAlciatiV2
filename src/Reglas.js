// Reglas y constantes del stock de filtros. Sin dependencias de Google.

var MAX_INTENTOS = 5;
var BLOQUEO_MINUTOS = 15;
var SESION_DIAS = 30;
var TIPOS = ['Aceite', 'Aire', 'Combustible', 'Habitáculo'];
var MARCAS = ['WEGA', 'OTRO'];
var MINIMO_POR_DEFECTO = 1;
var ZONA_HORARIA = 'America/Argentina/Buenos_Aires';
var TIPOS_MOVIMIENTO = ['alta', 'ingreso', 'uso', 'ajuste', 'correccion', 'deshacer', 'borrado'];
var MOVIMIENTOS_DESHACIBLES = ['ingreso', 'uso', 'ajuste'];

function normalizarCodigo(texto) {
  return String(texto == null ? '' : texto).trim().replace(/\s+/g, ' ').toUpperCase();
}

function validarCantidad(valor, opciones) {
  var permitirCero = !!(opciones && opciones.permitirCero);
  var texto = String(valor == null ? '' : valor).trim();
  if (!/^\d+$/.test(texto)) throw new Error('Cantidad inválida');
  var n = Number(texto);
  if (n === 0 && !permitirCero) throw new Error('Cantidad inválida');
  return n;
}

function estadoStock(cantidad, minimo) {
  if (cantidad <= 0) return 'sin_stock';
  if (cantidad <= minimo) return 'pedir';
  return 'ok';
}

function validarClave(clave) {
  return typeof clave === 'string' && /^\d{4}$/.test(clave);
}

if (typeof module !== 'undefined') module.exports = {
  MAX_INTENTOS: MAX_INTENTOS, BLOQUEO_MINUTOS: BLOQUEO_MINUTOS, SESION_DIAS: SESION_DIAS,
  TIPOS: TIPOS, MARCAS: MARCAS, MINIMO_POR_DEFECTO: MINIMO_POR_DEFECTO, ZONA_HORARIA: ZONA_HORARIA,
  TIPOS_MOVIMIENTO: TIPOS_MOVIMIENTO, MOVIMIENTOS_DESHACIBLES: MOVIMIENTOS_DESHACIBLES,
  normalizarCodigo: normalizarCodigo, validarCantidad: validarCantidad,
  estadoStock: estadoStock, validarClave: validarClave
};

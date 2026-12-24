// Reglas y constantes del stock de filtros. Sin dependencias de Google.

export var MAX_INTENTOS = 5;
export var BLOQUEO_MINUTOS = 15;
export var SESION_DIAS = 30;
export var TIPOS = ['Aceite', 'Aire', 'Combustible', 'Habitáculo'];
export var MARCAS = ['WEGA', 'OTRO'];
export var MINIMO_POR_DEFECTO = 1;
export var ZONA_HORARIA = 'America/Argentina/Buenos_Aires';
export var TIPOS_MOVIMIENTO = ['alta', 'ingreso', 'uso', 'ajuste', 'correccion', 'deshacer', 'borrado'];
export var MOVIMIENTOS_DESHACIBLES = ['ingreso', 'uso', 'ajuste'];

export function normalizarCodigo(texto) {
  return String(texto == null ? '' : texto).trim().replace(/\s+/g, ' ').toUpperCase();
}

// Para comparar códigos sin importar mayúsculas, espacios, barras ni guiones.
// Debe coincidir con claveCodigo de web/codigos.js (hay una prueba que lo verifica).
export function claveCodigo(texto) {
  return String(texto == null ? '' : texto).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function validarCantidad(valor, opciones) {
  var permitirCero = !!(opciones && opciones.permitirCero);
  var texto = String(valor == null ? '' : valor).trim();
  if (!/^\d+$/.test(texto)) throw new Error('Cantidad inválida');
  var n = Number(texto);
  if (n === 0 && !permitirCero) throw new Error('Cantidad inválida');
  return n;
}

export function estadoStock(cantidad, minimo) {
  if (cantidad <= 0) return 'sin_stock';
  if (cantidad <= minimo) return 'pedir';
  return 'ok';
}

export function validarClave(clave) {
  return typeof clave === 'string' && /^\d{4}$/.test(clave);
}


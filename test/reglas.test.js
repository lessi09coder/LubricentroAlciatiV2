const test = require('node:test');
const assert = require('node:assert');
const R = require('../supabase/functions/_shared/reglas.js');

test('normalizarCodigo pasa a mayúsculas, recorta y colapsa espacios', () => {
  assert.strictEqual(R.normalizarCodigo('  w 712/75 '), 'W 712/75');
  assert.strictEqual(R.normalizarCodigo('W  712'), 'W 712');
  assert.notStrictEqual(R.normalizarCodigo('W712/75'), R.normalizarCodigo('W 712/75'));
});

test('validarCantidad acepta enteros positivos y rechaza el resto', () => {
  assert.strictEqual(R.validarCantidad('3', { permitirCero: false }), 3);
  for (const v of ['', 'abc', 0, -2, 1.5, '1.5', null, undefined]) {
    assert.throws(() => R.validarCantidad(v, { permitirCero: false }), /Cantidad inválida/, String(v));
  }
});

test('validarCantidad con permitirCero acepta 0', () => {
  assert.strictEqual(R.validarCantidad(0, { permitirCero: true }), 0);
  assert.strictEqual(R.validarCantidad('0', { permitirCero: true }), 0);
  assert.throws(() => R.validarCantidad(-1, { permitirCero: true }), /Cantidad inválida/);
});

test('estadoStock compara cantidad con mínimo', () => {
  assert.strictEqual(R.estadoStock(0, 1), 'sin_stock');
  assert.strictEqual(R.estadoStock(1, 1), 'pedir');
  assert.strictEqual(R.estadoStock(2, 1), 'ok');
  assert.strictEqual(R.estadoStock(3, 5), 'pedir');
});

test('validarClave exige exactamente 4 dígitos', () => {
  assert.strictEqual(R.validarClave('0123'), true);
  for (const c of ['123', '12345', '12a4', '', null]) assert.strictEqual(R.validarClave(c), false);
});

test('constantes del diseño', () => {
  assert.strictEqual(R.MAX_INTENTOS, 5);
  assert.strictEqual(R.BLOQUEO_MINUTOS, 15);
  assert.strictEqual(R.SESION_DIAS, 30);
  assert.deepStrictEqual(R.TIPOS, ['Aceite', 'Aire', 'Combustible', 'Habitáculo']);
  assert.deepStrictEqual(R.MARCAS, ['WEGA', 'OTRO']);
  assert.strictEqual(R.MINIMO_POR_DEFECTO, 1);
});

test('la pantalla usa los mismos tipos y marcas que las reglas', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '../web/app.js'), 'utf8');
  assert.ok(html.includes('var TIPOS = ' + JSON.stringify(R.TIPOS).replace(/"/g, "'").replace(/,/g, ', ') + ';'));
  assert.ok(html.includes('var MARCAS = ' + JSON.stringify(R.MARCAS).replace(/"/g, "'").replace(/,/g, ', ') + ';'));
});

// Algunas funciones viven en la página (web/*.js); se cargan acá para probarlas.
function cargarDeWeb(archivo) {
  const fs = require('fs'), vm = require('vm'), path = require('path');
  const ctx = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../web', archivo), 'utf8'), ctx);
  return ctx;
}
const cargarACsv = () => cargarDeWeb('csv.js').aCsv;

test('claveCodigo: igual en el servidor y en la página', () => {
  const web = cargarDeWeb('codigos.js').claveCodigo;
  for (const [t, k] of [['w 712/75', 'W71275'], [' W-712 / 75 ', 'W71275'], ['/', ''], [null, '']]) {
    assert.strictEqual(R.claveCodigo(t), k);
    assert.strictEqual(web(t), k);
  }
});

test('aCsv: separado por ;, con BOM, comillas cuando hace falta', () => {
  const csv = cargarACsv()(['Fecha', 'Código', 'Motivo'], [['20/12/2026 18:00', 'W 1', 'dijo "hola"; chau'], ['x', 'y', '']]);
  assert.strictEqual(csv, '\uFEFFFecha;Código;Motivo\r\n20/12/2026 18:00;W 1;"dijo ""hola""; chau"\r\nx;y;\r\n');
});

test('aCsv neutraliza textos que Excel tomaría como fórmula', () => {
  assert.strictEqual(cargarACsv()(['M'], [['=1+1'], ['+5'], ['-2'], ['@x']]), "\uFEFFM\r\n'=1+1\r\n'+5\r\n-2\r\n'@x\r\n");
});

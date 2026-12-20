const test = require('node:test');
const assert = require('node:assert');
const { crearRepoMemoria } = require('../src/Repo.js');

test('agregar y leer filas', () => {
  const repo = crearRepoMemoria();
  repo.agregar('Filtros', { id: 'f1', codigo: 'W 1', cantidad: 2 });
  assert.deepStrictEqual(repo.leer('Filtros').map(f => f.id), ['f1']);
});

test('datos iniciales', () => {
  const repo = crearRepoMemoria({ Usuarios: [{ codigo: 'A1', nombre: 'Ana' }] });
  assert.strictEqual(repo.leer('Usuarios')[0].nombre, 'Ana');
  assert.deepStrictEqual(repo.leer('Movimientos'), []);
});

test('actualizar cambia solo los campos dados', () => {
  const repo = crearRepoMemoria();
  repo.agregar('Filtros', { id: 'f1', codigo: 'W 1', cantidad: 2 });
  repo.actualizar('Filtros', 'f1', { cantidad: 5 });
  assert.deepStrictEqual(repo.leer('Filtros')[0], { id: 'f1', codigo: 'W 1', cantidad: 5 });
});

test('Usuarios se identifica por codigo y Sesiones por token', () => {
  const repo = crearRepoMemoria({ Usuarios: [{ codigo: 'A1', intentos_fallidos: 0 }], Sesiones: [{ token: 't', usuario: 'A1' }] });
  repo.actualizar('Usuarios', 'A1', { intentos_fallidos: 2 });
  repo.actualizar('Sesiones', 't', { vence: 'x' });
  assert.strictEqual(repo.leer('Usuarios')[0].intentos_fallidos, 2);
  assert.strictEqual(repo.leer('Sesiones')[0].vence, 'x');
  repo.eliminar('Sesiones', 't');
  assert.deepStrictEqual(repo.leer('Sesiones'), []);
});

test('leer devuelve copias', () => {
  const repo = crearRepoMemoria();
  repo.agregar('Filtros', { id: 'f1', cantidad: 2 });
  repo.leer('Filtros')[0].cantidad = 99;
  assert.strictEqual(repo.leer('Filtros')[0].cantidad, 2);
});

test('actualizar un id inexistente lanza', () => {
  const repo = crearRepoMemoria();
  assert.throws(() => repo.actualizar('Filtros', 'nope', { cantidad: 1 }), /No existe/);
});

test('solo Sesiones admite eliminar', () => {
  const repo = crearRepoMemoria({ Filtros: [{ id: 'f1' }] });
  assert.throws(() => repo.eliminar('Filtros', 'f1'));
});

// Planilla falsa mínima, con el comportamiento de SpreadsheetApp que usa el repo.
function planillaFalsa() {
  const hojas = {};
  function hojaFalsa() {
    const celdas = [];
    return {
      celdas,
      // Como Sheets: un apóstrofo inicial marca texto literal y no se devuelve al leer.
      getDataRange: () => ({ getValues: () => celdas.map(f => f.map(v => (typeof v === 'string' && v[0] === "'") ? v.slice(1) : v)) }),
      getRange: (fila, col, nf, nc) => ({ setValues: (v) => { celdas[fila - 1] = v[0].slice(); } }),
      setFrozenRows: () => {},
      appendRow: (f) => celdas.push(f.slice()),
      deleteRow: (n) => celdas.splice(n - 1, 1)
    };
  }
  return {
    hojas,
    getSheetByName: (n) => hojas[n] || null,
    insertSheet: (n) => (hojas[n] = hojaFalsa())
  };
}

test('repo de planilla: crea hojas con encabezados, agrega, actualiza y elimina', () => {
  const { crearRepoPlanilla, COLUMNAS } = require('../src/Repo.js');
  const ss = planillaFalsa();
  const repo = crearRepoPlanilla(ss);
  assert.deepStrictEqual(repo.leer('Filtros'), []);
  assert.deepStrictEqual(ss.hojas.Filtros.celdas[0], COLUMNAS.Filtros);
  repo.agregar('Filtros', { id: 'f1', codigo: 'W 1', cantidad: 2 });
  repo.actualizar('Filtros', 'f1', { cantidad: 4 });
  const f = repo.leer('Filtros')[0];
  assert.strictEqual(f.cantidad, 4);
  assert.strictEqual(f.codigo, 'W 1');
  assert.strictEqual(f.marca, '');
  repo.agregar('Sesiones', { token: 't', usuario: 'A1' });
  repo.eliminar('Sesiones', 't');
  assert.deepStrictEqual(repo.leer('Sesiones'), []);
  assert.throws(() => repo.actualizar('Filtros', 'x', {}), /No existe/);
});

test('repo de planilla: los textos se escriben como texto literal (sin perder ceros ni volverse fecha o fórmula)', () => {
  const { crearRepoPlanilla } = require('../src/Repo.js');
  const ss = planillaFalsa();
  const repo = crearRepoPlanilla(ss);
  repo.leer('Movimientos');
  repo.agregar('Movimientos', { id: 'm1', motivo: '=1+1', cantidad: 3, detalle: '' });
  const fila = ss.hojas.Movimientos.celdas[1];
  assert.strictEqual(fila[0], "'m1");
  assert.strictEqual(fila[6], "'=1+1");
  assert.strictEqual(fila[5], 3, 'los números quedan números');
  assert.strictEqual(fila[7], '', 'vacío queda vacío');
  repo.leer('Filtros');
  repo.agregar('Filtros', { id: 'f1', codigo: 'A', cantidad: 1 });
  repo.actualizar('Filtros', 'f1', { codigo: '0451103316' });
  assert.strictEqual(ss.hojas.Filtros.celdas[1][1], "'0451103316");
});

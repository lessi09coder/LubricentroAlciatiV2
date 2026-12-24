const test = require('node:test');
const assert = require('node:assert');
const { armar } = require('./ayuda.js');

function conFiltro(cantidad) {
  const a = armar();
  a.token = a.servicio.entrar('A1', '1234').token;
  a.id = a.servicio.crearFiltro(a.token, { codigo: 'W1', tipo: 'Aire', marca: 'WEGA', cantidad, minimo: 1 }).id;
  a.stock = () => a.repo.leer('Filtros').find(f => f.id === a.id).cantidad;
  a.cuadra = () => {
    const suma = a.repo.leer('Movimientos').filter(m => m.filtro_id === a.id).reduce((s, m) => s + Number(m.cantidad), 0);
    assert.strictEqual(a.stock(), suma, 'cantidad = suma de movimientos');
  };
  a.movs = (tipo) => a.repo.leer('Movimientos').filter(m => m.tipo === tipo);
  return a;
}

test('ingresar suma y usar descuenta', () => {
  const a = conFiltro(2);
  assert.deepStrictEqual(a.servicio.ingresar(a.token, a.id, '3'), { cantidad: 5 });
  assert.deepStrictEqual(a.servicio.usar(a.token, a.id, 2), { cantidad: 3 });
  assert.strictEqual(a.movs('uso')[0].cantidad, -2);
  a.cuadra();
});

test('cantidades inválidas en ingreso y uso', () => {
  const a = conFiltro(2);
  for (const v of [0, -1, 'abc', '', 1.5]) {
    assert.throws(() => a.servicio.ingresar(a.token, a.id, v), /Cantidad inválida/);
    assert.throws(() => a.servicio.usar(a.token, a.id, v), /Cantidad inválida/);
  }
  a.cuadra();
});

test('usar más de lo que hay no registra nada', () => {
  const a = conFiltro(1);
  assert.throws(() => a.servicio.usar(a.token, a.id, 2), /^Error: No hay stock suficiente$/);
  a.servicio.usar(a.token, a.id, 1);
  assert.throws(() => a.servicio.usar(a.token, a.id, 1), /No hay stock suficiente/);
  assert.strictEqual(a.stock(), 0);
  assert.strictEqual(a.movs('uso').length, 1);
});

test('ajuste exige motivo y registra la diferencia', () => {
  const a = conFiltro(5);
  assert.throws(() => a.servicio.ajustar(a.token, a.id, 3, '   '), /^Error: Falta el motivo$/);
  assert.deepStrictEqual(a.servicio.ajustar(a.token, a.id, '3', 'conteo'), { cantidad: 3 });
  const m = a.movs('ajuste')[0];
  assert.deepStrictEqual([m.cantidad, m.motivo], [-2, 'conteo']);
  assert.deepStrictEqual(a.servicio.ajustar(a.token, a.id, 0, 'se rompió'), { cantidad: 0 });
  a.cuadra();
});

test('ajuste a la misma cantidad no registra nada', () => {
  const a = conFiltro(5);
  a.servicio.ajustar(a.token, a.id, 5, 'conteo');
  assert.strictEqual(a.movs('ajuste').length, 0);
});

test('deshacer un uso devuelve el stock y no se puede repetir', () => {
  const a = conFiltro(5);
  a.servicio.usar(a.token, a.id, 2);
  const uso = a.movs('uso')[0];
  assert.deepStrictEqual(a.servicio.deshacer(a.token, uso.id), { cantidad: 5 });
  const d = a.movs('deshacer')[0];
  assert.deepStrictEqual([d.cantidad, d.motivo, d.usuario], [2, uso.id, 'A1']);
  assert.strictEqual(a.repo.leer('Movimientos').find(m => m.id === uso.id).deshecho_por, d.id);
  assert.throws(() => a.servicio.deshacer(a.token, uso.id), /^Error: Ya fue deshecho$/);
  a.cuadra();
});

test('alta, corrección, borrado y deshacer no se pueden deshacer', () => {
  const a = conFiltro(5);
  a.servicio.corregirFiltro(a.token, a.id, { codigo: 'W2', tipo: 'Aire', marca: 'WEGA', minimo: 1 });
  a.servicio.ingresar(a.token, a.id, 1);
  a.servicio.deshacer(a.token, a.movs('ingreso')[0].id);
  for (const tipo of ['alta', 'correccion', 'deshacer']) {
    assert.throws(() => a.servicio.deshacer(a.token, a.movs(tipo)[0].id), /^Error: Ese movimiento no se puede deshacer$/, tipo);
  }
  assert.throws(() => a.servicio.deshacer(a.token, 'nope'), /No existe el movimiento/);
});

test('deshacer un ingreso que dejaría negativo se rechaza', () => {
  const a = conFiltro(0);
  a.servicio.ingresar(a.token, a.id, 3);
  a.servicio.usar(a.token, a.id, 2);
  assert.throws(() => a.servicio.deshacer(a.token, a.movs('ingreso')[0].id), /^Error: No hay stock suficiente para deshacer$/);
  a.cuadra();
});

test('deshacer un ingreso después de corregir el código funciona', () => {
  const a = conFiltro(0);
  a.servicio.ingresar(a.token, a.id, 3);
  a.servicio.corregirFiltro(a.token, a.id, { codigo: 'W9', tipo: 'Aire', marca: 'OTRO', minimo: 1 });
  assert.deepStrictEqual(a.servicio.deshacer(a.token, a.movs('ingreso')[0].id), { cantidad: 0 });
  a.cuadra();
});

test('cualquier movimiento sobre un filtro borrado se rechaza', () => {
  const a = conFiltro(3);
  a.servicio.ingresar(a.token, a.id, 1);
  const ing = a.movs('ingreso')[0].id;
  a.servicio.borrarFiltro(a.token, a.id);
  assert.throws(() => a.servicio.ingresar(a.token, a.id, 1), /El filtro está borrado/);
  assert.throws(() => a.servicio.usar(a.token, a.id, 1), /El filtro está borrado/);
  assert.throws(() => a.servicio.ajustar(a.token, a.id, 1, 'x'), /El filtro está borrado/);
  assert.throws(() => a.servicio.deshacer(a.token, ing), /El filtro está borrado/);
});

test('historial: más nuevo primero, con nombre y si se puede deshacer', () => {
  const a = conFiltro(5);
  a.avanzar(1); a.servicio.ingresar(a.token, a.id, 2);
  a.avanzar(1); a.servicio.usar(a.token, a.id, 1);
  a.avanzar(1); a.servicio.deshacer(a.token, a.movs('uso')[0].id);
  const h = a.servicio.historial(a.token, a.id);
  assert.deepStrictEqual(h.map(m => m.tipo), ['deshacer', 'uso', 'ingreso', 'alta']);
  assert.deepStrictEqual(h.map(m => m.puedeDeshacer), [false, false, true, false]);
  assert.deepStrictEqual(h.map(m => m.deshecho), [false, true, false, false]);
  assert.strictEqual(h[0].usuarioNombre, 'Alexis');
  assert.strictEqual(h[1].fecha, '20/12/2026 18:02');
});

test('sesión vencida bloquea movimientos', () => {
  const a = conFiltro(5);
  a.servicio.salir(a.token);
  for (const f of [() => a.servicio.ingresar(a.token, a.id, 1), () => a.servicio.usar(a.token, a.id, 1),
    () => a.servicio.ajustar(a.token, a.id, 1, 'x'), () => a.servicio.historial(a.token, a.id),
    () => a.servicio.deshacer(a.token, 'x')]) assert.throws(f, /SESION_VENCIDA/);
});

const OP = '11111111-1111-4111-8111-111111111111';

test('reintentar con el mismo número no registra dos veces', () => {
  const a = conFiltro(1);
  assert.deepStrictEqual(a.servicio.usar(a.token, a.id, 1, OP), { cantidad: 0 });
  assert.deepStrictEqual(a.servicio.usar(a.token, a.id, 1, OP), { cantidad: 0 });
  assert.strictEqual(a.movs('uso').length, 1);
  assert.strictEqual(a.movs('uso')[0].id, OP);
  a.cuadra();
});

test('reintentar un ingreso, aunque el número venga en mayúsculas, no registra dos veces', () => {
  const a = conFiltro(1);
  const op = 'abcdef00-1111-4111-8111-111111111111';
  assert.deepStrictEqual(a.servicio.ingresar(a.token, a.id, 2, op), { cantidad: 3 });
  assert.deepStrictEqual(a.servicio.ingresar(a.token, a.id, '2', op.toUpperCase()), { cantidad: 3 });
  assert.deepStrictEqual(a.movs('ingreso').map(m => m.id), [op]);
  a.cuadra();
});

test('mismo número con otros datos avisa y no registra', () => {
  const a = conFiltro(5);
  a.servicio.usar(a.token, a.id, 2, OP);
  const aviso = /^Error: Eso ya quedó registrado \(uso de 2\)\. Revisá el historial del filtro\.$/;
  assert.throws(() => a.servicio.usar(a.token, a.id, 3, OP), aviso);
  assert.throws(() => a.servicio.ingresar(a.token, a.id, 2, OP), aviso);
  assert.throws(() => a.servicio.usar(a.token, 'otro', 2, OP), aviso);
  assert.strictEqual(a.stock(), 3);
});

test('sin número sigue igual; con uno mal formado se rechaza', () => {
  const a = conFiltro(5);
  a.servicio.usar(a.token, a.id, 1); a.servicio.usar(a.token, a.id, 1);
  assert.strictEqual(a.stock(), 3);
  assert.throws(() => a.servicio.usar(a.token, a.id, 1, 'x'), /Operación inválida/);
  assert.throws(() => a.servicio.ingresar(a.token, a.id, 1, 'x'), /Operación inválida/);
  assert.strictEqual(a.stock(), 3);
});

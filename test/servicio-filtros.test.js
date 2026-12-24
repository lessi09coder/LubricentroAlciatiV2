const test = require('node:test');
const assert = require('node:assert');
const { armar } = require('./ayuda.js');

function conSesion() {
  const a = armar();
  a.token = a.servicio.entrar('A1', '1234').token;
  return a;
}
const nuevo = (o) => Object.assign({ codigo: 'W 712/75', tipo: 'Aceite', marca: 'WEGA', cantidad: 3, minimo: '' }, o);

test('crear filtro: mínimo vacío = 1 y movimiento alta con quién y cuándo', () => {
  const { servicio, repo, token, reloj } = conSesion();
  const { id } = servicio.crearFiltro(token, nuevo({ codigo: ' w 712/75 ' }));
  const f = repo.leer('Filtros').find(x => x.id === id);
  assert.strictEqual(f.codigo, 'W 712/75');
  assert.strictEqual(f.minimo, 1);
  assert.strictEqual(f.cantidad, 3);
  const m = repo.leer('Movimientos');
  assert.strictEqual(m.length, 1);
  assert.deepStrictEqual([m[0].tipo, m[0].cantidad, m[0].usuario, m[0].filtro_id], ['alta', 3, 'A1', id]);
  assert.strictEqual(new Date(m[0].fecha).getTime(), reloj.ahora.getTime());
});

test('crear con cantidad inicial 0 es válido', () => {
  const { servicio, repo, token } = conSesion();
  servicio.crearFiltro(token, nuevo({ cantidad: 0, minimo: 2 }));
  assert.strictEqual(repo.leer('Filtros')[0].minimo, 2);
  assert.strictEqual(repo.leer('Filtros')[0].cantidad, 0);
});

test('código repetido (sin importar mayúsculas ni espacios) se rechaza', () => {
  const { servicio, token } = conSesion();
  servicio.crearFiltro(token, nuevo({ codigo: 'w712' }));
  assert.throws(() => servicio.crearFiltro(token, nuevo({ codigo: ' W712 ' })), /^Error: Ya existe un filtro con ese código: W712$/);
});

test('código repetido sin importar espacios, barras ni guiones: nombra el que ya está', () => {
  const { servicio, repo, token } = conSesion();
  const { id } = servicio.crearFiltro(token, nuevo({ codigo: 'W 712/75' }));
  const otro = servicio.crearFiltro(token, nuevo({ codigo: 'W 950' })).id;
  const aviso = /^Error: Ya existe un filtro con ese código: W 712\/75$/;
  assert.throws(() => servicio.crearFiltro(token, nuevo({ codigo: 'w712-75' })), aviso);
  assert.throws(() => servicio.corregirFiltro(token, otro, nuevo({ codigo: 'w712-75' })), aviso);
  servicio.corregirFiltro(token, id, nuevo({ codigo: 'W712/75' }));
  assert.strictEqual(repo.leer('Filtros').find(x => x.id === id).codigo, 'W712/75');
});

test('un código sin letras ni números se rechaza', () => {
  const { servicio, token } = conSesion();
  assert.throws(() => servicio.crearFiltro(token, nuevo({ codigo: '/' })), /^Error: Falta el código$/);
});

test('código vacío, tipo o marca fuera de lista se rechazan', () => {
  const { servicio, token } = conSesion();
  assert.throws(() => servicio.crearFiltro(token, nuevo({ codigo: '  ' })), /Falta el código/);
  assert.throws(() => servicio.crearFiltro(token, nuevo({ tipo: 'Hidráulico' })), /Tipo inválido/);
  assert.throws(() => servicio.crearFiltro(token, nuevo({ marca: 'MANN' })), /Marca inválida/);
  assert.throws(() => servicio.crearFiltro(token, nuevo({ cantidad: -1 })), /Cantidad inválida/);
});

test('listar: sin borrados, ordenada por código, con estado', () => {
  const { servicio, token } = conSesion();
  servicio.crearFiltro(token, nuevo({ codigo: 'B', cantidad: 5 }));
  servicio.crearFiltro(token, nuevo({ codigo: 'A', cantidad: 1 }));
  const { id } = servicio.crearFiltro(token, nuevo({ codigo: 'C', cantidad: 0 }));
  servicio.crearFiltro(token, nuevo({ codigo: 'D', cantidad: 0 }));
  servicio.borrarFiltro(token, id);
  const l = servicio.listarFiltros(token);
  assert.deepStrictEqual(l.map(f => [f.codigo, f.estado]), [['A', 'pedir'], ['B', 'ok'], ['D', 'sin_stock']]);
  assert.deepStrictEqual(Object.keys(l[0]).sort(), ['cantidad', 'codigo', 'estado', 'id', 'marca', 'minimo', 'tipo']);
});

test('corregir cambia datos, no id ni cantidad, y registra antes/después', () => {
  const { servicio, repo, token } = conSesion();
  const { id } = servicio.crearFiltro(token, nuevo());
  servicio.corregirFiltro(token, id, { codigo: 'w 999', tipo: 'Aceite', marca: 'OTRO', minimo: 4 });
  const f = repo.leer('Filtros').find(x => x.id === id);
  assert.deepStrictEqual([f.id, f.codigo, f.marca, f.minimo, f.cantidad], [id, 'W 999', 'OTRO', 4, 3]);
  const m = repo.leer('Movimientos').find(x => x.tipo === 'correccion');
  assert.strictEqual(m.cantidad, 0);
  assert.deepStrictEqual(JSON.parse(m.detalle), {
    antes: { codigo: 'W 712/75', marca: 'WEGA', minimo: 1 },
    despues: { codigo: 'W 999', marca: 'OTRO', minimo: 4 }
  });
});

test('corregir sin cambios no registra nada', () => {
  const { servicio, repo, token } = conSesion();
  const { id } = servicio.crearFiltro(token, nuevo());
  servicio.corregirFiltro(token, id, { codigo: 'W 712/75', tipo: 'Aceite', marca: 'WEGA', minimo: 1 });
  assert.strictEqual(repo.leer('Movimientos').length, 1);
});

test('corregir a un código de otro filtro se rechaza', () => {
  const { servicio, token } = conSesion();
  servicio.crearFiltro(token, nuevo({ codigo: 'A' }));
  const { id } = servicio.crearFiltro(token, nuevo({ codigo: 'B' }));
  assert.throws(() => servicio.corregirFiltro(token, id, { codigo: 'a', tipo: 'Aceite', marca: 'WEGA', minimo: 1 }), /Ya existe/);
});

test('borrar es lógico, registra borrado y libera el código', () => {
  const { servicio, repo, token } = conSesion();
  const { id } = servicio.crearFiltro(token, nuevo());
  servicio.borrarFiltro(token, id);
  assert.strictEqual(repo.leer('Filtros').find(x => x.id === id).borrado, true);
  const m = repo.leer('Movimientos').find(x => x.tipo === 'borrado');
  assert.deepStrictEqual([m.cantidad, m.usuario], [0, 'A1']);
  servicio.crearFiltro(token, nuevo());
  assert.strictEqual(servicio.listarFiltros(token).length, 1);
});

test('corregir o borrar un filtro ya borrado o inexistente se rechaza', () => {
  const { servicio, token } = conSesion();
  const { id } = servicio.crearFiltro(token, nuevo());
  servicio.borrarFiltro(token, id);
  assert.throws(() => servicio.borrarFiltro(token, id), /El filtro está borrado/);
  assert.throws(() => servicio.corregirFiltro(token, 'nope', nuevo()), /No existe el filtro/);
});

test('sin sesión no se puede listar ni crear', () => {
  const { servicio } = armar();
  assert.throws(() => servicio.listarFiltros('x'), /SESION_VENCIDA/);
  assert.throws(() => servicio.crearFiltro('x', nuevo()), /SESION_VENCIDA/);
});

test('inicializarAltas crea el alta de los filtros cargados a mano y completa datos', () => {
  const { servicio, repo } = armar({
    Filtros: [
      { id: 'x1', codigo: ' w 1 ', tipo: 'Aire', marca: 'WEGA', cantidad: 4, minimo: '', borrado: '' },
      { id: 'x2', codigo: 'W2', tipo: 'Aire', marca: 'OTRO', cantidad: '', minimo: 3, borrado: '' }
    ]
  });
  assert.deepStrictEqual(servicio.inicializarAltas(), { filtros: 2 });
  const f = repo.leer('Filtros');
  assert.deepStrictEqual(f.map(x => [x.codigo, x.cantidad, x.minimo, x.borrado]), [['W 1', 4, 1, false], ['W2', 0, 3, false]]);
  const m = repo.leer('Movimientos');
  assert.deepStrictEqual(m.map(x => [x.filtro_id, x.tipo, x.cantidad, x.usuario]), [['x1', 'alta', 4, 'carga inicial'], ['x2', 'alta', 0, 'carga inicial']]);
  assert.deepStrictEqual(servicio.inicializarAltas(), { filtros: 0 }, 'correrla dos veces no duplica');
});

test('inicializarAltas deja tipo y marca en su forma de la lista', () => {
  const { servicio, repo } = armar({ Filtros: [{ id: 'x1', codigo: 'A', tipo: ' aceite ', marca: 'wega', cantidad: 1, minimo: 1 }] });
  servicio.inicializarAltas();
  const f = repo.leer('Filtros')[0];
  assert.deepStrictEqual([f.tipo, f.marca], ['Aceite', 'WEGA']);
});

const OP = '11111111-1111-4111-8111-111111111111';

test('reintentar el alta con el mismo número no crea dos filtros', () => {
  const { servicio, repo, token } = conSesion();
  assert.deepStrictEqual(servicio.crearFiltro(token, nuevo(), OP), { id: OP });
  assert.deepStrictEqual(servicio.crearFiltro(token, nuevo({ codigo: ' w 712/75 ', tipo: 'aceite', minimo: 1 }), OP), { id: OP });
  assert.strictEqual(repo.leer('Filtros').length, 1);
  assert.deepStrictEqual(repo.leer('Movimientos').map(m => m.tipo), ['alta']);
});

test('reintentar el alta después de usar el filtro compara con la cantidad del alta', () => {
  const { servicio, repo, token } = conSesion();
  servicio.crearFiltro(token, nuevo(), OP);
  servicio.usar(token, OP, 1);
  assert.deepStrictEqual(servicio.crearFiltro(token, nuevo(), OP), { id: OP });
  assert.strictEqual(repo.leer('Filtros').length, 1);
});

test('alta con el mismo número y otros datos avisa y no registra', () => {
  const { servicio, repo, token } = conSesion();
  servicio.crearFiltro(token, nuevo(), OP);
  const aviso = /^Error: Eso ya quedó registrado \(filtro W 712\/75\)\. Revisá el historial del filtro\.$/;
  for (const otro of [{ cantidad: 9 }, { codigo: 'W2' }, { tipo: 'Aire' }, { marca: 'OTRO' }, { minimo: 4 }]) {
    assert.throws(() => servicio.crearFiltro(token, nuevo(otro), OP), aviso, JSON.stringify(otro));
  }
  assert.strictEqual(repo.leer('Filtros').length, 1);
  assert.strictEqual(repo.leer('Movimientos').length, 1);
});

test('alta con número mal formado se rechaza', () => {
  const { servicio, repo, token } = conSesion();
  assert.throws(() => servicio.crearFiltro(token, nuevo(), 'x'), /^Error: Operación inválida$/);
  assert.strictEqual(repo.leer('Filtros').length, 0);
});

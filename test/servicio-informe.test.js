const test = require('node:test');
const assert = require('node:assert');
const { armar } = require('./ayuda.js');

// Reloj en 2026-12-20 18:00 Buenos Aires (21:00 UTC).
function escenario() {
  const a = armar();
  a.token = a.servicio.entrar('A1', '1234').token;
  const s = a.servicio, t = a.token;
  a.w1 = s.crearFiltro(t, { codigo: 'W1', tipo: 'Aire', marca: 'WEGA', cantidad: 10, minimo: 1 }).id;
  a.w2 = s.crearFiltro(t, { codigo: 'W2', tipo: 'Aceite', marca: 'OTRO', cantidad: 5, minimo: 1 }).id;
  s.usar(t, a.w1, 2);
  s.ingresar(t, a.w2, 4);
  s.usar(t, a.w2, 1);
  s.usar(t, a.w2, 3);
  a.movs = (tipo) => a.repo.leer('Movimientos').filter(m => m.tipo === tipo);
  return a;
}

test('resumen por filtro: entró, usado y ajustes; ordenado por más usado', () => {
  const a = escenario();
  a.servicio.ajustar(a.token, a.w1, 7, 'conteo');
  const r = a.servicio.movimientosEntre(a.token, '2026-12-01', '2026-12-20');
  assert.deepStrictEqual(r.resumen, [
    { codigo: 'W2', entro: 4, usado: 4, ajustes: 0 },
    { codigo: 'W1', entro: 0, usado: 2, ajustes: -1 }
  ]);
});

test('detalle: todos los movimientos del período, más nuevo primero, con código y nombre', () => {
  const a = escenario();
  const r = a.servicio.movimientosEntre(a.token, '2026-12-20', '2026-12-20');
  assert.strictEqual(r.detalle.length, 6);
  assert.deepStrictEqual(r.detalle[0], {
    fecha: '20/12/2026 18:00', codigo: 'W2', tipo: 'uso', cantidad: -3,
    usuarioNombre: 'Alexis', motivo: '', deshecho: false
  });
  assert.strictEqual(r.detalle[5].tipo, 'alta');
});

test('los días son completos en hora de Buenos Aires', () => {
  const a = escenario();
  // 21:00 UTC del 20/12 sigue siendo el 20/12 en Argentina
  assert.strictEqual(a.servicio.movimientosEntre(a.token, '2026-12-21', '2026-12-31').detalle.length, 0);
  assert.strictEqual(a.servicio.movimientosEntre(a.token, '2026-12-19', '2026-12-19').detalle.length, 0);
  a.avanzar(5 * 60 + 59); // 23:59 en Argentina (02:59 UTC del 21)
  a.servicio.usar(a.token, a.w1, 1);
  a.avanzar(2); // 00:01 del 21/12 en Argentina
  a.servicio.usar(a.token, a.w1, 1);
  assert.strictEqual(a.servicio.movimientosEntre(a.token, '2026-12-20', '2026-12-20').detalle.length, 7);
  assert.strictEqual(a.servicio.movimientosEntre(a.token, '2026-12-21', '2026-12-21').detalle.length, 1);
});

test('lo deshecho no cuenta en el resumen pero se ve en el detalle', () => {
  const a = escenario();
  a.servicio.deshacer(a.token, a.movs('uso').find(m => m.filtro_id === a.w1).id);
  const r = a.servicio.movimientosEntre(a.token, '2026-12-01', '2026-12-31');
  assert.deepStrictEqual(r.resumen.map(x => x.codigo), ['W2']);
  assert.strictEqual(r.detalle.find(m => m.tipo === 'uso' && m.codigo === 'W1').deshecho, true);
  assert.ok(r.detalle.some(m => m.tipo === 'deshacer'));
});

test('incluye filtros borrados y muestra el código actual tras una corrección', () => {
  const a = escenario();
  a.servicio.corregirFiltro(a.token, a.w1, { codigo: 'W1-NUEVO', tipo: 'Aire', marca: 'WEGA', minimo: 1 });
  a.servicio.borrarFiltro(a.token, a.w2);
  const r = a.servicio.movimientosEntre(a.token, '2026-12-01', '2026-12-31');
  assert.ok(r.resumen.some(x => x.codigo === 'W2'));
  assert.ok(r.detalle.some(m => m.codigo === 'W1-NUEVO' && m.tipo === 'uso'));
});

test('fechas inválidas o desde > hasta se rechazan; sin sesión no se puede', () => {
  const a = escenario();
  assert.throws(() => a.servicio.movimientosEntre(a.token, '2026-12-31', '2026-12-01'), /^Error: Rango de fechas inválido$/);
  assert.throws(() => a.servicio.movimientosEntre(a.token, '', '2026-12-01'), /Rango de fechas inválido/);
  assert.throws(() => a.servicio.movimientosEntre(a.token, '2026-13-01', '2026-12-01'), /Rango de fechas inválido/);
  assert.throws(() => a.servicio.movimientosEntre('x', '2026-12-01', '2026-12-31'), /SESION_VENCIDA/);
});

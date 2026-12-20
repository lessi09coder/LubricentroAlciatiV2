const test = require('node:test');
const assert = require('node:assert');
const { armar } = require('./ayuda.js');

test('clave correcta devuelve token y crea sesión de 30 días', () => {
  const { servicio, repo, reloj } = armar();
  const r = servicio.entrar('a1', '1234');
  assert.strictEqual(r.nombre, 'Alexis');
  const s = repo.leer('Sesiones').find(x => x.token === r.token);
  assert.strictEqual(s.usuario, 'A1');
  assert.strictEqual(new Date(s.vence).getTime(), reloj.ahora.getTime() + 30 * 86400000);
  assert.deepStrictEqual(servicio.usuarioDe(r.token), { codigo: 'A1', nombre: 'Alexis' });
});

test('clave guardada como número en la planilla (0123 → 123) funciona', () => {
  const { servicio } = armar();
  assert.strictEqual(servicio.entrar('B2', '0123').nombre, 'Beto');
});

test('código inexistente, clave mal o usuario inactivo dan el mismo mensaje', () => {
  const { servicio } = armar();
  assert.throws(() => servicio.entrar('ZZ', '1234'), /^Error: Código o clave incorrectos$/);
  assert.throws(() => servicio.entrar('A1', '9999'), /^Error: Código o clave incorrectos$/);
  assert.throws(() => servicio.entrar('C3', '5555'), /^Error: Código o clave incorrectos$/);
});

test('un acierto vuelve a cero los intentos fallidos', () => {
  const { servicio, repo } = armar();
  for (let i = 0; i < 4; i++) assert.throws(() => servicio.entrar('A1', '0000'));
  servicio.entrar('A1', '1234');
  assert.strictEqual(Number(repo.leer('Usuarios')[0].intentos_fallidos), 0);
  for (let i = 0; i < 4; i++) assert.throws(() => servicio.entrar('A1', '0000'), /incorrectos/);
});

test('5 claves mal bloquean 15 minutos, aun con la clave correcta', () => {
  const { servicio, avanzar } = armar();
  for (let i = 0; i < 4; i++) assert.throws(() => servicio.entrar('A1', '0000'), /incorrectos/);
  // 21:00 UTC = 18:00 en Buenos Aires; bloqueado hasta 18:15
  assert.throws(() => servicio.entrar('A1', '0000'), /^Error: Bloqueado hasta 18:15$/);
  assert.throws(() => servicio.entrar('A1', '1234'), /Bloqueado hasta 18:15/);
  avanzar(14);
  assert.throws(() => servicio.entrar('A1', '1234'), /Bloqueado/);
  avanzar(1);
  assert.strictEqual(servicio.entrar('A1', '1234').nombre, 'Alexis');
});

test('sesión vencida, inexistente o cerrada da SESION_VENCIDA', () => {
  const { servicio, avanzar } = armar();
  const { token } = servicio.entrar('A1', '1234');
  assert.throws(() => servicio.usuarioDe('otro'), /SESION_VENCIDA/);
  assert.throws(() => servicio.usuarioDe(''), /SESION_VENCIDA/);
  servicio.salir(token);
  assert.throws(() => servicio.usuarioDe(token), /SESION_VENCIDA/);
  const t2 = servicio.entrar('A1', '1234').token;
  avanzar(30 * 24 * 60 + 1);
  assert.throws(() => servicio.usuarioDe(t2), /SESION_VENCIDA/);
});

test('usuario desactivado pierde la sesión abierta', () => {
  const { servicio, repo } = armar();
  const { token } = servicio.entrar('A1', '1234');
  repo.actualizar('Usuarios', 'A1', { activo: false });
  assert.throws(() => servicio.usuarioDe(token), /SESION_VENCIDA/);
});

test('una sesión vencida no borra filas fuera del candado (solo lo hace salir)', () => {
  const { servicio, repo, avanzar } = armar();
  const { token } = servicio.entrar('A1', '1234');
  avanzar(30 * 24 * 60 + 1);
  assert.throws(() => servicio.usuarioDe(token), /SESION_VENCIDA/);
  assert.strictEqual(repo.leer('Sesiones').length, 1);
});

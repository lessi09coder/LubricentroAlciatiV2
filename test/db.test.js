// Pruebas contra un Postgres real. Necesitan DATABASE_URL (si no está, se saltean).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const URL_DB = process.env.DATABASE_URL;
const opciones = { skip: !URL_DB && 'sin DATABASE_URL' };

let sql, ejecutar;
test.before(async () => {
  if (!URL_DB) return;
  const postgres = require('postgres');
  ({ ejecutar } = require('../supabase/functions/_shared/ejecutar.js'));
  sql = postgres(URL_DB, { onnotice: () => {} });
  await sql.unsafe('drop table if exists movimientos, filtros, sesiones, usuarios cascade');
  await sql.unsafe(fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261221000000_esquema.sql'), 'utf8'));
  await sql`insert into usuarios (codigo, nombre, clave) values ('A1', 'Alexis', '0123'), ('B2', 'Beto', '1111')`;
});
test.after(async () => { if (sql) await sql.end(); });

const llamar = (fn, ...args) => ejecutar(sql, fn, args);

test('flujo completo queda guardado en la base', opciones, async () => {
  const e = await llamar('entrar', 'a1', '0123');
  assert.strictEqual(e.ok.nombre, 'Alexis');
  const t = e.ok.token;
  const { ok: { id } } = await llamar('crearFiltro', t, { codigo: 'w 1', tipo: 'aire', marca: 'WEGA', cantidad: 2, minimo: '' });
  assert.deepStrictEqual((await llamar('usar', t, id, 1)).ok, { cantidad: 1 });
  const lista = (await llamar('listarFiltros', t)).ok;
  assert.deepStrictEqual(lista.map(f => [f.codigo, f.tipo, f.cantidad, f.estado]), [['W 1', 'Aire', 1, 'pedir']]);
  const h = (await llamar('historial', t, id)).ok;
  assert.deepStrictEqual(h.map(m => m.tipo), ['uso', 'alta']);
  assert.deepStrictEqual((await llamar('deshacer', t, h[0].id)).ok, { cantidad: 2 });
  const [fila] = await sql`select cantidad from filtros where id = ${id}`;
  assert.strictEqual(fila.cantidad, 2);
  const [suma] = await sql`select sum(cantidad)::int s from movimientos where filtro_id = ${id}`;
  assert.strictEqual(suma.s, 2);
  const inf = (await llamar('movimientosEntre', t, '2020-01-01', '2099-12-31')).ok;
  assert.strictEqual(inf.detalle.length, 3);
});

test('los errores del servicio vuelven como {error} y no dejan cambios a medias', opciones, async () => {
  const t = (await llamar('entrar', 'B2', '1111')).ok.token;
  const { ok: { id } } = await llamar('crearFiltro', t, { codigo: 'E1', tipo: 'Aceite', marca: 'OTRO', cantidad: 0, minimo: 1 });
  assert.deepStrictEqual(await llamar('usar', t, id, 1), { error: 'No hay stock suficiente' });
  assert.deepStrictEqual(await llamar('listarFiltros', 'nada'), { error: 'SESION_VENCIDA' });
  assert.deepStrictEqual(await llamar('noExiste', t), { error: 'Función desconocida' });
  const [c] = await sql`select count(*)::int c from movimientos where filtro_id = ${id}`;
  assert.strictEqual(c.c, 1);
});

test('las claves mal puestas se guardan aunque la llamada falle, y bloquean', opciones, async () => {
  for (let i = 0; i < 4; i++) assert.deepStrictEqual(await llamar('entrar', 'A1', '9999'), { error: 'Código o clave incorrectos' });
  const r = await llamar('entrar', 'A1', '9999');
  assert.match(r.error, /^Bloqueado hasta \d\d:\d\d$/);
  const [u] = await sql`select intentos_fallidos, bloqueado_hasta from usuarios where codigo = 'A1'`;
  assert.strictEqual(u.intentos_fallidos, 0);
  assert.ok(u.bloqueado_hasta instanceof Date);
  assert.match((await llamar('entrar', 'A1', '0123')).error, /Bloqueado/);
  await sql`update usuarios set bloqueado_hasta = null where codigo = 'A1'`;
});

test('dos personas usan la última unidad a la vez: una sola lo logra', opciones, async () => {
  const t1 = (await llamar('entrar', 'A1', '0123')).ok.token;
  const t2 = (await llamar('entrar', 'B2', '1111')).ok.token;
  const { ok: { id } } = await llamar('crearFiltro', t1, { codigo: 'ULT', tipo: 'Aire', marca: 'WEGA', cantidad: 1, minimo: 1 });
  const r = await Promise.all([llamar('usar', t1, id, 1), llamar('usar', t2, id, 1), llamar('usar', t1, id, 1)]);
  assert.strictEqual(r.filter(x => x.ok).length, 1, JSON.stringify(r));
  assert.strictEqual(r.filter(x => x.error === 'No hay stock suficiente').length, 2);
  const [f] = await sql`select cantidad from filtros where id = ${id}`;
  assert.strictEqual(f.cantidad, 0);
});

test('tres reintentos a la vez con el mismo número: un solo movimiento', opciones, async () => {
  const t = (await llamar('entrar', 'B2', '1111')).ok.token;
  const op = '11111111-1111-4111-8111-111111111111';
  const { ok: { id } } = await llamar('crearFiltro', t, { codigo: 'REP', tipo: 'Aire', marca: 'WEGA', cantidad: 5, minimo: 1 });
  const r = await Promise.all([llamar('usar', t, id, 1, op), llamar('usar', t, id, 1, op), llamar('usar', t, id, 1, op)]);
  assert.deepStrictEqual(r, [{ ok: { cantidad: 4 } }, { ok: { cantidad: 4 } }, { ok: { cantidad: 4 } }]);
  const [c] = await sql`select count(*)::int c from movimientos where filtro_id = ${id} and tipo = 'uso'`;
  assert.strictEqual(c.c, 1);
});

test('salir borra la sesión de la base', opciones, async () => {
  const t = (await llamar('entrar', 'B2', '1111')).ok.token;
  await llamar('salir', t);
  const [c] = await sql`select count(*)::int c from sesiones where token = ${t}`;
  assert.strictEqual(c.c, 0);
});

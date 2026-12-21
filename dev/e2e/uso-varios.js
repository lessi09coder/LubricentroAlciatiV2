// Registrar uso de varios filtros desde la pantalla principal. Requiere `node dev/servidor.js` recién arrancado.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  const ok = (c, t) => { if (!c) throw new Error('NO: ' + t); console.log('✓ ' + t); };
  const cant = async (cod) => (await p.textContent(`#lista li:has-text("${cod}") .cant`)).trim();
  const fila = (n) => `#uso-filas .fila-uso:nth-child(${n})`;
  await p.goto('http://localhost:8080');
  await p.fill('[name=codigo]', 'A1'); await p.fill('[name=clave]', '1234'); await p.click('#form-entrar button');
  await p.waitForSelector('#lista li');
  ok((await p.$$('#codigos option')).length === 6, 'sugerencias con los 6 filtros');

  await p.click('#btn-uso');
  ok(await p.isVisible('#form-uso') && (await p.$$('#uso-filas .fila-uso')).length === 1, 'abre con una fila');
  for (let i = 0; i < 3; i++) await p.click('#uso-mas');
  ok((await p.$$('#uso-filas .fila-uso')).length === 4 && await p.isHidden('#uso-mas'), 'hasta 4 filas');

  // errores de validación
  await p.click('#form-uso button[type=submit]');
  ok((await p.textContent('#error-uso')) === 'Elegí al menos un filtro', 'pide al menos uno');
  await p.fill(fila(1) + ' [name=codigo]', 'w 950'); await p.fill(fila(1) + ' [name=cantidad]', '5');
  await p.click('#form-uso button[type=submit]');
  ok((await p.textContent('#error-uso')) === 'De W 950 hay solo 2', 'no deja usar más de lo que hay');
  await p.fill(fila(1) + ' [name=cantidad]', '1');
  await p.fill(fila(2) + ' [name=codigo]', 'NO EXISTE');
  await p.click('#form-uso button[type=submit]');
  ok((await p.textContent('#error-uso')) === 'No existe el filtro NO EXISTE', 'avisa código inexistente');
  await p.fill(fila(2) + ' [name=codigo]', 'W 950');
  await p.click('#form-uso button[type=submit]');
  ok((await p.textContent('#error-uso')) === 'W 950 está repetido', 'avisa repetido');

  // uso válido: 3 filtros, la 4ª fila vacía se ignora
  await p.fill(fila(2) + ' [name=codigo]', 'W 712/75'); await p.fill(fila(2) + ' [name=cantidad]', '2');
  await p.fill(fila(3) + ' [name=codigo]', 'FAP 3000');
  await p.screenshot({ path: '/tmp/e2e/uso-form.png' });
  await p.click('#form-uso button[type=submit]');
  await p.waitForSelector('#uso-ok:not([hidden])');
  ok((await p.textContent('#uso-ok')) === '✓ Uso registrado: W 950 × 1, W 712/75 × 2, FAP 3000 × 1', 'mensaje de ok');
  await p.waitForTimeout(800);
  ok(await cant('W 950') === '1' && await cant('W 712/75') === '6' && await cant('FAP 3000') === '11', 'stock descontado');
  ok(await p.isHidden('#form-uso') && await p.isVisible('#btn-uso'), 'panel se cierra');
  await p.screenshot({ path: '/tmp/e2e/uso-ok.png' });

  // quitar fila y cancelar
  await p.click('#btn-uso'); await p.click('#uso-mas');
  await p.click(fila(2) + ' .quitar');
  ok((await p.$$('#uso-filas .fila-uso')).length === 1, 'quitar fila');
  await p.click('#uso-cancelar');
  ok(await p.isHidden('#form-uso'), 'cancelar');

  // el historial del filtro muestra el uso
  await p.click('#lista li:has-text("FAP 3000")'); await p.waitForTimeout(800);
  ok((await p.textContent('#historial')).includes('Uso'), 'historial con el uso');
  ok(errores.length === 0, 'sin errores ' + errores.join(', '));
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });

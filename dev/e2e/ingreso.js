// Registrar ingreso de varios filtros y lista desplegable de códigos. Requiere `node dev/servidor.js` recién arrancado.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  const ok = (c, t) => { if (!c) throw new Error('NO: ' + t); console.log('✓ ' + t); };
  const cant = async (cod) => (await p.textContent(`#lista li:has-text("${cod}") .cant`)).trim();
  const fila = (n) => `#uso-filas .fila-uso:nth-child(${n})`;
  const opciones = (n) => p.$$eval(fila(n) + ' .sugerencias:not([hidden]) li strong', l => l.map(x => x.textContent));
  await p.goto('http://localhost:8080');
  await p.fill('[name=codigo]', 'A1'); await p.fill('[name=clave]', '1234'); await p.click('#form-entrar button');
  await p.waitForSelector('#lista li');

  await p.click('#btn-ingreso');
  ok((await p.textContent('#uso-titulo')) === 'Registrar ingreso' && await p.isHidden('#botones-mov'), 'abre el panel de ingreso');
  for (let i = 0; i < 9; i++) await p.click('#uso-mas');
  ok((await p.$$('#uso-filas .fila-uso')).length === 10 && await p.isHidden('#uso-mas'), 'hasta 10 filas');
  for (let i = 0; i < 8; i++) await p.click(fila(3) + ' .quitar');

  // lista desplegable
  await p.click(fila(1) + ' [name=codigo]'); await p.keyboard.type('fap');
  let o = await opciones(1);
  ok(o.join('|') === 'FAP 2200|FAP 3000', 'sugiere los que empiezan con FAP: ' + o.join(', '));
  await p.screenshot({ path: '/tmp/e2e/ingreso-lista.png' });
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  ok((await p.inputValue(fila(1) + ' [name=codigo]')) === 'FAP 3000', 'elige con flechas y Enter');
  ok(await p.evaluate(() => document.activeElement.name) === 'cantidad', 'pasa a la cantidad');
  await p.keyboard.type('5');
  await p.click(fila(2) + ' [name=codigo]'); await p.keyboard.type('w712');
  o = await opciones(2);
  ok(o[0] === 'W 712/75', 'encuentra sin espacios ni barra: ' + o.join(', '));
  await p.click(fila(2) + ' .sugerencias li:first-child');
  ok((await p.inputValue(fila(2) + ' [name=codigo]')) === 'W 712/75', 'elige con clic');
  await p.fill(fila(2) + ' [name=cantidad]', '20');
  await p.click(fila(1) + ' [name=codigo]'); await p.keyboard.press('End'); await p.keyboard.type('x');
  ok((await opciones(1)).length === 0, 'sin coincidencias no muestra lista');
  await p.fill(fila(1) + ' [name=codigo]', 'FAP 2200');
  await p.keyboard.press('Escape');

  // ingreso: no controla stock
  await p.click('#form-uso button[type=submit]');
  await p.waitForSelector('#uso-ok:not([hidden])');
  ok((await p.textContent('#uso-ok')) === '✓ Ingreso registrado: FAP 2200 × 5, W 712/75 × 20', 'mensaje de ok');
  await p.waitForTimeout(800);
  ok(await cant('FAP 2200') === '5' && await cant('W 712/75') === '28', 'stock sumado');
  ok(await p.isVisible('#botones-mov'), 'vuelven los botones');
  await p.screenshot({ path: '/tmp/e2e/ingreso-ok.png' });

  // uso usa la misma lista
  await p.click('#btn-uso');
  ok((await p.textContent('#uso-titulo')) === 'Registrar uso', 'panel de uso');
  await p.click(fila(1) + ' [name=codigo]'); await p.keyboard.type('950');
  ok((await opciones(1))[0] === 'W 950', 'uso también sugiere');
  ok(errores.length === 0, 'sin errores ' + errores.join(', '));
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });

// Descarga del stock actual para Excel. Requiere `node dev/servidor.js` corriendo.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  const ok = (c, t) => { if (!c) throw new Error('NO: ' + t); console.log('✓ ' + t); };
  await p.goto('http://localhost:8080');
  await p.fill('[name=codigo]', 'A1'); await p.fill('[name=clave]', '1234'); await p.click('#form-entrar button');
  await p.waitForSelector('#lista li');
  await p.screenshot({ path: '/tmp/e2e/stock-lista.png', fullPage: true });
  const [descarga] = await Promise.all([p.waitForEvent('download'), p.click('#btn-stock-excel')]);
  const nombre = descarga.suggestedFilename();
  ok(/^stock_\d{4}-\d{2}-\d{2}\.csv$/.test(nombre), 'archivo ' + nombre);
  const csv = require('fs').readFileSync(await descarga.path(), 'utf8');
  console.log(csv);
  ok(csv.startsWith('\uFEFFCódigo;Tipo;Marca;Cantidad;Mínimo;Estado\r\n'), 'encabezados');
  ok(csv.includes('W 712/75;Aceite;WEGA;8;2;OK') && csv.includes('FAP 2200;Aire;OTRO;0;1;Sin stock') && csv.includes('WR 123;Combustible;WEGA;1;1;Pedir'), 'filas');
  ok(csv.trim().split('\r\n').length === 7, '6 filtros + encabezado');
  ok(!(await p.isDisabled('#btn-stock-excel')), 'botón vuelve a quedar activo');
  ok(errores.length === 0, 'sin errores ' + errores.join(', '));
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });

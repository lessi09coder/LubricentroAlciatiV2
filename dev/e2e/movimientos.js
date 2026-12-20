// Recorrido de la pantalla Movimientos. Requiere `node dev/servidor.js` corriendo.
const { chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  p.on('dialog', d => { errores.push('dialog: ' + d.message()); d.dismiss(); });
  const ok = (c, t) => { if (!c) throw new Error('NO: ' + t); console.log('✓ ' + t); };
  const esperar = () => p.waitForTimeout(1300);
  await p.goto('http://localhost:8080');
  await p.fill('[name=codigo]', 'A1'); await p.fill('[name=clave]', '1234'); await p.click('#form-entrar button'); await esperar();
  // un uso para que haya algo en el resumen
  await p.click('#lista li:has-text("W 712/75")'); await esperar();
  await p.click('[data-accion=usar]'); await p.fill('#form-accion [name=cantidad]', '2'); await p.click('#form-accion button[type=submit]'); await esperar();
  await p.click('#vista-filtro .volver');
  await p.click('#btn-movs'); await esperar();
  const desde = await p.inputValue('[name=desde]');
  ok(/^\d{4}-\d{2}-01$/.test(desde), 'desde = primero del mes (' + desde + ')');
  const resumen = await p.$$eval('#movs-resumen tr', l => l.map(x => x.textContent));
  ok(resumen.length === 1 && resumen[0].includes('W 712/75'), 'resumen: ' + resumen.join(' | '));
  const n = (await p.$$('#movs-detalle li')).length;
  ok(n === 7, 'detalle con 7 movimientos (6 altas + 1 uso)');
  await p.selectOption('#movs-tipo', 'uso');
  ok((await p.$$('#movs-detalle li')).length === 1, 'filtro por tipo');
  await p.screenshot({ path: '/tmp/e2e/6-movimientos.png', fullPage: true });
  const [descarga] = await Promise.all([p.waitForEvent('download'), p.click('#btn-descargar')]);
  const ruta = await descarga.path();
  const csv = require('fs').readFileSync(ruta, 'utf8');
  ok(descarga.suggestedFilename().startsWith('movimientos_') && descarga.suggestedFilename().endsWith('.csv'), 'archivo ' + descarga.suggestedFilename());
  ok(csv.startsWith('\uFEFFFecha;Código;Tipo;Cantidad;Quién;Motivo;Deshecho') && csv.includes(';W 712/75;Uso;-2;Alexis;;'), 'contenido CSV');
  await p.fill('[name=desde]', '2030-01-01'); await p.click('#form-movs button'); await esperar();
  ok((await p.textContent('#error-movs')) === 'Rango de fechas inválido', 'rango inválido avisado');
  await p.click('#vista-movs .volver');
  ok(!(await p.isHidden('#vista-lista')), 'volver a la lista');
  await b.close();
  if (errores.length) { console.log('ERRORES', errores); process.exit(1); }
})().catch(e => { console.error('FALLA', e.message); process.exit(1); });

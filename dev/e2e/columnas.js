// Lista principal en 4 columnas por tipo, 10 por columna con "Ver todos".
// Requiere `MUCHOS=1 node dev/servidor.js` recién arrancado.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const errores = [];
  const ok = (c, t) => { if (!c) throw new Error('NO: ' + t); console.log('✓ ' + t); };
  for (const [ancho, alto, nombre, cols] of [[1280, 800, 'compu', 4], [360, 740, 'celular', 2]]) {
    const p = await (await b.newContext({ viewport: { width: ancho, height: alto } })).newPage();
    p.on('pageerror', e => errores.push(e.message));
    await p.goto('http://localhost:8080');
    await p.fill('[name=codigo]', 'A1'); await p.fill('[name=clave]', '1234'); await p.click('#form-entrar button');
    await p.waitForSelector('#lista li');
    const titulos = await p.$$eval('.columna h3', l => l.map(x => x.textContent));
    ok(titulos.join('|') === 'Aceite (14)|Aire (2)|Combustible (1)|Habitáculo (1)', nombre + ': columnas ' + titulos.join(', '));
    const porFila = await p.$$eval('.columna', l => new Set(l.map(x => x.getBoundingClientRect().top)).size);
    ok(porFila === 4 / cols, nombre + ': ' + cols + ' columnas por fila');
    const aceite = '.columna[data-tipo="Aceite"]';
    ok((await p.$$(aceite + ' li')).length === 10, nombre + ': muestra 10 de aceite');
    await p.screenshot({ path: `/tmp/e2e/columnas-${nombre}.png` });
    await p.click(aceite + ' .ver-mas');
    ok((await p.$$(aceite + ' li')).length === 14 && (await p.textContent(aceite + ' .ver-mas')) === 'Ver menos', nombre + ': ver todos');
    await p.click(aceite + ' .ver-mas');
    ok((await p.$$(aceite + ' li')).length === 10, nombre + ': ver menos');
    await p.fill('#buscar', 'fap');
    ok((await p.$$('#lista li')).length === 2 && (await p.textContent(aceite + ' .vacio')) === 'Ninguno', nombre + ': búsqueda');
    await p.fill('#buscar', '');
    await p.selectOption('#filtro-tipo', 'Aire');
    ok((await p.$$('.columna')).length === 1, nombre + ': filtro por tipo deja una columna');
    await p.selectOption('#filtro-tipo', '');
    await p.click('#lista li:has-text("FAP 3000")'); await p.waitForTimeout(800);
    ok(await p.isVisible('#vista-filtro'), nombre + ': abre la ficha');
  }
  ok(errores.length === 0, 'sin errores ' + errores.join(', '));
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });

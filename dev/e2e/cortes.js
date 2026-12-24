// Cortes de conexión al guardar: reintentar no duplica. Requiere `node dev/servidor.js` recién arrancado.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  p.setDefaultTimeout(5000);
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  const ok = (c, t) => { if (!c) throw new Error('NO: ' + t); console.log('✓ ' + t); };
  const CORTE = 'No se pudo confirmar. Tocá Guardar de nuevo: no se registra dos veces.';
  const SIN_PANTALLA = 'Se guardó, pero no se pudo actualizar la pantalla.';
  const YA = 'Eso ya quedó registrado';
  const fila = (n) => `#uso-filas .fila-uso:nth-child(${n})`;
  const filas = async () => (await p.$$('#uso-filas .fila-uso')).length;
  const cant = async (cod) => (await p.textContent(`#lista li:has-text("${cod}") .cant`)).trim();
  const texto = async (sel, parte) => {
    await p.waitForFunction(([s, t]) => document.querySelector(s).textContent.includes(t), [sel, parte])
      .catch(async () => { throw new Error(`NO: ${sel} dice "${await p.textContent(sel)}" en vez de "${parte}"`); });
  };
  const guardarPanel = () => p.click('#uso-guardar');
  const guardarForm = () => p.click('#form-accion button[type=submit]');

  // Cada corte se usa una vez, con el primer pedido de esa función.
  // 'guardado': el servidor guarda y la respuesta no llega. 'perdido': no llega al servidor. '502': respuesta HTML.
  let cortes = {};
  const pedidos = [];
  await p.route('**/api', async (route) => {
    const { fn, args } = route.request().postDataJSON();
    pedidos.push({ fn, args });
    const c = cortes[fn];
    if (!c || c.saltar-- > 0) return route.continue();
    delete cortes[fn];
    if (c.como === '502') return route.fulfill({ status: 502, contentType: 'text/html', body: '<html><body>Bad Gateway</body></html>' });
    if (c.como === 'guardado') await route.fetch();
    return route.abort();
  });
  const cortar = (fn, como, saltar) => { cortes[fn] = { como: como || 'guardado', saltar: saltar || 0 }; };
  const ops = (fn) => pedidos.filter(x => x.fn === fn).map(x => x.args[x.args.length - 1]);
  const recargar = async () => { await p.reload(); await p.waitForSelector('#lista li'); };

  await p.goto('http://localhost:8080');
  await p.fill('[name=codigo]', 'A1'); await p.fill('[name=clave]', '1234'); await p.click('#form-entrar button');
  await p.waitForSelector('#lista li');

  // uso de un filtro con corte
  await p.click('#btn-uso');
  await p.fill(fila(1) + ' [name=codigo]', 'FAP 3000');
  cortar('usar'); await guardarPanel();
  await texto('#error-uso', CORTE);
  ok(await p.isVisible('#form-uso') && await filas() === 1, 'uso cortado: el panel queda abierto');
  await guardarPanel();
  await texto('#uso-ok', '✓ Uso registrado: FAP 3000 × 1');
  await recargar();
  ok(await cant('FAP 3000') === '11', 'reintento: se descontó una sola vez');
  ok(ops('usar').length === 2 && ops('usar')[0] === ops('usar')[1], 'el reintento manda el mismo número');

  // ingreso en la ficha: se guarda pero no se puede recargar
  await p.click('#lista li:has-text("AKX 1035")');
  await p.click('[data-accion=ingresar]');
  await p.fill('#form-accion [name=cantidad]', '5');
  cortar('listarFiltros', 'perdido'); await guardarForm();
  await texto('#error-ficha', SIN_PANTALLA);
  ok(await p.isVisible('#vista-filtro') && await p.isHidden('#vista-form'), 'muestra la ficha, no el formulario');
  await recargar();
  ok(await cant('AKX 1035') === '9', 'el ingreso quedó una vez');

  // dos filtros, corte en el segundo, que es la última unidad
  await p.click('#btn-uso'); await p.click('#uso-mas');
  await p.fill(fila(1) + ' [name=codigo]', 'W 950');
  await p.fill(fila(2) + ' [name=codigo]', 'WR 123');
  cortar('usar', 'guardado', 1); await guardarPanel();
  await texto('#error-uso', CORTE);
  await texto('#error-uso', 'Se registró W 950 × 1.');
  await p.waitForFunction(() => [...document.querySelectorAll('#lista li')].some(li => li.textContent.startsWith('W 950') && li.querySelector('.cant').textContent === '1'));
  ok(await filas() === 1 && await p.inputValue(fila(1) + ' [name=codigo]') === 'WR 123', 'queda solo la fila que falta');
  ok(await cant('WR 123') === '0', 'la lista ya muestra la última unidad usada');
  await guardarPanel();
  await texto('#uso-ok', '✓ Uso registrado: W 950 × 1, WR 123 × 1');
  await recargar();
  ok(await cant('W 950') === '1' && await cant('WR 123') === '0', 'cada uno se descontó una vez');

  // cambiar la cantidad después del corte: avisa que ya había quedado
  await p.click('#btn-ingreso');
  await p.fill(fila(1) + ' [name=codigo]', 'FAP 2200'); await p.fill(fila(1) + ' [name=cantidad]', '2');
  cortar('ingresar'); await guardarPanel();
  await texto('#error-uso', CORTE);
  await p.fill(fila(1) + ' [name=cantidad]', '3'); await guardarPanel();
  await texto('#error-uso', YA + ' (ingreso de 2)');
  await p.click('#uso-cancelar');
  await p.waitForFunction(() => [...document.querySelectorAll('#lista li')].some(li => li.textContent.startsWith('FAP 2200') && li.querySelector('.cant').textContent === '2'));
  ok(await p.isHidden('#form-uso'), 'al cancelar se ve lo que había quedado');

  // cancelar un registro a medias dice lo que sí quedó
  await p.click('#btn-ingreso'); await p.click('#uso-mas');
  await p.fill(fila(1) + ' [name=codigo]', 'FAP 2200');
  await p.fill(fila(2) + ' [name=codigo]', 'W 950');
  cortar('ingresar', 'perdido', 1); await guardarPanel();
  await texto('#error-uso', CORTE);
  await p.click('#uso-cancelar');
  await texto('#uso-ok', '✓ Ingreso registrado: FAP 2200 × 1');

  // todo guardado, sin poder recargar
  await p.click('#btn-ingreso');
  await p.fill(fila(1) + ' [name=codigo]', 'W 712/75');
  cortar('listarFiltros', 'perdido'); await guardarPanel();
  await texto('#error-lista', SIN_PANTALLA);
  ok(await p.isHidden('#form-uso'), 'panel cerrado aunque no recargue');

  // respuesta 502 con HTML
  await recargar();
  await p.click('#lista li:has-text("FAP 3000")');
  await p.click('[data-accion=usar]');
  cortar('usar', '502'); await guardarForm();
  await texto('#form-accion .error', CORTE);
  await guardarForm();
  await texto('#ficha-cantidad', '10 unidades');
  ok(true, '502: mismo mensaje y el reintento guarda');

  // ajuste cortado: no lleva número, no promete nada
  await p.click('[data-accion=ajustar]');
  await p.fill('#form-accion [name=cantidad]', '10'); await p.fill('#form-accion [name=motivo]', 'conteo');
  cortar('ajustar', 'perdido'); await guardarForm();
  await texto('#form-accion .error', 'No se pudo conectar. Revisá internet y probá de nuevo.');
  await p.click('#vista-form .volver');

  // deshacer guardado sin poder recargar
  await p.waitForSelector('#historial button');
  cortar('listarFiltros', 'perdido'); await p.click('#historial li:has-text("Uso") button');
  await texto('#error-ficha', SIN_PANTALLA);
  await p.click('#vista-filtro .volver');

  // filtro nuevo con corte y reintento, en un celular sin crypto.randomUUID
  await p.evaluate(() => { Crypto.prototype.randomUUID = undefined; });
  await p.click('#btn-nuevo');
  await p.fill('#form-accion [name=codigo]', 'OC 47');
  cortar('crearFiltro'); await guardarForm();
  await texto('#form-accion .error', CORTE);
  await guardarForm();
  await p.waitForSelector('#vista-lista:not([hidden]) #lista li:has-text("OC 47")');
  ok((await p.$$('#lista li:has-text("OC 47")')).length === 1, 'el filtro existe una sola vez');
  ok(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(ops('crearFiltro')[0]), 'número UUID v4 sin randomUUID');

  // borrado guardado sin poder recargar
  await p.click('#lista li:has-text("OC 47")');
  cortar('listarFiltros', 'perdido'); await p.click('[data-accion=borrar]');
  await texto('#error-lista', SIN_PANTALLA);
  ok(await p.isVisible('#vista-lista'), 'vuelve a la lista');

  ok(errores.length === 0, 'sin errores ' + errores.join(', '));
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });

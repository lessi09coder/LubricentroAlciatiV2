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
  // 'guardado': el servidor guarda y la respuesta no llega. 'colgado': guarda y no responde nunca. 'vencida': sesión vencida. 'perdido': no llega al servidor. '502': respuesta HTML.
  let cortes = {};
  const pedidos = [];
  await p.route('**/api', async (route) => {
    const { fn, args } = route.request().postDataJSON();
    pedidos.push({ fn, args });
    const c = cortes[fn];
    if (!c || c.saltar-- > 0) return route.continue();
    delete cortes[fn];
    if (c.como === 'vencida') return route.fulfill({ contentType: 'application/json', body: '{"error":"SESION_VENCIDA"}' });
    if (c.como === '502') return route.fulfill({ status: 502, contentType: 'text/html', body: '<html><body>Bad Gateway</body></html>' });
    if (c.como === 'guardado') await route.fetch();
    if (c.como === 'colgado') return route.fetch(); // se guarda y la página no recibe nada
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
  await texto('#avisos', SIN_PANTALLA);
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
  ok((await p.textContent('#error-uso')).startsWith('FAP 2200: ' + YA), 'panel: "ya quedó" no dice que no se pudo registrar');
  ok(!(await p.textContent('#error-uso')).includes('Para cargar otra cosa'), 'mismo filtro con otra cantidad: no manda a empezar de nuevo');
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
  await texto('#avisos', SIN_PANTALLA);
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
  await texto('#avisos', SIN_PANTALLA);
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
  await texto('#avisos', SIN_PANTALLA);
  ok(await p.isVisible('#vista-lista'), 'vuelve a la lista');

  // Volver desde un formulario cortado: lo que se ve tiene que ser lo del servidor
  const unidades = async (n) => texto('#ficha-cantidad', n + ' unidades');
  const abrirAccion = async (cod, accion) => {
    await recargar();
    await p.click(`#lista li:has-text("${cod}")`);
    await p.click(`[data-accion=${accion}]`);
  };
  const volver = () => p.click('#vista-form .volver');

  await abrirAccion('FAP 3000', 'usar'); // hay 11
  await p.fill('#form-accion [name=cantidad]', '2');
  cortar('usar'); await guardarForm();
  await texto('#form-accion .error', CORTE);
  await p.fill('#form-accion [name=cantidad]', '3'); await guardarForm();
  await texto('#form-accion .error', YA + ' (uso de 2)');
  await volver();
  await unidades(9);
  await p.waitForSelector('#historial li:has-text("Uso -2")');
  ok(true, 'volver tras "ya quedó registrado": cantidad e historial al día');

  await p.click('[data-accion=ingresar]');
  await p.fill('#form-accion [name=cantidad]', '4');
  cortar('ingresar'); await guardarForm();
  await texto('#form-accion .error', CORTE);
  await volver();
  await unidades(13);
  await p.click('#vista-filtro .volver');
  ok(await cant('FAP 3000') === '13', 'volver apenas ocurrió el corte: ficha y lista al día');

  await p.click('#btn-nuevo');
  await p.fill('#form-accion [name=codigo]', 'OC 48');
  cortar('crearFiltro'); await guardarForm();
  await texto('#form-accion .error', CORTE);
  await volver();
  await p.waitForSelector('#lista li:has-text("OC 48")');
  ok(true, 'volver de un filtro nuevo cortado: aparece en la lista');

  await abrirAccion('FAP 3000', 'ingresar');
  await p.fill('#form-accion [name=cantidad]', '1');
  cortar('ingresar'); await guardarForm();
  await texto('#form-accion .error', CORTE);
  cortar('listarFiltros', 'perdido'); await volver();
  await texto('#avisos', 'No se pudo actualizar la pantalla.');
  ok(await p.isVisible('#vista-filtro'), 'volver sin conexión: avisa en la ficha');

  // conexión colgada: a los 20 segundos se trata como un corte
  await p.clock.install();
  await recargar();
  await p.click('#btn-ingreso');
  await p.fill(fila(1) + ' [name=codigo]', 'AKX 1035'); // hay 9
  cortar('ingresar', 'colgado'); await guardarPanel();
  await p.clock.fastForward(19000);
  ok(await p.isDisabled('#uso-guardar'), 'a los 19 segundos sigue esperando');
  const bloqueados = () => Promise.all(['#uso-mas', '#uso-cancelar', fila(1) + ' [name=codigo]', fila(1) + ' [name=cantidad]', fila(1) + ' .quitar']
    .map(sel => p.$eval(sel, e => e.disabled)));
  ok((await bloqueados()).every(x => x), 'mientras guarda no se puede tocar el panel');
  await p.clock.fastForward(2000);
  await texto('#error-uso', CORTE);
  ok(!(await p.isDisabled('#uso-guardar')) && !(await p.isDisabled('#uso-cancelar')), 'colgado: se puede reintentar o cancelar');
  ok((await bloqueados()).every(x => !x), 'al terminar mal se puede volver a editar');
  await guardarPanel();
  await texto('#uso-ok', '✓ Ingreso registrado: AKX 1035 × 1');
  await recargar();
  ok(await cant('AKX 1035') === '10', 'colgado y reintento: una sola vez');

  // quitar la fila cortada y cancelar: igual se recarga
  await p.click('#btn-ingreso'); await p.click('#uso-mas');
  await p.fill(fila(1) + ' [name=codigo]', 'AKX 1035'); // hay 10
  await p.fill(fila(2) + ' [name=codigo]', 'W 950');
  cortar('ingresar'); await guardarPanel();
  await texto('#error-uso', CORTE);
  await p.click(fila(1) + ' .quitar');
  await p.click('#uso-cancelar');
  await p.waitForFunction(() => [...document.querySelectorAll('#lista li')].some(li => li.textContent.startsWith('AKX 1035') && li.querySelector('.cant').textContent === '11'));
  ok(true, 'quitar la fila cortada no evita la recarga al cancelar');

  // después de guardar solo falla el historial
  await abrirAccion('AKX 1035', 'ingresar');
  await p.fill('#form-accion [name=cantidad]', '1');
  cortar('historial', 'perdido'); await guardarForm();
  await texto('#avisos', SIN_PANTALLA);
  await unidades(12);
  ok(true, 'falla solo el historial: dice que se guardó');
  await recargar();
  await p.click('#lista li:has-text("AKX 1035")');
  await p.waitForSelector('#historial button');
  cortar('historial', 'perdido'); await p.click('#historial button');
  await texto('#avisos', SIN_PANTALLA);
  ok(true, 'deshacer, falla solo el historial: dice que se guardó');

  // la sesión vence en medio de un guardado de varias filas
  await recargar();
  await p.click('#btn-ingreso'); await p.click('#uso-mas');
  await p.fill(fila(1) + ' [name=codigo]', 'FAP 2200'); // hay 3
  await p.fill(fila(2) + ' [name=codigo]', 'WR 123'); // hay 0
  cortar('ingresar', 'vencida', 1); await guardarPanel();
  await p.waitForSelector('#vista-entrar:not([hidden])');
  await p.fill('[name=codigo] >> nth=0', 'A1'); await p.fill('[name=clave]', '1234'); await p.click('#form-entrar button');
  await p.waitForSelector('#vista-lista:not([hidden]) #lista li');
  ok(await filas() === 1 && await p.inputValue(fila(1) + ' [name=codigo]') === 'WR 123', 'al volver a entrar queda solo la fila pendiente');
  await guardarPanel();
  await texto('#uso-ok', '✓ Ingreso registrado: FAP 2200 × 1, WR 123 × 1');
  await recargar();
  ok(await cant('FAP 2200') === '4' && await cant('WR 123') === '1', 'sesión vencida: cada filtro cuenta una vez');

  // cambiar el filtro después del corte: el que quedó registrado es el primero, no el que se ve en la fila
  const YA_USO = YA + ' (uso de 1). Revisá el historial del filtro.';
  const OTRA = ' Para cargar otra cosa, cancelá y empezá de nuevo.';
  const dice = async (sel, exacto, t) => {
    await texto(sel, YA);
    const hay = await p.textContent(sel);
    ok(hay === exacto, t + (hay === exacto ? '' : ': dice "' + hay + '"'));
  };
  const stock = async () => [Number(await cant('FAP 3000')), Number(await cant('W 712/75'))];
  const [fap, w712] = await stock();
  await p.click('#btn-uso');
  await p.fill(fila(1) + ' [name=codigo]', 'FAP 3000');
  cortar('usar'); await guardarPanel(); await texto('#error-uso', CORTE);
  await p.fill(fila(1) + ' [name=codigo]', 'W 712/75'); await guardarPanel();
  await dice('#error-uso', 'FAP 3000: ' + YA_USO + OTRA, 'otro filtro en la fila: nombra al que quedó registrado y dice cómo seguir');
  await p.click('#uso-cancelar'); await recargar();
  ok(JSON.stringify(await stock()) === JSON.stringify([fap - 1, w712]), 'se descontó el primero y no el segundo');
  await p.click('#btn-uso');
  await p.fill(fila(1) + ' [name=codigo]', 'W 712/75'); await guardarPanel();
  await texto('#uso-ok', '✓ Uso registrado: W 712/75 × 1');
  await recargar();
  ok(JSON.stringify(await stock()) === JSON.stringify([fap - 1, w712 - 1]), 'cancelar y empezar de nuevo registra el segundo');

  // dos filtros sin confirmar en la misma fila
  await p.click('#btn-uso');
  await p.fill(fila(1) + ' [name=codigo]', 'FAP 3000');
  cortar('usar'); await guardarPanel(); await texto('#error-uso', 'FAP 3000: ' + CORTE);
  await p.fill(fila(1) + ' [name=codigo]', 'W 712/75');
  cortar('usar', 'perdido'); await guardarPanel(); await texto('#error-uso', 'W 712/75: ' + CORTE);
  await guardarPanel();
  await dice('#error-uso', 'FAP 3000 o W 712/75: ' + YA_USO + OTRA, 'la fila se mandó para dos filtros: nombra a los dos');
  await p.click('#uso-cancelar');

  // lo mismo en el formulario de filtro nuevo
  await p.click('#btn-nuevo'); await p.fill('#form-accion [name=codigo]', 'OC 60');
  cortar('crearFiltro'); await guardarForm(); await texto('#form-accion .error', CORTE);
  await p.fill('#form-accion [name=codigo]', 'OC 61'); await guardarForm();
  await dice('#form-accion .error', YA + ' (filtro OC 60). Revisá el historial del filtro. Para cargar otra cosa, volvé y empezá de nuevo.', 'filtro nuevo con otro código: dice cuál quedó y cómo seguir');
  await volver(); await p.waitForSelector('#lista li:has-text("OC 60")');
  ok((await p.$$('#lista li:has-text("OC 61")')).length === 0, 'el segundo código no se creó');

  ok(errores.length === 0, 'sin errores ' + errores.join(', '));
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });

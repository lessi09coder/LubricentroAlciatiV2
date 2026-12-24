// El stock se actualiza solo, sin molestar lo que se está haciendo. Requiere `node dev/servidor.js` recién arrancado.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  p.setDefaultTimeout(5000);
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  const ok = (c, t) => { if (!c) throw new Error('NO: ' + t); console.log('✓ ' + t); };
  const texto = async (sel, parte) => {
    await p.waitForFunction(([s, t]) => document.querySelector(s).textContent.includes(t), [sel, parte])
      .catch(async () => { throw new Error(`NO: ${sel} dice "${await p.textContent(sel)}" en vez de "${parte}"`); });
  };
  const fila = (n) => `#uso-filas .fila-uso:nth-child(${n})`;
  const cantEnLista = (cod, n) => p.waitForFunction(([c, x]) => [...document.querySelectorAll('#lista li')]
    .some(li => li.textContent.startsWith(c) && li.querySelector('.cant').textContent === x), [cod, n])
    .catch(() => { throw new Error(`NO: la lista no muestra ${n} de ${cod}`); });
  const cantidad = (cod) => p.textContent(`#lista li:has-text("${cod}") .cant`);
  const abrir = (cod) => p.click(`#lista li:has-text("${cod}")`);

  // Otra persona, en otro celular.
  const api = async (fn, ...args) => {
    const r = await (await fetch('http://localhost:8080/api', { method: 'POST', body: JSON.stringify({ fn, args }) })).json();
    if (r.error) throw new Error(r.error);
    return r.ok;
  };
  const otra = (await api('entrar', 'A1', '1234')).token;
  const idDe = async (cod) => (await api('listarFiltros', otra)).find(f => f.codigo === cod).id;
  const otraUsa = async (cod) => api('usar', otra, await idDe(cod), 1);
  for (let i = 1; i <= 10; i++) await api('crearFiltro', otra, { codigo: 'WO ' + (100 + i), tipo: 'Aceite', marca: 'WEGA', cantidad: 20, minimo: 1 });

  const pedidos = [];
  p.on('request', r => { if (r.url().endsWith('/api')) pedidos.push(r.postDataJSON().fn); });
  const cuantos = (fn) => pedidos.filter(x => x === fn).length;
  // regla(fn): qué hacer con el próximo pedido de esa función.
  const reglas = {};
  await p.route('**/api', async (route) => {
    const { fn } = route.request().postDataJSON();
    const r = reglas[fn];
    if (!r) return route.continue();
    delete reglas[fn];
    return r(route);
  });
  // retener(fn): el servidor atiende el pedido ya, pero la respuesta espera a que la suelten.
  const retener = (fn) => {
    let soltar, atendido;
    const espera = new Promise(r => { soltar = r; });
    const llego = new Promise(r => { atendido = r; });
    reglas[fn] = async (route) => {
      const response = await route.fetch();
      atendido();
      await espera;
      return route.fulfill({ response });
    };
    return { llego, soltar: async () => { soltar(); await p.waitForTimeout(300); } };
  };
  const pasaUnMinuto = async () => { await p.clock.fastForward(60000); await p.waitForTimeout(900); }; // lista + historial
  const visibilidad = (v) => p.evaluate((x) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => x });
    document.dispatchEvent(new Event('visibilitychange'));
  }, v);

  await p.clock.install();
  await p.goto('http://localhost:8080');
  await p.fill('#form-entrar [name=codigo]', 'A1'); await p.fill('#form-entrar [name=clave]', '1234'); await p.click('#form-entrar button');
  await p.waitForSelector('#lista li');
  await p.waitForTimeout(500);

  // ---- cada minuto, lista y ficha ----
  await otraUsa('W 950'); // había 2
  ok(await cantidad('W 950') === '2', 'antes del minuto no cambia');
  await p.clock.fastForward(60000);
  await cantEnLista('W 950', '1');
  ok(true, 'a los 60 s la lista se actualiza');

  await abrir('W 950'); await p.waitForSelector('#historial button, #historial li small');
  await otraUsa('W 950');
  await p.clock.fastForward(60000);
  await texto('#ficha-cantidad', '0 unidades');
  await p.waitForFunction(() => document.querySelectorAll('#historial li').length === 3);
  ok(true, 'y la ficha abierta también, con su historial');

  await p.waitForTimeout(500);
  let h = cuantos('historial'), l = cuantos('listarFiltros');
  await otraUsa('WO 101');
  await pasaUnMinuto();
  ok(cuantos('listarFiltros') === l + 1 && cuantos('historial') === h, 'si ese filtro no cambió, no se vuelve a traer el historial');

  await p.click('#vista-filtro .volver'); await p.waitForTimeout(600);
  await abrir('FAP 3000'); await p.waitForSelector('#historial li small'); // hay 12
  await p.click('[data-accion=borrar]');
  await otraUsa('FAP 3000');
  await pasaUnMinuto();
  ok(await p.isVisible('#confirmar-borrar') && (await p.textContent('#ficha-cantidad')).startsWith('12 '), 'con la confirmación de borrar abierta no repinta la ficha');
  await p.click('#no-borrar');
  await p.evaluate(() => { document.querySelector('#error-ficha').textContent = 'un aviso'; document.querySelector('#avisos').innerHTML = '<p>sin confirmar</p>'; });
  await pasaUnMinuto();
  await texto('#ficha-cantidad', '11 unidades');
  ok(await p.textContent('#error-ficha') === 'un aviso' && await p.textContent('#avisos') === 'sin confirmar', 'repinta sin borrar mensajes');

  // si falla el historial, no queda la cantidad nueva con el historial viejo
  await p.evaluate(() => { document.querySelector('#error-ficha').textContent = ''; });
  await otraUsa('FAP 3000');
  reglas.historial = (route) => route.abort();
  await pasaUnMinuto();
  ok((await p.textContent('#ficha-cantidad')).startsWith('11 ') && await p.textContent('#error-ficha') === '', 'historial que falla: la ficha no cambia ni muestra error');
  await pasaUnMinuto();
  await texto('#ficha-cantidad', '10 unidades');
  ok(true, 'y se actualiza en la vuelta siguiente');

  // ---- formularios y Movimientos: nada ----
  await p.click('[data-accion=ingresar]'); await p.fill('#form-accion [name=cantidad]', '7');
  l = cuantos('listarFiltros');
  await pasaUnMinuto(); await visibilidad('visible'); await p.waitForTimeout(500);
  ok(cuantos('listarFiltros') === l && await p.inputValue('#form-accion [name=cantidad]') === '7', 'con un formulario abierto no se pide la lista');
  await p.click('#vista-form .volver'); await p.click('#vista-filtro .volver'); await p.waitForTimeout(600);
  await p.click('#btn-movs'); await p.waitForSelector('#movs-contenido:not([hidden])');
  l = cuantos('listarFiltros');
  await pasaUnMinuto();
  ok(cuantos('listarFiltros') === l, 'en Movimientos tampoco');

  // ---- volver a la lista ----
  await otraUsa('WO 102');
  await p.click('#vista-movs .volver');
  await cantEnLista('WO 102', '19'); await p.waitForTimeout(300);
  ok(cuantos('listarFiltros') === l + 1, '‹ Volver a la lista: se actualiza una vez');
  await abrir('WO 102'); await p.waitForSelector('#historial li small');
  await otraUsa('WO 102'); l = cuantos('listarFiltros');
  await p.goBack();
  await cantEnLista('WO 102', '18'); await p.waitForTimeout(300);
  ok(cuantos('listarFiltros') === l + 1, 'Atrás del celular a la lista: se actualiza una vez');

  l = cuantos('listarFiltros');
  await p.click('#btn-nuevo'); await p.fill('#form-accion [name=codigo]', 'OC 47'); await p.click('#form-accion button[type=submit]');
  await p.waitForSelector('#lista li:has-text("OC 47")'); await p.waitForTimeout(800);
  ok(cuantos('listarFiltros') === l + 1, 'al volver de guardar un filtro nuevo se pide una sola vez');
  await abrir('OC 47'); await p.waitForSelector('#historial li small'); l = cuantos('listarFiltros');
  await p.click('[data-accion=borrar]');
  await p.waitForSelector('#vista-lista:not([hidden])'); await p.waitForTimeout(800);
  ok(cuantos('listarFiltros') === l + 1, 'al borrar, una sola vez');
  l = cuantos('listarFiltros');
  await p.click('#btn-ingreso'); await p.fill(fila(1) + ' [name=codigo]', 'WO 103'); await p.click('#uso-guardar');
  await p.waitForSelector('#uso-ok:not([hidden])'); await p.waitForTimeout(800);
  ok(cuantos('listarFiltros') === l + 1, 'al guardar en el panel, una sola vez');
  await otraUsa('WO 103'); await visibilidad('visible');
  await cantEnLista('WO 103', '20');
  ok(await p.isVisible('#uso-ok') && await p.textContent('#uso-ok') === '✓ Ingreso registrado: WO 103 × 1', 'el mensaje de guardado sigue');

  // ---- al volver a la app, con el panel abierto ----
  await p.click('#lista [data-tipo=Aceite] .ver-mas');
  const enAceite = () => p.$$eval('#lista [data-tipo=Aceite] li', x => x.length);
  const todos = await enAceite();
  await p.click('#btn-ingreso'); await p.fill(fila(1) + ' [name=codigo]', 'WO 10');
  await p.evaluate(() => window.scrollTo(0, 200));
  const y = await p.evaluate(() => window.scrollY);
  ok(y > 0 && await p.isVisible('.sugerencias'), 'panel con sugerencias a la vista');
  await otraUsa('WO 104');
  await visibilidad('visible');
  await cantEnLista('WO 104', '19');
  ok(await p.inputValue(fila(1) + ' [name=codigo]') === 'WO 10' && await p.isVisible('.sugerencias') &&
    await p.evaluate(() => document.activeElement.name) === 'codigo', 'visibilitychange: actualiza y conserva lo escrito, las sugerencias y el foco');
  ok(todos > 10 && await enAceite() === todos, '"Ver todos" sigue abierto');
  ok(await p.evaluate(() => window.scrollY) === y, 'no mueve la pantalla');
  await p.press(fila(1) + ' [name=codigo]', 'Escape');
  await p.click('#uso-cancelar');
  await p.focus('#lista li:has-text("WO 105")');
  await otraUsa('WO 105'); await visibilidad('visible');
  await cantEnLista('WO 105', '19');
  ok(await p.evaluate(() => document.activeElement.textContent.startsWith('WO 105')), 'el foco en la lista se conserva');

  // ---- oculta: nada ----
  l = cuantos('listarFiltros');
  await visibilidad('hidden'); await pasaUnMinuto();
  ok(cuantos('listarFiltros') === l, 'con la página oculta no hay llamadas');
  await visibilidad('visible'); await p.waitForTimeout(600);

  // ---- una actualización demorada no pisa lo guardado ----
  let r = retener('listarFiltros');
  await visibilidad('visible'); await r.llego;
  await p.click('#btn-ingreso'); await p.fill(fila(1) + ' [name=codigo]', 'WO 106'); // había 20
  ok(await p.isEnabled('#uso-guardar'), 'con una actualización en camino se puede guardar');
  await p.click('#uso-guardar'); await cantEnLista('WO 106', '21');
  await r.soltar();
  ok(await cantidad('WO 106') === '21', 'la respuesta demorada no pisa la cantidad nueva');

  await abrir('WO 106'); await p.waitForSelector('#historial li small');
  r = retener('listarFiltros');
  await visibilidad('visible'); await r.llego;
  await p.click('[data-accion=usar]'); await p.click('#form-accion button[type=submit]');
  await texto('#ficha-cantidad', '20 unidades');
  await r.soltar();
  ok((await p.textContent('#ficha-cantidad')).startsWith('20 '), 'en la ficha tampoco');
  await p.click('#vista-filtro .volver'); await p.waitForTimeout(600);

  // ---- abrir sin señal: el error se va cuando vuelve ----
  reglas.listarFiltros = (route) => route.abort();
  await p.reload();
  await texto('#error-lista', 'No se pudo conectar');
  await p.click('#btn-ingreso'); await p.click('#uso-guardar'); // un error de otra clase
  await texto('#error-uso', 'Elegí al menos un filtro');
  await p.evaluate(() => { document.querySelector('#avisos').innerHTML = '<p>sin confirmar</p>'; });
  await visibilidad('visible');
  await cantEnLista('WO 106', '20');
  ok(await p.textContent('#error-lista') === '', 'abrir sin señal: al volver se borra el error de carga');
  ok(await p.textContent('#error-uso') === 'Elegí al menos un filtro' && await p.textContent('#avisos') === 'sin confirmar', 'y no los demás mensajes');
  await p.click('#uso-cancelar');

  // la lista no cambió, pero el error viejo igual se va
  reglas.listarFiltros = (route) => route.abort();
  await p.click('#btn-stock-excel'); await texto('#error-lista', 'No se pudo conectar');
  await pasaUnMinuto();
  ok(await p.textContent('#error-lista') === '', 'con la lista igual, también');

  // ---- si falla, no se dice nada ----
  l = cuantos('listarFiltros');
  reglas.listarFiltros = (route) => route.abort();
  await pasaUnMinuto();
  ok(cuantos('listarFiltros') === l + 1 && await p.textContent('#error-lista') === '', 'corte: sin error');
  reglas.listarFiltros = (route) => route.fulfill({ status: 502, contentType: 'text/html', body: '<html></html>' });
  await pasaUnMinuto();
  ok(await p.textContent('#error-lista') === '', '502: sin error');
  reglas.listarFiltros = (route) => route.fulfill({ contentType: 'application/json', body: '{"error":"SESION_VENCIDA"}' });
  await p.clock.fastForward(60000);
  await texto('#form-entrar .error', 'Tu sesión venció. Entrá de nuevo.');
  ok(await p.isVisible('#vista-entrar'), 'sesión vencida: va a Entrar');
  l = cuantos('listarFiltros');
  await pasaUnMinuto(); await visibilidad('visible'); await p.waitForTimeout(500);
  ok(cuantos('listarFiltros') === l, 'sin sesión no hay llamadas');

  ok(errores.length === 0, 'sin errores ' + errores.join(', '));
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });

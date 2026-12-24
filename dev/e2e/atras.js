// El botón Atrás del celular vuelve un paso, y salir con un guardado en camino no pierde el resultado.
// Requiere `node dev/servidor.js` recién arrancado.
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
  const vista = async (v, t) => {
    await p.waitForSelector(`#vista-${v}:not([hidden])`).catch(() => { throw new Error('NO: ' + t); });
    ok((await p.$$('.vista:not([hidden])')).length === 1, t);
  };
  const fila = (n) => `#uso-filas .fila-uso:nth-child(${n})`;
  const cantEnLista = (cod, n) => p.waitForFunction(([c, x]) => [...document.querySelectorAll('#lista li')]
    .some(li => li.textContent.startsWith(c) && li.querySelector('.cant').textContent === x), [cod, n])
    .catch(() => { throw new Error(`NO: la lista no muestra ${n} de ${cod}`); });
  const abrir = (cod) => p.click(`#lista li:has-text("${cod}")`);
  const accion = (a) => p.click(`[data-accion=${a}]`);
  const guardarForm = () => p.click('#form-accion button[type=submit]');
  const atras = () => p.goBack();
  const entrar = async (codigo) => {
    await p.fill('#form-entrar [name=codigo]', codigo || 'A1'); await p.fill('#form-entrar [name=clave]', '1234'); await p.click('#form-entrar button');
    await p.waitForSelector('#vista-lista:not([hidden]) #lista li');
  };

  // retener(fn): el servidor atiende el próximo pedido de esa función, pero la respuesta espera.
  // Devuelve una función que la suelta: 'llega', 'corte' o 'vencida'. vencer(fn): contesta sesión vencida.
  const reglas = {};
  await p.route('**/api', async (route) => {
    const { fn } = route.request().postDataJSON();
    const r = reglas[fn];
    if (!r) return route.continue();
    delete reglas[fn];
    return r(route);
  });
  const vencer = (fn) => { reglas[fn] = (route) => route.fulfill({ contentType: 'application/json', body: '{"error":"SESION_VENCIDA"}' }); };
  const perder = (fn) => { reglas[fn] = (route) => route.abort(); };
  const retener = (fn) => {
    let soltar;
    const espera = new Promise(r => { soltar = r; });
    reglas[fn] = async (route) => {
      const respuesta = await route.fetch();
      const como = await espera;
      if (como === 'vencida') return route.fulfill({ contentType: 'application/json', body: '{"error":"SESION_VENCIDA"}' });
      return como === 'corte' ? route.abort() : route.fulfill({ response: respuesta });
    };
    return soltar;
  };

  await p.goto('http://localhost:8080');
  await entrar();

  // ---- un paso por vez ----
  await abrir('FAP 3000'); await atras();
  await vista('lista', 'ficha → lista');
  await abrir('FAP 3000'); await accion('usar'); await atras();
  await vista('filtro', 'formulario → ficha');
  await atras();
  await vista('lista', 'ficha → lista, después del formulario');
  await p.click('#btn-movs'); await atras();
  await vista('lista', 'Movimientos → lista');
  await p.click('#btn-uso'); await atras();
  await vista('lista', 'panel → lista');
  ok(await p.isHidden('#form-uso') && await p.isVisible('#btn-uso'), 'el panel queda cerrado');

  await p.click('#btn-uso'); await p.fill(fila(1) + ' [name=codigo]', 'FAP 3000');
  await p.click('#btn-nuevo'); await atras();
  await vista('lista', 'nuevo filtro → panel');
  ok(await p.isVisible('#form-uso') && await p.inputValue(fila(1) + ' [name=codigo]') === 'FAP 3000', 'se conserva lo escrito en el panel');
  await p.click('#btn-nuevo'); await p.fill('#form-accion [name=codigo]', 'OC 47'); await guardarForm();
  await p.waitForSelector('#lista li:has-text("OC 47")');
  ok(await p.isVisible('#form-uso') && await p.inputValue(fila(1) + ' [name=codigo]') === 'FAP 3000', 'y también al crear el filtro nuevo');
  await abrir('OC 47'); await accion('borrar');
  await p.waitForSelector('#vista-lista:not([hidden])');
  ok(await p.inputValue(fila(1) + ' [name=codigo]') === 'FAP 3000' && await p.isVisible('#form-uso'), 'y al borrar un filtro');
  await p.click('#uso-cancelar');
  ok(await p.isHidden('#form-uso'), 'Cancelar cierra el panel');

  // los botones de la pantalla y Atrás se pueden mezclar
  await abrir('FAP 3000'); await accion('usar');
  await p.click('#vista-form .volver'); await accion('ingresar'); // enseguida, sin esperar al navegador
  await vista('form', 'Volver y abrir otra acción enseguida');
  ok((await p.textContent('#form-titulo')) === 'Ingresar FAP 3000', 'queda la segunda acción');
  await atras(); await vista('filtro', 'Atrás desde esa acción → ficha');
  await p.click('#vista-filtro .volver'); await vista('lista', 'Volver → lista');

  // ---- recarga de la página ----
  await abrir('FAP 3000'); await accion('usar');
  await p.reload(); await p.waitForSelector('#vista-lista:not([hidden]) #lista li');
  await atras(); await p.waitForTimeout(300);
  await vista('lista', 'Atrás después de recargar: sigue en la lista');
  await abrir('W 950'); await atras();
  await vista('lista', 'después de recargar, Atrás sigue volviendo un paso');

  // ---- salir con el guardado en camino ----
  // FAP 3000 tiene 12
  await abrir('FAP 3000'); await accion('usar');
  let soltar = retener('usar'); await guardarForm(); await atras();
  await vista('filtro', 'Atrás con el uso en camino');
  soltar('llega');
  await texto('#ficha-cantidad', '11 unidades'); await texto('#historial', 'Uso -1');
  ok(true, 'al terminar, la ficha queda al día');

  await accion('usar'); soltar = retener('usar'); await guardarForm(); await atras(); await atras();
  await p.click('#btn-movs'); await p.waitForSelector('#movs-contenido:not([hidden])');
  soltar('llega');
  await p.waitForFunction(() => document.querySelectorAll('#movs-detalle li').length && [...document.querySelectorAll('#movs-resumen tr')].some(t => t.textContent === 'FAP 3000020') );
  await vista('movs', 'guardado con éxito: no saca de Movimientos y lo muestra');
  await atras(); await cantEnLista('FAP 3000', '10');

  await abrir('FAP 3000'); await accion('usar'); soltar = retener('usar'); await guardarForm();
  await p.click('#vista-form .volver'); await accion('ajustar');
  await p.fill('#form-accion [name=motivo]', 'conteo');
  soltar('corte');
  await texto('#avisos', 'No se pudo confirmar lo de FAP 3000. Revisá el historial del filtro');
  ok(!(await p.textContent('#avisos')).includes('Guardar de nuevo'), 'corte tardío: avisa sin invitar a guardar de nuevo');
  ok(await p.isVisible('#vista-form') && await p.inputValue('#form-accion [name=motivo]') === 'conteo', 'corte tardío: no toca la acción abierta');
  await atras(); await texto('#ficha-cantidad', '9 unidades');
  ok(true, 'corte tardío: la ficha queda al día');

  await accion('usar'); await p.fill('#form-accion [name=cantidad]', '99');
  soltar = retener('usar'); await guardarForm(); await atras(); await atras();
  soltar('llega');
  await texto('#avisos', 'No se pudo registrar FAP 3000: No hay stock suficiente');
  ok(true, 'rechazo tardío: se avisa en la lista');

  await p.click('#btn-nuevo'); await p.fill('#form-accion [name=codigo]', 'OC 48');
  soltar = retener('crearFiltro'); await guardarForm(); await atras(); soltar('corte');
  await texto('#avisos', 'No se pudo confirmar si OC 48 quedó creado.');
  await p.waitForSelector('#lista li:has-text("OC 48")');
  ok(true, 'filtro nuevo, corte tardío: avisa y aparece en la lista');

  // cortado, Atrás y otra acción antes de que llegue la recarga
  await abrir('FAP 3000'); await accion('usar'); // hay 9
  soltar = retener('usar'); await guardarForm(); soltar('corte');
  await texto('#form-accion .error', 'Tocá Guardar de nuevo');
  const lista = retener('listarFiltros');
  await atras(); await accion('ingresar'); await p.fill('#form-accion [name=cantidad]', '7');
  lista('llega');
  await p.waitForFunction(() => document.querySelector('#ficha-cantidad').textContent.startsWith('8 '));
  ok(await p.isVisible('#vista-form') && await p.inputValue('#form-accion [name=cantidad]') === '7', 'recarga tardía: ficha al día sin cambiar de vista');
  await atras(); await atras();

  // ---- panel con el guardado en camino ----
  await p.click('#btn-ingreso'); await p.click('#uso-mas');
  await p.fill(fila(1) + ' [name=codigo]', 'W 950'); await p.fill(fila(2) + ' [name=codigo]', 'WR 123'); // hay 2 y 1
  soltar = retener('ingresar'); await p.click('#uso-guardar'); await atras();
  ok(await p.isHidden('#form-uso'), 'Atrás cierra el panel aunque esté guardando');
  await p.click('#btn-uso'); await p.fill(fila(1) + ' [name=codigo]', 'FAP 3000');
  ok(await p.textContent('#uso-guardar') === 'Guardar uso' && await p.isEnabled('#uso-guardar') && await p.isEnabled('#uso-cancelar'), 'se puede abrir otro panel');
  soltar('llega');
  await texto('#uso-ok', '✓ Ingreso registrado: W 950 × 1, WR 123 × 1');
  await cantEnLista('W 950', '3'); await cantEnLista('WR 123', '2');
  ok(await p.isVisible('#form-uso') && await p.inputValue(fila(1) + ' [name=codigo]') === 'FAP 3000' &&
    await p.textContent('#uso-guardar') === 'Guardar uso', 'el primero termina sin tocar el segundo');
  await atras();

  await p.click('#btn-ingreso'); await p.click('#uso-mas');
  await p.fill(fila(1) + ' [name=codigo]', 'W 950'); await p.fill(fila(2) + ' [name=codigo]', 'WR 123');
  soltar = retener('ingresar'); await p.click('#uso-guardar'); await atras(); soltar('corte');
  await texto('#avisos', 'No se pudo confirmar lo de W 950. Revisá el historial del filtro');
  await texto('#avisos', 'Quedó sin registrar: WR 123 × 1.');
  await cantEnLista('W 950', '4');
  ok(true, 'panel dejado y cortado: dice qué revisar y qué faltó');

  // sale de la cuenta y vuelve a entrar con filas en camino: las que faltan no se mandan con la sesión nueva
  await p.click('#btn-ingreso'); await p.click('#uso-mas');
  await p.fill(fila(1) + ' [name=codigo]', 'W 712/75'); await p.fill(fila(2) + ' [name=codigo]', 'WR 123'); // hay 8 y 2
  soltar = retener('ingresar'); await p.click('#uso-guardar'); await atras();
  await p.click('#btn-salir'); await entrar(); soltar('llega');
  await texto('#avisos', 'Se registró W 712/75 × 1. No se pudo registrar WR 123: la sesión venció.');
  await cantEnLista('W 712/75', '9'); await cantEnLista('WR 123', '2');
  ok(await p.isVisible('#vista-lista'), 'cambio de sesión a mitad del panel: no usa la sesión nueva ni la cierra');

  // el panel sigue debajo de un formulario mientras termina
  await p.click('#btn-ingreso'); await p.fill(fila(1) + ' [name=codigo]', 'W 950');
  soltar = retener('ingresar'); await p.click('#uso-guardar'); await p.click('#btn-nuevo'); soltar('llega');
  await cantEnLista('W 950', '5');
  await vista('form', 'panel terminado debajo: no saca del formulario');
  await atras();
  await vista('lista', 'Atrás desde ahí → lista');
  await texto('#uso-ok', '✓ Ingreso registrado: W 950 × 1');
  ok(await p.isHidden('#form-uso'), 'el panel ya terminado no vuelve a aparecer');

  await p.click('#btn-ingreso'); await p.fill(fila(1) + ' [name=codigo]', 'W 950');
  soltar = retener('ingresar'); await p.click('#uso-guardar'); await p.click('#btn-nuevo'); soltar('corte');
  await texto('#avisos', 'Falta terminar un registro.');
  await atras();
  await texto('#error-uso', 'Tocá Guardar de nuevo');
  await p.click('#uso-guardar'); await p.waitForSelector('#uso-ok:not([hidden])'); await p.waitForTimeout(700); await cantEnLista('W 950', '6');
  ok(true, 'panel cortado debajo: se reintenta con el mismo número');

  // el guardado termina mientras Movimientos todavía carga
  await abrir('W 950'); await accion('ingresar'); await p.fill('#form-accion [name=cantidad]', '1');
  soltar = retener('ingresar'); await guardarForm(); await atras(); await atras();
  const informe = retener('movimientosEntre'); await p.click('#btn-movs'); soltar('llega');
  await p.waitForFunction(() => [...document.querySelectorAll('#movs-resumen tr')].some(t => t.textContent === 'W 950+500'))
    .catch(async () => { throw new Error('NO: el resumen dice ' + await p.textContent('#movs-resumen')); });
  informe('llega'); await p.waitForTimeout(300);
  ok(await p.textContent('#form-movs button') === 'Ver' && await p.isEnabled('#form-movs button'), 'Movimientos: el botón vuelve a decir Ver');
  await atras();

  // falla el historial de la ficha con un formulario encima: no es un guardado
  const historial = retener('historial'); await abrir('W 950'); await accion('ingresar'); historial('corte');
  await texto('#error-ficha', 'No se pudo conectar');
  ok(await p.textContent('#form-accion .error') === '', 'historial sin cargar: el formulario no dice que falló un guardado');
  await atras(); await atras();

  // borrar y deshacer, saliendo antes
  await abrir('OC 48'); soltar = retener('borrarFiltro'); await accion('borrar'); await atras(); await abrir('FAP 3000'); soltar('llega');
  await p.waitForFunction(() => ![...document.querySelectorAll('#lista li')].some(li => li.textContent.startsWith('OC 48')));
  await vista('filtro', 'borrado en camino: no saca de la otra ficha');
  await p.waitForSelector('#historial button');
  soltar = retener('deshacer'); await p.click('#historial button'); await atras(); soltar('llega');
  await cantEnLista('FAP 3000', '9');
  await vista('lista', 'deshacer en camino: no vuelve a la ficha');

  // ---- sesión vencida ----
  await abrir('FAP 3000'); await p.waitForSelector('#historial button');
  await accion('usar'); vencer('usar'); await guardarForm();
  await vista('entrar', 'sesión vencida en un formulario');
  await atras(); await p.waitForTimeout(300);
  await vista('entrar', 'Atrás → sigue en Entrar');
  await entrar();
  await abrir('FAP 3000'); await p.waitForSelector('#historial button');
  vencer('deshacer'); await p.click('#historial button');
  await vista('entrar', 'sesión vencida en la ficha');
  await atras(); await p.waitForTimeout(300);
  await vista('entrar', 'Atrás → sigue en Entrar');
  await texto('#form-entrar .error', 'Tu sesión venció. Entrá de nuevo.');

  // con el panel pendiente y un formulario encima
  await entrar();
  await p.click('#btn-ingreso'); await p.fill(fila(1) + ' [name=codigo]', 'W 950');
  await p.click('#btn-nuevo'); await p.fill('#form-accion [name=codigo]', 'OC 49');
  vencer('crearFiltro'); await guardarForm(); await vista('entrar', 'sesión vencida con el panel debajo');
  await entrar();
  ok(await p.isVisible('#form-uso') && await p.inputValue(fila(1) + ' [name=codigo]') === 'W 950', 'al volver a entrar está el panel');
  await atras(); await p.waitForFunction(() => document.querySelector('#form-uso').hidden);
  await vista('lista', 'y Atrás lo cierra');

  // salir de la app desde la lista con un guardado perdido en camino
  await abrir('FAP 3000'); await accion('usar'); soltar = retener('usar'); await guardarForm(); await atras(); await atras();
  await p.click('#btn-salir'); soltar('corte');
  await texto('#avisos', 'No se pudo confirmar lo de FAP 3000.');
  ok(!(await p.textContent('#avisos')).includes('venció'), 'corte después de Salir: se avisa en Entrar');
  await entrar();

  // sin poder actualizar después de un éxito tardío
  await abrir('FAP 3000'); await accion('usar'); soltar = retener('usar'); await guardarForm(); await atras(); await atras();
  perder('listarFiltros'); soltar('llega');
  await texto('#avisos', 'Se guardó, pero no se pudo actualizar la pantalla.');
  ok(true, 'éxito tardío sin recarga: se avisa');

  // ---- avisos de guardados sin confirmar ----
  const REVISAR = (cod) => `No se pudo confirmar lo de ${cod}. Revisá el historial del filtro antes de cargarlo de nuevo.`;
  const avisos = () => p.$$eval('#avisos p', ps => ps.map(x => x.textContent));
  const soloAvisa = async (textos, t) => {
    await texto('#avisos', textos[textos.length - 1]);
    const hay = await avisos();
    ok(JSON.stringify(hay) === JSON.stringify(textos), t + (JSON.stringify(hay) === JSON.stringify(textos) ? '' : ': dice ' + JSON.stringify(hay)));
  };
  const cantidad = (cod) => p.textContent(`#lista li:has-text("${cod}") .cant`);
  const cortado = async (fn, guardar, donde) => { const s = retener(fn); await guardar(); s('corte'); await texto(donde, 'Tocá Guardar de nuevo'); };
  const guardarPanel = () => p.click('#uso-guardar');
  await p.reload(); await p.waitForSelector('#lista li');

  // guardado con respuesta cortada, y al reintentar venció la sesión
  let habia = Number(await cantidad('FAP 3000'));
  await abrir('FAP 3000'); await accion('usar'); await cortado('usar', guardarForm, '#form-accion .error');
  vencer('usar'); await guardarForm(); await vista('entrar', 'reintento con la sesión vencida');
  await soloAvisa([REVISAR('FAP 3000')], 'formulario incierto y sesión vencida: no dice que no se guardó');
  await texto('#form-entrar .error', 'Tu sesión venció.');
  await entrar(); await cantEnLista('FAP 3000', String(habia - 1));
  await soloAvisa([REVISAR('FAP 3000')], 'el aviso sigue después de entrar');
  await abrir('FAP 3000');
  ok((await avisos()).length === 0, 'abrir otra vista borra el aviso');

  // la sesión vence por otro pedido, con el formulario incierto a la vista
  await atras(); await abrir('W 950'); await p.waitForSelector('#historial button'); await atras();
  const vence = retener('historial'); await abrir('FAP 3000'); await accion('usar');
  await cortado('usar', guardarForm, '#form-accion .error');
  vence('vencida'); await vista('entrar', 'sesión vencida por otro pedido');
  await soloAvisa([REVISAR('FAP 3000')], 'formulario incierto que se pierde al vencer la sesión: avisa');
  await entrar();

  // lo mismo en el panel, dejado de lado mientras reintenta
  await p.click('#btn-uso'); await p.fill(fila(1) + ' [name=codigo]', 'FAP 3000'); await cortado('usar', guardarPanel, '#error-uso');
  soltar = retener('usar'); await guardarPanel(); await atras(); soltar('vencida');
  await vista('entrar', 'panel dejado y sesión vencida');
  await soloAvisa([REVISAR('FAP 3000')], 'panel incierto y dejado: no dice que no se guardó');
  await entrar();

  // en Movimientos: el aviso sale enseguida y la recarga que falla no lo pisa
  await abrir('FAP 3000'); await accion('usar'); soltar = retener('usar'); await guardarForm(); await atras(); await atras();
  await p.click('#btn-movs'); await p.waitForFunction(() => document.querySelector('#form-movs button').textContent === 'Ver');
  let recarga = retener('listarFiltros'); const movs = retener('movimientosEntre'); soltar('corte');
  await soloAvisa([REVISAR('FAP 3000')], 'el aviso no espera a la recarga');
  recarga('llega'); await p.waitForTimeout(200); movs('corte');
  await texto('#error-movs', 'No se pudo conectar');
  await soloAvisa([REVISAR('FAP 3000')], 'falla Movimientos: el aviso sigue');
  await atras();
  ok((await avisos()).length === 0, 'Atrás borra el aviso');

  // en la ficha: falla el historial de la recarga
  await abrir('FAP 3000'); await p.waitForSelector('#historial button');
  await accion('usar'); soltar = retener('usar'); await guardarForm(); await atras(); perder('historial'); soltar('corte');
  await texto('#avisos', 'No se pudo actualizar la pantalla.');
  await soloAvisa([REVISAR('FAP 3000'), 'No se pudo actualizar la pantalla.'], 'falla el historial: el aviso sigue');
  await accion('usar');
  ok((await avisos()).length === 0, 'abrir una acción borra los avisos');
  // el historial que se pidió al abrir la ficha falla después del aviso
  await atras(); await atras();
  const viejo = retener('historial'); await abrir('FAP 3000'); await accion('usar');
  soltar = retener('usar'); await guardarForm(); await atras(); recarga = retener('listarFiltros'); soltar('corte');
  await texto('#avisos', REVISAR('FAP 3000')); viejo('corte');
  await texto('#error-ficha', 'No se pudo conectar');
  await soloAvisa([REVISAR('FAP 3000')], 'falla el historial de abrir la ficha: el aviso sigue');
  recarga('llega'); await p.waitForSelector('#historial button');

  // deshacer cortado: una recarga no borra el aviso, otra acción de guardado sí
  perder('deshacer'); await p.click('#historial button');
  await texto('#avisos', 'No se pudo conectar.');
  soltar = retener('deshacer'); await p.click('#historial button');
  ok((await avisos()).length === 0, 'otro guardado borra el aviso');
  soltar('llega'); await p.waitForFunction(() => !document.querySelector('#historial button:disabled')); await atras();

  // dos guardados inciertos: se ven los dos
  await abrir('W 950'); await accion('ingresar'); await p.fill('#form-accion [name=cantidad]', '1');
  soltar = retener('ingresar'); await guardarForm(); await atras(); await atras();
  await abrir('FAP 3000'); await accion('usar'); const otro = retener('usar'); await guardarForm(); await atras(); await atras();
  soltar('corte'); await texto('#avisos', REVISAR('W 950')); otro('corte');
  await soloAvisa([REVISAR('W 950'), REVISAR('FAP 3000')], 'un aviso no pisa a otro');

  // ---- el panel es de quien lo abrió ----
  await p.click('#btn-ingreso'); await p.fill(fila(1) + ' [name=codigo]', 'W 950'); await cortado('ingresar', guardarPanel, '#error-uso');
  await p.click('#btn-salir');
  await soloAvisa([REVISAR('W 950')], 'Salir con una fila incierta: avisa');
  await entrar();
  ok(await p.isHidden('#form-uso') && await p.isVisible('#btn-uso'), 'Salir descarta el panel');

  const vencerPanel = async () => {
    await p.click('#btn-ingreso'); await p.fill(fila(1) + ' [name=codigo]', 'W 950'); await cortado('ingresar', guardarPanel, '#error-uso');
    vencer('ingresar'); await guardarPanel(); await p.waitForSelector('#vista-entrar:not([hidden])');
  };
  await vencerPanel(); await entrar(' a1 ');
  ok(await p.isVisible('#form-uso') && await p.inputValue(fila(1) + ' [name=codigo]') === 'W 950', 'sesión vencida: la misma persona recupera el panel');
  await texto('#error-uso', 'W 950: No se pudo confirmar. Tocá Guardar de nuevo');
  await guardarPanel(); await texto('#uso-ok', '✓ Ingreso registrado: W 950 × 1');

  await vencerPanel();
  // el servidor de prueba tiene un solo usuario: B2 entra como A1
  reglas.entrar = (route) => route.continue({ postData: JSON.stringify({ fn: 'entrar', args: ['A1', '1234'] }) });
  await entrar('B2');
  ok(await p.isHidden('#form-uso') && await p.isVisible('#btn-uso'), 'sesión vencida: otra persona no recibe el panel');
  await soloAvisa([REVISAR('W 950')], 'y se avisa lo que quedó sin confirmar');

  // ---- irse con el guardado en camino: se dice que sigue y cómo terminó ----
  const TODAVIA = (cod) => `Todavía se está guardando lo de ${cod}.`;
  const GUARDADO = (cod) => `Se guardó lo de ${cod}.`;
  const enRojo = () => p.$$eval('#avisos p', ps => ps.map(x => getComputedStyle(x).borderColor === 'rgb(248, 113, 113)'));
  await p.reload(); await p.waitForSelector('#lista li');
  await p.click('#btn-ingreso'); await p.fill(fila(1) + ' [name=codigo]', 'FAP 3000'); await p.fill(fila(1) + ' [name=cantidad]', '20');
  await guardarPanel(); await p.waitForSelector('#uso-ok:not([hidden])'); await p.waitForTimeout(700); // ya no quedaba
  habia = Number(await cantidad('FAP 3000'));
  await abrir('FAP 3000'); await accion('usar'); soltar = retener('usar'); await guardarForm();
  ok((await avisos()).length === 0, 'mientras espera en el formulario no hay aviso');
  await atras();
  await soloAvisa([TODAVIA('FAP 3000')], 'Atrás con el uso en camino: avisa que sigue');
  await p.click('#vista-filtro .volver'); await p.click('#btn-movs'); await atras(); await vista('lista', 'de paseo mientras guarda');
  await soloAvisa([TODAVIA('FAP 3000')], 'moverse no borra el aviso');
  ok(!(await enRojo())[0], 'y no va en rojo');
  soltar('llega');
  await soloAvisa([GUARDADO('FAP 3000')], 'al terminar bien lo reemplaza');
  ok(!(await enRojo())[0], 'tampoco en rojo');
  await cantEnLista('FAP 3000', String(habia - 1));
  await abrir('FAP 3000');
  ok((await avisos()).length === 0, 'terminado, moverse sí lo borra');

  // con ‹ Volver, y termina mal
  await accion('usar'); soltar = retener('usar'); await guardarForm(); await p.click('#vista-form .volver');
  await soloAvisa([TODAVIA('FAP 3000')], '‹ Volver con el uso en camino: avisa que sigue');
  soltar('corte'); await texto('#avisos', REVISAR('FAP 3000'));
  await soloAvisa([REVISAR('FAP 3000')], 'al terminar mal queda solo el aviso de la falla');
  ok((await enRojo())[0], 'y ese sí en rojo');

  // dos guardados del mismo filtro: cada uno con su aviso
  await accion('usar'); soltar = retener('usar'); await guardarForm(); await atras();
  await accion('usar'); const segundo = retener('usar'); await guardarForm(); await atras();
  soltar('llega'); await texto('#avisos', GUARDADO('FAP 3000'));
  await soloAvisa([GUARDADO('FAP 3000'), TODAVIA('FAP 3000')], 'dos en camino: termina uno y el otro sigue');
  segundo('llega'); await p.waitForFunction(() => !document.querySelector('#avisos').textContent.includes('Todavía'));

  // ya se guardó y se está trayendo la lista: también se fue sin saberlo
  for (const [como, salir] of [['Atrás', atras], ['‹ Volver', () => p.click('#vista-form .volver')]]) {
    await accion('ingresar'); await p.fill('#form-accion [name=cantidad]', '1');
    const trae = retener('listarFiltros');
    const [resp] = await Promise.all([p.waitForResponse(r => r.request().postData()?.includes('"ingresar"')), guardarForm()]);
    await resp.finished(); await p.waitForTimeout(100);
    await salir();
    await soloAvisa([GUARDADO('FAP 3000')], como + ' durante la recarga: dice que se guardó');
    trae('llega'); await p.waitForTimeout(500);
  }
  await accion('ingresar'); await p.fill('#form-accion [name=cantidad]', '1'); await guardarForm();
  await vista('filtro', 'guardado sin irse');
  ok((await avisos()).length === 0, 'si no se fue, no hace falta avisar');
  await atras();

  // el panel dejado de lado
  await p.click('#btn-ingreso'); await p.click('#uso-mas');
  await p.fill(fila(1) + ' [name=codigo]', 'W 950'); await p.fill(fila(2) + ' [name=codigo]', 'WR 123');
  soltar = retener('ingresar'); await guardarPanel(); await atras();
  await soloAvisa([TODAVIA('W 950, WR 123')], 'panel dejado mientras guarda: avisa que sigue');
  await abrir('FAP 3000'); soltar('llega'); await texto('#avisos', GUARDADO('W 950, WR 123'));
  await soloAvisa([GUARDADO('W 950, WR 123')], 'y al terminar, desde otra vista, que se guardó');
  await atras();
  await p.click('#btn-ingreso'); await p.fill(fila(1) + ' [name=codigo]', 'W 950');
  soltar = retener('ingresar'); await guardarPanel(); await p.click('#btn-salir');
  await soloAvisa([TODAVIA('W 950')], 'Salir con el panel guardando: avisa que sigue');
  soltar('corte'); await texto('#avisos', REVISAR('W 950'));
  await soloAvisa([REVISAR('W 950')], 'y si termina mal, solo la falla');
  await entrar();

  // cortado, cambia el filtro, reintenta y se va: nombra al que quedó registrado
  await p.click('#btn-uso'); await p.fill(fila(1) + ' [name=codigo]', 'FAP 3000'); await cortado('usar', guardarPanel, '#error-uso');
  await p.fill(fila(1) + ' [name=codigo]', 'W 950'); soltar = retener('usar'); await guardarPanel(); await atras(); soltar('llega');
  await texto('#avisos', 'Eso ya quedó');
  await soloAvisa(['FAP 3000: Eso ya quedó registrado (uso de 1). Revisá el historial del filtro.'], 'panel dejado: "ya quedó" nombra al filtro correcto');
  await p.click('#btn-nuevo'); await p.fill('#form-accion [name=codigo]', 'OC 70'); await cortado('crearFiltro', guardarForm, '#form-accion .error');
  await p.fill('#form-accion [name=codigo]', 'OC 71'); soltar = retener('crearFiltro'); await guardarForm(); await atras(); soltar('llega');
  await texto('#avisos', 'Eso ya quedó');
  await soloAvisa(['OC 70: Eso ya quedó registrado (filtro OC 70). Revisá el historial del filtro.'], 'filtro nuevo dejado: también');

  // reintento en camino cuando la sesión vence por otro pedido: no se contradice
  await abrir('W 950'); await p.waitForSelector('#historial button'); await atras();
  const venceOtro = retener('historial'); await abrir('FAP 3000'); await accion('usar'); await cortado('usar', guardarForm, '#form-accion .error');
  soltar = retener('usar'); await guardarForm(); venceOtro('vencida'); await vista('entrar', 'vence la sesión con el reintento en camino');
  await soloAvisa([TODAVIA('FAP 3000')], 'solo dice que sigue');
  soltar('llega'); await texto('#avisos', GUARDADO('FAP 3000'));
  await soloAvisa([GUARDADO('FAP 3000')], 'y que se guardó');

  ok(errores.length === 0, 'sin errores ' + errores.join(', '));
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });

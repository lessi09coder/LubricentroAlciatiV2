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
  const entrar = async () => {
    await p.fill('#form-entrar [name=codigo]', 'A1'); await p.fill('#form-entrar [name=clave]', '1234'); await p.click('#form-entrar button');
    await p.waitForSelector('#vista-lista:not([hidden]) #lista li');
  };

  // retener(fn): el servidor atiende el próximo pedido de esa función, pero la respuesta espera.
  // Devuelve una función que la suelta: 'llega' o 'corte'. vencer(fn): contesta sesión vencida.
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
      return (await espera) === 'corte' ? route.abort() : route.fulfill({ response: respuesta });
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
  await texto('#form-accion .error', 'No se pudo confirmar lo de FAP 3000. Revisá el historial del filtro');
  ok(!(await p.textContent('#form-accion .error')).includes('Guardar de nuevo'), 'corte tardío: avisa sin invitar a guardar de nuevo');
  ok(await p.isVisible('#vista-form') && await p.inputValue('#form-accion [name=motivo]') === 'conteo', 'corte tardío: no toca la acción abierta');
  await atras(); await texto('#ficha-cantidad', '9 unidades');
  ok(true, 'corte tardío: la ficha queda al día');

  await accion('usar'); await p.fill('#form-accion [name=cantidad]', '99');
  soltar = retener('usar'); await guardarForm(); await atras(); await atras();
  soltar('llega');
  await texto('#error-lista', 'No se guardó lo de FAP 3000: No hay stock suficiente');
  ok(true, 'rechazo tardío: se avisa en la lista');

  await p.click('#btn-nuevo'); await p.fill('#form-accion [name=codigo]', 'OC 48');
  soltar = retener('crearFiltro'); await guardarForm(); await atras(); soltar('corte');
  await texto('#error-lista', 'No se pudo confirmar si OC 48 quedó creado.');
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
  await texto('#error-lista', 'No se pudo confirmar lo de W 950. Revisá el historial del filtro');
  await texto('#error-lista', 'Quedó sin registrar: WR 123 × 1.');
  await cantEnLista('W 950', '4');
  ok(true, 'panel dejado y cortado: dice qué revisar y qué faltó');

  // sale de la cuenta y vuelve a entrar con filas en camino: las que faltan no se mandan con la sesión nueva
  await p.click('#btn-ingreso'); await p.click('#uso-mas');
  await p.fill(fila(1) + ' [name=codigo]', 'W 712/75'); await p.fill(fila(2) + ' [name=codigo]', 'WR 123'); // hay 8 y 2
  soltar = retener('ingresar'); await p.click('#uso-guardar'); await atras();
  await p.click('#btn-salir'); await entrar(); soltar('llega');
  await texto('#error-lista', 'Se registró W 712/75 × 1. No se guardó lo de WR 123: la sesión venció.');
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
  await texto('#form-accion .error', 'Falta terminar un registro.');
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
  await texto('#form-entrar .error', 'No se pudo confirmar lo de FAP 3000.');
  ok(!(await p.textContent('#form-entrar .error')).includes('venció'), 'corte después de Salir: se avisa en Entrar');
  await entrar();

  // sin poder actualizar después de un éxito tardío
  await abrir('FAP 3000'); await accion('usar'); soltar = retener('usar'); await guardarForm(); await atras(); await atras();
  perder('listarFiltros'); soltar('llega');
  await texto('#error-lista', 'Se guardó, pero no se pudo actualizar la pantalla.');
  ok(true, 'éxito tardío sin recarga: se avisa');

  ok(errores.length === 0, 'sin errores ' + errores.join(', '));
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });

const { chromium } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const p = await b.newPage({ viewport: { width: 360, height: 740 } });
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  p.on('dialog', d => { errores.push('dialog: ' + d.message()); d.dismiss(); });
  const shot = (n) => p.screenshot({ path: `/tmp/e2e/${n}.png`, fullPage: true });
  const ok = (c, t) => { if (!c) throw new Error('NO: ' + t); console.log('✓ ' + t); };
  const esperar = () => p.waitForTimeout(1300);
  const filas = () => p.$$eval('#lista li .cod', l => l.map(x => x.firstChild.textContent));
  const abrir = async (cod) => { await p.click(`#lista li:has-text("${cod}")`); await esperar(); };
  const guardar = async () => { await p.click('#form-accion button[type=submit]'); await esperar(); };

  await p.goto('http://localhost:8080');
  await p.fill('[name=codigo]', 'a1'); await p.fill('[name=clave]', '1234'); await p.click('#form-entrar button');
  await esperar();
  ok((await filas()).length === 6, 'lista con 6 filtros');
  ok((await p.textContent('#aviso-pedir')).includes('3 filtros para pedir'), 'aviso: ' + await p.textContent('#aviso-pedir'));
  await shot('2-lista');
  await p.click('#aviso-pedir'); ok((await filas()).length === 3, 'solo para pedir'); await p.click('#aviso-pedir');
  await p.fill('#buscar', 'fap'); ok((await filas()).join() === 'FAP 2200,FAP 3000', 'buscador');
  await p.fill('#buscar', 'w712'); ok((await filas()).join() === 'W 712/75', 'buscador sin espacios ni barra');
  await p.fill('#buscar', '/'); ok((await filas()).length === 6, 'buscar solo signos no filtra'); await p.fill('#buscar', '');
  await p.selectOption('#filtro-marca', 'OTRO'); ok((await filas()).length === 2, 'filtro marca'); await p.selectOption('#filtro-marca', '');

  await p.click('#btn-nuevo');
  await p.fill('#form-accion [name=codigo]', ' w 712/75'); await guardar();
  ok((await p.textContent('#form-accion .error')).includes('Ya existe'), 'código repetido rechazado');
  await p.fill('#form-accion [name=codigo]', 'oc 47'); await p.fill('#form-accion [name=cantidad]', '2'); await guardar();
  ok((await filas()).includes('OC 47'), 'filtro creado');

  await abrir('OC 47'); await shot('3-ficha');
  await p.click('[data-accion=ingresar]'); await p.fill('#form-accion [name=cantidad]', '3'); await guardar();
  ok((await p.textContent('#ficha-cantidad')).startsWith('5 unidades'), 'ingreso → 5');
  await p.click('[data-accion=usar]'); await p.fill('#form-accion [name=cantidad]', '9'); await guardar();
  ok((await p.textContent('#form-accion .error')) === 'No hay stock suficiente', 'uso de más rechazado');
  await p.fill('#form-accion [name=cantidad]', '1'); await guardar();
  ok((await p.textContent('#ficha-cantidad')).startsWith('4'), 'uso → 4');
  await p.click('[data-accion=ajustar]'); await p.fill('#form-accion [name=cantidad]', '1'); await p.fill('#form-accion [name=motivo]', 'conteo'); await guardar();
  ok((await p.textContent('#ficha-cantidad')).includes('Para pedir'), 'ajuste → 1, para pedir');
  await p.click('[data-accion=corregir]'); await p.fill('#form-accion [name=codigo]', 'OC 48'); await p.fill('#form-accion [name=minimo]', '0'); await guardar();
  ok((await p.textContent('#ficha-codigo')) === 'OC 48', 'corregido');
  await p.click('#historial li:has-text("Uso") button'); await esperar();
  ok((await p.textContent('#ficha-cantidad')).startsWith('2'), 'deshacer uso → 2');
  await shot('4-historial');
  const hist = await p.$$eval('#historial li', l => l.map(x => x.textContent));
  console.log(hist.join('\n  '));
  await p.click('[data-accion=borrar]');
  ok(!(await p.isHidden('#confirmar-borrar')), 'pide confirmación con stock');
  ok((await p.textContent('#confirmar-texto')).includes('2 unidades'), 'muestra cantidad');
  await shot('5-confirmar');
  await p.click('#si-borrar'); await esperar();
  ok(!(await filas()).includes('OC 48'), 'borrado');
  await p.click('#btn-salir'); await esperar();
  ok(!(await p.isHidden('#vista-entrar')), 'salir');
  await b.close();
  if (errores.length) { console.log('ERRORES', errores); process.exit(1); }
})().catch(e => { console.error('FALLA', e.message); process.exit(1); });

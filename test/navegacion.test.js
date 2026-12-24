const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');

function cargar() {
  const ctx = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../web/navegacion.js'), 'utf8'), ctx);
  return ctx.crearNavegacion;
}

// Historial falso: anota las llamadas; el popstate lo dispara cada prueba con alVolver.
function preparar() {
  const llamadas = [], pintadas = [];
  const historial = {
    pushState: (e) => llamadas.push('push ' + e.n),
    replaceState: (e) => llamadas.push('replace ' + e.n),
    go: (d) => llamadas.push('go ' + d)
  };
  return { nav: cargar()(historial, (v) => pintadas.push(v)), llamadas, pintadas };
}

test('navegación: Atrás vuelve de a un paso', () => {
  const { nav, llamadas, pintadas } = preparar();
  nav.reiniciar('lista'); nav.abrir('panel'); nav.abrir('form');
  assert.deepStrictEqual(llamadas, ['replace 0', 'push 1', 'push 2']);
  nav.alVolver({ n: 1 });
  assert.strictEqual(nav.actual(), 'panel');
  nav.alVolver({ n: 0 });
  assert.strictEqual(nav.actual(), 'lista');
  assert.deepStrictEqual(pintadas, ['lista', 'panel', 'form', 'panel', 'lista']);
});

test('navegación: volverA pinta una sola vez, aunque el aviso del navegador llegue después', () => {
  const { nav, llamadas, pintadas } = preparar();
  nav.reiniciar('lista'); nav.abrir('filtro'); nav.abrir('form');
  llamadas.length = pintadas.length = 0;
  nav.volverA('filtro');
  assert.deepStrictEqual(llamadas, ['go -1']);
  nav.alVolver({ n: 1 });
  assert.deepStrictEqual(pintadas, ['filtro']);
  assert.strictEqual(nav.actual(), 'filtro');
  nav.alVolver({ n: 0 });
  assert.strictEqual(nav.actual(), 'lista');
});

test('navegación: volver baja un paso y en el primero no hace nada', () => {
  const { nav, llamadas } = preparar();
  nav.reiniciar('lista'); nav.abrir('movs');
  nav.volver();
  assert.strictEqual(nav.actual(), 'lista');
  nav.alVolver({ n: 0 });
  nav.volver();
  assert.deepStrictEqual(llamadas, ['replace 0', 'push 1', 'go -1']);
});

test('navegación: volverA a la vista actual o a una que no está abierta no hace nada', () => {
  const { nav, llamadas, pintadas } = preparar();
  nav.reiniciar('entrar');
  nav.volverA('filtro'); nav.volverA('entrar');
  assert.strictEqual(nav.actual(), 'entrar');
  assert.deepStrictEqual([llamadas, pintadas], [['replace 0'], ['entrar']]);
});

test('navegación: abrir antes de que el navegador termine de volver espera su turno', () => {
  const { nav, llamadas, pintadas } = preparar();
  nav.reiniciar('lista'); nav.abrir('filtro'); nav.abrir('form');
  llamadas.length = pintadas.length = 0;
  nav.volver(); nav.abrir('form');
  assert.deepStrictEqual(llamadas, ['go -1']);
  nav.alVolver({ n: 1 });
  assert.deepStrictEqual(llamadas, ['go -1', 'push 2']);
  assert.deepStrictEqual(pintadas, ['filtro', 'form']);
  nav.alVolver({ n: 1 });
  assert.strictEqual(nav.actual(), 'filtro');
});

test('navegación: dos vueltas seguidas se completan de a una', () => {
  const { nav, llamadas } = preparar();
  nav.reiniciar('lista'); nav.abrir('panel'); nav.abrir('form');
  llamadas.length = 0;
  nav.volver(); nav.volver();
  assert.strictEqual(nav.actual(), 'lista');
  nav.alVolver({ n: 1 });
  assert.deepStrictEqual(llamadas, ['go -1', 'go -1']);
  nav.alVolver({ n: 0 });
  assert.strictEqual(nav.actual(), 'lista');
});

test('navegación: un paso de una carga anterior no cambia la vista', () => {
  const { nav, llamadas, pintadas } = preparar();
  nav.reiniciar('lista'); nav.abrir('filtro');
  nav.alVolver({ n: 5 });
  assert.strictEqual(nav.actual(), 'filtro');
  assert.strictEqual(llamadas.pop(), 'go -4', 'saltea los pasos viejos');
  nav.alVolver({ n: 1 });
  assert.deepStrictEqual(pintadas, ['lista', 'filtro']);
});

test('navegación: después de reiniciar, Atrás no vuelve a lo anterior', () => {
  const { nav, pintadas } = preparar();
  nav.reiniciar('lista'); nav.abrir('filtro'); nav.reiniciar('entrar');
  nav.alVolver({ n: 0 }); nav.alVolver(null);
  assert.strictEqual(nav.actual(), 'entrar');
  assert.deepStrictEqual(pintadas, ['lista', 'filtro', 'entrar']);
});

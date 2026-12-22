# Registros confiables y uso diario — Plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: superpowers:subagent-driven-development, tarea por tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** que ningún registro se duplique y que la lista, el buscador y el botón Atrás se comporten como espera quien usa la app.

**Arquitectura:** el cliente manda un UUID opcional como último argumento de `ingresar`, `usar` y `crearFiltro`; el servicio lo usa como `id` de la fila y, si ya existe, responde sin escribir. En la página, la comparación de códigos y la navegación pasan a archivos chicos, probables con Node.

**Tecnología:** JavaScript sin framework ni compilación, `node:test`, Playwright, Postgres, Supabase Edge Functions.

**Diseño:** `docs/2026-12-22-registros-confiables-diseno.md`

## Restricciones globales
- Sin dependencias nuevas ni cambios de esquema.
- `web/*.js` son scripts clásicos (globales, estilo ES5 con `var`), no módulos.
- Textos en español rioplatense, copiados exactos del diseño.
- El número de operación es opcional: una página vieja en caché tiene que seguir andando.
- Pruebas: `npm test`. Cada recorrido de `dev/e2e/` necesita `node dev/servidor.js` recién arrancado (`columnas.js`, con `MUCHOS=1`) en el puerto 8080.
- Trabajar en la rama `claude/project-thread-stz1bl`. Nadie despliega ni une a `main` sin el sí de Alexis.

## Foco de revisión
1. Reintentar el uso de la **última** unidad: responde cantidad 0, no "No hay stock suficiente" (Tarea 1).
2. Dos reintentos del mismo número a la vez: un solo movimiento (Tarea 1).
3. Un 502 con HTML en lugar de JSON: se trata como corte, sin texto en inglés (Tarea 3).
4. Una actualización automática que llega después de un guardado: no pisa la cantidad nueva (Tarea 5).
5. Sesión vencida estando en la ficha y después Atrás: queda en Entrar (Tarea 4).

---

### Tarea 1: Número de operación en el servidor

**Archivos:** modificar `supabase/functions/_shared/servicio.js`; probar en `test/servicio-movimientos.test.js`, `test/servicio-filtros.test.js`, `test/db.test.js`.

**Produce:** `ingresar(token, filtroId, cantidad, op?)`, `usar(token, filtroId, cantidad, op?)` → `{cantidad}`; `crearFiltro(token, datos, op?)` → `{id}`.

- [ ] **Paso 1: pruebas que fallan** (`OP = '11111111-1111-4111-8111-111111111111'`, ayudante `conFiltro`)
```js
test('reintentar con el mismo número no registra dos veces', () => {
  const a = conFiltro(1);
  assert.deepStrictEqual(a.servicio.usar(a.token, a.id, 1, OP), { cantidad: 0 });
  assert.deepStrictEqual(a.servicio.usar(a.token, a.id, 1, OP), { cantidad: 0 });
  assert.strictEqual(a.movs('uso').length, 1);
  assert.strictEqual(a.movs('uso')[0].id, OP);
  a.cuadra();
});
test('mismo número con otros datos avisa y no registra', () => {
  const a = conFiltro(5);
  a.servicio.usar(a.token, a.id, 2, OP);
  const aviso = /^Error: Eso ya quedó registrado \(uso de 2\)\. Revisá el historial del filtro\.$/;
  assert.throws(() => a.servicio.usar(a.token, a.id, 3, OP), aviso);
  assert.throws(() => a.servicio.ingresar(a.token, a.id, 2, OP), aviso);
  assert.strictEqual(a.stock(), 3);
});
test('sin número sigue igual; con uno mal formado se rechaza', () => {
  const a = conFiltro(5);
  a.servicio.usar(a.token, a.id, 1); a.servicio.usar(a.token, a.id, 1);
  assert.strictEqual(a.stock(), 3);
  assert.throws(() => a.servicio.usar(a.token, a.id, 1, 'x'), /Operación inválida/);
});
```
  En `servicio-filtros.test.js`: `crearFiltro(token, nuevo(), OP)` dos veces devuelve `{ id: OP }` ambas, con 1 filtro y 1 movimiento `alta`. Repetirlo con `cantidad: 9` lanza `Eso ya quedó registrado (filtro W 712/75). Revisá el historial del filtro.`
  En `db.test.js`: `Promise.all` de tres `usar` con el mismo número sobre stock 5: las tres dan `{ ok: { cantidad: 4 } }` y hay 1 movimiento `uso`.
- [ ] **Paso 2:** `npm test` → fallan las nuevas.
- [ ] **Paso 3: implementar.**
  - `operacion_(op)`: vacío → `null`; si no cumple `/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i` → `Operación inválida`; si cumple, en minúsculas.
  - Validar primero sesión y cantidad. Buscar el número **antes** de `filtroVivo`, del control de stock y de `datosValidos`.
  - Movimiento existente: coinciden `filtro_id`, `tipo` y `cantidad` con signo → `{cantidad}` actual del filtro. Si no → aviso con el tipo y la cantidad sin signo guardados.
  - Filtro existente: se compara código normalizado, tipo, marca, mínimo (vacío = 1) y la cantidad de su `alta`.
  - `registrar` y `mover` reciben un `id` opcional al final; sin él, `nuevoId()`.
- [ ] **Paso 4:** `npm test` → todo pasa. Repetir `test/db.test.js` con `DATABASE_URL` apuntando a un Postgres local descartable (**borra las tablas; nunca la base real**).
- [ ] **Paso 5:** commit `no registrar dos veces la misma operación`.

### Tarea 2: Una sola forma de comparar códigos

**Archivos:** crear `web/codigos.js`; modificar `reglas.js`, `servicio.js` (`datosValidos`), `web/app.js`, `web/index.html`; probar en `test/reglas.test.js`, `test/servicio-filtros.test.js`, `dev/e2e/recorrido.js`.

**Produce:** `claveCodigo(texto) → string` (mayúsculas, solo `A-Z0-9`), exportada en `reglas.js` y global en `web/codigos.js`.

- [ ] **Paso 1: pruebas que fallan**
```js
test('claveCodigo: igual en el servidor y en la página', () => {
  const web = cargarDeWeb('codigos.js').claveCodigo;
  for (const [t, k] of [['w 712/75', 'W71275'], [' W-712 / 75 ', 'W71275'], ['/', ''], [null, '']]) {
    assert.strictEqual(R.claveCodigo(t), k);
    assert.strictEqual(web(t), k);
  }
});
```
  `cargarDeWeb(archivo)` generaliza `cargarACsv` y devuelve el contexto de `vm`. En `servicio-filtros.test.js`: con `W 712/75` creado, crear `w712-75` lanza `Ya existe un filtro con ese código: W 712/75`, también al corregir otro filtro; corregir el propio a `W712/75` se permite; el código `/` lanza `Falta el código`. La prueba existente de la línea 35 pasa a esperar `...ese código: W712`.
  En `recorrido.js`: buscar `w712` deja visible `W 712/75`.
- [ ] **Paso 2:** `npm test` → fallan.
- [ ] **Paso 3: implementar.** Cargar `codigos.js` antes de `app.js`. Reemplazar la función `clave` de `app.js` por `claveCodigo`, y usarla en `pintarLista`, `detalleFiltrado` y `pedidoUso`. Búsqueda sin letras ni números = sin filtro.
- [ ] **Paso 4:** `npm test`, `recorrido.js` e `ingreso.js` pasan.
- [ ] **Paso 5:** commit `comparar códigos sin espacios, barras ni guiones`.

### Tarea 3: Guardado seguro en la página

**Archivos:** crear `dev/e2e/cortes.js`; modificar `web/app.js`.

**Consume:** las firmas con `op` de la Tarea 1.
**Produce:** `nuevaOperacion() → string` (UUID v4; `crypto.randomUUID` o, si falta, `crypto.getRandomValues`); los errores de `llamar` por corte tienen `sinConexion = true`; cada entrada de `FORMS` separa `enviar(f)` (guardar) de `despues()` (recargar y navegar).

- [ ] **Paso 1: recorrido que falla.** `cortes.js` usa `page.route('**/api')` para guardar en el servidor (`route.fetch()`) y después cortar (`route.abort()`):
  - Uso de `FAP 3000` × 1 (hay 12) con corte: `#error-uso` contiene `No se pudo confirmar. Tocá Guardar de nuevo: no se registra dos veces.`; Guardar otra vez → queda **11**.
  - Ingreso de 5 en la ficha de `AKX 1035` (hay 4), con el corte solo en `listarFiltros`: aparece la ficha con `Se guardó, pero no se pudo actualizar la pantalla.`; al recargar hay **9**.
  - Uso de dos filtros con corte en el segundo: el panel queda abierto con 1 fila; Guardar → cada uno descuenta una vez.
  - Filtro nuevo con corte y reintento: existe una sola vez.
  - Respuesta 502 con `<html>`: mismo mensaje de corte.
- [ ] **Paso 2:** correrlo → falla (hoy quedan 10).
- [ ] **Paso 3: implementar.**
  - El número se crea al armar la fila del panel o al abrir el formulario, y no cambia hasta que esa fila o formulario se cierra.
  - Al guardar varios, cada fila guardada se quita del panel. El mensaje final nombra todas, también las del primer intento.
  - `sinConexion` cubre `fetch` rechazado, respuesta que no es JSON y estado 5xx. Solo los guardados con número muestran "Tocá Guardar de nuevo".
  - Deshacer y borrar también separan guardar de recargar.
- [ ] **Paso 4:** pasan `cortes.js`, `uso-varios.js`, `ingreso.js`, `recorrido.js` y `npm test`.
- [ ] **Paso 5:** commit `reintentar después de un corte sin duplicar`.

### Tarea 4: Botón Atrás

**Archivos:** crear `web/navegacion.js`, `test/navegacion.test.js`, `dev/e2e/atras.js`; modificar `web/app.js`, `web/index.html`.

**Produce:** `crearNavegacion(historial, pintar)` con `abrir(vista)`, `volver()`, `volverA(vista)`, `reiniciar(vista)`, `alVolver(estado)` y `actual()`. `historial` es `window.history`; `pintar(vista)` muestra la vista.

- [ ] **Paso 1: pruebas que fallan**, con un historial falso que anota las llamadas:
  - `reiniciar('lista')`, `abrir('panel')`, `abrir('form')`, `alVolver({n:1})` → `actual()` es `'panel'`; `alVolver({n:0})` → `'lista'`.
  - `volverA('filtro')` desde `lista > filtro > form` llama `go(-1)`, pinta `filtro` una vez, y el `alVolver` que llega después no pinta de nuevo.
  - `alVolver({n:5})` con dos pasos no cambia la vista.
  - Después de `reiniciar('entrar')`, `alVolver({n:0})` y `alVolver(null)` dejan `'entrar'`.
- [ ] **Paso 2:** `npm test` → fallan.
- [ ] **Paso 3: implementar.** Una pila de vistas en memoria; cada paso guarda `{n: posición}` con `pushState`, y `reiniciar` usa `replaceState`. En `app.js`, `popstate` llama `alVolver`, y `mostrar(vista)` queda solo como pintor. `panel` es la vista `lista` con `#form-uso` abierto; volver a `lista` lo cierra, abrir algo encima lo conserva. Entrar y cerrar sesión usan `reiniciar`; los botones ‹ Volver y Cancelar, `volver()`; guardar un formulario, `volverA`.
- [ ] **Paso 4: `atras.js`** con `page.goBack()`: ficha → lista; formulario → ficha → lista; Movimientos → lista; panel → lista; panel con `FAP 3000` escrito → + Nuevo filtro → Atrás conserva lo escrito; sesión vencida en la ficha y Atrás → sigue en Entrar. Pasan todos los recorridos y `npm test`.
- [ ] **Paso 5:** commit `el botón Atrás vuelve un paso`.

### Tarea 5: Stock actualizado solo

**Archivos:** crear `dev/e2e/actualizar.js`; modificar `web/app.js`.

**Consume:** `actual()` de la Tarea 4.

- [ ] **Paso 1: recorrido que falla.** Otra sesión, por `fetch` a `/api`, usa 1 de `W 950` (hay 2). Usar `page.clock` para adelantar el tiempo:
  - A los 60 s la lista muestra **1**, y la ficha abierta también.
  - Con un formulario abierto no se llama a `listarFiltros`; con el panel abierto se conserva lo escrito.
  - Al disparar `visibilitychange` con la página visible se actualiza enseguida; oculta, no hay llamadas.
  - Una actualización demorada con `page.route`, que responde después de un ingreso, no pisa la cantidad nueva.
  - Si falla, `#error-lista` sigue vacío.
- [ ] **Paso 2:** correrlo → falla.
- [ ] **Paso 3: implementar** `refrescar()`. Solo corre con sesión, página visible, vista `lista`, `panel` o `filtro`, y sin otra llamada en curso. Un contador sube con cada llamada iniciada por la persona; si cambió mientras tanto, la respuesta se descarta. Repinta solo si los datos cambiaron, y en la ficha no repinta con la confirmación de borrar abierta. Se dispara con `visibilitychange`, al volver a `lista` y con `setInterval` de 60000 ms.
- [ ] **Paso 4:** pasan los nueve recorridos y `npm test`.
- [ ] **Paso 5:** commit `actualizar el stock solo`.

### Tarea 6: Publicar (necesita el sí de Alexis)

- [ ] **Paso 1:** revisión final de toda la rama y PR a `main`.
- [ ] **Paso 2:** con su sí, desplegar **primero** la función `api` (sin exigir JWT) y comprobar que el código desplegado sea el de la rama. La página vieja sigue andando con ella.
- [ ] **Paso 3:** Alexis une el PR y la página se publica sola. Revisar que el workflow termine bien.
- [ ] **Paso 4:** Alexis prueba en el celular: buscar `w712` y usar Atrás.

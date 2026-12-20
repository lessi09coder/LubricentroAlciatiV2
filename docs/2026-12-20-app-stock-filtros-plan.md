# App de stock de filtros — Plan de construcción

> **Para quien ejecute:** usar superpowers:subagent-driven-development o superpowers:executing-plans, tarea por tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** una web app de Google Apps Script, pegada a una planilla de Google, para que 3 personas lleven el stock de filtros del Lubricentro Alciati desde el celular.

**Arquitectura:** toda la lógica vive en un "servicio" de JavaScript puro (`crearServicio(repo, reloj, nuevoId)`) que no conoce Google: recibe un repositorio de tablas. En Google se le pasa un repositorio sobre la planilla; en las pruebas, uno en memoria. `Codigo.js` expone funciones globales para `google.script.run`, con candado (`LockService`). La pantalla es una sola página HTML.

**Tecnología:** Google Apps Script (V8), Google Sheets, HTML/CSS/JS sin librerías. Pruebas con Node 20+ (`node --test`), sin dependencias.

**Diseño:** `/mnt/project-files/diseno/2026-12-20-app-stock-filtros-diseno.md` (copia del documento aprobado: https://claude.ai/artifact/SQq4YLyryX7pf2RcoV9CkS).

## Restricciones globales

- Gratis; Google Sheets como única base de datos; simple ante la duda.
- Textos de la app en español rioplatense ("Ingresá", "Buscá").
- Login: código de usuario + clave de exactamente 4 dígitos.
- `MAX_INTENTOS = 5`, `BLOQUEO_MINUTOS = 15`, `SESION_DIAS = 30`.
- `TIPOS = ['Aceite', 'Aire', 'Combustible', 'Habitáculo']`, `MARCAS = ['WEGA', 'OTRO']`, mínimo por defecto `1`.
- Zona horaria: `America/Argentina/Buenos_Aires`.
- Tipos de movimiento: `alta`, `ingreso`, `uso`, `ajuste`, `correccion`, `deshacer`, `borrado`.
- Nada se borra de la planilla: borrado y deshacer son lógicos.
- Los 3 usuarios pueden hacer todo.
- Cada archivo `.js` de `src/` funciona en Apps Script (scope global, sin `import`) y en Node: termina con `if (typeof module !== 'undefined') module.exports = { ... };`.

## Puntos a vigilar en la revisión

1. **Códigos escritos distinto:** "w712/75 " y "W 712/75" vs "W712/75". Se normaliza a mayúsculas, sin espacios al inicio/fin y con espacios internos colapsados a uno; "W712/75" y "W 712/75" son distintos. Prueba en Tarea 1.
2. **Dos personas usan el último filtro a la vez:** el segundo uso debe fallar con "No hay stock suficiente", no dejar -1. Candado en Tarea 6; regla en Tarea 5.
3. **Cantidades raras:** "", "abc", 0, -2, 1.5 en ingreso/uso; en ajuste 0 es válido. Prueba en Tarea 1.
4. **Sesión vencida o filtro borrado en otra pantalla:** la acción falla con un mensaje claro y la pantalla vuelve al login o recarga la lista. Pruebas en Tareas 3 y 5; manejo en Tarea 7.
5. **Deshacer después de una corrección o un borrado:** deshacer un ingreso de un filtro borrado se rechaza ("El filtro está borrado"); después de una corrección funciona normal. Prueba en Tarea 5.

---

## Estructura de archivos

```
app-stock/
  package.json                 "test": "node --test test/"
  src/appsscript.json          zona horaria, webapp: executeAs USER_DEPLOYING, access ANYONE_ANONYMOUS
  src/Reglas.js                constantes y reglas puras
  src/Repo.js                  crearRepoMemoria(), crearRepoPlanilla(spreadsheet)
  src/Servicio.js              crearServicio(repo, reloj, nuevoId)
  src/Codigo.js                doGet, funciones globales para google.script.run, inicializarAltas
  src/Index.html               página
  src/Estilos.html             CSS
  src/Cliente.html             JS del navegador
  test/reglas.test.js
  test/repo.test.js
  test/servicio-sesion.test.js
  test/servicio-filtros.test.js
  test/servicio-movimientos.test.js
  dev/servidor.js              sirve Index.html con un google.script.run falso sobre el repo en memoria
  GUIA.md                      puesta en marcha para Alexis
```

El código vive en `/mnt/project-files/app-stock/` como repositorio git local (y se copia a la computadora de Alexis si lo pide).

---

### Tarea 1: Reglas puras

**Archivos:** crear `package.json`, `src/Reglas.js`, `test/reglas.test.js`; `git init`.

**Interfaces — produce:**
- Constantes de "Restricciones globales".
- `normalizarCodigo(texto: string) -> string`
- `validarCantidad(valor: any, {permitirCero: boolean}) -> number` (lanza `Error('Cantidad inválida')`)
- `estadoStock(cantidad: number, minimo: number) -> 'ok' | 'pedir' | 'sin_stock'`
- `validarClave(clave: string) -> boolean` (exactamente 4 dígitos)

- [ ] **Paso 1: pruebas que fallan**
  - `normalizarCodigo('  w 712/75 ') === 'W 712/75'`; `normalizarCodigo('W  712') === 'W 712'`.
  - `validarCantidad('3', {permitirCero:false}) === 3`; lanza para `''`, `'abc'`, `0`, `-2`, `1.5` sin cero; `validarCantidad(0, {permitirCero:true}) === 0`.
  - `estadoStock(0,1)==='sin_stock'`, `estadoStock(1,1)==='pedir'`, `estadoStock(2,1)==='ok'`, `estadoStock(3,5)==='pedir'`.
  - `validarClave('0123')` true; `'123'`, `'12345'`, `'12a4'` false.
- [ ] **Paso 2:** `npm test` → FALLA (módulo no existe).
- [ ] **Paso 3:** implementar en `src/Reglas.js`.
- [ ] **Paso 4:** `npm test` → PASA.
- [ ] **Paso 5:** commit "reglas de stock".

### Tarea 2: Repositorio (memoria y planilla)

**Archivos:** crear `src/Repo.js`, `test/repo.test.js`.

**Interfaces — produce** (mismo contrato para los dos):
- `repo.leer(tabla: string) -> Array<Object>` (copias; filas como objetos con las columnas del diseño, sección 6)
- `repo.agregar(tabla: string, fila: Object) -> void`
- `repo.actualizar(tabla: string, id: string, cambios: Object) -> void` (lanza si no existe; en `Usuarios` y `Sesiones` la clave es `codigo` y `token`)
- `repo.eliminar(tabla: 'Sesiones', token: string) -> void` (única tabla donde se borra)
- `crearRepoMemoria(datosIniciales?: {Usuarios?, Filtros?, Movimientos?, Sesiones?})`
- `crearRepoPlanilla(spreadsheet)`: lee encabezados de la fila 1 de cada hoja; crea la hoja con encabezados si falta.

Tablas y columnas, exactas: `Usuarios[codigo,nombre,clave,activo,intentos_fallidos,bloqueado_hasta]`, `Filtros[id,codigo,tipo,marca,cantidad,minimo,borrado,creado,actualizado]`, `Movimientos[id,fecha,usuario,filtro_id,tipo,cantidad,motivo,detalle,deshecho_por]`, `Sesiones[token,usuario,vence]`.

- [ ] **Paso 1: pruebas** (solo memoria): agregar y leer; actualizar cambia solo los campos dados; `leer` devuelve copias (mutarlas no cambia el repo); actualizar un id inexistente lanza.
- [ ] **Paso 2:** `npm test` → FALLA.
- [ ] **Paso 3:** implementar ambos. La de planilla usa `getDataRange().getValues()` y `setValues` sobre la fila encontrada; se prueba recién en la Tarea 8.
- [ ] **Paso 4:** `npm test` → PASA.
- [ ] **Paso 5:** commit "repositorio".

### Tarea 3: Servicio — entrar, sesiones y bloqueo

**Archivos:** crear `src/Servicio.js`, `test/servicio-sesion.test.js`.

**Interfaces — consume:** Reglas, contrato de repo. **Produce:**
- `crearServicio(repo, reloj: () => Date, nuevoId: () => string) -> servicio`
- `servicio.entrar(codigo, clave) -> {token, nombre}`
- `servicio.salir(token) -> void`
- `servicio.usuarioDe(token) -> {codigo, nombre}` (interno; lanza `Error('SESION_VENCIDA')`; las demás funciones lo llaman primero)

- [ ] **Paso 1: pruebas** (reloj falso controlable):
  - Clave correcta → token; queda fila en `Sesiones` con `vence` = ahora + 30 días; `intentos_fallidos` vuelve a 0.
  - Código inexistente o usuario `activo` falso → `Error('Código o clave incorrectos')` (mismo mensaje para no revelar códigos).
  - 5 claves mal seguidas → la 5ª ya responde `Error(/Bloqueado hasta \d\d:\d\d/)`; aun con la clave correcta sigue bloqueado; al minuto 15 entra.
  - `usuarioDe` con token vencido o inexistente → `SESION_VENCIDA`; tras `salir`, también.
- [ ] **Paso 2:** `npm test` → FALLA.
- [ ] **Paso 3:** implementar. Comparar clave como texto (`String(clave)`), porque la planilla puede guardar `0123` como número 123: normalizar con `padStart(4,'0')`.
- [ ] **Paso 4:** `npm test` → PASA.
- [ ] **Paso 5:** commit "entrar y sesiones".

### Tarea 4: Servicio — filtros

**Archivos:** modificar `src/Servicio.js`; crear `test/servicio-filtros.test.js`.

**Produce** (todas reciben `token` primero):
- `listarFiltros(token) -> Array<{id,codigo,tipo,marca,cantidad,minimo,estado}>` sin borrados, ordenada por código.
- `crearFiltro(token, {codigo,tipo,marca,cantidad,minimo}) -> {id}`; `minimo` vacío → 1; cantidad inicial ≥ 0; crea movimiento `alta` con esa cantidad.
- `corregirFiltro(token, id, {codigo,tipo,marca,minimo}) -> void`; movimiento `correccion`, cantidad 0, `detalle` = JSON `{antes:{...}, despues:{...}}` solo con campos que cambiaron; sin cambios → no hace nada.
- `borrarFiltro(token, id) -> void`; `borrado=true`, movimiento `borrado` cantidad 0. (La confirmación por stock la pide la pantalla.)

- [ ] **Paso 1: pruebas:**
  - Crear dos filtros con "w712" y " W712 " → el segundo lanza `Error('Ya existe un filtro con ese código')`.
  - Tipo fuera de `TIPOS` o marca fuera de `MARCAS` → lanza.
  - Corregir código a uno existente → lanza; corregir no cambia `id` ni `cantidad`.
  - Borrar y luego crear con el mismo código → permitido; el borrado no aparece en `listarFiltros`.
  - `estado` en la lista sale de `estadoStock`.
  - Cada operación graba `usuario` y `fecha` del reloj.
- [ ] **Paso 2:** `npm test` → FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** `npm test` → PASA.
- [ ] **Paso 5:** commit "filtros".

### Tarea 5: Servicio — movimientos, historial y deshacer

**Archivos:** modificar `src/Servicio.js`; crear `test/servicio-movimientos.test.js`.

**Produce:**
- `ingresar(token, filtroId, cantidad) -> {cantidad}` (nueva cantidad)
- `usar(token, filtroId, cantidad) -> {cantidad}`
- `ajustar(token, filtroId, cantidadReal, motivo) -> {cantidad}`; guarda la diferencia con signo; diferencia 0 → no registra nada.
- `historial(token, filtroId) -> Array<{id,fecha,usuarioNombre,tipo,cantidad,motivo,detalle,deshecho,puedeDeshacer}>`, más nuevo primero.
- `deshacer(token, movimientoId) -> {cantidad}`; crea `deshacer` con cantidad opuesta y `motivo` = id original; pone `deshecho_por` en el original.

- [ ] **Paso 1: pruebas:**
  - Ingresar 3 a un filtro con 2 → 5; usar 2 → 3; cantidad inválida → lanza (`Cantidad inválida`).
  - Usar más de lo que hay → `Error('No hay stock suficiente')`, sin movimiento.
  - Ajustar sin motivo (o solo espacios) → `Error('Falta el motivo')`; ajustar de 5 a 3 → movimiento `ajuste` −2.
  - Deshacer un uso devuelve el stock; deshacer dos veces → `Error('Ya fue deshecho')`; deshacer `alta`, `correccion`, `borrado` o `deshacer` → `Error('Ese movimiento no se puede deshacer')`.
  - Deshacer un ingreso que dejaría negativo → `Error('No hay stock suficiente para deshacer')`.
  - Cualquier movimiento sobre un filtro borrado (incluido deshacer) → `Error('El filtro está borrado')`.
  - Deshacer un ingreso después de corregir el código del filtro → funciona.
  - Invariante tras cada prueba: `Filtros.cantidad` = suma de sus movimientos.
  - Sesión vencida en cualquier operación → `SESION_VENCIDA`.
- [ ] **Paso 2:** `npm test` → FALLA.
- [ ] **Paso 3:** implementar; `puedeDeshacer` = tipo en `{ingreso,uso,ajuste}` y sin `deshecho_por`.
- [ ] **Paso 4:** `npm test` → PASA.
- [ ] **Paso 5:** commit "movimientos y deshacer".

### Tarea 6: Puente con Google

**Archivos:** crear `src/Codigo.js`, `src/appsscript.json`.

**Produce:** `doGet()` (sirve `Index` con título "Stock de filtros" y meta viewport), `include(nombre)`, y una función global por cada método del servicio con el mismo nombre y parámetros (`entrar`, `salir`, `listarFiltros`, `crearFiltro`, `corregirFiltro`, `borrarFiltro`, `ingresar`, `usar`, `ajustar`, `historial`, `deshacer`), más `inicializarAltas()` para la carga inicial (crea `alta` por cada filtro sin movimientos, con su cantidad actual).

- Cada función global: `LockService.getScriptLock().waitLock(10000)`, arma el servicio con `crearRepoPlanilla(SpreadsheetApp.getActive())`, `() => new Date()`, `Utilities.getUuid`, llama y libera en `finally`. Las de solo lectura (`listarFiltros`, `historial`) no toman candado.
- Fechas: se guardan como `Date`; para la pantalla se devuelven como texto `dd/MM/yyyy HH:mm` en Buenos Aires (`Utilities.formatDate`).
- [ ] **Paso 1:** sin pruebas en Node (todo es API de Google); revisar que cada global coincide con un método del servicio.
- [ ] **Paso 2:** commit "puente con Google".

### Tarea 7: Pantalla

**Archivos:** crear `src/Index.html`, `src/Estilos.html`, `src/Cliente.html`, `dev/servidor.js`.

Pantallas (ver diseño 5.2): **Entrar** · **Lista** (aviso "N filtros para pedir" que filtra; buscador por código mientras escribís; selectores Tipo y Marca; filas con color naranja = pedir, rojo = sin stock; botón "+ Nuevo filtro") · **Ficha del filtro** (datos, botones Ingresar, Registrar uso, Ajuste, Corregir, Borrar; historial con "Deshacer") · formularios de cada acción.

- Celular primero: ancho base 360 px, botones de al menos 44 px de alto, campos de cantidad con `inputmode="numeric"`.
- El token se guarda en `localStorage`. Si el servidor responde `SESION_VENCIDA`, borrarlo y volver a Entrar. Si responde `El filtro está borrado`, mostrar el mensaje y volver a la lista recargada.
- Borrar con stock > 0: confirmación dentro de la página (no `confirm()`) que dice "Este filtro tiene N unidades. ¿Borrarlo igual?".
- Mientras una acción espera al servidor, su botón queda deshabilitado y dice "Guardando…".
- Textos con `textContent` (nunca `innerHTML` con datos de la planilla).
- `dev/servidor.js`: servidor Node en el puerto 8080 que arma la página uniendo los `include`, e inyecta un `google.script.run` falso que llama al servicio con `crearRepoMemoria` y datos de ejemplo (usuario `A1` / clave `1234`, 6 filtros de varios estados).
- [ ] **Paso 1:** `node dev/servidor.js` y abrir en el navegador a 360 px de ancho.
- [ ] **Paso 2:** recorrer: entrar con clave mal 5 veces (ver bloqueo), entrar bien, buscar, filtrar por "para pedir", crear, ingresar, usar más de lo que hay (ver error), ajustar, corregir, deshacer, borrar con stock (ver confirmación), salir. Cada paso se ve y se comporta como dice el diseño.
- [ ] **Paso 3:** commit "pantalla".

### Tarea 8: Guía y prueba en Google

**Archivos:** crear `GUIA.md`.

- Guía paso a paso para Alexis, en español y sin jerga: crear la planilla, Extensiones → Apps Script, pegar cada archivo de `src/` (los `.js` como archivos de script), activar "Mostrar appsscript.json" y pegarlo, Implementar → Nueva implementación → App web (Ejecutar como: yo; Acceso: cualquier persona), autorizar, cargar los 3 usuarios en `Usuarios` (con la columna `clave` en formato texto), cargar filtros existentes y correr `inicializarAltas` una vez, compartir el link y agregarlo a la pantalla de inicio del celular.
- [ ] **Paso 1:** seguir la guía en una planilla de prueba (lo hace Alexis o se hace con su cuenta) y repetir el recorrido de la Tarea 7 en el celular.
- [ ] **Paso 2:** probar el punto 2 de "vigilar": dos celulares registran uso del último filtro al mismo tiempo; uno debe fallar.
- [ ] **Paso 3:** commit "guía de puesta en marcha".

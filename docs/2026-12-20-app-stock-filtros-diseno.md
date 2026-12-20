# App de stock de filtros — Lubricentro Alciati

Documento de diseño · 20/12/2026 · Estado: borrador para aprobar

## 1. Para qué es

El lubricentro necesita saber cuántos filtros de auto tiene, cuáles se están por terminar y quién movió qué. Hoy no hay una herramienta para eso. La app la usan **hasta 3 personas, desde distintos lugares**, sobre todo desde el **celular**, parados en el taller.

**Qué es éxito:** cualquiera de los tres abre la app, encuentra un filtro en segundos, carga un ingreso o un uso, y la lista de "para pedir" refleja la realidad.

## 2. Objetivos, lo que no es, y lo que la haría fracasar

**Objetivos**
- Ver el stock de todos los filtros de un vistazo, con buscador.
- Cargar ingresos y usos rápido desde el celular.
- Avisar dentro de la app qué filtros llegaron a su stock mínimo.
- Que cada cambio quede registrado con quién y cuándo, y se pueda deshacer.

**No es (por ahora)**
- Avisos por email, WhatsApp o notificaciones.
- Precios, ventas, facturación, proveedores u órdenes de compra.
- Otros productos además de filtros.
- Pantalla para administrar usuarios.
- Roles o permisos distintos.

**La haría fracasar aunque "funcione"**
- Que sea lenta o incómoda de usar con una mano en el celular.
- Que el número de stock no se pueda explicar (cambios sin registro).
- Que cueste dinero mantenerla o necesite un técnico para cualquier cambio.

## 3. Restricciones

- **Gratis.**
- **Google Sheets como base de datos.**
- **Simple** (regla de Alexis para todo lo que no esté definido).
- Entrada con **código de usuario + clave de 4 números**, no con cuenta de Google.

## 4. Cómo se construye (enfoques)

| Enfoque | A favor | En contra |
|---|---|---|
| **1. Todo en Google Apps Script** (elegido) | Una sola pieza pegada a la planilla; sin hosting; lo más simple de mantener | 1–2 s por acción; franja de Google arriba ("creada por otro usuario") |
| 2. Página en hosting gratis + Apps Script como motor | Más prolija, instalable como ícono, sin franja | Dos piezas que mantener; más pasos de puesta en marcha |
| Sin código (AppSheet, Glide) | Rápido de armar | Obligan a cuenta de Google en vez de código+clave; límites en el plan gratis |

**Elegido: 1**, por Alexis, porque la regla es la simpleza. Pasar a la 2 más adelante no requiere tocar la planilla.

Detalles del enfoque 1:
- Web app de Apps Script publicada **"ejecutar como: yo (dueño)"** y **"acceso: cualquiera con el link"**. Así los tres no necesitan cuenta de Google; el control de acceso es el login propio de la app.
- El script está vinculado a una planilla de Google de Alexis.
- Una sola página (HTML servido por el script) que llama a funciones del servidor con `google.script.run`.

## 5. Funciones

### 5.1 Entrar
- Pide **código de usuario** y **clave de 4 números**.
- **Bloqueo por intentos fallidos:** a los 5 intentos fallidos seguidos, ese usuario queda bloqueado 15 minutos. *(Decisión del constructor: cantidad y tiempo; Alexis decidió que haya bloqueo.)*
- La sesión se recuerda en ese celular/navegador hasta que se toque "Salir" (o 30 días). *(Decisión del constructor.)*
- La sesión se valida en el servidor en cada acción (un token guardado del lado del servidor), no solo en la pantalla.

### 5.2 Consultar stock (pantalla principal)
```
[⚠ 3 filtros para pedir]                       [Salir]
[ Buscar código...        ]  Tipo: [Todos ▾] Marca: [Todas ▾]
Código     Tipo     Marca   Cant.
W 712/75   Aceite   WEGA      8
FAP 2200   Aire     OTRO      0   ← rojo (sin stock)
WR 123     Comb.    WEGA      1   ← naranja (para pedir)
                                   [+ Nuevo filtro]
```
- Lista de todos los filtros con código, tipo, marca y cantidad.
- Buscador que filtra mientras escribís (por código).
- Filtros por tipo y marca.
- Tocar una fila abre el filtro, con sus acciones: ingresar, registrar uso, ajuste, corregir, historial, borrar.

### 5.3 Stock mínimo y aviso "para pedir"
- Cada filtro tiene un **stock mínimo, por defecto 1**, modificable al crearlo o al corregirlo.
- Si **cantidad ≤ mínimo**: se marca "para pedir" (naranja). Si **cantidad = 0**: rojo.
- Arriba de la pantalla principal: "N filtros para pedir". Al tocarlo, la lista muestra solo esos.
- El aviso es solo dentro de la app. Sin email.

### 5.4 Crear filtro
- Campos: **código**, **tipo**, **marca** (WEGA u OTRO), **cantidad inicial**, **stock mínimo** (por defecto 1).
- El código no puede repetirse (se compara sin distinguir mayúsculas ni espacios de más).
- Lista de tipos: Aceite, Aire, Combustible, Habitáculo. *(Decisión del constructor; se puede cambiar en la planilla.)*
- La cantidad inicial se registra como un movimiento de tipo "alta".

### 5.5 Ingresar stock
- Elegís el filtro (buscador mientras escribís) y la cantidad (entero ≥ 1). Suma.

### 5.6 Registrar uso
- Buscás el filtro mientras escribís y cargás la cantidad (por defecto 1). Descuenta.
- No deja que el stock quede negativo: si pedís más de lo que hay, avisa y no lo registra. *(Decisión del constructor.)*

### 5.7 Ajuste
- Para cuando el número de la app no coincide con el estante: ponés la **cantidad real** y un **motivo** (obligatorio). Se registra la diferencia como movimiento "ajuste".
- Es la única forma de cambiar la cantidad fuera de ingreso/uso.

### 5.8 Corregir filtro
- Cambia **código, tipo, marca y stock mínimo**. **No** cambia la cantidad ni el ID.
- El historial se mantiene. Queda registrado como movimiento "corrección" con el valor anterior y el nuevo.
- No deja poner un código que ya existe.

### 5.9 Historial y deshacer
- Desde cada filtro se ven sus movimientos, del más nuevo al más viejo: fecha y hora, quién, tipo, cantidad, motivo.
- **Deshacer** está disponible para ingresos, usos y ajustes: crea un movimiento inverso ("deshecho") y marca el original como deshecho. No se borra nada.
- Un movimiento ya deshecho no se puede deshacer de nuevo.
- Cualquiera de los tres puede deshacer cualquier movimiento, sin límite de tiempo. *(Decisión del constructor.)*
- Si deshacer un ingreso dejaría el stock negativo, no lo permite y lo explica.

### 5.10 Borrar filtro
- Si tiene stock > 0, pide confirmación mostrando la cantidad.
- El borrado es **lógico**: el filtro se marca como borrado, deja de verse en la lista y queda en el historial ("borrado" con quién y cuándo). Su código queda libre para un filtro nuevo. *(Decisión del constructor, para que nada se pierda si alguien borra por error.)*

### 5.11 Quién hizo qué
- Todo movimiento guarda **usuario, fecha y hora** (hora de Buenos Aires).

### 5.12 Permisos
- Los tres usuarios pueden hacer **todo**. Sin roles.

## 6. Datos (planilla de Google)

**Hoja `Usuarios`** — se carga a mano por Alexis
| codigo | nombre | clave | activo | intentos_fallidos | bloqueado_hasta |
- La clave se guarda tal cual la escribe Alexis, para que pueda cargarla a mano; la planilla es privada de Alexis y la app nunca la muestra. *(Decisión del constructor.)*

**Hoja `Filtros`**
| id | codigo | tipo | marca | cantidad | minimo | borrado | creado | actualizado |
- `id`: generado por la app, nunca cambia.
- `cantidad`: se guarda para que la lista cargue rápido; siempre debe igualar la suma de sus movimientos.

**Hoja `Movimientos`**
| id | fecha | usuario | filtro_id | tipo | cantidad | motivo | detalle | deshecho_por |
- `tipo`: alta, ingreso, uso, ajuste, corrección, deshacer, borrado.
- `cantidad`: con signo (+ suma, − resta; 0 para corrección/borrado).
- `detalle`: para corrección, el antes y después.

**Hoja `Sesiones`** — la usa la app sola: token, usuario, vence.

**Escrituras simultáneas:** como pueden usarla tres personas a la vez, cada acción que cambia datos se hace con un candado del script (`LockService`) para que dos usos al mismo tiempo no se pisen.

## 7. Lo que queda al constructor

- Diseño visual (colores, tipografía), respetando celular primero y botones grandes.
- Estructura del código y cómo probarlo.
- Cómo se generan los IDs y los tokens de sesión.
- Mensajes de error y textos de la pantalla.
- **Carga inicial:** si Alexis ya tiene una lista de filtros, se pega en la hoja `Filtros` siguiendo la guía, y la app genera los movimientos "alta" faltantes con una función de una sola vez. No hay pantalla de importar. *(Decisión del constructor.)*
- Una guía corta para Alexis: cómo crear la planilla, pegar el script, publicarlo y cargar los usuarios.

## 8. Agregado (20/12/2026): pantalla Movimientos entre fechas

Aprobado por Alexis. Para controlar los movimientos de todos los filtros en un período.

- Botón **Movimientos** en la pantalla principal.
- **Desde / Hasta** (calendario), por defecto el mes actual. Se toman días completos en hora de Buenos Aires.
- **Resumen por filtro:** lo que entró (ingresos), lo que se usó (usos) y los ajustes del período. Los movimientos deshechos y sus "deshacer" no cuentan. Ordenado por más usado.
- **Detalle:** todos los movimientos del período, más nuevo primero, con fecha, código, tipo, cantidad, quién y motivo. Incluye filtros ya borrados.
- Filtros en pantalla: tipo de movimiento, quién y código.
- **Descargar para Excel:** baja el detalle filtrado como `.csv` (separado por `;`, con acentos bien), que Excel abre con doble clic. *(Decisión del constructor: CSV en vez de .xlsx, sin librerías extra.)*

Enfoques considerados: armar el informe en una hoja nueva de la planilla (descartado: hay que entrar a Google Sheets, y la app es para el celular) o en la app (elegido).

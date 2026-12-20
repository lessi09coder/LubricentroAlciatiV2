# Cómo poner en marcha la app de stock de filtros

Lleva unos 15 minutos. Solo necesitás tu cuenta de Google y una computadora.

## 1. Crear la planilla

1. Entrá a [sheets.new](https://sheets.new). Se abre una planilla nueva.
2. Arriba a la izquierda, cambiale el nombre por **Stock de filtros**.

## 2. Pegar el programa

1. En la planilla, andá a **Extensiones → Apps Script**. Se abre el editor en otra pestaña.
2. A la izquierda vas a ver un archivo `Código.gs`. Borrá todo lo que tiene adentro.
3. Creá estos 8 archivos con el botón **+** (al lado de "Archivos") y pegá en cada uno el contenido del archivo con el mismo nombre de la carpeta `src`:

   | Tipo en el botón + | Nombre (sin extensión) | Contenido de |
   |---|---|---|
   | Secuencia de comandos | `Reglas` | `src/Reglas.js` |
   | Secuencia de comandos | `Repo` | `src/Repo.js` |
   | Secuencia de comandos | `Servicio` | `src/Servicio.js` |
   | (usá el `Código.gs` que ya está) | `Código` | `src/Codigo.js` |
   | HTML | `Index` | `src/Index.html` |
   | HTML | `Estilos` | `src/Estilos.html` |
   | HTML | `Csv` | `src/Csv.html` |
   | HTML | `Cliente` | `src/Cliente.html` |

4. Andá a **Configuración del proyecto** (el engranaje ⚙ a la izquierda) y tildá **Mostrar el archivo de manifiesto "appsscript.json" en el editor**.
5. Volvé al editor, abrí `appsscript.json`, borrá su contenido y pegá el de `src/appsscript.json`.
6. Guardá con el ícono del disquete (o Ctrl+S).

## 3. Preparar las hojas

1. Arriba, en la lista de funciones, elegí **prepararPlanilla** y tocá **Ejecutar**.
2. Google te va a pedir permiso. Tocá **Revisar permisos**, elegí tu cuenta, después **Configuración avanzada → Ir a Stock de filtros (no seguro)** y **Permitir**. Dice "no seguro" porque el programa lo hiciste vos y Google no lo revisó; solo puede tocar esta planilla.
3. Volvé a la planilla: ahora tiene las hojas **Usuarios**, **Filtros**, **Movimientos** y **Sesiones**.

## 4. Cargar los usuarios

En la hoja **Usuarios**, una fila por persona (máximo las 3 que van a usarla):

| codigo | nombre | clave | activo | intentos_fallidos | bloqueado_hasta |
|---|---|---|---|---|---|
| A1 | Alexis | 1234 | si | 0 | |

- **codigo**: lo que cada uno escribe para entrar. Corto, por ejemplo sus iniciales.
- **clave**: 4 números. La columna ya está como texto, así que `0123` se guarda bien.
- **activo**: `si`. Para sacarle el acceso a alguien, poné `no`.
- Dejá las dos últimas columnas en 0 y vacía; la app las usa sola.

## 5. Si ya tenés filtros anotados (opcional)

1. En la hoja **Filtros**, pegá una fila por filtro completando **codigo**, **tipo** (Aceite, Aire, Combustible o Habitáculo), **marca** (WEGA u OTRO), **cantidad** y, si querés, **minimo** (vacío = 1). Dejá vacías las demás columnas.
2. En el editor de Apps Script, elegí **inicializarAltas** y tocá **Ejecutar**. Completa lo que falta y deja registrada la cantidad inicial de cada uno. Si la corrés dos veces no duplica nada.

## 6. Publicar la app

1. En el editor: **Implementar → Nueva implementación**.
2. En el engranaje de "Seleccionar tipo", elegí **Aplicación web**.
3. **Ejecutar como: Yo**. **Quién tiene acceso: Cualquier persona**.
4. Tocá **Implementar** y copiá la **URL de la aplicación web**. Ese es el link de la app.

"Cualquier persona" significa que cualquiera con el link ve la pantalla de entrada; sin código y clave no ve nada.

## 7. En el celular

1. Mandales el link a los otros dos (por WhatsApp, por ejemplo).
2. Abrilo en el celular y agregalo a la pantalla de inicio:
   - **Android (Chrome):** menú ⋮ → **Agregar a la pantalla principal**.
   - **iPhone (Safari):** botón compartir → **Agregar a inicio**.

Arriba de la app aparece una franja de Google que dice que la creó otro usuario. Es normal.

## Si cambiás algo del programa después

Pegá el archivo nuevo, guardá, y andá a **Implementar → Gestionar implementaciones → ✏ Editar → Versión: Nueva versión → Implementar**. El link sigue siendo el mismo.

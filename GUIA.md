# Cómo poner en marcha la app de stock de filtros

La app tiene dos partes:
- **La página**, que se publica sola en GitHub Pages cada vez que se sube un cambio a GitHub.
- **Los datos**, que se guardan en una base de datos gratuita de Supabase.

Esto se hace una sola vez. **Ya está hecho:** el proyecto de Supabase `lubricentro-alciati-stock` (São Paulo, ref `pjfpzljaelwkmxgnaznw`), las tablas, la función `api` y `web/config.js`. Los pasos 1, 2, 4 y 5 quedan como referencia por si hay que rehacerlo; falta cargar los usuarios (paso 3) y activar Pages (paso 6).

## 1. Crear el proyecto en Supabase

1. Entrá a [supabase.com](https://supabase.com) y creá una cuenta. Podés usar **Continue with GitHub**.
2. Tocá **New project**:
   - **Name:** `lubricentro-alciati`
   - **Database password:** tocá **Generate a password** y guardala en un lugar seguro. La app no la usa, pero te sirve si algún día hay que entrar a la base.
   - **Region:** **South America (São Paulo)**, que es la más cercana.
   - Plan **Free**.
3. Esperá un par de minutos a que diga que el proyecto está listo.

## 2. Crear las tablas

1. En el menú de la izquierda, entrá a **SQL Editor** y tocá **New query**.
2. Pegá todo el contenido de `supabase/migrations/20261221000000_esquema.sql` y tocá **Run**. Tiene que decir *Success. No rows returned*.
3. En **Table Editor** vas a ver las tablas `usuarios`, `filtros`, `movimientos` y `sesiones`.

## 3. Cargar los usuarios

En **Table Editor → usuarios → Insert → Insert row**, cargá una fila por persona:

| Campo | Qué poner |
|---|---|
| codigo | Lo que la persona escribe para entrar, por ejemplo `A1` |
| nombre | Su nombre |
| clave | 4 números, por ejemplo `0123` |

El resto de los campos se completa solo. Para sacarle el acceso a alguien, poné `activo` en `false`.

## 4. Subir la función del servidor

Esto se hace una vez desde la computadora, en la carpeta `app-stock-filtros`:

1. Ejecutá `npx supabase login`. Se abre el navegador para que autorices.
2. Ejecutá `npx supabase functions deploy api --project-ref TU-REF --no-verify-jwt`.
   - `TU-REF` es el código del proyecto. Lo ves en la dirección del panel de Supabase: `supabase.com/dashboard/project/TU-REF`.

## 5. Conectar la página con Supabase

1. Abrí `web/config.js` y cambiá `TU-PROYECTO` por tu `TU-REF`. Te queda algo así:
   `API_URL: 'https://abcdefghijkl.supabase.co/functions/v1/api'`
2. Guardá, y en la carpeta ejecutá `git commit -am "configurar Supabase"` y después `git push`.

## 6. Activar GitHub Pages (una sola vez)

1. En GitHub, entrá al repositorio → **Settings → Pages**.
2. En **Source**, elegí **GitHub Actions**.
3. Andá a la pestaña **Actions**. Cuando "Publicar la página" quede en verde (tarda un par de minutos), la app estará en:
   **https://lessi09coder.github.io/LubricentroAlciatiV2/**

## 7. En el celular

1. Abrí ese link y entrá con tu código y clave.
2. Instalala como app:
   - **Android (Chrome):** menú ⋮ → **Instalar app** o **Agregar a la pantalla principal**.
   - **iPhone (Safari):** botón compartir → **Agregar a inicio**.
3. Pasales el link a los otros dos.

## Si algo no anda

- **"No se pudo conectar"** al entrar: revisá que `web/config.js` tenga bien el `TU-REF` y que el paso 4 haya terminado sin error.
- **El proyecto de Supabase se pausó** porque pasaron 7 días sin uso: entrá al panel de Supabase y tocá **Restore project**. Los datos no se pierden.
- **Ver o corregir datos a mano:** en Supabase, **Table Editor**.

## Para cambios futuros

Cada `git push` a `main` vuelve a publicar la página. Si cambió algo en `supabase/functions`, repetí el paso 4.2.

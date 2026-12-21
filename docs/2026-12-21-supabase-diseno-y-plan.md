# Pasar la app a GitHub Pages + Supabase — diseño y plan

Aprobado por Alexis el 20/12/2026 ("sí, hagamos estos cambios"). Reemplaza Google Apps Script y la planilla.

## Por qué
Sin franja de Google, más rápida, instalable en el celular, y publicar = `git push` (sin pegar archivos).

## Qué no cambia
Todas las funciones y reglas del diseño original (secciones 5 y 8): login con código + clave de 4 números y bloqueo, stock mínimo y "para pedir", crear/ingresar/usar/ajustar/corregir/borrar, historial con deshacer, pantalla Movimientos con descarga CSV.

## Arquitectura
```
Celular ──► Página estática (GitHub Pages o Cloudflare Pages)
              │  fetch POST {fn, args}
              ▼
           Supabase Edge Function "api" (Deno)
              │  1 transacción + candado (pg_advisory_xact_lock)
              │  carga tablas → corre el servicio JS de siempre en memoria → guarda los cambios
              ▼
           Postgres de Supabase (tablas con RLS sin políticas: nada accesible desde el navegador)
```

- **Reutilización:** `reglas.js`, `repo.js` (memoria) y `servicio.js` pasan a módulos ES en `supabase/functions/_shared/`, sin cambios de lógica. Node los prueba; Deno los usa.
- **Persistencia:** un repo "registrado" envuelve al de memoria y anota cada `agregar/actualizar/eliminar`; `persistir.js` traduce esas operaciones a SQL dentro de la misma transacción. Todas las llamadas toman el candado, así dos usos simultáneos del último filtro no se pisan.
- **Seguridad:** la función corre con la conexión de base de datos del servidor; las tablas tienen RLS activado y ninguna política, así que la clave pública de Supabase no puede leerlas. La función no exige JWT (`verify_jwt = false`): el control es el login propio de la app.
- **Usuarios:** se cargan en la tabla `usuarios` desde el panel de Supabase (Table Editor), como antes en la planilla. La clave queda como texto de 4 dígitos. *(Decisión del constructor, igual que antes.)*
- **Página:** `web/` (index.html, estilos.css, csv.js, app.js, config.js). Es la misma interfaz; solo cambia `llamar()`, que hace `fetch` a la función. `config.js` tiene la URL de la función.
- **Publicación:** workflow de GitHub Actions que publica `web/` en GitHub Pages en cada push a `main` (si se elige Cloudflare Pages, se apunta a `web/` sin build).

## Enfoques considerados
| Enfoque | Por qué no / sí |
|---|---|
| Reescribir la lógica en funciones SQL (plpgsql) | Reescribir y volver a probar todo; se descarta |
| supabase-js desde el navegador con políticas RLS | Las reglas (bloqueo, stock no negativo, deshacer) quedarían en el navegador; inseguro |
| **Edge Function que corre el servicio JS existente** | Reutiliza el código probado; una transacción con candado por llamada. Elegido |

Costo: cada llamada lee las 4 tablas. Con 3 usuarios y miles de movimientos alcanza por años; si crece, se cambia `leer` por consultas filtradas.

## Plan
1. **Módulos ES:** mover reglas/repo/servicio a `supabase/functions/_shared/*.js` como ESM; adaptar las pruebas existentes (deben seguir pasando las 57).
2. **Repo registrado + persistir:** `crearRepoRegistrado(datos) → {repo, operaciones()}`; `persistir(tx, operaciones)` y `cargar(tx)`. Prueba contra un Postgres local real (`postgres` npm): crear, usar, deshacer y releer da el mismo estado; dos llamadas concurrentes de "usar" sobre la última unidad → una falla con "No hay stock suficiente".
3. **Migración SQL:** `supabase/migrations/20261221000000_esquema.sql` (tablas, tipos, RLS). Se prueba aplicándola al Postgres local.
4. **Función `api`:** `supabase/functions/api/index.ts`: `Deno.serve`, CORS, `{fn,args}` → lista blanca de funciones del servicio; errores → `{error}`. `supabase/config.toml` con `verify_jwt = false`.
5. **Página:** `web/` a partir de Index/Estilos/Csv/Cliente; `llamar()` con fetch; manifest para instalar en el celular. El servidor de prueba (`dev/servidor.js`) sirve `web/` con la API en memoria; los dos recorridos de navegador deben pasar.
6. **Publicación:** `.github/workflows/pages.yml`.
7. **Guía nueva** (`GUIA.md`): crear proyecto Supabase, correr la migración, cargar usuarios, desplegar la función, activar Pages. Quitar los archivos de Apps Script (quedan en el historial de git).

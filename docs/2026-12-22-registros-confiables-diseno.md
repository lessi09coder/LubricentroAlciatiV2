# Registros confiables y uso diario — diseño

Pedido por Alexis el 21/12/2026, después de la revisión de la app. Aprobado por Alexis el 23/12/2026 ("dale").

## Para qué
Que el número de la app sea siempre el del estante, antes de cargar el stock real de los 49 filtros. Los cinco problemas se reprodujeron en una copia de prueba.

## Qué cambia

**1. No se registra dos veces.** Cada ingreso, uso o filtro nuevo lleva un número de operación que genera el celular al abrir el formulario. Si el servidor ya lo tiene, contesta la cantidad actual y no registra de nuevo.
- Si se corta la conexión: *"No se pudo confirmar. Tocá Guardar de nuevo: no se registra dos veces."*
- Si después del corte la persona cambia el filtro o la cantidad y lo primero sí había quedado: *"Eso ya quedó registrado (uso de 2). Revisá el historial del filtro."*
- Al registrar varios, si uno falla, el panel queda abierto solo con los que faltan.
- Si se guardó pero no se pudo traer la lista nueva: *"Se guardó, pero no se pudo actualizar la pantalla."*

**2. No hay filtros repetidos.** Dos códigos son el mismo si tienen iguales letras y números, sin mirar espacios, barras ni guiones. Vale al crear y al corregir. Aviso: *"Ya existe un filtro con ese código: W 712/75"*.

**3. El buscador encuentra "w712".** Misma comparación, en la pantalla principal y en Movimientos.

**4. La pantalla se actualiza sola.** Trae el stock al volver a la app, al volver a la lista y cada 60 segundos con la lista o la ficha a la vista. No toca los formularios ni lo que se está escribiendo. Si falla no muestra error.

**5. El botón Atrás vuelve un paso.** Ficha, formulario, Movimientos y panel de registro son pasos. Desde la lista, Atrás sale de la app. Lo escrito en el panel se conserva si se abre "+ Nuevo filtro" y se vuelve.

## Qué no cambia
Tablas de la base, usuarios, claves, permisos y aspecto. Quedan para después: reforzar la entrada, y respaldo y pausa de Supabase.

## Enfoques considerados
| Tema | Opciones | Elegido (propuesta de Claude) |
|---|---|---|
| Registro doble | a) Solo avisar "revisá antes de reintentar": depende de la persona. b) Número de operación en una columna nueva: cambia la base. c) Usarlo como `id` del movimiento o del filtro | **c**: la base ya exige que `id` sea único y no hay que migrar nada |
| Varios filtros | a) Una sola llamada que guarda todo o nada: hay que rehacer cómo se guardan los errores. b) Una llamada por filtro, cada una con su número | **b** |
| Actualización | a) Conexión en vivo (Supabase Realtime): obliga a abrir permisos de lectura. b) Volver a preguntar | **b** |

## Límites conocidos
- Si después de un corte se cancela el panel y se carga de cero, la app lo toma como un registro nuevo.
- El ajuste no lleva número: pone una cantidad final, así que repetirlo no suma ni resta de más.
- Dos filtros reales que solo difieran en un guion o una barra no podrían convivir. Entre los 49 cargados no hay ninguno.

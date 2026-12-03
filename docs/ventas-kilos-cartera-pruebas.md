# Ventas por kilo y cartera acumulada — validación

## Alcance del ajuste

Este cambio ajusta el formulario existente de Ventas; no reconstruye el módulo ni crea tablas nuevas.

- Todas las ventas siguen expresándose en kilos.
- Cada línea muestra kilos, precio por kilo y un campo de total/subtotal calculado automáticamente (kilos × precio/kg).
- Para compras de canal, si está aplicada la migración de clasificación, la presentación se toma de `compras_canal.tipo_producto` (canal entera, media canal o cortes) y se muestra bloqueada para evitar contradicciones. Si la columna aún no existe, el formulario no se bloquea: al editar conserva la presentación guardada en cada ítem histórico; en ventas nuevas usa `desprezado` como compatibilidad.
- Para sacrificios propios se conservan las presentaciones existentes (entero/desprezado).
- Se mantiene la validación de kilos disponibles y la integración de inventario actual.
- Al seleccionar un cliente, el formulario muestra la deuda anterior, el saldo de la venta nueva y el total acumulado que quedaría debiendo.
- Una nueva venta a crédito se puede registrar aunque el cliente tenga deuda anterior; la cartera ya suma los saldos de todas sus ventas.
- Los abonos siguen asociados a la venta correspondiente. Se conserva el detalle histórico de cada venta y pago.

## Cambios realizados

- `js/modules/ventas.js`: presentación vinculada al tipo de producto comprado, subtotal calculado visible y resumen de deuda acumulada en el formulario.
- No se modificaron tablas ni funciones de Supabase.
- No se modificaron otros módulos ni datos existentes.

## Verificación técnica de esta revisión

- La rama está 9 commits por delante de `main` y no está atrasada respecto a la base consultada.
- Se revisó el diff completo del PR y no hay comentarios ni revisiones inline registrados.
- La sintaxis de `js/modules/ventas.js` se comprobó mediante compilación estática del módulo, sin ejecutarlo; no se detectaron errores de sintaxis.
- GitHub no reporta ejecuciones ni checks para los commits nuevos de esta rama. El workflow existente de GitHub Pages solo despliega desde `main`; no contiene una etapa de pruebas automatizadas.
- No se ejecutaron pruebas de interfaz porque el repositorio no dispone de vista previa automática para esta rama.
- La consulta de Supabase fue exclusivamente de lectura. No se escribieron ni modificaron datos.

## Pruebas manuales pendientes

Estas pruebas no se declaran ejecutadas. Deben completarse después de publicar la rama en un entorno de prueba o tras autorizar la fusión:

1. Registrar una venta de sacrificio propio en kilos; comprobar subtotal = kilos × precio/kg.
2. Con la migración de clasificación aplicada, registrar una venta desde compra de canal entera; comprobar que la presentación se muestra como Canal entera y no se puede cambiar en la venta.
3. Sin esa migración, comprobar que el formulario de Ventas abre sin error cuando hay compras de canal disponibles.
4. Sin esa migración, editar una venta histórica de compra en canal y comprobar que conserva exactamente la presentación guardada en `venta_items.presentacion`.
5. Repetir la comprobación para media canal y cortes cuando la clasificación esté disponible.
6. Cambiar kilos y precio/kg y comprobar que subtotal y total general se actualizan inmediatamente.
7. Intentar vender más kilos que los disponibles; comprobar que el sistema lo impide.
8. Seleccionar un cliente sin deuda y comprobar que deuda anterior es $0.
9. Seleccionar un cliente con deuda anterior de $60.000 y preparar una nueva venta a crédito por $120.000 sin abono; comprobar que la deuda acumulada proyectada sea $180.000.
10. Registrar un abono inicial de $30.000 en esa nueva venta; comprobar que la deuda acumulada proyectada sea $150.000.
11. Registrar una nueva venta de contado a un cliente con deuda anterior; comprobar que no se borre ni aumente su saldo anterior.
12. Editar una venta con pagos existentes y comprobar que el resumen proyectado descuente lo ya pagado.
13. Verificar en la ficha de cada venta el historial de pagos, saldo y detalle de kilos.
14. Confirmar que la cartera general refleja la suma de saldos de las ventas del cliente.

## Dependencia y estado de la clasificación de compras en canal

La migración `compra_canal_tipo_producto_rpc` ya fue aplicada en Supabase por el trabajo separado del módulo Compra y venta en canal. Se verificó en modo de solo lectura que la columna `compras_canal.tipo_producto` existe como texto nullable y admite `canal_entera`, `media_canal` y `cortes`.

En la verificación actual hay 10 compras y las 10 conservan `tipo_producto = NULL`; no se inventó ni modificó su clasificación. Tampoco hay ítems de venta históricos vinculados a canales compradas. Por eso, hasta que una compra tenga clasificación registrada, Ventas conserva la presentación histórica al editar y usa `desprezado` como compatibilidad en una venta nueva. El formulario mantiene además la tolerancia al caso en que la columna no exista en otra instalación, sin ocultar errores ajenos a esa columna.

## Límites y consideraciones

- El ajuste no cambia la política de crédito: permite nuevas ventas aunque haya deuda previa, tal como ya lo hacía el módulo.
- Los pagos continúan aplicándose a una venta específica. No se implementa un pago global que distribuya automáticamente un abono entre varias ventas; eso requeriría un flujo y una regla de imputación (por ejemplo, primero la deuda más antigua), además de una migración transaccional independiente.
- No se ejecutaron operaciones de escritura en Supabase.
- No se fusionó la rama ni se desplegó la aplicación.

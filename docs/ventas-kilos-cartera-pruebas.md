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

## Dependencia de la clasificación de compras en canal

La columna `compras_canal.tipo_producto` pertenece a la migración separada de Compra y venta en canal. Este PR no ejecuta esa migración. Si todavía no está aplicada, Ventas detecta específicamente el error de columna inexistente y continúa cargando el formulario; no oculta otros errores de base de datos. En ese escenario no puede mostrar la clasificación nueva hasta que se aplique la migración correspondiente.

## Límites y consideraciones

- El ajuste no cambia la política de crédito: permite nuevas ventas aunque haya deuda previa, tal como ya lo hacía el módulo.
- Los pagos continúan aplicándose a una venta específica. No se implementa un pago global que distribuya automáticamente un abono entre varias ventas; eso requeriría un flujo y una regla de imputación (por ejemplo, primero la deuda más antigua), además de una migración transaccional independiente.
- No se ejecutaron operaciones de escritura en Supabase.
- No se fusionó la rama ni se desplegó la aplicación.

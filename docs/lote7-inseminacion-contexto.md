# Lote 7 – Manejo reproductivo e inseminación

## Alcance aprobado

Este cambio se limita al manejo reproductivo del Lote 7 (tablas cerdas_lote7 y ciclos_reproductivos_lote7).

- Se conservan las seis fichas permanentes: Cerda1 a Cerda6.
- Se conservan los ciclos y fechas ya registrados.
- No se registra celo.
- No se solicita ni almacena identificación del verraco.
- La raza se registra en el kit de semen: Pietrain, Duroc, Belga blanco y Large White.
- El kit se registra como una sola compra/recepción completa. No existe inventario separado de catéteres, guantes, lubricantes u otros componentes.
- No se registran costos ni se crean movimientos de caja, compras de cerdos o inventario de lechones.

## Cargue de cada kit de semen

Cada recepción crea un registro con únicamente estos datos:

1. Raza.
2. Proveedor.
3. Fecha de compra o recepción.
4. Lote del producto.
5. Fecha de vencimiento.
6. Cantidad de dosis recibidas.
7. Cantidad disponible (calculada automáticamente).
8. Condiciones de conservación.

La cantidad disponible se calcula como dosis recibidas menos las dosis registradas en inseminaciones. No se modifica manualmente.

## Flujo operativo

1. El usuario registra la recepción del kit completo.
2. El usuario abre una de las seis cerdas y registra una inseminación con fecha, hora, kit/lote y número de dosis utilizadas.
3. La función transaccional valida usuario activo, pertenencia de la cerda al Lote 7, fecha de recepción/vencimiento y saldo de dosis.
4. Si la cerda tiene un ciclo pendiente, la aplicación se agrega a ese ciclo. Si el ciclo anterior terminó como no gestante o pérdida, se crea automáticamente el siguiente número de ciclo. Si hubo parto, primero debe registrarse el destete; solo después se permite iniciar el siguiente ciclo.
5. El usuario registra el diagnóstico de gestación.
6. Si el resultado es gestante, registra el parto y cantidades de nacidos vivos, muertos y momificados.
7. Después registra la fecha y cantidad de lechones destetados.

La fecha probable de parto se presenta como estimación de 114 días desde la primera inseminación del ciclo. No reemplaza la valoración veterinaria.

## Estado de despliegue de base de datos

La migración `lote7_kits_semen_inseminacion` fue aplicada en Supabase de producción el 2026-12-02. Verificación posterior: existen las dos tablas nuevas y la vista de disponibilidad; RLS está habilitado en ambas tablas; se conservan las seis cerdas y los tres ciclos históricos; no se crearon kits ni inseminaciones. La función RPC puede ejecutarse por `authenticated` y no por `anon`.

## Preservación de datos

- Las seis filas existentes en cerdas_lote7 no se modifican.
- Los ciclos reproductivos históricos permanecen en ciclos_reproductivos_lote7.
- No se inventan raza, kit, lote de semen ni dosis utilizadas para los tres ciclos existentes.
- Los ciclos históricos conservan el resultado de gestación como desconocido (NULL); la interfaz los muestra como pendientes de diagnóstico, sin escribir ni inventar un resultado.
- El registro reproductivo de parto no ejecuta registrar_nacimiento() ni altera compras, existencias o contabilidad. Si se necesita trasladar lechones a otro lote, se mantiene el proceso contable ya existente en Compra de cerdos.

## Seguridad y consistencia

- RLS está habilitado en las tablas nuevas.
- La lectura de kits e inseminaciones se limita a usuarios activos.
- Los kits se pueden registrar por usuarios activos; no se permite borrar ni editar kits desde la aplicación, para preservar la trazabilidad de lotes y dosis.
- La tabla de aplicaciones solo permite lectura directa. La escritura se realiza por registrar_inseminacion_lote7.
- La función valida auth.uid() y es_usuario_activo(), usa SECURITY DEFINER únicamente para ejecutar la operación atómica de consumo de dosis y creación/reutilización del ciclo, fija search_path, y su ejecución se concede solo a authenticated (no a PUBLIC ni anon).
- Se bloquean las filas del animal y del kit durante la operación para evitar consumos concurrentes por encima de las existencias.
- El vencimiento se compara con hoy_co() (fecha de Colombia).

## Archivos del cambio

- js/modules/cerdas-lote7.js: interfaz del manejo reproductivo.
- js/modules/lotes.js: integra la nueva interfaz dentro de la tarjeta del Lote 7 y conserva el detalle de los demás lotes.
- css/m-a.css: estilos adaptables.
- docs/lote7-kits-inseminacion-migracion.sql: migración SQL propuesta; no se aplica automáticamente.
- docs/lote7-inseminacion-validacion.md: lista de revisión y pruebas.

## Validación pendiente antes de producción

No se ejecutaron operaciones de escritura en producción ni pruebas que consuman dosis reales. Antes de publicar, aplicar la migración SQL y validar con una cuenta autorizada y datos de prueba en un entorno aislado o con un kit de prueba expresamente autorizado. Revisar especialmente permisos RLS, cálculo de saldo, bloqueo de vencidos, múltiples aplicaciones por ciclo, y cierre de ciclo/creación del siguiente.

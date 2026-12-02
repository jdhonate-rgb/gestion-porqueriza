# Compra y venta en canal — guía de validación y entrega

## Estado actual

- PR: #10 — Rediseño del módulo Compra y venta en canal.
- Rama: `feat/redisen-compra-venta-canal`.
- Destino: `main`.
- La rama se mantiene separada de `main`; el frontend aún no está publicado en GitHub Pages. Repetir la comparación inmediatamente antes de fusionar.
- La migración `compra_canal_tipo_producto_rpc` fue aplicada en Supabase el 2026-12-02 y aparece en el historial de migraciones.
- Por instrucción del propietario, no se generó un respaldo adicional en esta etapa. Esto no debe confundirse con un respaldo disponible.
- Se modificó el esquema de producción únicamente para este alcance: columna `tipo_producto`, restricción CHECK, política RLS UPDATE y sobrecarga RPC de 9 parámetros. No se modificaron ni borraron registros históricos.
- Verificación posterior a la migración: 10 compras, 10 canales y 10 pagos; las 10 compras históricas conservan `tipo_producto = NULL`. No se modificaron sus datos.
- La función original de 8 parámetros continúa intacta y conserva sus valores DEFAULT en los parámetros 5 a 8.

## Cambios incluidos en la rama

- `js/modules/compra-canal.js`: panel, filtros, indicadores, resumen de inventario, compras, detalle, pagos, movimientos, existencias y formularios.
- `css/m-a.css`: estilos del panel y adaptación responsive.
- `docs/compra-canal-migracion-propuesta.sql`: migración de clasificación de producto y sobrecarga RPC de 9 parámetros.
- `docs/compra-canal-pruebas.md`: esta guía.

## Revisión de compatibilidad y seguridad

- La nueva RPC requiere los 9 parámetros y no define DEFAULT; la función original conserva su firma de 8 parámetros. La llamada interna proporciona los 8 argumentos explícitamente.
- La migración comprueba la existencia de la tabla y de la firma original antes de continuar.
- La creación de la restricción se hace mediante comprobación en catálogo, porque PostgreSQL no admite `ADD CONSTRAINT IF NOT EXISTS`.
- La nueva función usa `SECURITY INVOKER`. La política UPDATE RLS específica exige usuario activo y el GUC transaccional `granja.registrando_compra_canal = '1'`; la nueva RPC activa ese GUC solo alrededor de la clasificación. Así no eleva privilegios ni evita RLS.
- La función original sigue siendo SECURITY INVOKER y no se reemplaza.
- La vista comercial existente sigue siendo la fuente de disponibilidad consumida por Ventas.
- La migración agrega la columna como nullable: los registros existentes quedan sin clasificar y no se inventa una clasificación histórica.

## Dependencia de despliegue

La migración ya está aplicada y verificada en Supabase. El formulario nuevo invoca la RPC de 9 parámetros y envía `p_tipo_producto`. El código está preparado en la rama, pero GitHub Pages solo despliega desde `main`; por tanto, la prueba de interfaz con la versión nueva requiere publicarla mediante la fusión del PR o disponer de un entorno de vista previa separado. No se debe confundir la validación de sintaxis con una prueba funcional.

Orden recomendado:
1. Migración aplicada y estructura de Supabase verificada.
2. Completar validación de sintaxis JavaScript en CI.
3. Publicar el frontend actualizado cuando se autorice la fusión.
4. Ejecutar pruebas funcionales con registros de prueba autorizados o con una operación real controlada.
5. Comprobar que las compras, pagos, inventario y ventas existentes siguen iguales.
6. Completar revisión visual en escritorio y móvil.
7. Confirmar CI y comparar nuevamente la rama antes de fusionar.

## Pruebas funcionales pendientes

Estas pruebas **no se declaran ejecutadas**. Deben realizarse después de aplicar la migración, preferiblemente en entorno de prueba o con registros de prueba acordados:

1. Registrar compra de canal entera, media canal y cortes.
2. Verificar cálculo de peso, costo, gastos, abono y saldo.
3. Confirmar que cada peso crea un canal de inventario.
4. Verificar que Ventas ofrece los kilos disponibles desde `v_canal_comercial_disponible`.
5. Vender parcialmente y comprobar el descuento exacto.
6. Agotar un canal y comprobar que deja de ofrecerse en Ventas.
7. Editar una venta existente y verificar restitución/consumo correcto de kilos.
8. Registrar merma y baja, verificando disponible, motivo e historial.
9. Registrar abonos y comprobar saldo pendiente.
10. Probar filtros, detalle y visualización en escritorio y móvil.

## Criterios para autorizar fusión

- [x] Migración aplicada y verificada estructuralmente en Supabase.
- [x] RPC de 9 parámetros con EXECUTE para authenticated y sin EXECUTE para anon.\n- [x] Clasificación protegida por RLS; la RPC funciona como SECURITY INVOKER.
- [x] RPC original de 8 parámetros preservada.
- [ ] Compra nueva registrada correctamente y visible en el inventario.
- [ ] Ventas sigue descontando y restituyendo inventario correctamente.
- [ ] Pagos, mermas y bajas verificados.
- [ ] Conteos y datos históricos coinciden antes y después.
- [ ] CI del SHA final en verde (el workflow de validación existe en el repositorio, pero GitHub no reporta ejecuciones ni checks para el SHA consultado).
- [ ] Revisión visual escritorio/móvil completada.
- [ ] PR revisado y autorizado para fusionar.

## Límites de esta entrega

- No borrar ni reescribir compras, canales, ventas, pagos o movimientos históricos.
- No tocar otros módulos ni repositorios.
- La migración ya fue aplicada y verificada. La fusión se mantiene pendiente hasta completar las pruebas funcionales y la revisión final.
- No presentar pruebas manuales como realizadas si no se ejecutaron.


## Ajustes previos a las pruebas — 2026-12-02

- Se añadió validación explícita de fecha en el formulario de compra, porque el formulario usa `novalidate` y no debía depender de la validación HTML del navegador.
- La consulta de `compras_canal.tipo_producto` ya no captura y oculta fallos. Si la clasificación no puede leerse, el panel informa el error en lugar de etiquetar compras nuevas como históricas sin clasificar.
- Se verificó que `v_compras_canal_resumen` y `v_canal_comercial_disponible` tienen `security_invoker=true`.
- No se crearon compras ni movimientos de prueba. No se tocaron datos históricos ni otros módulos.
- La rama sigue sin fusionar. El despliegue de GitHub Pages se ejecuta únicamente con cambios en `main`; no existe en el flujo actual una vista previa automática del PR.

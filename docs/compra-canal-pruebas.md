# Compra y venta en canal — guía de validación

## Estado de preparación

- Rama: \`feat/redisen-compra-venta-canal\`
- La rama no está fusionada con \`main\`.
- La migración SQL está preparada en \`docs/compra-canal-migracion-propuesta.sql\`, pero **no se ha ejecutado**.
- No se han modificado registros ni estructuras de Supabase.
- El módulo de Ventas conserva su conexión existente mediante \`venta_items.canal_id\`.

## Archivos modificados

- \`js/modules/compra-canal.js\`: nuevo panel de control, filtros por periodo/proveedor/estado, cuatro indicadores principales, tres resúmenes, tabla de compras, detalle, pestañas de movimientos/pagos/existencias y formularios.
- \`css/m-a.css\`: estilos del panel, tarjetas, filtros, pestañas, tabla, barras y adaptación móvil.
- \`docs/compra-canal-migracion-propuesta.sql\`: migración revisada y reversible para clasificar el tipo de producto.
- \`docs/compra-canal-pruebas.md\`: esta guía.

## Dependencia antes de usar el formulario nuevo

El formulario invoca la sobrecarga de nueve parámetros de \`registrar_compra_canal\` e incluye \`p_tipo_producto\`. Para que pueda guardar compras nuevas, primero debe aplicarse la migración aprobada de \`docs/compra-canal-migracion-propuesta.sql\`.

Mientras no se aplique, el panel intenta seguir mostrando los registros existentes sin la clasificación. El formulario no debe considerarse operativo hasta aplicar y verificar esa migración.

## Pruebas manuales antes de autorizar la fusión

Usar una compra de prueba pequeña y un cliente de prueba, evitando datos comerciales reales hasta validar el flujo.

1. **Registrar compra**
   - Registrar compra de canal entera, media canal y cortes.
   - Verificar total, abono y saldo.
   - Confirmar que cada peso genera su canal de inventario.
2. **Verla en Ventas**
   - Abrir Ventas.
   - Confirmar que la canal nueva aparece como origen disponible con kilos y costo/kg.
3. **Vender parte**
   - Registrar venta por una parte de los kilos.
   - Volver al módulo y comprobar el descuento exacto.
   - Comprobar estado Parcial.
4. **Vender todo**
   - Vender el saldo restante.
   - Comprobar disponible igual a cero y estado Agotado.
   - Confirmar que ya no se ofrece como origen en Ventas.
5. **Editar una venta**
   - Reducir kilos de una venta existente y comprobar que el inventario se restituye.
   - Aumentar kilos dentro del disponible y confirmar que valida existencias.
6. **Registrar merma**
   - Registrar una merma inferior al disponible.
   - Comprobar descuento y actualización del porcentaje de merma.
7. **Dar de baja**
   - Registrar una baja con motivo.
   - Comprobar descuento, historial y costo de pérdidas.
8. **Registrar pago**
   - Registrar un abono menor al saldo.
   - Comprobar que baja el saldo y se actualiza el resumen de pagos.
9. **Filtros y alertas**
   - Probar hoy, semana, mes y rango.
   - Probar proveedor, Disponible, Parcial, Agotado y Con deuda.
   - Ajustar el umbral de merma y comprobar la alerta.

## Precauciones

- No borrar compras, canales, ventas, pagos ni movimientos históricos.
- No usar operaciones de eliminación para simular anulaciones.
- Si una prueba revela diferencias de kilos o dinero, detener las pruebas y revisar antes de continuar.
- La fusión y publicación requieren autorización expresa del propietario.

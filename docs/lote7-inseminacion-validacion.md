# Validación del módulo reproductivo – Lote 7

## Estado de migración

- [x] Migración SQL aplicada en Supabase de producción el 2026-12-02.
- [x] Verificadas las tablas, la vista, RLS y permisos de la función RPC.
- [x] Confirmado que permanecen las seis cerdas y los tres ciclos históricos; kits e inseminaciones nuevos siguen vacíos.
- [ ] Pendientes pruebas funcionales reales con un kit de recepción autorizado; no se han consumido dosis ni creado registros de prueba.

## Revisión estática antes de aplicar la migración

- [ ] Confirmar que solo se modifican archivos del módulo Lote 7 y estilos relacionados.
- [ ] Confirmar que la migración no modifica ni elimina filas existentes de cerdas o ciclos.
- [ ] Confirmar que no se cargan kits, dosis o resultados históricos inventados.
- [ ] Revisar políticas RLS, permisos y función registrar_inseminacion_lote7.
- [ ] Confirmar que el saldo disponible se calcula desde dosis recibidas menos aplicaciones.
- [ ] Confirmar que el vencimiento se valida usando la fecha de Colombia.
- [ ] Confirmar que no se crean registros separados de componentes físicos del kit.
- [ ] Confirmar que el parto reproductivo no ejecuta registrar_nacimiento ni modifica inventario o contabilidad.

## Pruebas funcionales necesarias después de aplicar la migración

Estas pruebas deben realizarse en entorno de pruebas o con un kit expresamente autorizado para pruebas. No se deben registrar dosis ficticias en el inventario real del cliente.

1. Cargar un kit con cada raza permitida y verificar que se guarden todos los campos.
2. Verificar que un usuario no autenticado o inactivo no pueda leer ni cargar kits.
3. Registrar una inseminación con una dosis y comprobar que el saldo disminuye exactamente en una.
4. Registrar varias dosis en la misma aplicación y comprobar el descuento.
5. Intentar consumir más dosis de las disponibles y confirmar que la operación se rechaza sin crear inseminación.
6. Intentar utilizar un kit vencido y confirmar que la operación se rechaza.
7. Intentar registrar una inseminación con fecha anterior a la recepción del kit y confirmar que se rechaza.
8. Registrar una segunda aplicación en un ciclo pendiente y comprobar que queda en el mismo ciclo.
9. Registrar diagnóstico gestante y comprobar que se bloqueen nuevas inseminaciones en ese ciclo.
10. Intentar iniciar un ciclo después del parto y antes del destete; debe rechazarse.
11. Registrar el destete y comprobar que entonces se permita iniciar el siguiente ciclo.
12. Registrar resultado no gestante o pérdida y comprobar que la próxima inseminación cree el siguiente ciclo.
13. Registrar parto y validar nacidos vivos, muertos y momificados.
14. Registrar destete y comprobar que no acepte más destetados que nacidos vivos.
15. Verificar que la fecha estimada se calcule a 114 días desde la primera inseminación.
16. Verificar el uso en celular, tablet y escritorio.

## Pruebas que NO se deben ejecutar en producción

- No registrar inseminaciones ficticias.
- No consumir dosis reales para probar el descuento.
- No modificar ni borrar los tres ciclos históricos existentes.
- No ejecutar el registro contable de nacimientos como parte de esta validación.
- No tocar los lotes 1 al 6, ni otros módulos, ni otros repositorios.

## Estado al preparar el PR

La revisión del código y de la propuesta SQL no equivale a una prueba funcional completa. La migración queda pendiente de aplicación y las pruebas funcionales anteriores quedan pendientes de un entorno adecuado. No afirmar que la función, RLS o interfaz han pasado pruebas de ejecución hasta realizarlas.

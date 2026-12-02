# Ajuste responsive global — 2026-12-02

## Objetivo
Adaptar la interfaz de Granja porcina al ancho disponible en celular, tablet, portátil y computador de escritorio, sin alterar reglas de negocio ni datos.

## Cambios
- Se ajustó la estructura general para que el contenido pueda ocupar el ancho disponible y no quede limitado innecesariamente en pantallas grandes.
- Se reforzaron las reglas de ancho mínimo, contenedores y tablas para evitar que los elementos provoquen desplazamiento horizontal de toda la página.
- Las tablas de los módulos se reorganizan en fichas cuando el contenedor no tiene ancho suficiente; en Compra y venta en canal se aplica además un tratamiento específico a la tabla de compras.
- En la tabla de compras se muestran etiquetas para cada dato y las acciones «Ver detalle» y «Registrar pago» quedan visibles y accesibles sin mover una barra horizontal. Las demás tablas conservan sus datos y aprovechan sus etiquetas `data-label` cuando están definidas.
- En celular, las fichas pasan a una sola columna; los filtros, formularios y acciones se acomodan al ancho disponible.
- Se conservan los puntos de corte existentes para el menú lateral y se complementan con ajustes para pantallas intermedias.

## Archivos modificados
- `css/styles.css`
- `js/modules/compra-canal.js`

## Seguridad y alcance
- No se modificó Supabase, el esquema, las funciones RPC, las políticas RLS ni ningún dato.
- No se crearon compras, pagos, canales ni movimientos de prueba.
- No se modificaron otros repositorios.
- No se cambió la lógica de negocio de Compra y venta en canal.

## Validaciones
- [x] Se confirmó que la rama parte de `main`.
- [x] Se verificó que la fila de compras tenga etiquetas para sus columnas, necesarias para la vista adaptable.
- [x] Se incorporó una regla responsive común para las tablas de los demás módulos.
- [ ] Validar visualmente en celular, tablet, portátil y escritorio.
- [ ] Confirmar que los botones y ventanas modales de los módulos se vean correctamente en cada tamaño.
- [ ] Confirmar las comprobaciones automáticas del repositorio para el commit final.

Las validaciones visuales no se declaran realizadas: requieren abrir la aplicación publicada o un entorno de vista previa. La rama se prepara para revisión y no se fusiona automáticamente.

/* Activa la hoja de fuentes sin bloquear el primer pintado de la pantalla */
(function () {
  var h = document.getElementById('hoja-fuentes');
  if (!h) return;
  var activar = function () { h.media = 'all'; };
  if (h.sheet) activar(); else h.addEventListener('load', activar);
  setTimeout(activar, 3000);   // respaldo: si la carga tarda o falla, no se queda en 'print'
})();

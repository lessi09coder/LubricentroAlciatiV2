// Los pasos de la app (lista, ficha, formulario...) y el botón Atrás del celular.
// historial es window.history; pintar(vista) muestra la vista. Cada paso guarda { n: posición }.
function crearNavegacion(historial, pintar) {
  var pila = [];
  var posicion = 0; // paso en el que está el navegador; go() no es inmediato y puede ir atrasado
  var volviendo = false; // se pidió go() y todavía no llegó su popstate

  function actual() { return pila[pila.length - 1]; }

  // Lleva el navegador al paso que se está mostrando. Si está volviendo, sigue cuando llega.
  function sincronizar() {
    if (volviendo) return;
    var destino = pila.length - 1;
    if (posicion > destino) { volviendo = true; historial.go(destino - posicion); }
    while (posicion < destino) historial.pushState({ n: ++posicion }, '');
  }

  function cortarEn(largo) {
    pila.length = largo;
    sincronizar();
    pintar(actual());
  }

  return {
    actual: actual,
    abrir: function (vista) { pila.push(vista); sincronizar(); pintar(vista); },
    volver: function () { if (pila.length > 1) cortarEn(pila.length - 1); },
    volverA: function (vista) {
      var i = pila.lastIndexOf(vista);
      if (i >= 0 && i < pila.length - 1) cortarEn(i + 1);
    },
    // Empieza de cero en esa vista: Atrás ya no lleva a lo que había antes.
    reiniciar: function (vista) {
      pila = [vista];
      posicion = 0;
      historial.replaceState({ n: 0 }, '');
      pintar(vista);
    },
    // Para popstate.
    alVolver: function (estado) {
      var pedido = volviendo;
      volviendo = false;
      if (!estado || typeof estado.n !== 'number') return;
      posicion = estado.n;
      if (!pedido && posicion < pila.length - 1) cortarEn(posicion + 1);
      else sincronizar(); // lo pedido por la app ya está pintado; un paso de una carga anterior se saltea
    }
  };
}

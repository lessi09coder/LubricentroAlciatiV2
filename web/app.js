(function () {
  // Deben coincidir con supabase/functions/_shared/reglas.js (hay una prueba que lo verifica).
  var TIPOS = ['Aceite', 'Aire', 'Combustible', 'Habitáculo'];
  var MARCAS = ['WEGA', 'OTRO'];
  var POR_COLUMNA = 10;
  var NOMBRES_CAMPO = { codigo: 'código', tipo: 'tipo', marca: 'marca', minimo: 'mínimo' };
  var NOMBRES_MOV = { alta: 'Alta', ingreso: 'Ingreso', uso: 'Uso', ajuste: 'Ajuste', correccion: 'Corrección', deshacer: 'Deshecho', borrado: 'Borrado' };

  var estado = { token: localStorage.getItem('token'), nombre: localStorage.getItem('nombre') || '', codigo: localStorage.getItem('codigo'), filtros: [], actual: null, soloPedir: false, expandidos: {} };
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, props, hijos) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'text') e.textContent = props[k];
      else if (k === 'class') e.className = props[k];
      else e.setAttribute(k, props[k]);
    });
    (hijos || []).forEach(function (h) { if (h) e.appendChild(h); });
    return e;
  }

  function normalizar(t) { return String(t || '').trim().replace(/\s+/g, ' ').toUpperCase(); }

  // Pinta una vista. Solo la llama la navegación; para moverse se usa nav.
  // "panel" es la lista con el panel de registro abierto: volver a la lista lo cierra, abrir algo encima lo conserva.
  function mostrar(vista) {
    var form = $('form-accion'), visible = vista === 'panel' ? 'lista' : vista;
    ['entrar', 'lista', 'filtro', 'form', 'movs'].forEach(function (v) { $('vista-' + v).hidden = v !== visible; });
    window.scrollTo(0, 0);
    if (vista !== 'filtro' && vista !== 'form') estado.actual = null;
    if (vista === 'panel') {
      if (panel.terminado) { nav.volverA('lista'); return; } // terminó de guardar mientras había otra cosa encima
      $('form-uso').hidden = false;
      $('botones-mov').hidden = true;
    }
    if (vista === 'lista' && panel) cerrarPanel();
    var g = enviando;
    if (vista !== 'form' && g) { enviando = null; avisarEnCamino(g); }
    if (vista !== 'form' && form.dataset.incierta) {
      // no eligió salir: ya no lo puede reintentar. Si había un reintento en camino, se avisa cómo termina.
      if (vista === 'entrar' && !g) avisar(form.dataset.incierta);
      delete form.dataset.incierta;
      actualizar();
    }
  }

  var nav = crearNavegacion(window.history, mostrar);
  window.addEventListener('popstate', function (ev) {
    var antes = nav.actual(), viejos = listaAvisos();
    nav.alVolver(ev.state);
    if (nav.actual() === antes) return; // es el eco de un paso que dio la app
    borrarAvisos(viejos); // los que puso este mismo paso quedan
    trasVolver(antes);
  });
  // Abre una vista porque la persona lo pidió.
  function ir(vista) { borrarAvisos(); nav.abrir(vista); }
  window.history.scrollRestoration = 'manual'; // cada vista se muestra desde arriba

  // La pantalla principal: si hay un registro abierto, con su panel.
  function vistaPrincipal() { return panel ? 'panel' : 'lista'; }

  // Avisos sobre guardados: van arriba de cualquier vista, aparte de los errores de carga, y se suman.
  // Los borra la persona, al moverse a otra vista o al empezar otro guardado; nunca una recarga.
  // Los de guardados en camino quedan hasta que terminan.
  function listaAvisos() { return Array.prototype.slice.call($('avisos').children); }
  function avisar(texto) {
    if (!listaAvisos().some(function (p) { return p.textContent === texto; })) $('avisos').appendChild(el('p', { text: texto }));
  }
  function borrarAvisos(cuales) {
    (cuales || listaAvisos()).forEach(function (p) { if (p.className !== 'en-camino') p.remove(); });
  }

  // El guardado del formulario a la vista, o null. Igual que el del panel, lleva de: los filtros que se
  // mandaron, y aviso: el que se puso si la persona se fue antes de que termine.
  var enviando = null;

  // La persona se fue con el guardado g en camino, o ya hecho (listo) y sin que lo sepa.
  function avisarEnCamino(g) {
    g.aviso = $('avisos').appendChild(el('p', { class: 'en-camino', text: 'Todavía se está guardando lo de ' + g.de + '.' }));
    if (g.listo) avisarGuardado(g);
  }

  function avisarGuardado(g) {
    if (!g.aviso) return;
    g.aviso.className = 'guardado';
    g.aviso.textContent = 'Se guardó lo de ' + g.de + '.';
  }

  // Terminó mal: el lugar es del aviso de la falla.
  function quitarAviso(g) { if (g.aviso) g.aviso.remove(); }

  // Número que acompaña a un guardado (UUID v4): si se reintenta con el mismo, el servidor no registra dos veces.
  function nuevaOperacion() {
    if (window.crypto.randomUUID) return window.crypto.randomUUID();
    var b = window.crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
  }

  // No llegó una respuesta que se entienda: no se sabe si el servidor hizo lo pedido.
  function errorDeConexion(mensaje) {
    var e = new Error(mensaje);
    e.sinConexion = true;
    return e;
  }

  // La respuesta del servidor cuando ese número ya se guardó con otros datos.
  function yaQuedo(e) { return e.message.indexOf('Eso ya quedó registrado') === 0; }

  var SIN_CONFIRMAR = 'No se pudo confirmar. Tocá Guardar de nuevo: no se registra dos veces.';

  // Para los guardados con número de operación, que se pueden reintentar sin miedo.
  function sinConfirmar(e) {
    if (e.sinConexion) e.message = SIN_CONFIRMAR;
    throw e;
  }

  // Ya está guardado: si falla la recarga, solo se avisa, sin invitar a guardar de nuevo.
  function avisarSinActualizar(e) {
    if (e.message !== 'SESION_VENCIDA') avisar('Se guardó, pero no se pudo actualizar la pantalla.');
  }

  // Se salió de un guardado que falló o que no se sabe si quedó: se trae lo que haya en el servidor.
  function actualizar() {
    return refrescarVisible().catch(function (e) {
      if (e.message !== 'SESION_VENCIDA') avisar('No se pudo actualizar la pantalla.');
    });
  }

  // Lo que hay que revisar si un guardado cortado no se puede reintentar. Mientras se puede, el formulario
  // o la fila lo lleva en data-incierta. "nuevo": era un filtro nuevo, que quizás no tenga historial.
  // previo: lo que ya estaba sin confirmar con el mismo número de operación.
  function textoIncierto(codigo, nuevo, previo) {
    var texto = nuevo ? 'No se pudo confirmar si ' + codigo + ' quedó creado. Buscalo en la lista antes de crearlo de nuevo.'
      : 'No se pudo confirmar lo de ' + codigo + '. Revisá el historial del filtro antes de cargarlo de nuevo.';
    if (!previo) return texto;
    return previo.indexOf(texto) >= 0 ? previo : previo + ' ' + texto;
  }

  // De quién es lo que "ya quedó registrado": no del filtro que se ve ahora, sino de los que se mandaron
  // antes sin confirmar (enviados).
  function deQuien(enviados, codigo) { return enviados && enviados.length ? enviados.join(' o ') : codigo; }

  function sumarEnviado(enviados, codigo) { return enviados.indexOf(codigo) >= 0 ? enviados : enviados.concat(codigo); }

  // Con ese número ya no se puede registrar otro filtro: hay que salir (como) y empezar de nuevo.
  function paraOtro(enviados, codigo, como) {
    var cambio = enviados.some(function (c) { return c !== codigo; });
    return cambio ? ' Para cargar otra cosa, ' + como + ' y empezá de nuevo.' : '';
  }

  // Qué decir si un guardado falló cuando la persona ya había salido: su número de operación se perdió,
  // así que no se la invita a guardar de nuevo.
  function textoTardio(e, codigo, nuevo, previo, enviados) {
    if (e.sinConexion) return textoIncierto(codigo, nuevo, previo);
    if (yaQuedo(e)) return deQuien(enviados, codigo) + ': ' + e.message;
    if (previo) return previo; // rechazó este intento, pero no dice qué pasó con el anterior
    return 'No se pudo registrar ' + codigo + ': ' + (e.message === 'SESION_VENCIDA' ? 'la sesión venció.' : e.message);
  }

  // Con la conexión colgada no se espera para siempre: se corta y se trata como cualquier corte.
  var ESPERA_MAXIMA = 20000;

  var pedidosPersona = 0, enCurso = 0;

  // Llama a una función del servidor porque la persona lo pidió. Devuelve una promesa.
  function llamar() {
    pedidosPersona++;
    return pedir.apply(null, arguments);
  }

  // La llamada en sí (a la función "api" de Supabase). Directo solo la usa la actualización automática.
  function pedir(fn) {
    enCurso++;
    var args = Array.prototype.slice.call(arguments, 1);
    var corte = new AbortController();
    var reloj = setTimeout(function () { corte.abort(); }, ESPERA_MAXIMA);
    return fetch(window.CONFIG.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: corte.signal,
      body: JSON.stringify({ fn: fn, args: args })
    }).then(function (res) {
      var fallo = function () { throw errorDeConexion('No se pudo conectar. Probá de nuevo.'); };
      if (res.status >= 500) fallo();
      return res.json().catch(fallo);
    }, function () {
      throw errorDeConexion('No se pudo conectar. Revisá internet y probá de nuevo.');
    }).finally(function () {
      clearTimeout(reloj); // recién acá: el límite cubre también la lectura de la respuesta
      enCurso--;
    }).then(function (r) {
      if (r && 'ok' in r) return r.ok;
      throw new Error((r && r.error) || 'No se pudo conectar. Probá de nuevo.');
    }).catch(function (e) {
      // Si mientras tanto salió o entró de nuevo, la sesión vencida es otra.
      if (e.message === 'SESION_VENCIDA' && args[0] === estado.token) { cerrarSesion('Tu sesión venció. Entrá de nuevo.'); }
      throw e;
    });
  }

  // Deshabilita el botón mientras espera al servidor.
  function conBoton(boton, promesa) {
    if (!boton.disabled) boton.dataset.texto = boton.textContent; // puede haber otra espera en el mismo botón
    boton.disabled = true; boton.textContent = 'Guardando…';
    return promesa.finally(function () { boton.disabled = false; boton.textContent = boton.dataset.texto; });
  }

  function cerrarSesion(mensaje) {
    estado.token = null;
    ['token', 'nombre', 'codigo'].forEach(function (k) { localStorage.removeItem(k); }); // estado.codigo queda: dice de quién es el panel
    $('form-entrar').reset();
    $('vista-entrar').querySelector('.error').textContent = mensaje || '';
    nav.reiniciar('entrar');
  }

  function filtroPerdido(e) { return e.message === 'El filtro está borrado' || e.message === 'No existe el filtro'; }

  // Falló un guardado. sigue() dice si la persona todavía está donde lo pidió; si no, se avisa tarde (textoTardio).
  // errorEl: dónde mostrar el motivo, si no va con los avisos.
  function mostrarFallo(e, sigue, tarde, errorEl) {
    if (!sigue()) { avisar(tarde); actualizar(); return; }
    if (filtroPerdido(e)) salirDeFiltroPerdido(e, sigue);
    else if (errorEl) errorEl.textContent = e.message;
    else avisar(e.message);
  }

  function salirDeFiltroPerdido(e, sigue) {
    avisar(e.message + '.');
    refrescarVisible().catch(function () {}).then(function () { if (sigue()) nav.volverA(vistaPrincipal()); });
  }

  function enFicha(id) {
    return function () { return nav.actual() === 'filtro' && estado.actual.id === id; };
  }

  // ---- Entrar ----
  $('form-entrar').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target, err = f.querySelector('.error'), codigo = normalizar(f.codigo.value);
    err.textContent = '';
    conBoton(f.querySelector('button'), llamar('entrar', f.codigo.value, f.clave.value)).then(function (r) {
      if (codigo !== estado.codigo) descartarPanel();
      estado.token = r.token; estado.nombre = r.nombre; estado.codigo = codigo;
      localStorage.setItem('codigo', codigo);
      localStorage.setItem('token', r.token); localStorage.setItem('nombre', r.nombre);
      return irALista();
    }).catch(function (e) { err.textContent = e.message; f.clave.value = ''; });
  });

  $('btn-salir').addEventListener('click', function () {
    var t = estado.token;
    borrarAvisos();
    descartarPanel();
    cerrarSesion();
    llamar('salir', t).catch(function () {});
  });

  // ---- Lista ----
  var listaPedida = 0, listaPuesta = 0; // una respuesta vieja que llega tarde no pisa a una más nueva
  function cargarLista() {
    var n = ++listaPedida;
    $('error-lista').textContent = '';
    return llamar('listarFiltros', estado.token).then(function (l) {
      if (n < listaPuesta) return;
      listaPuesta = n;
      estado.filtros = l;
      pintarLista();
    });
  }

  // Trae los datos y repinta lo que haya a la vista, sin mover a la persona de donde esté
  // (salvo que esté en la ficha de un filtro que ya no existe). alLlegar corre apenas está la lista.
  function refrescarVisible(alLlegar) {
    if (!estado.token) return Promise.resolve();
    if (nav.actual() === 'movs') cargarInforme();
    return cargarLista().then(function () {
      if (alLlegar) alLlegar();
      if (!estado.actual) return;
      var f = estado.filtros.filter(function (x) { return x.id === estado.actual.id; })[0];
      if (!f) {
        if (nav.actual() === 'filtro') nav.volverA(vistaPrincipal());
        return;
      }
      estado.actual = f;
      pintarFicha();
      return cargarHistorial();
    });
  }

  function irALista() {
    var pendiente = panel; // a la misma persona, si se le venció la sesión con un registro a medias, se le vuelve a mostrar
    $('saludo').textContent = 'Hola, ' + estado.nombre;
    panel = null;
    nav.reiniciar('lista');
    if (pendiente) { panel = pendiente; nav.abrir('panel'); }
    return cargarLista().catch(function (e) { if (e.message !== 'SESION_VENCIDA') $('error-lista').textContent = e.message; });
  }

  function pintarLista() {
    var q = claveCodigo($('buscar').value), tipo = $('filtro-tipo').value, marca = $('filtro-marca').value;
    var paraPedir = estado.filtros.filter(function (f) { return f.estado !== 'ok'; });
    var aviso = $('aviso-pedir');
    aviso.hidden = paraPedir.length === 0;
    if (!paraPedir.length) estado.soloPedir = false;
    aviso.textContent = estado.soloPedir ? '⚠ Mostrando ' + paraPedir.length + ' para pedir · ver todos'
      : '⚠ ' + paraPedir.length + (paraPedir.length === 1 ? ' filtro para pedir' : ' filtros para pedir');
    aviso.classList.toggle('activo', estado.soloPedir);

    var visibles = estado.filtros.filter(function (f) {
      return (!q || claveCodigo(f.codigo).indexOf(q) >= 0) && (!tipo || f.tipo === tipo) &&
        (!marca || f.marca === marca) && (!estado.soloPedir || f.estado !== 'ok');
    });
    // Una columna por tipo, con hasta POR_COLUMNA filtros y un botón para ver el resto.
    var cont = $('lista');
    cont.textContent = '';
    TIPOS.filter(function (t) { return !tipo || t === tipo; }).forEach(function (t) {
      var deTipo = visibles.filter(function (f) { return f.tipo === t; });
      var abierta = !!estado.expandidos[t];
      var ul = el('ul', { class: 'lista' });
      (abierta ? deTipo : deTipo.slice(0, POR_COLUMNA)).forEach(function (f) {
        var li = el('li', { class: f.estado, role: 'button', tabindex: '0', 'data-id': f.id }, [
          el('span', { class: 'cod', text: f.codigo }, [el('span', { class: 'det', text: f.marca })]),
          el('span', { class: 'cant', text: String(f.cantidad) })
        ]);
        li.addEventListener('click', function () { abrirFiltro(f.id); });
        li.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') abrirFiltro(f.id); });
        ul.appendChild(li);
      });
      var col = el('section', { class: 'columna', 'data-tipo': t }, [
        el('h3', { text: t + ' (' + deTipo.length + ')' }), ul,
        deTipo.length ? null : el('p', { class: 'vacio', text: 'Ninguno' })
      ]);
      if (deTipo.length > POR_COLUMNA) {
        var mas = el('button', { type: 'button', class: 'ver-mas', text: abierta ? 'Ver menos' : 'Ver todos (' + deTipo.length + ')' });
        mas.addEventListener('click', function () { estado.expandidos[t] = !abierta; pintarLista(); });
        col.appendChild(mas);
      }
      cont.appendChild(col);
    });
    $('lista-vacia').hidden = visibles.length > 0;
  }

  // ---- Actualización automática ----
  // Trae el stock sin que la persona lo pida: no muestra errores, no mueve nada de lugar y el único mensaje
  // que borra es el de que no se pudo cargar la lista.
  var VISTAS_AL_DIA = ['lista', 'panel', 'filtro'];

  function refrescar() {
    if (!estado.token || enCurso || document.visibilityState !== 'visible' || VISTAS_AL_DIA.indexOf(nav.actual()) < 0) return;
    var antes = pedidosPersona;
    // Si mientras tanto la persona pidió algo o pasó a otra vista, la respuesta ya no sirve.
    var vale = function () { return pedidosPersona === antes && VISTAS_AL_DIA.indexOf(nav.actual()) >= 0; };
    var callar = function () {}; // la sesión vencida ya la atiende pedir()
    pedir('listarFiltros', estado.token).then(function (l) {
      if (!vale()) return;
      $('error-lista').textContent = '';
      if (JSON.stringify(l) !== JSON.stringify(estado.filtros)) {
        estado.filtros = l;
        repintarLista();
      }
      if (nav.actual() === 'filtro') refrescarFicha(vale);
    }, callar);
  }

  // Repinta la ficha solo si cambió su filtro, y junto con su historial: si este no llega, se reintenta después.
  function refrescarFicha(vale) {
    var id = estado.actual.id;
    var f = estado.filtros.filter(function (x) { return x.id === id; })[0];
    var sePuede = function () { return vale() && enFicha(id)() && $('confirmar-borrar').hidden; };
    if (!f || JSON.stringify(f) === JSON.stringify(estado.actual) || !sePuede()) return;
    pedir('historial', estado.token, id).then(function (movs) {
      if (!sePuede()) return;
      estado.actual = f;
      pintarDatosFicha();
      pintarHistorial(movs);
    }, function () {});
  }

  // Si el foco estaba en un filtro o en "Ver todos", sigue ahí.
  function repintarLista() {
    var foco = document.activeElement, id = foco.getAttribute('data-id'), columna = foco.closest('#lista .columna');
    pintarLista();
    if (!columna) return;
    var nuevo = id ? $('lista').querySelector('li[data-id="' + CSS.escape(id) + '"]')
      : $('lista').querySelector('[data-tipo="' + columna.getAttribute('data-tipo') + '"] .ver-mas');
    if (nuevo) nuevo.focus({ preventScroll: true });
  }

  function esPrincipal(vista) { return vista === 'lista' || vista === 'panel'; }

  // Solo cuando vuelve la persona: los regresos que da la app tras guardar ya recargan la lista.
  function trasVolver(antes) { if (!esPrincipal(antes) && esPrincipal(nav.actual())) refrescar(); }

  document.addEventListener('visibilitychange', refrescar);
  setInterval(refrescar, 60000);

  TIPOS.forEach(function (t) { $('filtro-tipo').appendChild(el('option', { value: t, text: t })); });
  MARCAS.forEach(function (m) { $('filtro-marca').appendChild(el('option', { value: m, text: m })); });
  ['buscar', 'filtro-tipo', 'filtro-marca'].forEach(function (id) {
    $(id).addEventListener('input', pintarLista);
  });
  $('aviso-pedir').addEventListener('click', function () { estado.soloPedir = !estado.soloPedir; pintarLista(); });
  $('btn-nuevo').addEventListener('click', function () { abrirForm('nuevo'); });

  // ---- Registrar uso o ingreso de varios filtros desde la pantalla principal ----
  var MODOS = {
    uso: { titulo: 'Registrar uso', guardar: 'Guardar uso', max: 4, fn: 'usar', listo: '✓ Uso registrado: ', controlarStock: true },
    ingreso: { titulo: 'Registrar ingreso', guardar: 'Guardar ingreso', max: 10, fn: 'ingresar', listo: '✓ Ingreso registrado: ', controlarStock: false }
  };
  // El registro abierto, o null. hechos: lo ya guardado desde que se abrió. dudoso: hubo una fila sin confirmar, así que
  // al cerrar se recarga aunque después se haya quitado. guardando y terminado: cómo va el guardado.
  var panel = null;

  // Los filtros más parecidos a lo escrito: primero el exacto, después los que empiezan igual, después los que lo contienen.
  function sugerencias(texto) {
    var q = claveCodigo(texto);
    if (!q) return [];
    return estado.filtros.map(function (f) {
      var k = claveCodigo(f.codigo), i = k.indexOf(q);
      return { f: f, puntos: k === q ? 0 : i === 0 ? 1 : i > 0 ? 2 : -1, largo: k.length };
    }).filter(function (x) { return x.puntos >= 0; }).sort(function (a, b) {
      return a.puntos - b.puntos || a.largo - b.largo || (a.f.codigo < b.f.codigo ? -1 : 1);
    }).slice(0, 6).map(function (x) { return x.f; });
  }

  function campoCodigo() {
    var input = el('input', { name: 'codigo', placeholder: 'Código', autocomplete: 'off', autocapitalize: 'characters', role: 'combobox', 'aria-autocomplete': 'list' });
    var lista = el('ul', { class: 'sugerencias', role: 'listbox', hidden: '' });
    var opciones = [], marcada = -1;
    function cerrar() { lista.hidden = true; marcada = -1; }
    function elegir(f) {
      input.value = f.codigo; cerrar();
      var cant = input.closest('.fila-uso').querySelector('[name=cantidad]');
      cant.focus(); cant.select();
    }
    function marcar(i) {
      marcada = i;
      Array.prototype.forEach.call(lista.children, function (li, j) { li.classList.toggle('marcada', j === i); });
    }
    function abrir() {
      opciones = sugerencias(input.value);
      lista.textContent = '';
      opciones.forEach(function (f) {
        var li = el('li', { role: 'option' }, [
          el('strong', { text: f.codigo }), el('small', { text: f.tipo + ' · ' + f.marca + ' · hay ' + f.cantidad })
        ]);
        li.addEventListener('mousedown', function (ev) { ev.preventDefault(); elegir(f); });
        lista.appendChild(li);
      });
      lista.hidden = opciones.length === 0;
      marcar(opciones.length ? 0 : -1);
    }
    input.addEventListener('input', abrir);
    input.addEventListener('blur', cerrar);
    input.addEventListener('keydown', function (ev) {
      if (lista.hidden) return;
      if (ev.key === 'ArrowDown') { ev.preventDefault(); marcar(Math.min(marcada + 1, opciones.length - 1)); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); marcar(Math.max(marcada - 1, 0)); }
      else if (ev.key === 'Enter' && marcada >= 0) { ev.preventDefault(); elegir(opciones[marcada]); }
      else if (ev.key === 'Escape') cerrar();
    });
    return el('label', { text: 'Filtro', class: 'campo-codigo' }, [input, lista]);
  }

  function filaUso() {
    var fila = el('div', { class: 'fila-uso' }, [
      campoCodigo(),
      el('label', { text: 'Cant.' }, [el('input', { name: 'cantidad', value: '1', inputmode: 'numeric', pattern: '[0-9]*' })]),
      el('button', { type: 'button', class: 'quitar', 'aria-label': 'Quitar', text: '✕' })
    ]);
    fila.dataset.op = nuevaOperacion();
    fila.enviados = []; // los filtros con los que se mandó sin confirmar
    fila.querySelector('.quitar').addEventListener('click', function () { fila.remove(); actualizarFilasUso(); });
    return fila;
  }

  function actualizarFilasUso() {
    var filas = $('uso-filas').children;
    $('uso-mas').hidden = filas.length >= MODOS[panel.modo].max;
    Array.prototype.forEach.call(filas, function (f) { f.querySelector('.quitar').style.visibility = filas.length > 1 ? '' : 'hidden'; });
  }

  function agregarFilaUso() {
    var fila = filaUso();
    $('uso-filas').appendChild(fila);
    actualizarFilasUso();
    fila.querySelector('input').focus();
  }

  function abrirUso(m) {
    panel = { modo: m, hechos: [], dudoso: false, guardando: false, terminado: false };
    $('uso-titulo').textContent = MODOS[m].titulo;
    $('form-uso').className = 'panel-uso ' + m;
    $('uso-ok').hidden = true;
    $('error-uso').textContent = '';
    $('uso-filas').textContent = '';
    bloquearPanel(false); // puede haber quedado bloqueado por otro registro que todavía se está guardando
    ir('panel');
    agregarFilaUso();
  }

  function soltarPanel() {
    var p = panel;
    panel = null;
    $('form-uso').hidden = true;
    $('botones-mov').hidden = false;
    return p;
  }

  // Cierra el panel y, si algo se guardó, lo dice. Si todavía se está guardando, avisa que sigue y cómo termina.
  function cerrarPanel() {
    var p = soltarPanel();
    if (p.guardando) { avisarEnCamino(p); return; }
    mostrarHechos(p);
    if (p.hechos.length) refrescarVisible().catch(avisarSinActualizar);
    else if (p.dudoso) actualizar();
  }

  // Las filas son de quien las cargó: no pasan a otra persona. De las inciertas queda el aviso.
  function descartarPanel() {
    if (!panel) return;
    var p = soltarPanel();
    if (p.guardando) { avisarEnCamino(p); return; }
    $('uso-filas').querySelectorAll('[data-incierta]').forEach(function (fila) { avisar(fila.dataset.incierta); });
  }

  function mostrarHechos(p) {
    if (!p.hechos.length) return;
    $('uso-ok').textContent = MODOS[p.modo].listo + p.hechos.join(', ');
    $('uso-ok').hidden = false;
  }

  // El filtro escrito en una fila. Primero el código tal cual (puede haber filtros viejos que solo
  // difieren en espacios o signos); si no, comparando sin ellos.
  function buscarPorCodigo(codigo) {
    var k = claveCodigo(codigo);
    return estado.filtros.filter(function (x) { return normalizar(x.codigo) === codigo; })[0] ||
      (k ? estado.filtros.filter(function (x) { return claveCodigo(x.codigo) === k; })[0] : undefined);
  }

  // Revisa las filas (y el stock si es un uso) y devuelve [{ fila, filtro, cantidad }] o tira un error con el motivo.
  function pedidoUso() {
    var vistos = {}, pedido = [];
    Array.prototype.forEach.call($('uso-filas').children, function (fila) {
      var codigo = normalizar(fila.querySelector('[name=codigo]').value);
      var cant = fila.querySelector('[name=cantidad]').value.trim();
      if (!codigo) return;
      var f = buscarPorCodigo(codigo);
      if (!f) throw new Error('No existe el filtro ' + codigo + '. Elegilo de la lista.');
      if (vistos[f.id]) throw new Error(f.codigo + ' está repetido');
      vistos[f.id] = true;
      if (!/^\d+$/.test(cant) || Number(cant) < 1) throw new Error('Cantidad inválida para ' + f.codigo);
      // En una fila cortada no se controla: la lista puede tener ya descontado ese mismo uso.
      if (MODOS[panel.modo].controlarStock && !fila.dataset.incierta && Number(cant) > f.cantidad) throw new Error('De ' + f.codigo + ' hay solo ' + f.cantidad);
      pedido.push({ fila: fila, filtro: f, cantidad: Number(cant) });
    });
    if (!pedido.length) throw new Error('Elegí al menos un filtro');
    return pedido;
  }

  // Mientras se guarda no se toca el panel: una fila agregada o cambiada ahí se perdería sin aviso.
  function bloquearPanel(si) {
    Array.prototype.forEach.call($('uso-filas').querySelectorAll('input, button'), function (x) { x.disabled = si; });
    ['uso-mas', 'uso-cancelar', 'uso-guardar'].forEach(function (id) { $(id).disabled = si; });
    $('uso-guardar').textContent = si ? 'Guardando…' : MODOS[panel.modo].guardar;
  }

  $('btn-uso').addEventListener('click', function () { abrirUso('uso'); });
  $('btn-ingreso').addEventListener('click', function () { abrirUso('ingreso'); });
  $('uso-mas').addEventListener('click', agregarFilaUso);
  $('uso-cancelar').addEventListener('click', function () { borrarAvisos(); nav.volverA('lista'); });

  function describir(item) { return item.filtro.codigo + ' × ' + item.cantidad; }

  // Manda una fila; si se guarda, la saca del panel. p es su panel, que puede no ser ya el que está abierto.
  function registrarFila(p, token, item) {
    var codigo = item.filtro.codigo, previo = item.fila.dataset.incierta;
    return llamar(MODOS[p.modo].fn, token, item.filtro.id, item.cantidad, item.fila.dataset.op).then(function () {
      p.hechos.push(describir(item));
      item.fila.remove();
      if (panel === p) actualizarFilasUso();
    }).catch(sinConfirmar).catch(function (e) {
      var enviados = item.fila.enviados;
      e.tardio = textoTardio(e, codigo, false, previo, enviados);
      if (e.sinConexion) {
        item.fila.dataset.incierta = e.tardio;
        item.fila.enviados = sumarEnviado(enviados, codigo);
        p.dudoso = true;
      }
      if (e.message === 'SESION_VENCIDA') e.message = previo ? codigo + ': ' + SIN_CONFIRMAR : ''; // lo ve al volver a entrar
      else if (yaQuedo(e)) e.message = e.tardio + paraOtro(enviados, codigo, 'cancelá');
      else e.message = (e.sinConexion ? codigo + ': ' : 'No se pudo registrar ' + codigo + ': ') + e.message;
      throw e;
    });
  }

  $('form-uso').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var p = panel, err = $('error-uso'), pedido, enviadas = 0;
    var token = estado.token; // todas las filas van a nombre de quien tocó Guardar, aunque después entre otra persona
    borrarAvisos();
    err.textContent = '';
    try { pedido = pedidoUso(); } catch (e) { err.textContent = e.message; return; }
    p.guardando = true;
    p.de = pedido.map(function (item) { return item.filtro.codigo; }).join(', ');
    bloquearPanel(true);
    pedido.reduce(function (cadena, item) {
      return cadena.then(function () { enviadas++; return registrarFila(p, token, item); });
    }, Promise.resolve()).then(function () {
      p.guardando = false;
      registroCompleto(p);
    }, function (e) {
      p.guardando = false;
      registroFallido(p, e, pedido.slice(enviadas));
    });
  });

  function registroCompleto(p) {
    if (panel === p) {
      bloquearPanel(false);
      p.terminado = true;
      if (nav.actual() === 'panel') { nav.volverA('lista'); return; } // al cerrarse avisa y recarga
    } else {
      avisarGuardado(p);
      mostrarHechos(p);
    }
    refrescarVisible().catch(avisarSinActualizar);
  }

  // sinEnviar: las filas que venían después de la que falló.
  function registroFallido(p, e, sinEnviar) {
    var hechos = p.hechos.length ? 'Se registró ' + p.hechos.join(', ') + '. ' : '';
    if (panel !== p) { // salió del panel: esas filas ya no están
      quitarAviso(p);
      avisar(hechos + e.tardio + (sinEnviar.length ? ' Quedó sin registrar: ' + sinEnviar.map(describir).join(', ') + '.' : ''));
      actualizar();
      return;
    }
    bloquearPanel(false);
    $('error-uso').textContent = hechos + e.message;
    if (!estado.token) return;
    if (nav.actual() !== 'panel') {
      avisar('Falta terminar un registro. Volvé a la pantalla principal para ver qué pasó.');
      actualizar();
    } else if (p.hechos.length) {
      refrescarVisible().catch(avisarSinActualizar);
    }
  }

  function abrirFiltro(id) {
    estado.actual = estado.filtros.filter(function (f) { return f.id === id; })[0];
    if (!estado.actual) return;
    pintarFicha();
    ir('filtro');
    cargarHistorial().catch(function (e) {
      if (e.message === 'SESION_VENCIDA') return;
      if (filtroPerdido(e) && enFicha(id)()) salirDeFiltroPerdido(e, enFicha(id));
      else $('error-ficha').textContent = e.message; // hay un formulario encima: lo verá al volver
    });
  }

  function pintarFicha() {
    pintarDatosFicha();
    $('confirmar-borrar').hidden = true;
    $('error-ficha').textContent = '';
  }

  function pintarDatosFicha() {
    var f = estado.actual;
    $('ficha-codigo').textContent = f.codigo;
    $('ficha-datos').textContent = f.tipo + ' · ' + f.marca + ' · mínimo ' + f.minimo;
    var c = $('ficha-cantidad');
    c.className = 'cantidad ' + f.estado;
    c.textContent = f.cantidad + (f.cantidad === 1 ? ' unidad' : ' unidades');
    if (f.estado !== 'ok') c.appendChild(el('small', { text: f.estado === 'sin_stock' ? 'Sin stock' : 'Para pedir' }));
  }

  var historialPedido = 0;
  function cargarHistorial() {
    var ul = $('historial'), n = ++historialPedido, id = estado.actual.id;
    // Si ya se pidió otro o se salió de la ficha, lo que llegue no va.
    var vale = function () { return n === historialPedido && estado.actual && estado.actual.id === id; };
    ul.textContent = '';
    ul.appendChild(el('li', { text: 'Cargando…' }));
    return llamar('historial', estado.token, id).then(function (movs) {
      if (vale()) pintarHistorial(movs);
    }).catch(function (e) { if (vale()) { ul.textContent = ''; throw e; } }); // el mensaje depende de si antes se guardó algo
  }

  // Los movimientos del filtro que está en la ficha.
  function pintarHistorial(movs) {
    var ul = $('historial'), id = estado.actual.id, codigo = estado.actual.codigo;
    ul.textContent = '';
    movs.forEach(function (m) {
      var signo = m.cantidad > 0 ? '+' + m.cantidad : m.cantidad < 0 ? String(m.cantidad) : '';
      var titulo = NOMBRES_MOV[m.tipo] + (signo ? ' ' + signo : '');
      var extra = m.motivo && m.tipo !== 'deshacer' ? ' · ' + m.motivo : '';
      if (m.tipo === 'correccion') {
        try {
          var d = JSON.parse(m.detalle);
          extra = ' · ' + Object.keys(d.despues).map(function (k) { return (NOMBRES_CAMPO[k] || k) + ': ' + d.antes[k] + ' → ' + d.despues[k]; }).join(', ');
        } catch (e) { /* detalle ilegible: se omite */ }
      }
      var li = el('li', { class: m.deshecho ? 'deshecho' : '' }, [
        el('span', { class: 'info', text: titulo + extra }, [el('small', { text: m.fecha + ' · ' + m.usuarioNombre })])
      ]);
      if (m.puedeDeshacer) {
        var b = el('button', { type: 'button', text: 'Deshacer' });
        b.addEventListener('click', function () {
          borrarAvisos();
          conBoton(b, llamar('deshacer', estado.token, m.id).then(function () {
            return refrescarVisible().catch(avisarSinActualizar);
          })).catch(function (e) { mostrarFallo(e, enFicha(id), textoTardio(e, codigo)); });
        });
        li.appendChild(b);
      }
      ul.appendChild(li);
    });
  }

  document.querySelectorAll('.volver').forEach(function (b) { b.addEventListener('click', function () {
    var antes = nav.actual();
    borrarAvisos();
    nav.volver();
    trasVolver(antes);
  }); });

  document.querySelectorAll('[data-accion]').forEach(function (b) {
    b.addEventListener('click', function () {
      var a = b.getAttribute('data-accion');
      if (a !== 'borrar') { abrirForm(a); return; }
      if (estado.actual.cantidad > 0) {
        $('confirmar-texto').textContent = 'Este filtro tiene ' + estado.actual.cantidad + (estado.actual.cantidad === 1 ? ' unidad' : ' unidades') + '. ¿Borrarlo igual?';
        $('confirmar-borrar').hidden = false;
      } else {
        borrar(b);
      }
    });
  });
  $('no-borrar').addEventListener('click', function () { $('confirmar-borrar').hidden = true; });
  $('si-borrar').addEventListener('click', function () { borrar($('si-borrar')); });

  function borrar(boton) {
    var sigue = enFicha(estado.actual.id), codigo = estado.actual.codigo;
    borrarAvisos();
    conBoton(boton, llamar('borrarFiltro', estado.token, estado.actual.id).then(function () {
      var salir = function () { if (sigue()) nav.volverA(vistaPrincipal()); };
      return refrescarVisible(salir).catch(function (e) { salir(); avisarSinActualizar(e); });
    })).catch(function (e) { mostrarFallo(e, sigue, textoTardio(e, codigo)); });
  }

  // ---- Formularios ----
  function campo(etiqueta, nombre, attrs) {
    return el('label', { text: etiqueta }, [el('input', Object.assign({ name: nombre }, attrs || {}))]);
  }
  function selector(etiqueta, nombre, opciones, valor) {
    var s = el('select', { name: nombre, required: '' }, opciones.map(function (o) { return el('option', { value: o, text: o }); }));
    if (valor) s.value = valor;
    return el('label', { text: etiqueta }, [s]);
  }
  var NUM = { inputmode: 'numeric', pattern: '[0-9]*', required: '' };

  var FORMS = {
    nuevo: {
      titulo: function () { return 'Nuevo filtro'; },
      campos: function () {
        return [campo('Código', 'codigo', { required: '', autocapitalize: 'characters', autocomplete: 'off' }), selector('Tipo', 'tipo', TIPOS),
          selector('Marca', 'marca', MARCAS), campo('Cantidad inicial', 'cantidad', Object.assign({ value: '0' }, NUM)),
          campo('Stock mínimo', 'minimo', Object.assign({ value: '1' }, NUM))];
      },
      enviar: function (f) {
        return llamar('crearFiltro', estado.token, { codigo: f.codigo.value, tipo: f.tipo.value, marca: f.marca.value, cantidad: f.cantidad.value, minimo: f.minimo.value }, f.dataset.op)
          .catch(sinConfirmar);
      }
    },
    ingresar: {
      titulo: function () { return 'Ingresar ' + estado.actual.codigo; },
      campos: function () { return [campo('Cantidad que entra', 'cantidad', NUM)]; },
      enviar: function (f) { return llamar('ingresar', estado.token, estado.actual.id, f.cantidad.value, f.dataset.op).catch(sinConfirmar); }
    },
    usar: {
      titulo: function () { return 'Registrar uso de ' + estado.actual.codigo; },
      campos: function () { return [campo('Cantidad usada', 'cantidad', Object.assign({ value: '1' }, NUM))]; },
      enviar: function (f) { return llamar('usar', estado.token, estado.actual.id, f.cantidad.value, f.dataset.op).catch(sinConfirmar); }
    },
    ajustar: {
      titulo: function () { return 'Ajuste de ' + estado.actual.codigo; },
      campos: function () {
        return [el('p', { class: 'sub', text: 'La app dice ' + estado.actual.cantidad + '. Poné lo que hay en el estante.' }),
          campo('Cantidad real', 'cantidad', NUM), campo('Motivo', 'motivo', { required: '', autocomplete: 'off' })];
      },
      enviar: function (f) { return llamar('ajustar', estado.token, estado.actual.id, f.cantidad.value, f.motivo.value); }
    },
    corregir: {
      titulo: function () { return 'Corregir ' + estado.actual.codigo; },
      campos: function () {
        var a = estado.actual;
        return [campo('Código', 'codigo', { required: '', value: a.codigo, autocapitalize: 'characters', autocomplete: 'off' }), selector('Tipo', 'tipo', TIPOS, a.tipo),
          selector('Marca', 'marca', MARCAS, a.marca), campo('Stock mínimo', 'minimo', Object.assign({ value: String(a.minimo) }, NUM))];
      },
      enviar: function (f) {
        return llamar('corregirFiltro', estado.token, estado.actual.id, { codigo: f.codigo.value, tipo: f.tipo.value, marca: f.marca.value, minimo: f.minimo.value });
      }
    }
  };

  function abrirForm(tipo) {
    var def = FORMS[tipo];
    estado.form = tipo;
    $('form-titulo').textContent = def.titulo();
    var form = $('form-accion');
    form.textContent = '';
    form.dataset.op = nuevaOperacion();
    delete form.dataset.incierta;
    form.enviados = [];
    def.campos().forEach(function (c) { form.appendChild(c); });
    form.appendChild(el('p', { class: 'error', role: 'alert' }));
    form.appendChild(el('button', { type: 'submit', class: 'primario', text: 'Guardar' }));
    ir('form');
    var primero = form.querySelector('input');
    if (primero) { primero.focus(); primero.select(); }
  }

  $('form-accion').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target, err = f.querySelector('.error'), nuevo = estado.form === 'nuevo', op = f.dataset.op;
    var previo = f.dataset.incierta, enviados = f.enviados; // antes de enviar: al salir del formulario se pierden
    var codigo = nuevo ? normalizar(f.codigo.value) : estado.actual.codigo;
    // El formulario se reusa: sigue siendo este mientras tenga el mismo número.
    var sigue = function () { return nav.actual() === 'form' && f.dataset.op === op; };
    var g = { de: codigo, listo: false, aviso: null };
    var salir = function () {
      if (!sigue()) return;
      enviando = null; // ve cómo terminó: no hace falta avisarle
      nav.volverA(nuevo ? vistaPrincipal() : 'filtro');
    };
    borrarAvisos();
    err.textContent = '';
    enviando = g;
    var guardado = FORMS[estado.form].enviar(f).then(function () {
      g.listo = true;
      avisarGuardado(g);
      if (sigue()) delete f.dataset.incierta;
      // Si no se puede recargar se sale igual del formulario, para no invitar a guardar de nuevo.
      return refrescarVisible(salir).catch(function (e) { salir(); avisarSinActualizar(e); });
    });
    conBoton(f.querySelector('button[type=submit]'), guardado)
      .catch(function (e) {
        var tarde = textoTardio(e, codigo, nuevo, previo, enviados);
        if (enviando === g) enviando = null;
        quitarAviso(g);
        if (sigue() && e.sinConexion) { f.dataset.incierta = tarde; f.enviados = sumarEnviado(enviados, codigo); }
        if (sigue() && yaQuedo(e)) e.message += paraOtro(enviados, codigo, 'volvé');
        mostrarFallo(e, sigue, tarde, err);
      });
  });

  // ---- Movimientos entre fechas ----
  var informe = null, informePedido = 0;
  function aIso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  $('btn-movs').addEventListener('click', function () {
    var f = $('form-movs'), hoy = new Date();
    if (!f.desde.value) f.desde.value = aIso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    if (!f.hasta.value) f.hasta.value = aIso(hoy);
    ir('movs');
    cargarInforme();
  });

  $('form-movs').addEventListener('submit', function (ev) { ev.preventDefault(); cargarInforme(); });

  function cargarInforme() {
    var f = $('form-movs'), n = ++informePedido; // solo vale la respuesta al último pedido
    $('error-movs').textContent = '';
    return conBoton(f.querySelector('button'), llamar('movimientosEntre', estado.token, f.desde.value, f.hasta.value))
      .then(function (r) {
        if (n !== informePedido) return;
        informe = r;
        var quien = $('movs-quien'), elegido = quien.value;
        quien.length = 1;
        r.detalle.map(function (m) { return m.usuarioNombre; })
          .filter(function (n, i, a) { return a.indexOf(n) === i; }).sort()
          .forEach(function (n) { quien.appendChild(el('option', { value: n, text: n })); });
        quien.value = elegido;
        if (quien.value !== elegido) quien.value = '';
        pintarInforme();
        $('movs-contenido').hidden = false;
      })
      .catch(function (e) { if (e.message !== 'SESION_VENCIDA' && n === informePedido) $('error-movs').textContent = e.message; });
  }

  function detalleFiltrado() {
    var tipo = $('movs-tipo').value, quien = $('movs-quien').value, q = claveCodigo($('movs-codigo').value);
    return informe.detalle.filter(function (m) {
      return (!tipo || m.tipo === tipo) && (!quien || m.usuarioNombre === quien) && (!q || claveCodigo(m.codigo).indexOf(q) >= 0);
    });
  }

  function pintarInforme() {
    var tb = $('movs-resumen');
    tb.textContent = '';
    informe.resumen.forEach(function (r) {
      tb.appendChild(el('tr', {}, [el('td', { text: r.codigo }), el('td', { text: r.entro ? '+' + r.entro : '0' }),
        el('td', { text: String(r.usado) }), el('td', { text: r.ajustes > 0 ? '+' + r.ajustes : String(r.ajustes) })]));
    });
    $('movs-resumen-vacio').hidden = informe.resumen.length > 0;
    var ul = $('movs-detalle'), lista = detalleFiltrado();
    ul.textContent = '';
    lista.forEach(function (m) {
      var signo = m.cantidad > 0 ? '+' + m.cantidad : m.cantidad < 0 ? String(m.cantidad) : '';
      ul.appendChild(el('li', { class: m.deshecho ? 'deshecho' : '' }, [
        el('span', { class: 'info', text: m.codigo + ' · ' + NOMBRES_MOV[m.tipo] + (signo ? ' ' + signo : '') + (m.motivo ? ' · ' + m.motivo : '') },
          [el('small', { text: m.fecha + ' · ' + m.usuarioNombre })])
      ]));
    });
    $('movs-detalle-vacio').hidden = lista.length > 0;
    $('btn-descargar').disabled = lista.length === 0;
  }

  Object.keys(NOMBRES_MOV).forEach(function (k) { $('movs-tipo').appendChild(el('option', { value: k, text: NOMBRES_MOV[k] })); });
  ['movs-tipo', 'movs-quien', 'movs-codigo'].forEach(function (id) { $(id).addEventListener('input', function () { if (informe) pintarInforme(); }); });

  $('btn-descargar').addEventListener('click', function () {
    var f = $('form-movs');
    var csv = aCsv(['Fecha', 'Código', 'Tipo', 'Cantidad', 'Quién', 'Motivo', 'Deshecho'],
      detalleFiltrado().map(function (m) { return [m.fecha, m.codigo, NOMBRES_MOV[m.tipo], m.cantidad, m.usuarioNombre, m.motivo, m.deshecho ? 'sí' : '']; }));
    bajarArchivo(csv, 'movimientos_' + f.desde.value + '_a_' + f.hasta.value + '.csv');
  });

  function bajarArchivo(csv, nombre) {
    var url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    var a = el('a', { href: url, download: nombre });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  // Stock actual de todos los filtros, recién traído del servidor.
  var ESTADOS = { ok: 'OK', pedir: 'Pedir', sin_stock: 'Sin stock' };
  $('btn-stock-excel').addEventListener('click', function () {
    var b = $('btn-stock-excel');
    b.disabled = true;
    cargarLista().then(function () {
      var csv = aCsv(['Código', 'Tipo', 'Marca', 'Cantidad', 'Mínimo', 'Estado'],
        estado.filtros.map(function (f) { return [f.codigo, f.tipo, f.marca, f.cantidad, f.minimo, ESTADOS[f.estado] || f.estado]; }));
      var hoy = new Date(), dos = function (n) { return (n < 10 ? '0' : '') + n; };
      bajarArchivo(csv, 'stock_' + hoy.getFullYear() + '-' + dos(hoy.getMonth() + 1) + '-' + dos(hoy.getDate()) + '.csv');
    }).catch(function (e) { if (e.message !== 'SESION_VENCIDA') $('error-lista').textContent = e.message; })
      .finally(function () { b.disabled = false; });
  });

  // ---- Inicio ----
  if (estado.token) irALista(); else nav.reiniciar('entrar');
})();

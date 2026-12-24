(function () {
  // Deben coincidir con supabase/functions/_shared/reglas.js (hay una prueba que lo verifica).
  var TIPOS = ['Aceite', 'Aire', 'Combustible', 'Habitáculo'];
  var MARCAS = ['WEGA', 'OTRO'];
  var POR_COLUMNA = 10;
  var NOMBRES_CAMPO = { codigo: 'código', tipo: 'tipo', marca: 'marca', minimo: 'mínimo' };
  var NOMBRES_MOV = { alta: 'Alta', ingreso: 'Ingreso', uso: 'Uso', ajuste: 'Ajuste', correccion: 'Corrección', deshacer: 'Deshecho', borrado: 'Borrado' };

  var estado = { token: localStorage.getItem('token'), nombre: localStorage.getItem('nombre') || '', filtros: [], actual: null, soloPedir: false, expandidos: {} };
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

  function mostrar(vista) {
    ['entrar', 'lista', 'filtro', 'form', 'movs'].forEach(function (v) { $('vista-' + v).hidden = v !== vista; });
    window.scrollTo(0, 0);
  }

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

  // Para los guardados con número de operación, que se pueden reintentar sin miedo.
  function sinConfirmar(e) {
    if (e.sinConexion) e.message = 'No se pudo confirmar. Tocá Guardar de nuevo: no se registra dos veces.';
    throw e;
  }

  // Ya está guardado: si falla la recarga, solo se avisa, sin invitar a guardar de nuevo.
  function avisarSinActualizar(errorId) {
    return function (e) {
      if (e.message !== 'SESION_VENCIDA') $(errorId).textContent = 'Se guardó, pero no se pudo actualizar la pantalla.';
    };
  }

  // Con la conexión colgada no se espera para siempre: se corta y se trata como cualquier corte.
  var ESPERA_MAXIMA = 20000;

  // Llama a una función del servidor (la función "api" de Supabase). Devuelve una promesa.
  function llamar(fn) {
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
    }).then(function (r) {
      if (r && 'ok' in r) return r.ok;
      throw new Error((r && r.error) || 'No se pudo conectar. Probá de nuevo.');
    }).catch(function (e) {
      if (e.message === 'SESION_VENCIDA') { cerrarSesion('Tu sesión venció. Entrá de nuevo.'); }
      throw e;
    });
  }

  // Deshabilita el botón mientras espera al servidor.
  function conBoton(boton, promesa) {
    var texto = boton.textContent;
    boton.disabled = true; boton.textContent = 'Guardando…';
    return promesa.finally(function () { boton.disabled = false; boton.textContent = texto; });
  }

  function cerrarSesion(mensaje) {
    estado.token = null;
    localStorage.removeItem('token'); localStorage.removeItem('nombre');
    $('form-entrar').reset();
    $('vista-entrar').querySelector('.error').textContent = mensaje || '';
    mostrar('entrar');
  }

  function filtroPerdido(e, errorEl) {
    if (e.message === 'El filtro está borrado' || e.message === 'No existe el filtro') {
      cargarLista().then(function () { mostrar('lista'); $('error-lista').textContent = e.message + '.'; });
      return true;
    }
    if (errorEl && e.message !== 'SESION_VENCIDA') errorEl.textContent = e.message;
    return false;
  }

  // ---- Entrar ----
  $('form-entrar').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target, err = f.querySelector('.error');
    err.textContent = '';
    conBoton(f.querySelector('button'), llamar('entrar', f.codigo.value, f.clave.value)).then(function (r) {
      estado.token = r.token; estado.nombre = r.nombre;
      localStorage.setItem('token', r.token); localStorage.setItem('nombre', r.nombre);
      return irALista();
    }).catch(function (e) { err.textContent = e.message; f.clave.value = ''; });
  });

  $('btn-salir').addEventListener('click', function () {
    var t = estado.token;
    cerrarSesion();
    llamar('salir', t).catch(function () {});
  });

  // ---- Lista ----
  function cargarLista() {
    $('error-lista').textContent = '';
    return llamar('listarFiltros', estado.token).then(function (l) { estado.filtros = l; pintarLista(); });
  }

  function irALista() {
    $('saludo').textContent = 'Hola, ' + estado.nombre;
    mostrar('lista');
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
        var li = el('li', { class: f.estado, role: 'button', tabindex: '0' }, [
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

  TIPOS.forEach(function (t) { $('filtro-tipo').appendChild(el('option', { value: t, text: t })); });
  MARCAS.forEach(function (m) { $('filtro-marca').appendChild(el('option', { value: m, text: m })); });
  ['buscar', 'filtro-tipo', 'filtro-marca'].forEach(function (id) {
    $(id).addEventListener('input', pintarLista);
  });
  $('aviso-pedir').addEventListener('click', function () { estado.soloPedir = !estado.soloPedir; pintarLista(); });
  $('btn-nuevo').addEventListener('click', function () { abrirForm('nuevo'); });

  // ---- Registrar uso o ingreso de varios filtros desde la pantalla principal ----
  var MODOS = {
    uso: { titulo: 'Registrar uso', max: 4, fn: 'usar', listo: '✓ Uso registrado: ', controlarStock: true },
    ingreso: { titulo: 'Registrar ingreso', max: 10, fn: 'ingresar', listo: '✓ Ingreso registrado: ', controlarStock: false }
  };
  var modo = null;
  var hechos = []; // lo ya guardado desde que se abrió el panel
  var listaDudosa = false; // hubo una fila sin confirmar: al cancelar se recarga, aunque después se haya quitado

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
    fila.querySelector('.quitar').addEventListener('click', function () { fila.remove(); actualizarFilasUso(); });
    return fila;
  }

  function actualizarFilasUso() {
    var filas = $('uso-filas').children;
    $('uso-mas').hidden = filas.length >= MODOS[modo].max;
    Array.prototype.forEach.call(filas, function (f) { f.querySelector('.quitar').style.visibility = filas.length > 1 ? '' : 'hidden'; });
  }

  function agregarFilaUso() {
    var fila = filaUso();
    $('uso-filas').appendChild(fila);
    actualizarFilasUso();
    fila.querySelector('input').focus();
  }

  function abrirUso(m) {
    modo = m;
    hechos = [];
    listaDudosa = false;
    $('uso-titulo').textContent = MODOS[m].titulo;
    $('uso-guardar').textContent = m === 'uso' ? 'Guardar uso' : 'Guardar ingreso';
    $('form-uso').className = 'panel-uso ' + m;
    $('uso-ok').hidden = true;
    $('error-uso').textContent = '';
    $('uso-filas').textContent = '';
    $('form-uso').hidden = false;
    $('botones-mov').hidden = true;
    agregarFilaUso();
  }

  // Cierra el panel y, si algo se guardó, lo dice.
  function cerrarUso() {
    $('form-uso').hidden = true;
    $('botones-mov').hidden = false;
    if (!hechos.length) return;
    $('uso-ok').textContent = MODOS[modo].listo + hechos.join(', ');
    $('uso-ok').hidden = false;
  }

  // Trae la lista después de guardar varios (o de un corte).
  function recargarTrasRegistrar() {
    if (!estado.token) return;
    var guardado = hechos.length > 0;
    return cargarLista().catch(guardado ? avisarSinActualizar('error-lista') : function () {});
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
      if (MODOS[modo].controlarStock && !fila.dataset.incierta && Number(cant) > f.cantidad) throw new Error('De ' + f.codigo + ' hay solo ' + f.cantidad);
      pedido.push({ fila: fila, filtro: f, cantidad: Number(cant) });
    });
    if (!pedido.length) throw new Error('Elegí al menos un filtro');
    return pedido;
  }

  // Mientras se guarda no se toca el panel: una fila agregada o cambiada ahí se perdería sin aviso.
  // Tampoco se cancela a mitad de camino, porque todavía no se sabe qué quedó guardado.
  function bloquearPanel(si) {
    Array.prototype.forEach.call($('uso-filas').querySelectorAll('input, button'), function (x) { x.disabled = si; });
    $('uso-mas').disabled = si;
    $('uso-cancelar').disabled = si;
  }

  $('btn-uso').addEventListener('click', function () { abrirUso('uso'); });
  $('btn-ingreso').addEventListener('click', function () { abrirUso('ingreso'); });
  $('uso-mas').addEventListener('click', agregarFilaUso);
  $('uso-cancelar').addEventListener('click', function () {
    var cambio = hechos.length || listaDudosa;
    cerrarUso();
    if (cambio) recargarTrasRegistrar();
  });

  // Manda una fila; si se guarda, la saca del panel.
  function registrarFila(item) {
    var codigo = item.filtro.codigo;
    return llamar(MODOS[modo].fn, estado.token, item.filtro.id, item.cantidad, item.fila.dataset.op).then(function () {
      hechos.push(codigo + ' × ' + item.cantidad);
      item.fila.remove();
      actualizarFilasUso();
    }).catch(sinConfirmar).catch(function (e) {
      if (e.sinConexion) item.fila.dataset.incierta = '1';
      if (e.sinConexion || yaQuedo(e)) listaDudosa = true;
      if (e.message !== 'SESION_VENCIDA') e.message = (e.sinConexion || yaQuedo(e) ? codigo + ': ' : 'No se pudo registrar ' + codigo + ': ') + e.message;
      throw e;
    });
  }

  $('form-uso').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var err = $('error-uso'), pedido;
    err.textContent = '';
    try { pedido = pedidoUso(); } catch (e) { err.textContent = e.message; return; }
    var cadena = pedido.reduce(function (p, item) {
      return p.then(function () { return registrarFila(item); });
    }, Promise.resolve());
    bloquearPanel(true);
    conBoton(ev.target.querySelector('button[type=submit]'), cadena)
      .finally(function () { bloquearPanel(false); })
      .then(function () {
        cerrarUso();
        return recargarTrasRegistrar();
      }, function (e) {
        err.textContent = (hechos.length ? 'Se registró ' + hechos.join(', ') + '. ' : '') +
          (e.message === 'SESION_VENCIDA' ? '' : e.message);
        if (hechos.length) return recargarTrasRegistrar();
      });
  });

  function abrirFiltro(id) {
    estado.actual = estado.filtros.filter(function (f) { return f.id === id; })[0];
    if (!estado.actual) return;
    pintarFicha();
    mostrar('filtro');
    cargarHistorial().catch(function (e) { filtroPerdido(e, $('error-ficha')); });
  }

  function pintarFicha() {
    var f = estado.actual;
    $('ficha-codigo').textContent = f.codigo;
    $('ficha-datos').textContent = f.tipo + ' · ' + f.marca + ' · mínimo ' + f.minimo;
    var c = $('ficha-cantidad');
    c.className = 'cantidad ' + f.estado;
    c.textContent = f.cantidad + (f.cantidad === 1 ? ' unidad' : ' unidades');
    if (f.estado !== 'ok') c.appendChild(el('small', { text: f.estado === 'sin_stock' ? 'Sin stock' : 'Para pedir' }));
    $('confirmar-borrar').hidden = true;
    $('error-ficha').textContent = '';
  }

  function cargarHistorial() {
    var ul = $('historial');
    ul.textContent = '';
    ul.appendChild(el('li', { text: 'Cargando…' }));
    return llamar('historial', estado.token, estado.actual.id).then(function (movs) {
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
            $('error-ficha').textContent = '';
            conBoton(b, llamar('deshacer', estado.token, m.id).then(function () {
              return refrescarFicha().catch(avisarSinActualizar('error-ficha'));
            })).catch(function (e) { filtroPerdido(e, $('error-ficha')); });
          });
          li.appendChild(b);
        }
        ul.appendChild(li);
      });
    }).catch(function (e) { ul.textContent = ''; throw e; }); // el mensaje depende de si antes se guardó algo
  }

  function volverALista() {
    return cargarLista().then(function () { mostrar('lista'); });
  }

  function refrescarFicha() {
    var id = estado.actual.id;
    return cargarLista().then(function () {
      estado.actual = estado.filtros.filter(function (f) { return f.id === id; })[0];
      if (!estado.actual) { mostrar('lista'); return; }
      pintarFicha();
      mostrar('filtro');
      return cargarHistorial();
    });
  }

  document.querySelectorAll('.volver').forEach(function (b) {
    b.addEventListener('click', function () {
      var enForm = !$('vista-form').hidden;
      var destino = enForm && estado.actual && estado.form !== 'nuevo' ? 'filtro' : 'lista';
      mostrar(destino);
      if (destino === 'lista') pintarLista();
      if (enForm && $('form-accion').dataset.incierta) actualizarTrasIncierto(destino);
    });
  });

  // Se salió de un formulario sin saber qué quedó guardado: trae lo que hay en el servidor,
  // sin mover a la persona de la pantalla en la que esté.
  function actualizarTrasIncierto(destino) {
    var errorId = destino === 'lista' ? 'error-lista' : 'error-ficha';
    var id = destino === 'filtro' && estado.actual.id;
    $(errorId).textContent = '';
    cargarLista().then(function () {
      if (!id || $('vista-filtro').hidden || estado.actual.id !== id) return;
      estado.actual = estado.filtros.filter(function (f) { return f.id === id; })[0];
      if (!estado.actual) { mostrar('lista'); return; }
      pintarFicha();
      return cargarHistorial();
    }).catch(function (e) {
      if (e.message !== 'SESION_VENCIDA') $(errorId).textContent = 'No se pudo actualizar la pantalla.';
    });
  }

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
    conBoton(boton, llamar('borrarFiltro', estado.token, estado.actual.id).then(function () {
      estado.actual = null;
      return volverALista().catch(function (e) { mostrar('lista'); avisarSinActualizar('error-lista')(e); });
    })).catch(function (e) { filtroPerdido(e, $('error-ficha')); });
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

  // enviar(f) guarda; despues() recarga y navega.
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
      },
      despues: volverALista
    },
    ingresar: {
      titulo: function () { return 'Ingresar ' + estado.actual.codigo; },
      campos: function () { return [campo('Cantidad que entra', 'cantidad', NUM)]; },
      enviar: function (f) { return llamar('ingresar', estado.token, estado.actual.id, f.cantidad.value, f.dataset.op).catch(sinConfirmar); },
      despues: refrescarFicha
    },
    usar: {
      titulo: function () { return 'Registrar uso de ' + estado.actual.codigo; },
      campos: function () { return [campo('Cantidad usada', 'cantidad', Object.assign({ value: '1' }, NUM))]; },
      enviar: function (f) { return llamar('usar', estado.token, estado.actual.id, f.cantidad.value, f.dataset.op).catch(sinConfirmar); },
      despues: refrescarFicha
    },
    ajustar: {
      titulo: function () { return 'Ajuste de ' + estado.actual.codigo; },
      campos: function () {
        return [el('p', { class: 'sub', text: 'La app dice ' + estado.actual.cantidad + '. Poné lo que hay en el estante.' }),
          campo('Cantidad real', 'cantidad', NUM), campo('Motivo', 'motivo', { required: '', autocomplete: 'off' })];
      },
      enviar: function (f) { return llamar('ajustar', estado.token, estado.actual.id, f.cantidad.value, f.motivo.value); },
      despues: refrescarFicha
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
      },
      despues: refrescarFicha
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
    def.campos().forEach(function (c) { form.appendChild(c); });
    form.appendChild(el('p', { class: 'error', role: 'alert' }));
    form.appendChild(el('button', { type: 'submit', class: 'primario', text: 'Guardar' }));
    mostrar('form');
    var primero = form.querySelector('input');
    if (primero) { primero.focus(); primero.select(); }
  }

  $('form-accion').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target, err = f.querySelector('.error'), def = FORMS[estado.form];
    var destino = estado.form === 'nuevo' ? 'lista' : 'filtro';
    err.textContent = '';
    var guardado = def.enviar(f).then(function () {
      // Si no se puede recargar se sale igual del formulario, para no invitar a guardar de nuevo.
      return def.despues().catch(function (e) {
        if (e.message === 'SESION_VENCIDA') return;
        mostrar(destino);
        avisarSinActualizar(destino === 'lista' ? 'error-lista' : 'error-ficha')(e);
      });
    });
    conBoton(f.querySelector('button[type=submit]'), guardado)
      .catch(function (e) {
        if (e.sinConexion || yaQuedo(e)) f.dataset.incierta = '1';
        filtroPerdido(e, err);
      });
  });

  // ---- Movimientos entre fechas ----
  var informe = null;
  function aIso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  $('btn-movs').addEventListener('click', function () {
    var f = $('form-movs'), hoy = new Date();
    if (!f.desde.value) f.desde.value = aIso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    if (!f.hasta.value) f.hasta.value = aIso(hoy);
    mostrar('movs');
    cargarInforme();
  });

  $('form-movs').addEventListener('submit', function (ev) { ev.preventDefault(); cargarInforme(); });

  function cargarInforme() {
    var f = $('form-movs');
    $('error-movs').textContent = '';
    return conBoton(f.querySelector('button'), llamar('movimientosEntre', estado.token, f.desde.value, f.hasta.value))
      .then(function (r) {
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
      .catch(function (e) { if (e.message !== 'SESION_VENCIDA') $('error-movs').textContent = e.message; });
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
  if (estado.token) irALista(); else mostrar('entrar');
})();

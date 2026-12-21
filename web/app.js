(function () {
  // Deben coincidir con supabase/functions/_shared/reglas.js (hay una prueba que lo verifica).
  var TIPOS = ['Aceite', 'Aire', 'Combustible', 'Habitáculo'];
  var MARCAS = ['WEGA', 'OTRO'];
  var NOMBRES_CAMPO = { codigo: 'código', tipo: 'tipo', marca: 'marca', minimo: 'mínimo' };
  var NOMBRES_MOV = { alta: 'Alta', ingreso: 'Ingreso', uso: 'Uso', ajuste: 'Ajuste', correccion: 'Corrección', deshacer: 'Deshecho', borrado: 'Borrado' };

  var estado = { token: localStorage.getItem('token'), nombre: localStorage.getItem('nombre') || '', filtros: [], actual: null, soloPedir: false };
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

  // Llama a una función del servidor (la función "api" de Supabase). Devuelve una promesa.
  function llamar(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    return fetch(window.CONFIG.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fn: fn, args: args })
    }).then(function (r) { return r.json(); }, function () {
      throw new Error('No se pudo conectar. Revisá internet y probá de nuevo.');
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
    var q = normalizar($('buscar').value), tipo = $('filtro-tipo').value, marca = $('filtro-marca').value;
    var paraPedir = estado.filtros.filter(function (f) { return f.estado !== 'ok'; });
    var aviso = $('aviso-pedir');
    aviso.hidden = paraPedir.length === 0;
    if (!paraPedir.length) estado.soloPedir = false;
    aviso.textContent = estado.soloPedir ? '⚠ Mostrando ' + paraPedir.length + ' para pedir · ver todos'
      : '⚠ ' + paraPedir.length + (paraPedir.length === 1 ? ' filtro para pedir' : ' filtros para pedir');
    aviso.classList.toggle('activo', estado.soloPedir);

    var visibles = estado.filtros.filter(function (f) {
      return (!q || normalizar(f.codigo).indexOf(q) >= 0) && (!tipo || f.tipo === tipo) &&
        (!marca || f.marca === marca) && (!estado.soloPedir || f.estado !== 'ok');
    });
    var ul = $('lista');
    ul.textContent = '';
    visibles.forEach(function (f) {
      var li = el('li', { class: f.estado, role: 'button', tabindex: '0' }, [
        el('span', { class: 'cod', text: f.codigo }, [el('span', { class: 'det', text: f.tipo + ' · ' + f.marca })]),
        el('span', { class: 'cant', text: String(f.cantidad) })
      ]);
      li.addEventListener('click', function () { abrirFiltro(f.id); });
      li.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') abrirFiltro(f.id); });
      ul.appendChild(li);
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

  // ---- Ficha ----
  function abrirFiltro(id) {
    estado.actual = estado.filtros.filter(function (f) { return f.id === id; })[0];
    if (!estado.actual) return;
    pintarFicha();
    mostrar('filtro');
    cargarHistorial();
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
            conBoton(b, llamar('deshacer', estado.token, m.id)).then(refrescarFicha)
              .catch(function (e) { filtroPerdido(e, $('error-ficha')); });
          });
          li.appendChild(b);
        }
        ul.appendChild(li);
      });
    }).catch(function (e) { ul.textContent = ''; filtroPerdido(e, $('error-ficha')); });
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
      if (!$('vista-form').hidden && estado.actual && estado.form !== 'nuevo') { mostrar('filtro'); return; }
      mostrar('lista'); pintarLista();
    });
  });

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
    conBoton(boton, llamar('borrarFiltro', estado.token, estado.actual.id)).then(function () {
      estado.actual = null;
      return cargarLista().then(function () { mostrar('lista'); });
    }).catch(function (e) { filtroPerdido(e, $('error-ficha')); });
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
        return llamar('crearFiltro', estado.token, { codigo: f.codigo.value, tipo: f.tipo.value, marca: f.marca.value, cantidad: f.cantidad.value, minimo: f.minimo.value })
          .then(function () { return cargarLista().then(function () { mostrar('lista'); }); });
      }
    },
    ingresar: {
      titulo: function () { return 'Ingresar ' + estado.actual.codigo; },
      campos: function () { return [campo('Cantidad que entra', 'cantidad', NUM)]; },
      enviar: function (f) { return llamar('ingresar', estado.token, estado.actual.id, f.cantidad.value).then(refrescarFicha); }
    },
    usar: {
      titulo: function () { return 'Registrar uso de ' + estado.actual.codigo; },
      campos: function () { return [campo('Cantidad usada', 'cantidad', Object.assign({ value: '1' }, NUM))]; },
      enviar: function (f) { return llamar('usar', estado.token, estado.actual.id, f.cantidad.value).then(refrescarFicha); }
    },
    ajustar: {
      titulo: function () { return 'Ajuste de ' + estado.actual.codigo; },
      campos: function () {
        return [el('p', { class: 'sub', text: 'La app dice ' + estado.actual.cantidad + '. Poné lo que hay en el estante.' }),
          campo('Cantidad real', 'cantidad', NUM), campo('Motivo', 'motivo', { required: '', autocomplete: 'off' })];
      },
      enviar: function (f) { return llamar('ajustar', estado.token, estado.actual.id, f.cantidad.value, f.motivo.value).then(refrescarFicha); }
    },
    corregir: {
      titulo: function () { return 'Corregir ' + estado.actual.codigo; },
      campos: function () {
        var a = estado.actual;
        return [campo('Código', 'codigo', { required: '', value: a.codigo, autocapitalize: 'characters', autocomplete: 'off' }), selector('Tipo', 'tipo', TIPOS, a.tipo),
          selector('Marca', 'marca', MARCAS, a.marca), campo('Stock mínimo', 'minimo', Object.assign({ value: String(a.minimo) }, NUM))];
      },
      enviar: function (f) {
        return llamar('corregirFiltro', estado.token, estado.actual.id, { codigo: f.codigo.value, tipo: f.tipo.value, marca: f.marca.value, minimo: f.minimo.value })
          .then(refrescarFicha);
      }
    }
  };

  function abrirForm(tipo) {
    var def = FORMS[tipo];
    estado.form = tipo;
    $('form-titulo').textContent = def.titulo();
    var form = $('form-accion');
    form.textContent = '';
    def.campos().forEach(function (c) { form.appendChild(c); });
    form.appendChild(el('p', { class: 'error', role: 'alert' }));
    form.appendChild(el('button', { type: 'submit', class: 'primario', text: 'Guardar' }));
    mostrar('form');
    var primero = form.querySelector('input');
    if (primero) { primero.focus(); primero.select(); }
  }

  $('form-accion').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target, err = f.querySelector('.error');
    err.textContent = '';
    conBoton(f.querySelector('button[type=submit]'), FORMS[estado.form].enviar(f))
      .catch(function (e) { filtroPerdido(e, err); });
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
    var tipo = $('movs-tipo').value, quien = $('movs-quien').value, q = normalizar($('movs-codigo').value);
    return informe.detalle.filter(function (m) {
      return (!tipo || m.tipo === tipo) && (!quien || m.usuarioNombre === quien) && (!q || normalizar(m.codigo).indexOf(q) >= 0);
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

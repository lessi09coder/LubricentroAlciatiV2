// Servicio: toda la lógica de la app. No conoce Google; recibe un repositorio.

import * as R_ from './reglas.js';

var HORA_ARGENTINA_MS_ = -3 * 3600000; // Argentina no usa horario de verano

function horaArgentina_(fecha) {
  var d = new Date(fecha.getTime() + HORA_ARGENTINA_MS_);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}

function fechaArgentina_(fecha) {
  var d = new Date(fecha.getTime() + HORA_ARGENTINA_MS_);
  var dos = function (n) { return String(n).padStart(2, '0'); };
  return dos(d.getUTCDate()) + '/' + dos(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + horaArgentina_(fecha);
}

function estaActivo_(valor) {
  if (valor === false || valor === 0) return false;
  var t = String(valor == null ? '' : valor).trim().toLowerCase();
  return ['false', 'falso', 'no', '0'].indexOf(t) < 0;
}

function esVerdadero_(valor) {
  if (valor === true) return true;
  var t = String(valor == null ? '' : valor).trim().toLowerCase();
  return ['true', 'verdadero', 'si', 'sí', '1'].indexOf(t) >= 0;
}

function deLista_(lista, valor, error) {
  var t = String(valor == null ? '' : valor).trim().toLowerCase();
  for (var i = 0; i < lista.length; i++) if (lista[i].toLowerCase() === t) return lista[i];
  throw new Error(error);
}

function canonico_(lista, valor) {
  try { return deLista_(lista, valor, ''); } catch (e) { return String(valor == null ? '' : valor).trim(); }
}

function aFecha_(valor) {
  if (valor instanceof Date) return valor;
  if (valor === '' || valor == null) return null;
  var d = new Date(valor);
  return isNaN(d.getTime()) ? null : d;
}

// Número de operación que manda la página para que un reintento no registre dos veces.
// Es opcional: una página vieja en caché no lo manda.
function operacion_(op) {
  if (op === '' || op == null) return null;
  var t = String(op);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(t)) throw new Error('Operación inválida');
  return t.toLowerCase();
}

function yaRegistrado_(que) {
  return new Error('Eso ya quedó registrado (' + que + '). Revisá el historial del filtro.');
}

function minimo_(valor) {
  return (valor === '' || valor == null)
    ? R_.MINIMO_POR_DEFECTO : R_.validarCantidad(valor, { permitirCero: true });
}

export function crearServicio(repo, reloj, nuevoId) {
  function buscarUsuario(codigo) {
    var c = R_.normalizarCodigo(codigo);
    return repo.leer('Usuarios').filter(function (u) { return R_.normalizarCodigo(u.codigo) === c; })[0] || null;
  }

  function entrar(codigo, clave) {
    var ahora = reloj();
    var u = buscarUsuario(codigo);
    if (!u || !estaActivo_(u.activo)) throw new Error('Código o clave incorrectos');
    var bloqueo = aFecha_(u.bloqueado_hasta);
    if (bloqueo && bloqueo > ahora) throw new Error('Bloqueado hasta ' + horaArgentina_(bloqueo));
    var guardada = String(u.clave == null ? '' : u.clave).trim().padStart(4, '0');
    if (!R_.validarClave(String(clave)) || String(clave) !== guardada) {
      var intentos = (Number(u.intentos_fallidos) || 0) + 1;
      if (intentos >= R_.MAX_INTENTOS) {
        var hasta = new Date(ahora.getTime() + R_.BLOQUEO_MINUTOS * 60000);
        repo.actualizar('Usuarios', u.codigo, { intentos_fallidos: 0, bloqueado_hasta: hasta });
        throw new Error('Bloqueado hasta ' + horaArgentina_(hasta));
      }
      repo.actualizar('Usuarios', u.codigo, { intentos_fallidos: intentos });
      throw new Error('Código o clave incorrectos');
    }
    repo.actualizar('Usuarios', u.codigo, { intentos_fallidos: 0, bloqueado_hasta: '' });
    var token = nuevoId();
    repo.agregar('Sesiones', {
      token: token, usuario: u.codigo,
      vence: new Date(ahora.getTime() + R_.SESION_DIAS * 86400000)
    });
    return { token: token, nombre: u.nombre };
  }

  function salir(token) {
    if (token) repo.eliminar('Sesiones', token);
  }

  function usuarioDe(token) {
    if (!token) throw new Error('SESION_VENCIDA');
    var s = repo.leer('Sesiones').filter(function (x) { return String(x.token) === String(token); })[0];
    var vence = s && aFecha_(s.vence);
    // No se borra la fila acá: esto corre también fuera del candado.
    if (!s || !vence || vence <= reloj()) throw new Error('SESION_VENCIDA');
    var u = buscarUsuario(s.usuario);
    if (!u || !estaActivo_(u.activo)) throw new Error('SESION_VENCIDA');
    return { codigo: u.codigo, nombre: u.nombre };
  }

  // ---- Filtros ----

  function filtrosVivos() {
    return repo.leer('Filtros').filter(function (f) { return !esVerdadero_(f.borrado); });
  }

  function filtroVivo(id) {
    var f = repo.leer('Filtros').filter(function (x) { return String(x.id) === String(id); })[0];
    if (!f) throw new Error('No existe el filtro');
    if (esVerdadero_(f.borrado)) throw new Error('El filtro está borrado');
    f.cantidad = Number(f.cantidad) || 0;
    f.minimo = Number(f.minimo) || 0;
    return f;
  }

  function registrar(usuario, filtroId, tipo, cantidad, motivo, detalle, idPropuesto) {
    var id = idPropuesto || nuevoId();
    repo.agregar('Movimientos', {
      id: id, fecha: reloj(), usuario: usuario.codigo, filtro_id: filtroId, tipo: tipo,
      cantidad: cantidad, motivo: motivo || '', detalle: detalle || '', deshecho_por: ''
    });
    return id;
  }

  function datosValidos(datos, idPropio) {
    var codigo = R_.normalizarCodigo(datos.codigo);
    var clave = R_.claveCodigo(codigo);
    if (!clave) throw new Error('Falta el código');
    var tipo = deLista_(R_.TIPOS, datos.tipo, 'Tipo inválido');
    var marca = deLista_(R_.MARCAS, datos.marca, 'Marca inválida');
    var minimo = minimo_(datos.minimo);
    var repetido = filtrosVivos().filter(function (f) {
      return String(f.id) !== String(idPropio) && R_.claveCodigo(f.codigo) === clave;
    })[0];
    if (repetido) throw new Error('Ya existe un filtro con ese código: ' + repetido.codigo);
    return { codigo: codigo, tipo: tipo, marca: marca, minimo: minimo };
  }

  function listarFiltros(token) {
    usuarioDe(token);
    return filtrosVivos().map(function (f) {
      var cantidad = Number(f.cantidad) || 0, minimo = Number(f.minimo) || 0;
      return {
        id: String(f.id), codigo: String(f.codigo), tipo: f.tipo, marca: f.marca,
        cantidad: cantidad, minimo: minimo, estado: R_.estadoStock(cantidad, minimo)
      };
    }).sort(function (a, b) { return a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0; });
  }

  // Reintento de un alta: si los datos coinciden responde igual, sin escribir.
  function altaRepetida(f, datos, cantidad) {
    var alta = repo.leer('Movimientos').filter(function (m) {
      return String(m.filtro_id) === String(f.id) && m.tipo === 'alta';
    })[0];
    var igual = R_.normalizarCodigo(datos.codigo) === R_.normalizarCodigo(f.codigo) &&
      canonico_(R_.TIPOS, datos.tipo) === f.tipo && canonico_(R_.MARCAS, datos.marca) === f.marca &&
      minimo_(datos.minimo) === Number(f.minimo) && !!alta && cantidad === Number(alta.cantidad);
    if (!igual) throw yaRegistrado_('filtro ' + f.codigo);
    return { id: String(f.id) };
  }

  function crearFiltro(token, datos, op) {
    var u = usuarioDe(token);
    var cantidad = R_.validarCantidad(datos.cantidad, { permitirCero: true });
    var numero = operacion_(op);
    // Antes de datosValidos: en un reintento el código ya existe.
    var previo = numero && repo.leer('Filtros').filter(function (f) { return String(f.id) === numero; })[0];
    if (previo) return altaRepetida(previo, datos, cantidad);
    var d = datosValidos(datos, null);
    var ahora = reloj();
    var id = numero || nuevoId();
    repo.agregar('Filtros', {
      id: id, codigo: d.codigo, tipo: d.tipo, marca: d.marca, cantidad: cantidad,
      minimo: d.minimo, borrado: false, creado: ahora, actualizado: ahora
    });
    registrar(u, id, 'alta', cantidad);
    return { id: id };
  }

  function corregirFiltro(token, id, datos) {
    var u = usuarioDe(token);
    var f = filtroVivo(id);
    var d = datosValidos(datos, id);
    var antes = {}, despues = {};
    ['codigo', 'tipo', 'marca', 'minimo'].forEach(function (c) {
      if (String(f[c]) !== String(d[c])) { antes[c] = f[c]; despues[c] = d[c]; }
    });
    if (!Object.keys(despues).length) return;
    despues.actualizado = reloj();
    repo.actualizar('Filtros', f.id, despues);
    delete despues.actualizado;
    registrar(u, f.id, 'correccion', 0, '', JSON.stringify({ antes: antes, despues: despues }));
  }

  function borrarFiltro(token, id) {
    var u = usuarioDe(token);
    var f = filtroVivo(id);
    repo.actualizar('Filtros', f.id, { borrado: true, actualizado: reloj() });
    registrar(u, f.id, 'borrado', 0);
  }

  // ---- Movimientos ----

  function mover(u, f, delta, tipo, motivo, idPropuesto) {
    var nueva = f.cantidad + delta;
    if (nueva < 0) throw new Error(tipo === 'deshacer' ? 'No hay stock suficiente para deshacer' : 'No hay stock suficiente');
    var id = registrar(u, f.id, tipo, delta, motivo, '', idPropuesto);
    repo.actualizar('Filtros', f.id, { cantidad: nueva, actualizado: reloj() });
    return { id: id, cantidad: nueva };
  }

  // Ingreso o uso; signo es 1 o -1.
  function moverCantidad(token, filtroId, cantidad, op, tipo, signo) {
    var u = usuarioDe(token);
    var delta = signo * R_.validarCantidad(cantidad, { permitirCero: false });
    var numero = operacion_(op);
    // Antes del filtro y del stock: un reintento no tiene que fallar por lo que él mismo hizo.
    var previo = numero && repo.leer('Movimientos').filter(function (m) { return String(m.id) === numero; })[0];
    if (previo) {
      if (String(previo.filtro_id) !== String(filtroId) || previo.tipo !== tipo || Number(previo.cantidad) !== delta) {
        throw yaRegistrado_(previo.tipo + ' de ' + Math.abs(Number(previo.cantidad)));
      }
      var f = repo.leer('Filtros').filter(function (x) { return String(x.id) === String(filtroId); })[0];
      return { cantidad: Number(f.cantidad) || 0 };
    }
    return { cantidad: mover(u, filtroVivo(filtroId), delta, tipo, '', numero).cantidad };
  }

  function ingresar(token, filtroId, cantidad, op) {
    return moverCantidad(token, filtroId, cantidad, op, 'ingreso', 1);
  }

  function usar(token, filtroId, cantidad, op) {
    return moverCantidad(token, filtroId, cantidad, op, 'uso', -1);
  }

  function ajustar(token, filtroId, cantidadReal, motivo) {
    var u = usuarioDe(token);
    var real = R_.validarCantidad(cantidadReal, { permitirCero: true });
    var m = String(motivo == null ? '' : motivo).trim();
    if (!m) throw new Error('Falta el motivo');
    var f = filtroVivo(filtroId);
    if (real === f.cantidad) return { cantidad: real };
    return { cantidad: mover(u, f, real - f.cantidad, 'ajuste', m).cantidad };
  }

  function deshacer(token, movimientoId) {
    var u = usuarioDe(token);
    var m = repo.leer('Movimientos').filter(function (x) { return String(x.id) === String(movimientoId); })[0];
    if (!m) throw new Error('No existe el movimiento');
    if (R_.MOVIMIENTOS_DESHACIBLES.indexOf(m.tipo) < 0) throw new Error('Ese movimiento no se puede deshacer');
    if (m.deshecho_por) throw new Error('Ya fue deshecho');
    var r = mover(u, filtroVivo(m.filtro_id), -Number(m.cantidad), 'deshacer', String(m.id));
    repo.actualizar('Movimientos', m.id, { deshecho_por: r.id });
    return { cantidad: r.cantidad };
  }

  function historial(token, filtroId) {
    usuarioDe(token);
    var nombres = {};
    repo.leer('Usuarios').forEach(function (x) { nombres[R_.normalizarCodigo(x.codigo)] = x.nombre; });
    return repo.leer('Movimientos')
      .filter(function (m) { return String(m.filtro_id) === String(filtroId); })
      .map(function (m, orden) { return { m: m, orden: orden, t: (aFecha_(m.fecha) || new Date(0)).getTime() }; })
      .sort(function (a, b) { return (b.t - a.t) || (b.orden - a.orden); })
      .map(function (x) {
        var m = x.m;
        return {
          id: String(m.id), fecha: fechaArgentina_(new Date(x.t)),
          usuarioNombre: nombres[R_.normalizarCodigo(m.usuario)] || String(m.usuario),
          tipo: m.tipo, cantidad: Number(m.cantidad) || 0, motivo: String(m.motivo || ''),
          detalle: String(m.detalle || ''), deshecho: !!m.deshecho_por,
          puedeDeshacer: R_.MOVIMIENTOS_DESHACIBLES.indexOf(m.tipo) >= 0 && !m.deshecho_por
        };
      });
  }

  // ---- Movimientos entre fechas ----

  // 'YYYY-MM-DD' → instante de las 00:00 de ese día en Buenos Aires.
  function inicioDia(texto) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texto || ''));
    if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]) - HORA_ARGENTINA_MS_;
    var check = new Date(t + HORA_ARGENTINA_MS_);
    if (check.getUTCMonth() !== +m[2] - 1 || check.getUTCDate() !== +m[3]) return null;
    return t;
  }

  function movimientosEntre(token, desde, hasta) {
    usuarioDe(token);
    var ini = inicioDia(desde), finDia = inicioDia(hasta);
    if (ini == null || finDia == null || ini > finDia) throw new Error('Rango de fechas inválido');
    var fin = finDia + 86400000;
    var codigos = {}, nombres = {};
    repo.leer('Filtros').forEach(function (f) { codigos[String(f.id)] = String(f.codigo); });
    repo.leer('Usuarios').forEach(function (x) { nombres[R_.normalizarCodigo(x.codigo)] = x.nombre; });
    var resumen = {};
    var detalle = repo.leer('Movimientos')
      .map(function (m, orden) { return { m: m, orden: orden, t: (aFecha_(m.fecha) || new Date(0)).getTime() }; })
      .filter(function (x) { return x.t >= ini && x.t < fin; })
      .sort(function (a, b) { return (b.t - a.t) || (b.orden - a.orden); })
      .map(function (x) {
        var m = x.m, codigo = codigos[String(m.filtro_id)] || '?', cantidad = Number(m.cantidad) || 0;
        if (!m.deshecho_por && ['ingreso', 'uso', 'ajuste'].indexOf(m.tipo) >= 0) {
          var r = resumen[codigo] || (resumen[codigo] = { codigo: codigo, entro: 0, usado: 0, ajustes: 0 });
          if (m.tipo === 'ingreso') r.entro += cantidad;
          if (m.tipo === 'uso') r.usado -= cantidad;
          if (m.tipo === 'ajuste') r.ajustes += cantidad;
        }
        return {
          fecha: fechaArgentina_(new Date(x.t)), codigo: codigo, tipo: m.tipo, cantidad: cantidad,
          usuarioNombre: nombres[R_.normalizarCodigo(m.usuario)] || String(m.usuario),
          motivo: m.tipo === 'deshacer' ? '' : String(m.motivo || ''), deshecho: !!m.deshecho_por
        };
      });
    var lista = Object.keys(resumen).map(function (k) { return resumen[k]; })
      .sort(function (a, b) { return (b.usado - a.usado) || (a.codigo < b.codigo ? -1 : 1); });
    return { resumen: lista, detalle: detalle };
  }

  // Carga inicial: para filtros pegados a mano en la planilla (sin movimientos).
  function inicializarAltas() {
    var conMovimientos = {};
    repo.leer('Movimientos').forEach(function (m) { conMovimientos[String(m.filtro_id)] = true; });
    var cuenta = 0;
    repo.leer('Filtros').forEach(function (f) {
      if (conMovimientos[String(f.id)]) return;
      var cantidad = Number(f.cantidad) || 0;
      var minimo = (f.minimo === '' || f.minimo == null) ? R_.MINIMO_POR_DEFECTO : Number(f.minimo);
      var ahora = reloj();
      repo.actualizar('Filtros', f.id, {
        codigo: R_.normalizarCodigo(f.codigo), cantidad: cantidad, minimo: minimo,
        tipo: canonico_(R_.TIPOS, f.tipo), marca: canonico_(R_.MARCAS, f.marca),
        borrado: esVerdadero_(f.borrado), creado: f.creado || ahora, actualizado: ahora
      });
      registrar({ codigo: 'carga inicial' }, f.id, 'alta', cantidad);
      cuenta++;
    });
    return { filtros: cuenta };
  }

  return {
    inicializarAltas: inicializarAltas, movimientosEntre: movimientosEntre,
    ingresar: ingresar, usar: usar, ajustar: ajustar, deshacer: deshacer, historial: historial,
    entrar: entrar, salir: salir, usuarioDe: usuarioDe,
    listarFiltros: listarFiltros, crearFiltro: crearFiltro,
    corregirFiltro: corregirFiltro, borrarFiltro: borrarFiltro
  };
}


// Servicio: toda la lógica de la app. No conoce Google; recibe un repositorio.

var R_ = (typeof require !== 'undefined') ? require('./Reglas.js') : globalThis;

var HORA_ARGENTINA_MS_ = -3 * 3600000; // Argentina no usa horario de verano

function horaArgentina_(fecha) {
  var d = new Date(fecha.getTime() + HORA_ARGENTINA_MS_);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}

function estaActivo_(valor) {
  if (valor === false || valor === 0) return false;
  var t = String(valor == null ? '' : valor).trim().toLowerCase();
  return ['false', 'falso', 'no', '0'].indexOf(t) < 0;
}

function aFecha_(valor) {
  if (valor instanceof Date) return valor;
  if (valor === '' || valor == null) return null;
  var d = new Date(valor);
  return isNaN(d.getTime()) ? null : d;
}

function crearServicio(repo, reloj, nuevoId) {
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
    if (!s || !vence || vence <= reloj()) {
      if (s) repo.eliminar('Sesiones', token);
      throw new Error('SESION_VENCIDA');
    }
    var u = buscarUsuario(s.usuario);
    if (!u || !estaActivo_(u.activo)) throw new Error('SESION_VENCIDA');
    return { codigo: u.codigo, nombre: u.nombre };
  }

  return { entrar: entrar, salir: salir, usuarioDe: usuarioDe };
}

if (typeof module !== 'undefined') module.exports = { crearServicio: crearServicio };

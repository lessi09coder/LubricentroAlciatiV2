const { crearRepoMemoria } = require('../supabase/functions/_shared/repo.js');
const { crearServicio } = require('../supabase/functions/_shared/servicio.js');

// Arma un servicio con reloj controlable e ids predecibles.
function armar(datos) {
  const repo = crearRepoMemoria(Object.assign({
    Usuarios: [
      { codigo: 'A1', nombre: 'Alexis', clave: '1234', activo: true, intentos_fallidos: 0, bloqueado_hasta: '' },
      { codigo: 'B2', nombre: 'Beto', clave: 123, activo: true, intentos_fallidos: 0, bloqueado_hasta: '' },
      { codigo: 'C3', nombre: 'Caro', clave: '5555', activo: false, intentos_fallidos: 0, bloqueado_hasta: '' }
    ]
  }, datos || {}));
  const reloj = { ahora: new Date('2026-12-20T21:00:00Z') };
  let n = 0;
  const servicio = crearServicio(repo, () => new Date(reloj.ahora.getTime()), () => 'id' + (++n));
  const avanzar = (minutos) => { reloj.ahora = new Date(reloj.ahora.getTime() + minutos * 60000); };
  return { repo, servicio, reloj, avanzar };
}

module.exports = { armar };

// Corre una función del servicio contra Postgres, de a una por vez.
// En una transacción con candado: carga las tablas, corre el servicio en memoria
// (la misma lógica probada) y guarda los cambios que hizo.

import { COLUMNAS, CLAVES, crearRepoMemoria } from './repo.js';
import { crearServicio } from './servicio.js';

export var FUNCIONES_PUBLICAS = [
  'entrar', 'salir', 'listarFiltros', 'crearFiltro', 'corregirFiltro', 'borrarFiltro',
  'ingresar', 'usar', 'ajustar', 'deshacer', 'historial', 'movimientosEntre'
];

var TABLAS = { Usuarios: 'usuarios', Filtros: 'filtros', Movimientos: 'movimientos', Sesiones: 'sesiones' };
var VACIO_ES_NULL = ['bloqueado_hasta', 'creado', 'actualizado', 'fecha', 'vence', 'deshecho_por'];
var CANDADO = 4242;

// Repo en memoria que además anota cada cambio, para después guardarlo.
export function crearRepoRegistrado(datos) {
  var base = crearRepoMemoria(datos);
  var ops = [];
  return {
    repo: {
      leer: base.leer,
      agregar: function (t, fila) { base.agregar(t, fila); ops.push({ op: 'agregar', t: t, fila: fila }); },
      actualizar: function (t, id, cambios) { base.actualizar(t, id, cambios); ops.push({ op: 'actualizar', t: t, id: id, cambios: cambios }); },
      eliminar: function (t, id) { base.eliminar(t, id); ops.push({ op: 'eliminar', t: t, id: id }); }
    },
    operaciones: function () { return ops.slice(); }
  };
}

function aColumnas(obj) {
  var r = {};
  Object.keys(obj).forEach(function (c) {
    var v = obj[c];
    r[c] = (VACIO_ES_NULL.indexOf(c) >= 0 && (v === '' || v == null)) ? null : v;
  });
  return r;
}

export async function cargar(tx) {
  var datos = {};
  for (var t of Object.keys(TABLAS)) {
    var cols = COLUMNAS[t];
    var orden = (t === 'Filtros' || t === 'Movimientos') ? 'n' : CLAVES[t];
    var filas = await tx.unsafe('select ' + cols.map(function (c) { return '"' + c + '"'; }).join(', ') +
      ' from ' + TABLAS[t] + ' order by ' + orden);
    datos[t] = filas.map(function (f) { return Object.assign({}, f); });
  }
  return datos;
}

export async function persistir(tx, ops) {
  for (var o of ops) {
    var tabla = TABLAS[o.t];
    if (o.op === 'agregar') {
      var fila = aColumnas(o.fila);
      await tx`insert into ${tx(tabla)} ${tx(fila, Object.keys(fila))}`;
    } else if (o.op === 'actualizar') {
      var cambios = aColumnas(o.cambios);
      await tx`update ${tx(tabla)} set ${tx(cambios, Object.keys(cambios))} where ${tx(CLAVES[o.t])} = ${o.id}`;
    } else if (o.op === 'eliminar') {
      await tx`delete from ${tx(tabla)} where ${tx(CLAVES[o.t])} = ${o.id}`;
    }
  }
}

// Devuelve { ok: resultado } o { error: mensaje }. Los cambios hechos antes de un
// error también se guardan (por ejemplo, contar una clave mal puesta).
export async function ejecutar(sql, fn, args) {
  if (FUNCIONES_PUBLICAS.indexOf(fn) < 0) return { error: 'Función desconocida' };
  return sql.begin(async function (tx) {
    await tx`select pg_advisory_xact_lock(${CANDADO})`;
    var r = crearRepoRegistrado(await cargar(tx));
    var servicio = crearServicio(r.repo, function () { return new Date(); }, function () { return crypto.randomUUID(); });
    var salida;
    try {
      var valor = servicio[fn].apply(null, Array.isArray(args) ? args : []);
      salida = { ok: valor === undefined ? null : valor };
    } catch (e) {
      salida = { error: e && e.message ? e.message : 'Error' };
    }
    await persistir(tx, r.operaciones());
    return salida;
  });
}

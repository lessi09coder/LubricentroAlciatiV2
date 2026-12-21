// Arma un CSV que Excel (configuración argentina) abre bien: separado por ";", con BOM para los acentos.
function aCsv(encabezados, filas) {
  function celda(v) {
    if (v == null) return '';
    var t = String(v);
    // Evita que Excel tome un texto como fórmula.
    if (typeof v === 'string' && (/^[=+@\t\r]/.test(t) || (/^-/.test(t) && !/^-\d+(\.\d+)?$/.test(t)))) t = "'" + t;
    return /[;"\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }
  return '\uFEFF' + [encabezados].concat(filas).map(function (f) { return f.map(celda).join(';'); }).join('\r\n') + '\r\n';
}

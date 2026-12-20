// Servidor de prueba: sirve la página con un google.script.run falso
// que usa el servicio real sobre datos en memoria. Uso: node dev/servidor.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const { crearRepoMemoria } = require('../src/Repo.js');
const { crearServicio } = require('../src/Servicio.js');

const repo = crearRepoMemoria({
  Usuarios: [{ codigo: 'A1', nombre: 'Alexis', clave: '1234', activo: true, intentos_fallidos: 0, bloqueado_hasta: '' }]
});
let n = 0;
const servicio = crearServicio(repo, () => new Date(), () => 'dev' + (++n));
const { token } = servicio.entrar('A1', '1234');
[['W 712/75', 'Aceite', 'WEGA', 8, 2], ['FAP 2200', 'Aire', 'OTRO', 0, 1], ['WR 123', 'Combustible', 'WEGA', 1, 1],
 ['AKX 1035', 'Habitáculo', 'WEGA', 4, 1], ['W 950', 'Aceite', 'OTRO', 2, 3], ['FAP 3000', 'Aire', 'WEGA', 12, 2]]
  .forEach(([codigo, tipo, marca, cantidad, minimo]) => servicio.crearFiltro(token, { codigo, tipo, marca, cantidad, minimo }));
servicio.salir(token);

const src = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const falso = `<script>
window.google = { script: { run: (function crear(ok, mal) {
  return new Proxy({}, { get: function (_, fn) {
    if (fn === 'withSuccessHandler') return function (h) { return crear(h, mal); };
    if (fn === 'withFailureHandler') return function (h) { return crear(ok, h); };
    return function () {
      fetch('/api/' + fn, { method: 'POST', body: JSON.stringify(Array.from(arguments)) })
        .then(function (r) { return r.json(); })
        .then(function (r) { setTimeout(function () { r.error ? mal && mal({ message: 'Error: ' + r.error }) : ok && ok(r.ok); }, 400); });
    };
  } });
})() } };
</script>`;

function pagina() {
  return src('Index.html')
    .replace("<?!= include('Estilos'); ?>", src('Estilos.html'))
    .replace("<?!= include('Csv'); ?>", src('Csv.html'))
    .replace("<?!= include('Cliente'); ?>", falso + src('Cliente.html'));
}

http.createServer((req, res) => {
  if (req.method === 'POST' && req.url.startsWith('/api/')) {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const fn = req.url.slice(5);
      let out;
      try { out = { ok: servicio[fn](...JSON.parse(body)) ?? null }; } catch (e) { out = { error: e.message }; }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(out));
    });
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(pagina());
}).listen(process.env.PORT || 8080, () => console.log('http://localhost:' + (process.env.PORT || 8080) + '  (usuario A1, clave 1234)'));

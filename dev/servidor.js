// Servidor de prueba: sirve web/ y responde /api con el servicio real sobre datos en memoria.
// Uso: node dev/servidor.js  → http://localhost:8080 (usuario A1, clave 1234)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { crearRepoMemoria } = require('../supabase/functions/_shared/repo.js');
const { crearServicio } = require('../supabase/functions/_shared/servicio.js');
const { FUNCIONES_PUBLICAS } = require('../supabase/functions/_shared/ejecutar.js');

const repo = crearRepoMemoria({
  Usuarios: [{ codigo: 'A1', nombre: 'Alexis', clave: '1234', activo: true, intentos_fallidos: 0, bloqueado_hasta: '' }]
});
let n = 0;
const servicio = crearServicio(repo, () => new Date(), () => 'dev' + (++n));
const { token } = servicio.entrar('A1', '1234');
[['W 712/75', 'Aceite', 'WEGA', 8, 2], ['FAP 2200', 'Aire', 'OTRO', 0, 1], ['WR 123', 'Combustible', 'WEGA', 1, 1],
 ['AKX 1035', 'Habitáculo', 'WEGA', 4, 1], ['W 950', 'Aceite', 'OTRO', 2, 3], ['FAP 3000', 'Aire', 'WEGA', 12, 2]]
  .forEach(([codigo, tipo, marca, cantidad, minimo]) => servicio.crearFiltro(token, { codigo, tipo, marca, cantidad, minimo }));
// MUCHOS=1 agrega 12 filtros de aceite más, para probar el "Ver todos" de las columnas.
if (process.env.MUCHOS) for (let i = 1; i <= 12; i++) servicio.crearFiltro(token, { codigo: 'WO ' + (100 + i), tipo: 'Aceite', marca: 'WEGA', cantidad: i, minimo: 1 });
servicio.salir(token);

const WEB = path.join(__dirname, '../web');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const { fn, args } = JSON.parse(body);
      let out;
      if (!FUNCIONES_PUBLICAS.includes(fn)) out = { error: 'Función desconocida' };
      else try { out = { ok: servicio[fn](...args) ?? null }; } catch (e) { out = { error: e.message }; }
      setTimeout(() => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(out)); }, 300);
    });
    return;
  }
  const url = req.url.split('?')[0];
  if (url === '/config.js') {
    res.setHeader('Content-Type', TIPOS['.js']);
    return res.end("window.CONFIG = { API_URL: '/api' };");
  }
  const archivo = path.join(WEB, url === '/' ? 'index.html' : path.normalize(url).replace(/^(\.\.[/\\])+/, ''));
  if (!archivo.startsWith(WEB) || !fs.existsSync(archivo)) { res.statusCode = 404; return res.end('no'); }
  res.setHeader('Content-Type', TIPOS[path.extname(archivo)] || 'application/octet-stream');
  res.end(fs.readFileSync(archivo));
}).listen(process.env.PORT || 8080, () => console.log('http://localhost:' + (process.env.PORT || 8080) + '  (usuario A1, clave 1234)'));

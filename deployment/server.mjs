import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { publicConfig } from './public-config.mjs';

// Hospeda exclusivamente o build de produção. Não usa o servidor SQLite de desenvolvimento.
export async function createStaticServer(env = process.env, root = new URL('../dist/', import.meta.url)) {
  const config = publicConfig(env);
  const types = {
    'index.html': 'text/html; charset=utf-8',
    'app.js': 'text/javascript; charset=utf-8',
    'styles.css': 'text/css; charset=utf-8',
    'arrival-report.js': 'text/javascript; charset=utf-8',
    'jspdf.umd.min.js': 'text/javascript; charset=utf-8',
    'logo-dia-a-dia.png': 'image/png',
    'login-warehouse.png': 'image/png'
  };
  const files = new Map(await Promise.all(Object.entries(types).map(async ([name, type]) => [
    '/' + name, { type, body: await readFile(new URL(name, root)) }
  ])));
  if (!files.get('/index.html').body.toString().includes('/runtime-config.js')) {
    throw new Error('Gere dist/ com FLV_RUNTIME_CONFIG=1 antes de iniciar o contêiner.');
  }
  const configScript = 'globalThis.__FLV_CONFIG__ = Object.freeze(' + JSON.stringify(config)
    .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + ');\n';
  return http.createServer((req, res) => {
    const headers = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' };
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { ...headers, Allow: 'GET, HEAD' });res.end();return;
    }
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch {
      res.writeHead(400, headers);res.end();return;
    }
    let resource;
    if (pathname === '/healthz') resource = { type: 'application/json', body: '{"status":"ok"}' };
    else if (pathname === '/runtime-config.js') resource = { type: 'text/javascript; charset=utf-8', body: configScript };
    else resource = files.get(pathname === '/' ? '/index.html' : pathname);
    if (!resource) { res.writeHead(404, headers);res.end();return; }
    res.writeHead(200, { ...headers, 'Content-Type': resource.type });
    res.end(req.method === 'HEAD' ? undefined : resource.body);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const port = Number(process.env.PORT || 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT inválida.');
  const server = await createStaticServer();
  server.listen(port, '0.0.0.0', () => console.log('Portal FLV: servidor estático pronto na porta ' + port));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
  });
}

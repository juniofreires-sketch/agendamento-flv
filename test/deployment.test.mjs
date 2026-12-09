import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { publicConfig } from '../deployment/public-config.mjs';
import { createStaticServer } from '../deployment/server.mjs';

const config = { SUPABASE_URL: 'https://backend.example.invalid', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_only' };
const jwt = role => Buffer.from('{"alg":"HS256"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.test';

test('configuração aceita HTTPS interno e somente chaves públicas, sem expor valores nos erros', () => {
  assert.equal(publicConfig(config).supabaseUrl, config.SUPABASE_URL);
  assert.equal(publicConfig({ ...config, SUPABASE_PUBLISHABLE_KEY: jwt('anon') }).supabasePublishableKey, jwt('anon'));
  for (const url of ['', 'http://backend.example.invalid', 'https://user:password@backend.example.invalid', 'https://backend.example.invalid/rest/v1', 'https://backend.example.invalid/?secret=value']) {
    assert.throws(() => publicConfig({ ...config, SUPABASE_URL: url }), /SUPABASE_URL/);
  }
  for (const key of ['', 'sb_secret_do_not_expose', jwt('service_role'), jwt('authenticated'), 'invalid.key.value']) {
    assert.throws(() => publicConfig({ ...config, SUPABASE_PUBLISHABLE_KEY: key }), error => {
      assert.match(error.message, /chave pública/);
      if (key) assert.equal(error.message.includes(key), false);
      return true;
    });
  }
});

test('servidor entrega só o build, com configuração runtime, HEAD, health e bloqueio de arquivos privados', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'flv-deployment-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = pathToFileURL(dir + '/');
  const index = '<html><head><script src="/runtime-config.js"></script></head></html>';
  for (const name of ['index.html','app.js','styles.css','arrival-report.js','jspdf.umd.min.js','logo-dia-a-dia.png','login-warehouse.png']) {
    await writeFile(join(dir, name), name === 'index.html' ? index : name);
  }
  const server = await createStaticServer(config, root);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve);server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  assert.equal(await (await fetch(origin)).text(), index);
  assert.deepEqual(await (await fetch(origin + '/healthz')).json(), { status: 'ok' });
  const script = await fetch(origin + '/runtime-config.js');
  assert.equal(script.headers.get('cache-control'), 'no-store');
  assert.match(script.headers.get('content-type'), /javascript/);
  assert.match(await script.text(), /backend.example.invalid/);
  assert.equal(await (await fetch(origin + '/app.js?v=44')).text(), 'app.js');
  assert.equal(await (await fetch(origin + '/', { method: 'HEAD' })).text(), '');
  for (const path of ['/.env','/server.js','/suppliers.json','/data/flv.db','/api/meta','/missing.js','/%2e%2e/.env']) {
    assert.equal((await fetch(origin + path)).status, 404, path);
  }
  assert.equal((await fetch(origin + '/', { method: 'POST' })).status, 405);
  await writeFile(join(dir, 'index.html'), '<html>build tradicional</html>');
  await assert.rejects(createStaticServer(config, root), /FLV_RUNTIME_CONFIG=1/);
});

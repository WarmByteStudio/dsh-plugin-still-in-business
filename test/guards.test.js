// Guards the standalone promises the README makes that the host bridge test does not lock down:
// the deployment config file path, and the panel scheme hygiene.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { apply } from '../index.js';

const dataDir = mkdtempSync(path.join(tmpdir(), 'sib-guards-'));
const ENV_KEYS = ['STILL_IN_BUSINESS_CONFIG', 'STILL_IN_BUSINESS_CONFIG_FILE'];

async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

// Mount the plugin on a fake host. `rejection` is the host's admission answer; the default
// (undefined) means "authenticated", which is what lets these tests isolate the plugin's own checks.
async function mount(t, env = {}, rejection = () => undefined) {
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, env);
  t.after(() => { for (const key of ENV_KEYS) delete process.env[key]; });
  const routes = [];
  const base = await listen(t, (request, response) => {
    const target = routes.find((item) => request.url === item.path || request.url.startsWith(item.path + '/'));
    return (target ?? routes[0]).handler(request, response);
  });
  apply({
    connection: { requestRejection: rejection },
    effect(register) { register(); },
    webServer: { register(route) { routes.push(route); } },
  });
  const panel = routes.find((item) => item.path === '/api/still-in-business');
  const front = routes.find((item) => item.path === '/fw');
  return { base, panel: base + panel.path, front: base + front.path };
}

test('部署裁剪：配置文件同样直达 fw-features.js，坏文件 fail-open 到全量', async (t) => {
  const configPath = path.join(dataDir, 'fw.config.json');
  writeFileSync(configPath, '{"disabledModules":["log"],"lockedFeatures":["mentor"]}', 'utf8');
  const first = await mount(t, { STILL_IN_BUSINESS_CONFIG_FILE: configPath });
  const text = await (await fetch(first.front + '/fw-features.js')).text();
  assert.match(text, /^window\.__FW_CONFIG__=\{"disabledFeatures":\[\],"disabledModules":\["log"\],"lockedFeatures":\["mentor"\],"lockedModules":\[\]\};/);

  const missing = await mount(t, { STILL_IN_BUSINESS_CONFIG_FILE: path.join(dataDir, 'absent.json') });
  const fallback = await (await fetch(missing.front + '/fw-features.js')).text();
  assert.match(fallback, /^window\.__FW_CONFIG__=\{"disabledFeatures":\[\],"disabledModules":\[\],"lockedFeatures":\[\],"lockedModules":\[\]\};/);
});

test('面板地址只产出 http(s)：x-forwarded-proto 不能改写 scheme', async (t) => {
  const { panel } = await mount(t, {});
  const body = await (await fetch(panel + '/panel/config', { headers: { 'x-forwarded-proto': 'javascript' } })).json();
  assert.equal(body.mode, 'local');
  assert.match(body.panelUrl, /^http:\/\//);
  const comma = await (await fetch(panel + '/panel/config', { headers: { 'x-forwarded-proto': 'https, http' } })).json();
  assert.match(comma.panelUrl, /^https:\/\//);
});

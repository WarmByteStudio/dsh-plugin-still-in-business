// Host bridge test: a fake DSH host + a fake FW upstream, asserting that the
// plugin authenticates the browser, proxies only the player scope with
// instance credentials, and never forwards browser identity.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { apply } from '../index.js';

async function listen(t, handler) {
  const server = createServer(handler);
  const ready = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await ready;
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('DSH Host authenticates the browser and proxies only the player scope with instance credentials', async t => {
  const token = 'synthetic-bizsim-instance-fixture-a';
  const received = [];
  const service = await listen(t, async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    received.push({ method: request.method, path: request.url, headers: request.headers, body: Buffer.concat(chunks).toString() });
    response.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'upstream=private' });
    response.end(JSON.stringify({ ok: true }));
  });
  let route;
  const host = await listen(t, (request, response) => route.handler(request, response));
  const priorService = process.env.BIZSIM_SERVICE_URL;
  const priorToken = process.env.BIZSIM_INSTANCE_TOKEN;
  const priorConfirmation = process.env.BIZSIM_RENTAL_CONFIRM_URL;
  try {
    process.env.BIZSIM_SERVICE_URL = service;
    process.env.BIZSIM_INSTANCE_TOKEN = token;
    process.env.BIZSIM_RENTAL_CONFIRM_URL = 'https://approval.example/bizsim/rental';
    apply({
      connection: {
        requestRejection(request) {
          if (request.headers.origin && request.headers.origin !== host) return 403;
          if (request.headers.cookie !== 'dsh=authenticated') return 401;
        },
      },
      effect(register) { register(); },
      webServer: { register(value) { route = value; } },
    });
  } finally {
    if (priorService === undefined) delete process.env.BIZSIM_SERVICE_URL;
    else process.env.BIZSIM_SERVICE_URL = priorService;
    if (priorToken === undefined) delete process.env.BIZSIM_INSTANCE_TOKEN;
    else process.env.BIZSIM_INSTANCE_TOKEN = priorToken;
    if (priorConfirmation === undefined) delete process.env.BIZSIM_RENTAL_CONFIRM_URL;
    else process.env.BIZSIM_RENTAL_CONFIRM_URL = priorConfirmation;
  }

  assert.equal(route.kind, 'prefix');
  assert.equal(route.path, '/api/bizsim');
  const request = (path, init) => fetch(host + route.path + path, init);
  const forged = {
    Authorization: 'Bearer supplied-by-browser',
    'oai-authenticated-user-id': 'other-user',
    'X-Bizsim-Market': 'other-market',
  };
  const rejecting = await request('/state', { headers: forged });
  assert.equal(rejecting.status, 401);
  await rejecting.json();
  const headers = { ...forged, Cookie: 'dsh=authenticated' };
  const config = await request('/rental/config', {headers});
  assert.deepEqual(await config.json(), {ok: true, confirmationUrl: 'https://approval.example/bizsim/rental'});
  // 托管壳面板：panel/config 只下发服务端已配置的可信 origin（fw?server=1 的宿主）。
  const panel = await request('/panel/config', {headers});
  assert.deepEqual(await panel.json(), {ok: true, panelUrl: service + '/fw?server=1'});
  // 插件不托管任何静态资产（FW 前端由服务端交付）：历史资产地址一律 404。
  for (const asset of ['atlas-board.css', 'building-art.js', 'atlas-board.js']) {
    const response = await request('/assets/' + asset, {headers});
    assert.equal(response.status, 404, asset);
    await response.text();
  }
  const mutation = { method: 'POST', body: JSON.stringify({ action: 'renameCompany', requestId: 'host-test', name: '青禾商贸' }) };
  for (const [path, init, status] of [
    ['/panel/config', {headers: forged}, 401],
    ['/panel/config', {headers, method: 'POST'}, 405],
    ['/assets/atlas-board.js', {headers}, 404],
    ['/teacher', { headers }, 404],
    ['/rental/confirm', { headers }, 404],
    ['/posts/a%2Fb', { headers }, 404],
    ['/plaza', { headers }, 404],
    ['/inbox', { headers }, 404],
    ['/action', { ...mutation, headers: { ...headers, 'Content-Type': 'application/json' } }, 403],
    ['/action', { ...mutation, headers: { ...headers, 'Content-Type': 'application/json', Origin: 'https://outside.example' } }, 403],
  ]) {
    const denied = await request(path, init);
    assert.equal(denied.status, status, path);
    await denied.json();
  }
  assert.equal(received.length, 0);

  // 已退役的广场/信箱地址不再代理：旧地址一律 404（上游不被调用）。
  const post = await request('/posts/demand%3Aopening', { headers });
  assert.equal(post.status, 404);
  const action = await request('/action', { ...mutation, headers: { ...headers, Origin: host, 'Content-Type': 'application/json' } });
  assert.equal(action.status, 200);
  assert.deepEqual(await action.json(), { ok: true });
  assert.deepEqual(received.map(item => [item.method, item.path]), [
    ['POST', '/api/sim/action'],
  ]);
  for (const { headers: upstreamHeaders } of received) {
    assert.equal(upstreamHeaders.authorization, `Bearer ${token}`);
    assert.equal(upstreamHeaders.cookie, undefined);
    assert.equal(upstreamHeaders['oai-authenticated-user-id'], undefined);
    assert.equal(upstreamHeaders['x-bizsim-market'], undefined);
  }
  assert.equal(received[0].headers.origin, service);
  assert.equal(received[0].body, mutation.body);
});

test('BIZSIM_PANEL_ORIGIN decouples browser iframe origin from internal BIZSIM_SERVICE_URL and fails closed when invalid', async t => {
  const token = 'synthetic-bizsim-instance-fixture-panel-origin';
  const mount = async (panelEnv) => {
    let route;
    const host = await listen(t, (request, response) => route.handler(request, response));
    const saved = {
      service: process.env.BIZSIM_SERVICE_URL,
      token: process.env.BIZSIM_INSTANCE_TOKEN,
      panel: process.env.BIZSIM_PANEL_ORIGIN,
    };
    try {
      process.env.BIZSIM_SERVICE_URL = 'http://host.docker.internal:19522';
      process.env.BIZSIM_INSTANCE_TOKEN = token;
      if (panelEnv === undefined) delete process.env.BIZSIM_PANEL_ORIGIN;
      else process.env.BIZSIM_PANEL_ORIGIN = panelEnv;
      apply({
        connection: {
          requestRejection(request) {
            if (request.headers.cookie !== 'dsh=authenticated') return 401;
          },
        },
        effect(register) { register(); },
        webServer: { register(value) { route = value; } },
      });
    } finally {
      if (saved.service === undefined) delete process.env.BIZSIM_SERVICE_URL;
      else process.env.BIZSIM_SERVICE_URL = saved.service;
      if (saved.token === undefined) delete process.env.BIZSIM_INSTANCE_TOKEN;
      else process.env.BIZSIM_INSTANCE_TOKEN = saved.token;
      if (saved.panel === undefined) delete process.env.BIZSIM_PANEL_ORIGIN;
      else process.env.BIZSIM_PANEL_ORIGIN = saved.panel;
    }
    return host + route.path;
  };

  // 显式配置浏览器可达的公网/本机面板域：与内部 BIZSIM_SERVICE_URL 解耦。
  const decoupled = await mount('http://127.0.0.1:19475');
  const okRes = await fetch(decoupled + '/panel/config', {headers: {Cookie: 'dsh=authenticated'}});
  assert.equal(okRes.status, 200);
  assert.deepEqual(await okRes.json(), {ok: true, panelUrl: 'http://127.0.0.1:19475/fw?server=1'});

  // 非法 BIZSIM_PANEL_ORIGIN（含路径或非 http/https 协议）必须 fail-closed 503，不可悄悄回落到内网地址。
  for (const bad of ['javascript:alert(1)', 'https://evil.example/path', 'not-a-url']) {
    const broken = await mount(bad);
    const badRes = await fetch(broken + '/panel/config', {headers: {Cookie: 'dsh=authenticated'}});
    assert.equal(badRes.status, 503, bad);
    const body = await badRes.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'PANEL_UNCONFIGURED');
  }
});

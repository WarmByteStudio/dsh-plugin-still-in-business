import path from 'node:path';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

export const name = 'still-in-business';
export const inject = ['webServer', 'connection'];

const frontRoute = '/fw';
const panelRoute = '/api/still-in-business';
const responseHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};

function reply(response, status, code, message) {
  response.writeHead(status, responseHeaders);
  response.end(JSON.stringify({ ok: false, error: code, message }));
}

// 单机前端：browser/ 内随包分发的活过第一年（Still in Business）玩家前端（AGPL-3.0，见 browser/PROVENANCE.md）。
// 只按精确文件名白名单分发；白名单外（含目录穿越与未知路径）一律 404。
const frontDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'browser');
export const frontFiles = new Set([
  'fw.html', 'fw-adapter.js', 'fw-config.js', 'fw-content-mentor.js', 'fw-economy.js',
  'fw-features.js', 'fw-title-slots.js', 'fw-grid.js', 'fw-hud-menus.js', 'fw-i18n.js', 'fw-idea-career.js', 'fw-loop.js',
  'fw-operating-model.js', 'fw-scene3d.js', 'fw-shell.css',
  'fw-sim-world.js', 'fw-sound.js', 'fw-state.js', 'fw-three.min.js', 'fw-windows.js',
]);
const frontTypes = {'.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8'};
const frontCache = new Map();
async function frontAsset(name) {
  if (!frontFiles.has(name)) return null;
  if (!frontCache.has(name)) {
    const body = await readFile(path.join(frontDir, name));
    frontCache.set(name, {
      body,
      etag: '"' + createHash('sha256').update(body).digest('hex').slice(0, 32) + '"',
      type: frontTypes[path.extname(name)] ?? 'application/octet-stream',
    });
  }
  return frontCache.get(name);
}

function frontName(rawRest) {
  const rest = rawRest.split('?')[0];
  if (rest === '' || rest === '/') return 'fw.html';
  if (!rest.startsWith('/') || rest.slice(1).includes('/')) return null;
  try {
    const name = decodeURIComponent(rest.slice(1));
    return name.includes('/') || name.includes('\\') ? null : name;
  } catch {
    return null;
  }
}

// 部署裁剪配置：社区默认全量（什么都不配）；部署方可通过配置屏蔽部分入口与模块，
// 或把某些入口锁定为常开（用户不可关闭）。
// 配置来源（按序）：STILL_IN_BUSINESS_CONFIG（内联 JSON）→ STILL_IN_BUSINESS_CONFIG_FILE（文件路径）。
// 非法配置一律 fail-open 到全量并打日志——裁剪是运营偏好，不该让部署起不来。
export const FRONT_FEATURE_KEYS = Object.freeze(['profile', 'ideaLab', 'scout', 'goals', 'mentor']);
export const FRONT_MODULE_KEYS = Object.freeze(['product', 'validate', 'market', 'finance', 'team', 'hire', 'office', 'build', 'pitch', 'log']);
// A fresh object per call: the arrays are shared state otherwise (Object.freeze is shallow).
const emptyFrontConfig = () => ({disabledFeatures: [], disabledModules: [], lockedFeatures: [], lockedModules: []});

export function resolveFrontConfig(env) {
  const empty = emptyFrontConfig;
  let source = null;
  if (typeof env.STILL_IN_BUSINESS_CONFIG === 'string' && env.STILL_IN_BUSINESS_CONFIG.trim() !== '') {
    source = env.STILL_IN_BUSINESS_CONFIG;
  } else if (typeof env.STILL_IN_BUSINESS_CONFIG_FILE === 'string' && env.STILL_IN_BUSINESS_CONFIG_FILE.trim() !== '') {
    try {
      source = readFileSync(env.STILL_IN_BUSINESS_CONFIG_FILE, 'utf8');
    } catch {
      return {config: empty(), error: 'CONFIG_FILE_UNREADABLE'};
    }
  }
  if (source === null) return {config: empty()};
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    return {config: empty(), error: 'CONFIG_NOT_JSON'};
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {config: empty(), error: 'CONFIG_NOT_OBJECT'};
  for (const key of Object.keys(parsed)) {
    if (key !== 'disabledFeatures' && key !== 'disabledModules' && key !== 'lockedFeatures' && key !== 'lockedModules') {
      return {config: empty(), error: 'CONFIG_UNKNOWN_KEY'};
    }
  }
  const pick = (key, allowed) => {
    const list = parsed?.[key];
    if (list === undefined) return [];
    if (!Array.isArray(list) || list.some(item => typeof item !== 'string' || !allowed.includes(item))) return null;
    return [...list];
  };
  const disabledFeatures = pick('disabledFeatures', FRONT_FEATURE_KEYS);
  const disabledModules = pick('disabledModules', FRONT_MODULE_KEYS);
  const lockedFeatures = pick('lockedFeatures', FRONT_FEATURE_KEYS);
  const lockedModules = pick('lockedModules', FRONT_MODULE_KEYS);
  if (disabledFeatures === null || disabledModules === null || lockedFeatures === null || lockedModules === null) {
    return {config: empty(), error: 'CONFIG_UNKNOWN_KEY'};
  }
  return {config: {disabledFeatures, disabledModules, lockedFeatures, lockedModules}};
}

export function apply(ctx) {
  // 部署裁剪配置：解析一次，生成随部署生效的 fw-features.js（前端按开关收起入口与模块）。
  const frontConfig = resolveFrontConfig(process.env);
  if (frontConfig.error) {
    console.warn('[still-in-business] ' + frontConfig.error + ': feature configuration ignored, everything stays on.');
  }
  const featuresAsset = (async () => {
    const bootstrap = await frontAsset('fw-features.js');
    if (!bootstrap) return null;
    const body = Buffer.concat([
      Buffer.from('window.__FW_CONFIG__=' + JSON.stringify(frontConfig.config) + ';\n'),
      bootstrap.body,
    ]);
    return {
      body,
      etag: '"' + createHash('sha256').update(body).digest('hex').slice(0, 32) + '"',
      type: frontTypes['.js'],
    };
  })();

  // 面板地址要给浏览器用：本机回环按 http，其余尊重反代声明的 x-forwarded-proto，默认 https。
  function requestBase(request) {
    const host = request.headers.host || 'localhost';
    let local = true;
    try {
      local = ['localhost', '127.0.0.1', '[::1]'].includes(new URL('http://' + host).hostname);
    } catch {
      local = true;
    }
    const declared = request.headers['x-forwarded-proto']?.split(',')[0].trim();
    const proto = declared === 'http' || declared === 'https' ? declared : (local ? 'http' : 'https');
    return proto + '://' + host;
  }

  async function frontHandler(request, response) {
    try {
      const rejection = ctx.connection.requestRejection(request);
      if (rejection) return reply(response, rejection, 'DSH_ADMISSION', '请通过当前 DSH 登录入口进入商业模拟。');
      if (request.method !== 'GET' && request.method !== 'HEAD') return reply(response, 405, 'METHOD', '此接口未提供这种操作。');
      if (!request.url.startsWith(frontRoute) ||
          (request.url.length !== frontRoute.length && request.url[frontRoute.length] !== '/')) {
        return reply(response, 404, 'NOT_FOUND', '找不到这个资源。');
      }
      const name = frontName(request.url.slice(frontRoute.length));
      // 特性开关文件是动态生成的：部署配置 + 静态引导脚本，配置变更即生效（静态部分仍是白名单资源）。
      const asset = name === 'fw-features.js'
        ? await featuresAsset
        : await frontAsset(name);
      if (!asset) return reply(response, 404, 'NOT_FOUND', '找不到这个资源。');
      if (request.headers['if-none-match'] === asset.etag) {
        response.writeHead(304, {ETag: asset.etag});
        return response.end();
      }
      response.writeHead(200, {
        'Content-Type': asset.type,
        'Content-Length': asset.body.length,
        ETag: asset.etag,
        'Cache-Control': 'no-cache',
      });
      return response.end(request.method === 'HEAD' ? undefined : asset.body);
    } catch {
      if (!response.headersSent) reply(response, 503, 'FRONT_UNAVAILABLE', '随包前端暂时无法读取，请重启宿主后重试。');
    }
  }

  // 面板配置：单机版只有一个答案——随包前端 + 本地引擎。规模极小、无外部依赖、永不失败开放。
  async function panelHandler(request, response) {
    const rejection = ctx.connection.requestRejection(request);
    if (rejection) return reply(response, rejection, 'DSH_ADMISSION', '请通过当前 DSH 登录入口进入商业模拟。');
    if (request.method !== 'GET' && request.method !== 'HEAD') return reply(response, 405, 'METHOD', '此接口未提供这种操作。');
    if (request.url !== panelRoute + '/panel/config') return reply(response, 404, 'NOT_FOUND', '找不到这个接口。');
    response.writeHead(200, responseHeaders);
    return response.end(JSON.stringify({ok: true, mode: 'local', panelUrl: requestBase(request) + frontRoute + '/fw.html'}));
  }

  ctx.effect(() => {
    const unregisterPanel = ctx.webServer.register({ kind: 'prefix', path: panelRoute, handler: panelHandler });
    const unregisterFront = ctx.webServer.register({ kind: 'prefix', path: frontRoute, handler: frontHandler });
    return () => {
      unregisterPanel();
      unregisterFront();
    };
  }, 'still-in-business: bundled front end and panel config');
}

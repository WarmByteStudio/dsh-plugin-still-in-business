// Manifest guard: the facts marketplaces and `dsh plugin add` rely on —
// the dsh.bundle manifest, the cordis patch, the client module id, the file
// list, and the pinned DSH engine generation — cannot silently drift.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const pkg = JSON.parse(read('package.json'));

test('dsh.bundle manifest 与 cordis.patch.yml 存在且互相一致', () => {
  const patchPath = pkg.dsh?.bundle?.patch;
  assert.ok(patchPath, 'package.json 必须声明 dsh.bundle.patch（这是 dsh plugin add 可安装的依据）');
  const patch = read(patchPath);
  assert.match(patch, /- insert:/, 'cordis.patch.yml 必须提供 insert 段');
  assert.match(patch, new RegExp(`- id: [\\w-]+\\n\\s+name: ${pkg.name}`), 'insert 的 name 必须等于包名');
});

test('服务端插件导出名与 cordis insert id 一致，客户端模块 id 与包名一致', async () => {
  const plugin = await import('../index.js');
  const insertId = /- insert:\s*\n\s*- id: ([\w-]+)/.exec(read('cordis.patch.yml'))?.[1];
  assert.equal(insertId, 'founders-way');
  assert.equal(plugin.name, insertId, 'index.js 的导出名必须等于 insert id');
  assert.ok(plugin.inject.includes('webServer'), '必须声明依赖宿主 webServer');
  assert.ok(plugin.inject.includes('connection'), '必须声明依赖宿主 connection');
  const client = read('client.js');
  assert.match(client, new RegExp(`id: '${pkg.name}'`), 'client.js 的 ModuleLoader id 必须等于包名');
  assert.match(client, /iframe/, '托管壳必须以 iframe 承载 FW 前端');
  assert.match(client, /api\/bizsim\/panel\/config/, '面板地址必须取自服务端配置端点，不得自行拼接');
});

test('files 清单与 engines 声明真实且与代码一致', async () => {
  for (const file of pkg.files) {
    assert.ok(existsSync(fileURLToPath(new URL(file, root))), `files 缺文件：${file}`);
  }
  assert.equal(pkg.engines?.node, '>=24', '必须声明 Node >= 24');
  const pinned = /DSH (0\.\d+\.\d+-rc\.\d+)/.exec(read('native-runner.js'))?.[1];
  assert.ok(pinned, 'native-runner 必须钉住一个 DSH 引擎版本');
  assert.equal(pkg.engines?.dsh, pinned, 'engines.dsh 必须与 native-runner 钉住的版本一致');
});

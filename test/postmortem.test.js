// 破产复盘（fw-postmortem.js）单测：真相排序、死因回退、离场归类、教训渲染、同世界重开。
// 沙箱加载：复盘是纯只读表现层，只依赖注入的假设表 / 格式化函数 / 活体市场名册。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const src = readFileSync(new URL('../browser/fw-postmortem.js', import.meta.url), 'utf8');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '&gt;': '"', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '¥' + Math.round(n);
const pctf = v => Math.round(v * 100) + '%';
const lvl = v => (v < .25 ? 'Low' : v < .55 ? 'Medium' : v < .8 ? 'High' : 'Very high');
const ASSUME = {
  market: { n: 'Reachable customers', ic: '👥', log: true, f: v => String(Math.round(v)) },
  wtp: { n: 'Willingness to pay', ic: '💲', log: true, f: money },
  need: { n: 'Problem intensity', ic: '🔥', abs: true, f: pctf },
  comp: { n: 'Competition', ic: '⚔️', abs: true, f: lvl },
};
const AKEYS = Object.keys(ASSUME);
const LESSONS = {
  mom: ['🗣️ Opinions aren\'t money', 'Ask for money, not opinions.'],
  runway: ['💸 Watch your runway', 'Runway = cash ÷ daily loss.'],
};

function boot({ S, roster } = {}) {
  const FW_CITIZENS = { on: () => true, roster: () => roster ?? null };
  const fn = new Function('S', 'AKEYS', 'ASSUME', 'LESSONS', 'esc', 'FW_CITIZENS',
    src + '\n;return { FW_POSTMORTEM };');
  return fn(S ?? null, AKEYS, ASSUME, LESSONS, esc, FW_CITIZENS).FW_POSTMORTEM;
}

// 一局带 idea 模型的破产存档：wtp 偏离最远（区间 100–400，真相 60，落在区间外）。
const deadS = over => ({
  name: 'Acme', founder: 'You', industry: 'saas', profile: 'founder', preset: 'founder', cfg: { cash: 1 },
  day: 120, customers: 7, pitch: '', problem: '', customer: '',
  staff: [{ founder: true, skin: '#fff', hair: '#000', style: 'short', shirt: '#2b2b33', acc: '' }],
  idea: {
    aud: 'b2c', seed: 4242, price: 200, ch: ['ads'], ans: { scale: 'local', pain: 'annoying' },
    own: { mkt: 0, pmin: 0, pmax: 0, churn: 0 },
    prior: { market: [1000, 5000], wtp: [100, 400], need: [.2, .45], comp: [.15, .4] },
    truth: { market: 2500, wtp: 60, need: .3, comp: .28 },
    lessons: { mom: 30, runway: 12 }, stress: null,
  },
  ...over,
});

test('真相排序：偏离起点最远的排第一，落在区间外的被标记', () => {
  const rows = boot({ S: deadS() }).truthRows();
  assert.equal(rows[0].k, 'wtp', 'wtp 偏离最大应排第一');
  assert.equal(rows[0].outside, true, 'wtp=60 低于区间下限 100，应标记为区间外');
  assert.equal(rows.find(r => r.k === 'market').outside, false);
});

test('死因：没跑过压力测试时退回偏离最远的假设，并说明原因', () => {
  const html = boot({ S: deadS() }).build({ onMenu() { } }).html;
  assert.match(html, /never ran a stress test/);
  assert.match(html, /Willingness to pay/);
});

test('死因：跑过压力测试时用龙卷风第一项并给出解释度', () => {
  const S = deadS();
  S.idea.stress = { months: 12, tornado: [{ k: 'wtp', rho: .7 }, { k: 'market', rho: -.3 }] };
  const html = boot({ S }).build({ onMenu() { } }).html;
  assert.match(html, /49%/, 'rho=.7 → rho²≈49%');
  assert.doesNotMatch(html, /never ran a stress test/);
});

test('死因：老存档里已废弃的假设键不会抛错，退回偏离最远的假设', () => {
  const S = deadS();
  S.idea.stress = { months: 12, tornado: [{ k: 'legacyKey', rho: .9 }] };
  const html = boot({ S }).build({ onMenu() { } }).html;
  assert.match(html, /Willingness to pay/);
});

test('人：离场名单按理由归类计数', () => {
  const roster = [
    { name: 'maria_c', state: 'left', gripe: 'price' },
    { name: 'devdan', state: 'left', gripe: 'price' },
    { name: 'leo.makes', state: 'left', gripe: 'support' },
    { name: 'ana.ux', state: 'customer', gripe: null },
  ];
  const html = boot({ S: deadS(), roster }).build({ onMenu() { } }).html;
  assert.match(html, /@maria_c/);
  assert.match(html, /@devdan/);
  assert.match(html, /@leo\.makes/);
  assert.doesNotMatch(html, /@ana_ux/, '仍在的客户不该出现在离场名单');
  const priceIdx = html.indexOf('Price'), supportIdx = html.indexOf('Support');
  assert.ok(priceIdx > 0 && priceIdx < supportIdx, '人数多的理由排前面');
});

test('教训：只渲染已触发的条目', () => {
  const html = boot({ S: deadS() }).build({ onMenu() { } }).html;
  assert.match(html, /Opinions aren/);
  assert.match(html, /Watch your runway/);
});

test('无 idea 模型时降级为一句话，不抛错', () => {
  const S = deadS(); delete S.idea;
  const m = boot({ S }).build({ onMenu() { } });
  assert.match(m.html, /no idea model/);
  assert.equal(m.buttons.length, 1, '没有重开按钮');
  assert.equal(m.buttons[0].t, 'Back to menu');
});

test('同世界重开：种子、答案、自填数值、创始人长相都带回去', () => {
  const S = deadS();
  S.idea.own = { mkt: 4000, pmin: 0, pmax: 0, churn: 0 };
  const f = boot({ S }).replayF();
  assert.equal(f.seed, 4242, '种子必须一致，否则不是同一个世界');
  assert.equal(f.industry, 'saas');
  assert.equal(f.aud, 'b2c');
  assert.equal(f.price, 200);
  assert.deepEqual(f.ch, ['ads']);
  assert.equal(f.q_scale, 'local');
  assert.equal(f.q_pain, 'annoying');
  assert.equal(f.mkt, 4000, '玩家自填数值必须带回去，否则起点区间会变');
  assert.equal(f.look.skin, '#fff');
  assert.equal(f.look.shirt, '#2b2b33');
});

test('按钮：有 idea 模型时多一个"同世界重开"，且排在回菜单之前', () => {
  const m = boot({ S: deadS() }).build({ onMenu() { }, onReplay() { } });
  assert.equal(m.buttons.length, 2);
  assert.match(m.buttons[0].t, /Same world/);
  assert.equal(m.buttons[1].t, 'Back to menu');
  assert.equal(m.tone, 'crisis');
});

test('复盘不改存档：build 与 replayF 之后 S 深比较不变', () => {
  const S = deadS(), before = JSON.stringify(S);
  const pm = boot({ S });
  pm.build({ onMenu() { }, onReplay() { } });
  pm.replayF();
  assert.equal(JSON.stringify(S), before, '复盘必须只读');
});

// =====================================================================
// i18n 守卫：复盘的全部用户可见串必须在 zh 词典有键（精确或 {} 模板）；
// 模板键要对真实生成的插值串命中——前提是插值句保持单一文本节点（句中不内嵌标签，
// 否则 TreeWalker 逐节点翻译把它切碎，模板永远匹配不上）。
// =====================================================================
const i18nSrc = readFileSync(new URL('../browser/fw-i18n.js', import.meta.url), 'utf8');

function bootI18n() {
  const window = { __trMiss: null };
  const document = { documentElement: { lang: '' }, title: '' };
  const navigator = { language: 'zh-CN' };
  const g = {};
  const fn = new Function('globalThis', 'window', 'document', 'navigator', 'ui', 'saveUI', 'save', 'S',
    i18nSrc + '\n;return { I18N, tr };');
  return fn(g, window, document, navigator, {}, () => { }, () => { }, undefined);
}

const PM_KEYS = [
  'What was really true', 'What killed it', 'Who left, and why', 'What to take away',
  'No assumptions to compare.', '{} more were close to what you assumed.',
  'It explains about {}% of the gap between the futures that survived and the ones that didn\'t.',
  'You never ran a stress test, so this is the assumption that drifted furthest from what you assumed at the start.',
  'No named customer left. The ones who churned stayed anonymous.',
  '💸 Price', '🐛 Quality', '🎧 Support', '⚔️ A rival', '🌱 Life moved on',
  'No lesson was triggered. Sometimes the market is simply harsh.',
  'Ran out of cash on day {} with {} customers.',
  'Running out of money is the symptom. Here is what actually happened.',
  'This project had no idea model, so there is nothing to compare against what you assumed.',
  'You assumed {} – {}. It was {}.', 'You assumed {} – {}. It was {} — outside your range.',
  '🔁 Same world, again',
];

test('i18n 守卫：复盘全部用户可见串在 zh 词典有键（含模板键）', () => {
  const { I18N } = bootI18n();
  for (const k of PM_KEYS) assert.ok(k in I18N.zh, 'zh 词典缺少复盘词条: ' + k.slice(0, 50));
});

test('i18n 命中：模板键对复盘真实生成的插值句生效', () => {
  const { tr } = bootI18n();
  const plain = tr('You assumed 100 – 400. It was 60.');
  assert.ok(plain.includes('你当时以为') && plain.includes('实际是'), '常规形态模板未命中: ' + plain);
  const outside = tr('You assumed 100 – 400. It was 60 — outside your range.');
  assert.ok(outside.includes('超出了你的预期区间'), '区间外形态模板未命中: ' + outside);
  const gap = tr('It explains about 49% of the gap between the futures that survived and the ones that didn\'t.');
  assert.ok(gap.includes('大约 49%'), '解释度模板未命中: ' + gap);
  const head = tr('Ran out of cash on day 120 with 7 customers.');
  assert.ok(head.includes('第 120 天') && head.includes('7 个客户'), '头句模板未命中: ' + head);
});

test('i18n 结构：插值句生成处保持无内嵌标签（单一文本节点）', () => {
  const m = src.match(/You assumed \$\{r\.A\.f\(r\.lo\)\}[^\n]*outside your range\./);
  assert.ok(m, 'truthHTML 的插值句形态变了，请同步更新词典键与本守卫');
  assert.ok(!/<b>/.test(m[0]), '插值句中不得内嵌 <b> 标签');
});

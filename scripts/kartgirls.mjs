// 女の子ごとのカートと GT3 の走り・せりふ（src/girlpersonality.js の GIRL_PERSONALITIES）を、画面なしで測る
//
//   node scripts/kartgirls.mjs           # 3 周の時間・滑り・コースを外れた時間
//   node scripts/kartgirls.mjs --check   # コースを外れる子、使えないせりふがあれば、終了コード 1
//
// 実際のコース（起伏つき）を、相手なしで 10 周ずつ走らせる。追い上げでいちばん速くなったときも確かめる
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const load = (f) => import(pathToFileURL(path.join(root, 'src', f)).href);
// 画面の代わり（何を呼んでも何も起きない）
const blank = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : blank()), set: () => true, apply: () => blank(), construct: () => blank() });
const element = () => ({ style: {}, width: 64, height: 64, getContext: () => blank(), appendChild() {}, append() {}, addEventListener() {} });
globalThis.document = { createElement: element, createElementNS: element, body: element(), addEventListener() {} };
globalThis.window ??= globalThis;
globalThis.self ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.location ??= { search: '', href: 'http://localhost/' };
// 模型（.glb）はここでは読めない。その知らせだけを消す
const warn = console.warn;
console.warn = (...a) => { if (!/を読めませんでした/.test(String(a[0]))) warn(...a); };
process.on('unhandledRejection', (e) => { if (!/fetch|URL|Loader|Request/i.test(String(e?.stack ?? e))) { console.error(e); process.exitCode = 1; } });

const { GIRL_MODELS } = await load('girlchoice.js');
const { GIRL_PERSONALITIES } = await load('girlpersonality.js');
const { speedTable } = await load('gt3race.js');
const { createKart, gridSlot } = await load('kart.js');
const { createKartAI } = await load('kartai.js');
const { KART_TRACK } = await load('karttrack.js');
const { LINES } = await load('voice.js');

function run({ attack, skill, perf }, { boost = 1, laps = 10, fps = 60 } = {}) {
  const kart = createKart({ perf });
  const slot = gridSlot(1);
  kart.place(slot.x, slot.z, slot.yaw);
  kart.state.boost = boost;
  const ai = createKartAI(kart, { skill, attack });
  const dt = 1 / fps;
  kart.update(dt, {});
  const r = { three: NaN, off: 0, slide: 0, slip: 0, top: 0 };
  let prev = kart.state.u;
  let done = -((KART_TRACK.startAt - prev + 1) % 1);
  let t = 0;
  while (done < laps && t < laps * 40) {
    kart.update(dt, ai.update());
    const d = kart.state.u - prev;
    done += d - Math.round(d);
    prev = kart.state.u;
    t += dt;
    if (kart.state.onGrass) r.off += dt;
    if (kart.state.sliding) r.slide += dt;
    r.slip = Math.max(r.slip, Math.abs(kart.state.slip) * 57.3);
    r.top = Math.max(r.top, kart.speed * 3.6);
    if (done >= 3 && Number.isNaN(r.three)) r.three = t;
  }
  r.slide /= t;
  r.done = done >= laps;
  return r;
}

let bad = 0;
const table = {};
for (const { id } of GIRL_MODELS) {
  const g = GIRL_PERSONALITIES[id];
  if (!g) { bad++; console.log(`外れ：${id} の性格がない`); continue; }
  const r = run(g.kart);
  const chased = run({ ...g.kart, skill: 1 }, { boost: 1.1 });
  table[id] = { 性格: g.name, '3 周 秒': +r.three.toFixed(1), '追い上げ中 秒': +chased.three.toFixed(1), '最高 km/h': +r.top.toFixed(0), '滑っている %': Math.round(r.slide * 100), '最大の滑り °': Math.round(r.slip), 'コース外 秒': +(r.off + chased.off).toFixed(2), 'GT3 1 周 秒': +speedTable(g.gt3).reduce((t, v) => t + 1 / v, 0).toFixed(1) };
  if (!r.done || !chased.done || r.off + chased.off > 0) { bad++; console.log(`外れ：${id} がコースを外れた`); }
  for (const [kind, lines] of Object.entries(g.lines)) for (const l of lines) if (!LINES[kind]?.includes(l)) { bad++; console.log(`外れ：${id} のせりふ「${l}」が voice.js の ${kind} にない`); }
  // その子だけのせりふ：場面の名前が正しいか、声が読める仮名だけか
  for (const [kind, lines] of Object.entries(g.own)) for (const l of lines) if (!LINES[kind] || !/^[ぁ-ゖァ-ヶー、。！？… ]+$/.test(l)) { bad++; console.log(`外れ：${id} のせりふ「${l}」（${kind}）は、場面が無いか、仮名でない字がある`); }
}
console.table(table);
if (process.argv.includes('--check')) {
  console.log(bad ? `目標から外れた項目 ${bad} 件` : 'どの子も、10 周してコースを外れない');
  if (bad) process.exitCode = 1;
}
// 女の子ごとのカートと GT3 の走り・せりふ（src/girlpersonality.js の GIRL_PERSONALITIES）を、画面なしで測る
//
//   node scripts/kartgirls.mjs           # カートの 5 周（レースの長さ）の時間・滑り・コースを外れた時間、GT3 の 1 周の時間と、プレイヤーの車で同じペースを走れるか
//   node scripts/kartgirls.mjs --check   # コースを外れる子、プレイヤーの車で出せない GT3 のペース、使えないせりふがあれば、終了コード 1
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
const { RACE } = await load('kartrace.js');
const { createGT3 } = await load('gt3.js');
const { CARS, createCarDynamics } = await load('cardynamics.js');
const { steerLimit } = createCarDynamics(CARS.gt3);
const { CIRCUIT, CIRCUIT_LENGTH, circuitFrame } = await load('circuit.js');
const { createKart, gridSlot } = await load('kart.js');
const { createKartAI } = await load('kartai.js');
const { KART_TRACK } = await load('karttrack.js');
const { LINES } = await load('voice.js');
const { FEELINGS } = await load('emotions.js');

function run({ attack, skill, perf }, { boost = 1, laps = 10, fps = 60 } = {}) {
  const kart = createKart({ perf });
  const slot = gridSlot(1);
  kart.place(slot.x, slot.z, slot.yaw);
  kart.state.boost = boost;
  const ai = createKartAI(kart, { skill, attack });
  const dt = 1 / fps;
  kart.update(dt, {});
  const r = { race: NaN, off: 0, slide: 0, slip: 0, top: 0 };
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
    if (done >= RACE.laps && Number.isNaN(r.race)) r.race = t;
  }
  r.slide /= t;
  r.done = done >= laps;
  return r;
}

/**
 * プレイヤーの GT3 を、女の子の速さの表のとおりに自動で走らせる（同じ性能なら、同じくらいの時間で回れる）。
 * 道の真ん中を走り、2 周めの時間と、表からの遅れ・道の真ん中からのずれを返す
 */
function followTable(table, fps = 120) {
  const car = createGT3({ park: { x: 0, z: 0, yaw: 0 } });
  const spec = CARS.gt3;
  const L = CIRCUIT_LENGTH;
  car.placeOnCircuit(CIRCUIT.startAt, 0);
  car.locked = false;
  car.setAuto(true);
  const dt = 1 / fps;
  const at = (s) => table[Math.floor(((s % L) + L) % L) % table.length];
  const r = { lap: NaN, off: 0, grass: 0 };
  let prev = car.state.s;
  let went = 0;
  let start = null;
  for (let t = 0; t < 400; t += dt) {
    const { s, yaw } = car.state;
    const v = Math.max(1, car.speed);
    const p = car.group.position;
    const look = 5 + v * 0.16;
    const to = circuitFrame(s + look).p;
    const a = Math.atan2(to.x - p.x, to.z - p.z) - yaw;
    const delta = Math.atan((2 * Math.sin(a) * spec.wheelBase) / look);
    const ask = at(s + v * 0.06) - v;
    car.update(dt, { kind: 'pad', steer: Math.max(-1, Math.min(1, (delta * 1.5) / steerLimit(v))), throttle: Math.max(0, Math.min(1, ask * 0.8 + 0.35)), brake: Math.max(0, Math.min(1, -ask * 0.8 - 0.1)) });
    let step = car.state.s - prev;
    step -= Math.round(step / L) * L;
    prev = car.state.s;
    went += step;
    if (start === null && went >= L) start = t;
    if (start !== null) {
      r.off = Math.max(r.off, Math.abs(car.state.lateral));
      if (car.state.onGrass) r.grass += dt;
      if (went >= 2 * L) { r.lap = t - start; break; }
    }
  }
  return r;
}

let bad = 0;const table = {};
for (const { id } of GIRL_MODELS) {
  const g = GIRL_PERSONALITIES[id];
  if (!g) { bad++; console.log(`外れ：${id} の性格がない`); continue; }
  const r = run(g.kart);
  const chased = run({ ...g.kart, skill: 1 }, { boost: 1.1 });
  const hers = speedTable(g.gt3);
  const lap = hers.reduce((t, v) => t + 1 / v, 0);
  const mine = followTable(hers);
  table[id] = { 性格: g.name, [`${RACE.laps} 周 秒`]: +r.race.toFixed(1), '追い上げ中 秒': +chased.race.toFixed(1), '最高 km/h': +r.top.toFixed(0), '滑っている %': Math.round(r.slide * 100), '最大の滑り °': Math.round(r.slip), 'コース外 秒': +(r.off + chased.off).toFixed(2), 'GT3 1 周 秒': +lap.toFixed(1), '同じペースのプレイヤーの車 秒': +mine.lap.toFixed(1), 'ずれ m': +mine.off.toFixed(1), '芝 秒': +mine.grass.toFixed(2) };
  // 女の子の GT3 は、プレイヤーの車で出せる速さであること
  if (!(mine.lap < lap * 1.03) || mine.grass > 0) { bad++; console.log(`外れ：${id} の GT3 のペースを、プレイヤーの車で走れない`); }
  if (!r.done || !chased.done || r.off + chased.off > 0) { bad++; console.log(`外れ：${id} がコースを外れた`); }
  for (const [kind, lines] of Object.entries(g.lines)) for (const l of lines) if (!LINES[kind]?.includes(l)) { bad++; console.log(`外れ：${id} のせりふ「${l}」が voice.js の ${kind} にない`); }
  // その子だけのせりふ：場面の名前が正しいか、声が読める仮名だけか
  for (const [kind, lines] of Object.entries(g.own)) for (const l of lines) if (!LINES[kind] || !/^[ぁ-ゖァ-ヶー、。！？… ]+$/.test(l)) { bad++; console.log(`外れ：${id} のせりふ「${l}」（${kind}）は、場面が無いか、仮名でない字がある`); }
  // 仲良くなると増えるせりふ（bondUp は、その段階に上がったときのひとこと）と、段階を待つせりふ
  for (const [at, kinds] of Object.entries(g.bond ?? {})) for (const [kind, lines] of Object.entries(kinds)) for (const l of lines) if (!(at >= 1 && at <= 5) || !(LINES[kind] || kind === 'bondUp') || !/^[ぁ-ゖァ-ヶー、。！？… ]+$/.test(l)) { bad++; console.log(`外れ：${id} の段階 ${at} のせりふ「${l}」（${kind}）は、段階か場面が無いか、仮名でない字がある`); }
  for (const l of Object.keys(g.from ?? {})) if (!Object.values(g.own).flat().includes(l)) { bad++; console.log(`外れ：${id} の from の「${l}」が own にない`); }
  for (const key of g.agree ?? []) if (!LINES[key]) { bad++; console.log(`外れ：${id} の agree の「${key}」が voice.js にない`); }
  for (const [kind, name] of Object.entries(g.feel ?? {})) if (!LINES[kind] || !FEELINGS[name]) { bad++; console.log(`外れ：${id} の顔「${name}」（${kind}）は、場面か顔の名前が無い`); }
}
console.table(table);
if (process.argv.includes('--check')) {
  console.log(bad ? `目標から外れた項目 ${bad} 件` : 'どの子も、10 周してコースを外れない。GT3 は、プレイヤーの車で出せるペース');
  if (bad) process.exitCode = 1;
}
// 乗り物の動きを、画面なしで測る（物理挙動アップデート計画書 0-1）。依存は node_modules の three だけ
//
//   node scripts/physics.mjs                 # 表を出す（60fps）と、30〜120fps での差
//   node scripts/physics.mjs --check         # 目標の範囲から外れたら、終了コード 1
//   node scripts/physics.mjs --json out.json # 前後を比べるために書き出す
//
// 平らで広い所を走らせるので、コースの形・起伏・壁は入らない。画面・音・模型は空の代わりを渡す
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const has = (name) => process.argv.includes(`--${name}`);
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };
const load = (f) => import(pathToFileURL(path.join(root, 'src', f)).href);

// --- 画面の代わり（何を呼んでも何も起きない） ---------------------------------------
const blank = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : blank()),
  set: () => true, apply: () => blank(), construct: () => blank(),
});
const element = () => ({ style: {}, width: 64, height: 64, getContext: () => blank(), appendChild() {}, append() {}, addEventListener() {} });
globalThis.document = { createElement: element, createElementNS: element, body: element(), addEventListener() {} };
globalThis.window ??= globalThis;
globalThis.self ??= globalThis;
globalThis.location ??= { search: '', href: 'http://localhost/' };
// 模型（.glb）はここでは読めない。その知らせだけを消す
const warn = console.warn;
console.warn = (...a) => { if (!/を読めませんでした/.test(String(a[0]))) warn(...a); };
process.on('unhandledRejection', (e) => { if (!/fetch|URL|Loader|Request/i.test(String(e?.stack ?? e))) { console.error(e); process.exitCode = 1; } });

const G = 9.8;
const KMH = 3.6;
const round = (v, n = 2) => +v.toFixed(n);

// --- 車（GT3・カブリオレ） ----------------------------------------------------------------
const { createGT3 } = await load('gt3.js');
function car(style, grass = false) {
  const track = {
    length: 1e6, nearest: () => ({ s: 0, lateral: 0, y: 0 }), onGrass: () => grass, limit: () => 1e9, targetY: () => 0,
    frame: () => ({ p: { x: 0, y: 0, z: 0 }, t: { x: 0, y: 0, z: 1 }, n: { x: 1, y: 0, z: 0 } }),
  };
  const c = createGT3({ park: { x: 0, z: 0, yaw: 0 }, track, style });
  c.setAuto(true);
  return c;
}
/** 速さ kmh まで全開で加速する */
function upTo(c, kmh, dt) {
  let t = 0;
  while (c.speed * KMH < kmh) { c.update(dt, { throttle: 1, kind: 'pad' }); t += dt; if (t > 90) return NaN; }
  return t;
}
function measureCar(style, fps) {
  const dt = 1 / fps;
  const r = {};
  r['0-100 秒'] = round(upTo(car(style), 100, dt));
  r['0-200 秒'] = round(upTo(car(style), 200, dt));
  let c = car(style);
  for (let i = 0; i < 60 * fps; i++) c.update(dt, { throttle: 1, kind: 'pad' });
  r['最高 km/h'] = round(c.speed * KMH, 1);
  c = car(style);
  upTo(c, 100, dt);
  const z = c.group.position.z;
  for (let i = 0; i < 20 * fps && c.speed > 0.05; i++) c.update(dt, { brake: 1, kind: 'pad' });
  r['100-0 m'] = round(c.group.position.z - z, 1);
  for (const kmh of [60, 120, 200]) {
    c = car(style);
    upTo(c, kmh, dt);
    let g = 0;
    for (let i = 0; i < fps * 3; i++) {
      c.update(dt, { throttle: c.speed * KMH < kmh ? 0.6 : 0, steer: 1, kind: 'pad' });
      g = Math.max(g, Math.abs(c.dynamics.ay) / G);
    }
    r[`横 ${kmh}km/h G`] = round(g);
  }
  // 助けの弱いハンコンで、80km/h から全開 + 1/3 切る：後ろがどれだけ流れるか
  c = car(style);
  upTo(c, 80, dt);
  let slip = 0;
  for (let i = 0; i < fps * 3; i++) {
    c.update(dt, { throttle: 1, steer: 0.33, kind: 'wheel' });
    slip = Math.max(slip, Math.abs(Math.atan2(c.dynamics.vy, Math.max(1, c.dynamics.vx))));
  }
  r['全開で曲がる横滑り °'] = round((slip * 180) / Math.PI, 1);
  if (style === 'gt3') {
    c = car(style, true);
    for (let i = 0; i < 40 * fps; i++) c.update(dt, { throttle: 1, kind: 'pad' });
    r['芝の最高 km/h'] = round(c.speed * KMH, 1);
    c = car(style, true);
    r['芝 0-30 秒'] = round(upTo(c, 30, dt));
  }
  return r;
}

// --- カート・ポケバイ・ジェットスキー -----------------------------------------------------
const kart = await load('kart.js');
const bike = await load('bike.js');
const jetski = await load('jetski.js');
(await load('karttrack.js')).KART_TRACK.width = 1e6;   // どこでも舗装にする
(await load('biketrack.js')).BIKE_TRACK.width = 1e6;
const { DEFAULT_GIRL_MODEL } = await load('girlchoice.js');
const { GIRL_PERSONALITIES } = await load('girlpersonality.js');
const HER_KART_PERF = GIRL_PERSONALITIES[DEFAULT_GIRL_MODEL].kart.perf;
const far = (v) => { v.place(5000, 5000, 0); return v; };
const SMALL = {
  'カート（プレイヤー）': () => far(kart.createKart({})),
  'カート（女の子）': () => far(kart.createKart({ perf: HER_KART_PERF })),
  ポケバイ: () => far(bike.createBike({})),
  // 沖の果て（中心から 800m）に当たらない所から、短く走らせる
  ジェットスキー: () => { const j = jetski.createJetski({}); j.board(); j.hold = false; j.debugPlace(-500, -300, Math.PI / 2); return j; },
};
function measureSmall(make, fps) {
  const dt = 1 / fps;
  const r = {};
  const at = (v) => { const p = v.position ?? v.group.position; return { x: p.x, z: p.z }; };
  let v = make();
  let t = 0;
  while (v.speed < 5 && t < 30) { v.update(dt, { throttle: 1 }); t += dt; }
  r['0-18 秒'] = round(t);
  for (let i = 0; i < 18 * fps; i++) v.update(dt, { throttle: 1 });
  r['最高 km/h'] = round(v.speed * KMH, 1);
  const p = at(v);
  for (let i = 0; i < 20 * fps && v.speed > 0.1; i++) v.update(dt, { brake: 1 });
  r['止まる m'] = round(Math.hypot(at(v).x - p.x, at(v).z - p.z), 1);
  v = make();
  for (let i = 0; i < fps * 6; i++) v.update(dt, { throttle: 1 });
  let g = 0;
  for (let i = 0; i < fps * 3; i++) {
    const b = v.state.travelYaw;
    v.update(dt, { throttle: 1, steer: 1 });
    g = Math.max(g, Math.abs(((v.state.travelYaw - b) / dt) * v.speed) / G);
  }
  r['横 G'] = round(g);
  return r;
}

const cars = { GT3: measureCar('gt3', 60), カブリオレ: measureCar('cabriolet', 60) };
const small = Object.fromEntries(Object.entries(SMALL).map(([k, make]) => [k, measureSmall(make, 60)]));
console.log('車（60fps）');
console.table(cars);
console.log('カート・ポケバイ・ジェットスキー（60fps）');
console.table(small);

// fps での差：いちばん離れた値の、60fps に対する割合
const spread = {};
const compare = (name, base, at) => {
  for (const fps of [30, 90, 120]) {
    for (const [k, v] of Object.entries(at(fps))) {
      const d = Math.abs(v - base[k]) / Math.max(0.5, Math.abs(base[k]));
      if (d > (spread[name]?.差 ?? -1)) spread[name] = { 差: d, 項目: k, fps, '60fps': base[k], 値: v };
    }
  }
  spread[name].差 = round(spread[name].差, 3);
};
compare('GT3', cars.GT3, (f) => measureCar('gt3', f));
compare('カブリオレ', cars.カブリオレ, (f) => measureCar('cabriolet', f));
for (const [k, make] of Object.entries(SMALL)) compare(k, small[k], (f) => measureSmall(make, f));
console.log('fps による差がいちばん大きい項目（0.05 = 5%）');
console.table(spread);

// --- 車ごとの違い（cardynamics.js を直接走らせる。レースカー・公道の車・カート） ------------------
const { CARS, createCarDynamics } = await load('cardynamics.js');
const BASE = { delta: 0, drive: 0, engineBrake: 0, brake: 0, handbrake: 0, grip: 1, rolling: 0, slope: 0, assist: 0, reverse: false, gearing: 0, tc: 1, abs: 1 };
const DEG = 180 / Math.PI;
const betaOf = (s) => Math.abs(Math.atan2(s.vy, Math.max(0.5, s.vx))) * DEG;
/** 速さ v0（m/s）から sec 秒走らせる。input(t, 状態) が操作、each(状態, t) が毎フレームの記録 */
function trial(CAR, v0, sec, input, each = () => {}, dt = 1 / 60) {
  const d = createCarDynamics(CAR);
  d.reset(v0);
  for (let t = 0; t < sec; t += dt) { d.step(dt, { ...BASE, ...input(t, d.state) }); each(d.state, t); }
  return d;
}
/** 速さを v0 に保つアクセル */
const keep = (CAR, v0) => (s) => Math.min(CAR.mass * 5, Math.max(0, (v0 - s.vx) * CAR.mass * 6));
function character(name, CAR) {
  const v0 = name === 'カート' ? 7 : 27.8;
  const hold = keep(CAR, v0);
  const r = {};
  // 小さく切ってから、横の力が 9 割になるまで（足とタイヤの遅れ）
  const small = createCarDynamics(CAR).steerLimit(v0) * 0.3;
  const trace = [];
  trial(CAR, v0, 2, (t, s) => ({ delta: small, drive: hold(s) }), (s, t) => trace.push([t, Math.abs(s.ay)]), 1 / 240);
  const last = trace.at(-1)[1];
  r['向きの変わりだし ms'] = Math.round(trace.find(([, a]) => a > last * 0.9)[0] * 1000);
  // 少しずつ切り足す：手ごたえがいちばん重い所は、限界（横 G の山）の何割か。限界を越えると、どこまで軽くなるか
  const sweep = [];
  trial(CAR, v0, 12, (t, s) => ({ delta: (t / 12) * createCarDynamics(CAR).steerLimit(v0) * 1.8, drive: hold(s), assist: 1 }), (s) => sweep.push([Math.abs(s.ay), Math.abs(s.steerTorque)]));
  const most = Math.max(...sweep.map((x) => x[0]));
  const heavy = sweep.reduce((a, b) => (b[1] > a[1] ? b : a));
  r['手ごたえの山 限界の%'] = Math.round((heavy[0] / most) * 100);
  r['手ごたえの山'] = round(heavy[1]);
  r['限界の先の手ごたえ'] = round(sweep.at(-1)[1]);
  // 電子制御なし（カートは、もともと無い）：いっぱいに踏むとロックし、止まるまでが延びる
  const stop = (abs) => { let m = 0; let locked = 0; trial(CAR, v0, 12, () => ({ brake: 1, abs }), (s) => { m += s.dx; if (s.vx > v0 * 0.3) locked = Math.min(locked, ...s.wheels.map((w) => w.slip)); }); return [m, locked]; };
  const [on] = stop(1);
  const [off, locked] = stop(0);
  r['ABS なし 制動 倍'] = round(off / on);
  r['ABS なし ロック %'] = Math.round(-locked * 100);
  // 1 速で踏み込んだときの力（カートは kart.js のエンジン）
  const gearing = CAR.ratios ? CAR.ratios[0] * CAR.finalDrive : 0;
  const push = CAR.ratios ? (CAR.torque.peak * gearing * CAR.efficiency) / CAR.wheelRadius : CAR.mass * kart.KART.accel;
  const spin = (tc) => { let k = 0; trial(CAR, 3, 1.5, () => ({ drive: push, tc, gearing, omegaMax: 90 / 3.6 / CAR.wheelRadius }), (s) => { k = Math.max(k, s.wheels[2].slip); }); return Math.round(k * 100); };
  r['空転 % TC あり'] = spin(1);
  r['空転 % TC なし'] = spin(0);
  // 曲がりながら強くブレーキ／サイドブレーキ：お尻がどれだけ流れるか（助けなし。0.8 秒）
  const turn = createCarDynamics(CAR).steerLimit(v0) * 0.6;
  const tail = (extra) => { let b = 0; trial(CAR, v0, 1.4, (t, s) => ({ delta: turn, drive: t < 0.6 ? hold(s) : 0, ...(t < 0.6 ? {} : extra) }), (s) => { if (Math.hypot(s.vx, s.vy) > 2) b = Math.max(b, betaOf(s)); }); return round(b, 1); };
  r['旋回ブレーキの滑り °'] = tail({ brake: 0.7, abs: name === 'カート' ? 0.7 : 1 });
  r['サイドブレーキの滑り °'] = tail({ handbrake: 1 });
  // 左の車輪だけ芝：1 秒で、向きがどれだけ左へ取られるか
  let yaw = 0;
  trial(CAR, v0, 1, () => ({ grip: [0.5, 1, 0.5, 1], rolling: [CAR.mass * 1.5, 0, CAR.mass * 1.5, 0] }), (s) => { yaw += s.dyaw; });
  r['片輪芝で取られる °'] = round(yaw * DEG, 1);
  r['車体の傾き ° (1G)'] = CAR.body ? round(Math.min(CAR.body.rollMax, CAR.body.roll * G) * DEG, 1) : 0;
  return r;
}
/** でたらめな操作・路面・fps で走らせ続けて、壊れた値や、ありえない速さが出ないか */
function torture(CAR, seconds) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const d = createCarDynamics(CAR);
  const top = CAR.speedLimit > 1000 || !CAR.speedLimit ? 110 : 90;
  let c = BASE;
  for (let t = 0, next = 0; t < seconds;) {
    const dt = 1 / (15 + rnd() * 130);
    if (t >= next) {
      next = t + rnd() * 1.5;
      const reverse = rnd() < 0.1;
      const g = () => [1, 1, 0.92, 0.5, 0.05][Math.floor(rnd() * 5)];
      c = { ...BASE, delta: (rnd() - 0.5) * 1.1, reverse, drive: (rnd() < 0.5 ? rnd() * CAR.mass * 9 : 0) * (reverse ? -1 : 1), brake: rnd() < 0.3 ? rnd() : 0, handbrake: rnd() < 0.15 ? 1 : 0,
        grip: [g(), g(), g(), g()], rolling: [rnd() * 900, 40, 40, rnd() * 900].map((x) => (x * CAR.mass) / 1300), slope: (rnd() - 0.5) * 0.4, assist: rnd(), tc: rnd(), abs: rnd(), gearing: rnd() * 13, omegaMax: 70 / CAR.wheelRadius };
      if (rnd() < 0.1) d.state.vx *= rnd() * 2 - 1;   // 壁や、ほかの車に当たった
      if (rnd() < 0.03) d.reset(0);
    }
    d.step(dt, c);
    t += dt;
    const s = d.state;
    const all = [s.vx, s.vy, s.r, s.ax, s.ay, s.dx, s.dy, s.dyaw, s.steerTorque, ...s.wheels.flatMap((w) => [w.omega, w.slide, w.load])];
    if (!all.every(Number.isFinite) || Math.hypot(s.vx, s.vy) > top || Math.abs(s.r) > 25 || Math.abs(s.steerTorque) > 1.001) return `だめ（${round(t, 1)} 秒。速さ ${round(s.vx)}、${round(s.vy)}、回り ${round(s.r)}）`;
  }
  return 'よい';
}
const traits = { GT3: character('GT3', CARS.gt3), カブリオレ: character('カブリオレ', CARS.cabriolet), カート: character('カート', CARS.kart) };
for (const [k, CAR] of [['GT3', CARS.gt3], ['カブリオレ', CARS.cabriolet], ['カート', CARS.kart]]) traits[k]['でたらめ操作 10 分'] = torture(CAR, 600);
console.log('車ごとの違い');
console.table(Object.fromEntries(Object.keys(traits.GT3).map((k) => [k, Object.fromEntries(Object.entries(traits).map(([n, v]) => [n, v[k]]))])));

// --- ポケバイの傾き・海の波・セスナ ---------------------------------------------------------
/** 全開で 6 秒走ってから、いっぱいに倒す。傾きと曲がりが 9 割になるまでの時間と、倒したままブレーキ・サイドブレーキ */
function measureLean() {
  const dt = 1 / 120;
  const ride = (input, sec) => { const b = SMALL.ポケバイ(); for (let i = 0; i < 720; i++) b.update(dt, { throttle: 1 }); const log = []; for (let i = 0; i < sec / dt; i++) { const y = b.state.travelYaw; b.update(dt, input(i * dt)); log.push({ t: i * dt, lean: b.state.lean, turn: (b.state.travelYaw - y) / dt, slip: b.state.slip, wide: b.dynamics.wide }); } return log; };
  const full = ride(() => ({ throttle: 1, steer: 1 }), 2);
  const at = (k) => full.find((x) => x[k] > full.at(-1)[k] * 0.5).t;
  const most = (log, k) => Math.max(...log.map((x) => Math.abs(x[k])));
  return { '最大の傾き °': round(most(full, 'lean') * DEG, 1), '半分倒れるまで ms': Math.round(at('lean') * 1000), '半分曲がるまで ms': Math.round(at('turn') * 1000),
    '倒してブレーキ：ふくらみ': round(most(ride((t) => ({ steer: 1, throttle: t < 0.8 ? 1 : 0, brake: t < 0.8 ? 0 : 1 }), 1.3), 'wide')), 'サイドブレーキの流れ °': round(most(ride((t) => ({ steer: 1, throttle: t < 0.8 ? 1 : 0, handbrake: t < 0.8 ? 0 : 1 }), 1.6), 'slip') * DEG, 1) };
}
const { waveUniforms, WAVE_MAX } = await load('waves.js');
const { createCruiser } = await load('cruiser.js');
/** 沖へまっすぐ 18 秒。上下・跳ね・目の上下（VR と PC の席） */
function measureSea(make, fps = 72) {
  const r = { 跳ねた回数: 0, '長い跳ね 秒': 0 };
  for (const xr of [false, true]) {
    const b = make();
    const eye = { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
    const eyeY = () => (b.craft ? b.eye(new THREE.Vector3()).y : b.eye(eye).y);
    let [lo, hi, seaLo, seaHi, was] = [99, -99, 99, -99, 0];
    for (let t = 0; t < 22; t += 1 / fps) {
      waveUniforms.seaTime.value += 1 / fps;
      b.update(1 / fps, { throttle: 1 }, null, { xr });
      if (t < 4) continue;
      const y = eyeY();
      const m = b.motion;
      [lo, hi, seaLo, seaHi] = [Math.min(lo, y), Math.max(hi, y), Math.min(seaLo, m.y), Math.max(seaHi, m.y)];
      if (!xr) { if (m.air > 0.1 && was <= 0.1) r.跳ねた回数++; was = m.air; r['長い跳ね 秒'] = Math.max(r['長い跳ね 秒'], round(m.air)); }
    }
    if (!xr) r['船体の上下 m'] = round(seaHi - seaLo);
    r[xr ? '目の上下 VR m' : '目の上下 PC m'] = round(hi - lo, 3);
  }
  return r;
}
const THREE = await import('three');
const atSea = (b) => { b.board(); b.hold = false; for (let i = 0; i < 260; i++) b.update(1 / 60, {}); b.debugPlace(-100, -200, Math.PI); return b; };
const { createCessna } = await load('cessna.js');
/** かんたん（既定）と ?flight=real。W を引き続けて失速するか、S だけで着陸できるか */
function measureFlight(search) {
  globalThis.location.search = search;
  const fly = (setup, input, sec, each) => { const c = createCessna({}); const ev = []; c.onEvent = (k) => ev.push(k); c.board(); c.hold = false; setup(c); for (let t = 0; t < sec; t += 1 / 60) { c.update(1 / 60, input(t, c), null, {}); if (each?.(c, t)) break; } return [c, ev]; };
  let stalled = 0;
  fly((c) => c.debugAir(0, 150, -600, 0, 42), () => ({ throttle: 1 }), 30, (c) => { if (c.stalled) stalled++; });
  let low = 1e9;
  let back = 0;
  fly((c) => c.debugAir(0, 150, -600, 0, 42), (t, c) => ({ throttle: back || c.stalled ? 0 : 1 }), 45, (c) => { if (c.stalled) back = 1; if (back) low = Math.min(low, c.altitude); return back && !c.stalled && c.pitch > -0.02; });
  const [, off] = fly(() => {}, () => ({ throttle: 1 }), 14);
  const lands = [];
  for (let i = 0; i < 12; i++) lands.push(fly((c) => c.debugAir(-400, 2, 215, Math.PI / 2, 38), () => ({ brake: 1 }), 25, (c) => c.onGround)[1][0]);
  globalThis.location.search = '';
  return { 離陸: off.join(), '引き続けたときの失速 秒': round(stalled / 60, 1), '失速からの立て直し 最低の高さ m': back ? round(low, 0) : '-', 着陸: `${lands.filter((x) => x === 'touchdown').length}/12` };
}
const lean = measureLean();
const sea = { ジェットスキー: measureSea(() => atSea(SMALL.ジェットスキー())), クルーザー: measureSea(() => atSea(createCruiser({}))) };
const flight = { ふだん: measureFlight(''), '?flight=real': measureFlight('?flight=real') };
console.log('ポケバイの傾き');
console.table([lean]);
console.log(`海の波（いちばん高い波 ±${round(WAVE_MAX)}m）`);
console.table(sea);
console.log('セスナ');
console.table(flight);

if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify({ cars, small, traits, spread, lean, sea, flight }, null, 1));

if (has('check')) {
  /** 目標の範囲（計画書の完了の条件と、直す前の GT3 の値） */
  const WANT = [
    ['GT3', '0-100 秒', 2.7, 2.95], ['GT3', '0-200 秒', 8.4, 8.9], ['GT3', '最高 km/h', 245, 250], ['GT3', '100-0 m', 23, 24.2],
    ['GT3', '横 60km/h G', 1.68, 1.82], ['GT3', '横 200km/h G', 2.4, 2.65], ['GT3', '芝の最高 km/h', 72, 88], ['GT3', '芝 0-30 秒', 0, 5],
    ['カブリオレ', '0-100 秒', 4.5, 5], ['カブリオレ', '横 60km/h G', 0.9, 1], ['カブリオレ', '最高 km/h', 240, 252], ['カブリオレ', '100-0 m', 31, 35],
  ];
  let bad = 0;
  /** 車ごとの違い：レースカー・公道の車・カートが、似た動きになっていないか */
  const T = traits;
  const TRAITS = [
    ['GT3 は カブリオレより早く向きが変わる', T.GT3['向きの変わりだし ms'] < T.カブリオレ['向きの変わりだし ms'] * 0.75],
    ['手ごたえは、GT3 のほうが カブリオレより重い', T.GT3['手ごたえの山'] > T.カブリオレ['手ごたえの山'] * 1.25],
    ['手ごたえは限界の手前で山になり、越えると軽くなる', Object.values(T).every((x) => x['手ごたえの山 限界の%'] < 97 && x['限界の先の手ごたえ'] < x['手ごたえの山'] * 0.75)],
    ['ABS を切ると、ロックして制動が延びる', [T.GT3, T.カブリオレ].every((x) => x['ABS なし ロック %'] > 90 && x['ABS なし 制動 倍'] > 1.03)],
    ['TC を切ると、空転する', [T.GT3, T.カブリオレ].every((x) => x['空転 % TC あり'] < 20 && x['空転 % TC なし'] > 40)],
    ['カートは、曲がりながらのブレーキでお尻が出る（回りきらない）', T.カート['旋回ブレーキの滑り °'] > T.GT3['旋回ブレーキの滑り °'] && T.カート['旋回ブレーキの滑り °'] < 45],
    ['ポケバイは、傾いてから曲がり、切り返しに時間がかかりすぎない', lean['半分曲がるまで ms'] >= lean['半分倒れるまで ms'] && lean['半分倒れるまで ms'] > 120 && lean['半分倒れるまで ms'] < 350 && lean['最大の傾き °'] < 41],
    ['ポケバイは、倒したままのブレーキで外へふくらみ、サイドブレーキでお尻が流れる', lean['倒してブレーキ：ふくらみ'] > 0.4 && lean['サイドブレーキの流れ °'] > 15 && lean['サイドブレーキの流れ °'] < 35],
    ['ポケバイの横の力は 0.7〜0.82G', small.ポケバイ['横 G'] >= 0.7 && small.ポケバイ['横 G'] <= 0.82],
    ['ジェットスキーの横の力は、水の上らしく 1.2G まで', small.ジェットスキー['横 G'] > 0.9 && small.ジェットスキー['横 G'] <= 1.2],
    ['ジェットスキーは波で跳ね、クルーザーは跳ねない', sea.ジェットスキー.跳ねた回数 >= 3 && sea.ジェットスキー['長い跳ね 秒'] < 0.8 && sea.クルーザー.跳ねた回数 === 0],
    ['船体は沈みも浮きもしすぎない', Object.values(sea).every((x) => x['船体の上下 m'] < 1.1)],
    ['VR の目の上下は、波を入れる前（ジェットスキー 5cm・クルーザー 8cm の幅）まで', sea.ジェットスキー['目の上下 VR m'] <= 0.05 && sea.クルーザー['目の上下 VR m'] <= 0.08],
    ['セスナは、ふだんは失速せず、どちらも離陸・着陸できる', flight.ふだん['引き続けたときの失速 秒'] === 0 && Object.values(flight).every((x) => x.離陸 === 'liftoff' && x.着陸 === '12/12')],
    ['?flight=real では、引き続けると失速し、離せば立て直せる', flight['?flight=real']['引き続けたときの失速 秒'] > 0.5 && flight['?flight=real']['失速からの立て直し 最低の高さ m'] > 60],
    ['でたらめな操作でも壊れない', Object.values(T).every((x) => x['でたらめ操作 10 分'] === 'よい')],
  ];
  for (const [what, ok] of TRAITS) if (!ok) { bad++; console.log(`外れ：${what}`); }
  for (const [who, key, lo, hi] of WANT) {
    const v = cars[who][key];
    if (!(v >= lo && v <= hi)) { bad++; console.log(`外れ：${who} ${key} = ${v}（目標 ${lo}〜${hi}）`); }
  }
  console.log(bad ? `目標から外れた項目 ${bad} 件` : `目標の ${WANT.length + TRAITS.length} 項目は、すべて範囲の中`);
  if (bad) process.exitCode = 1;
}

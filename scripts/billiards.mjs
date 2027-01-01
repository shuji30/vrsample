// ビリヤードの球の動きを、画面なしで測る（物理挙動アップデート計画書 4-2）。依存は node_modules の three だけ
//
//   node scripts/billiards.mjs            # 表を出す
//   node scripts/billiards.mjs --check    # 目標の範囲から外れたら、終了コード 1
//   node scripts/billiards.mjs --src DIR  # 別の版の src を測る（前後を比べるため）
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const at = process.argv.indexOf('--src');
const src = at < 0 ? path.resolve(import.meta.dirname, '..', 'src') : path.resolve(process.argv[at + 1]);
const load = (f) => import(pathToFileURL(path.join(src, f)).href);

// 画面の代わり（何を呼んでも何も起きない）
const blank = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : blank()),
  set: () => true, apply: () => blank(), construct: () => blank(),
});
const element = () => ({ style: {}, width: 64, height: 64, getContext: () => blank(), appendChild() {}, append() {}, addEventListener() {} });
globalThis.document = { createElement: element, createElementNS: element, body: element(), addEventListener() {} };
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.location ??= { search: '', href: 'http://localhost/' };
// 毎回おなじ結果になる乱数
let seed = 1;
Math.random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

const THREE = await import('three');
const { createBilliards, TABLE, BALL_R } = await load('billiards.js');
const { createBilliardGame } = await load('billiardgame.js');
const tex = { material: () => new THREE.MeshStandardMaterial() };
const scene = new THREE.Scene();
const B = createBilliards({ scene, tex });
const body = new Proxy({ position: new THREE.Vector3(), loaded: true }, { get: (t, k) => (k in t ? t[k] : blank()) });
const game = createBilliardGame({ character: { body }, billiards: B, scene });

/** 球の回転を入れる前の版で測った、進む距離（強さ → m） */
const BEFORE = { 1: 2.3, 2: 5 };
const round = (v, n = 2) => +v.toFixed(n);
const DT = 1 / 60;
function put(list) {
  for (const b of B.balls) { b.pocketed = true; b.x = b.z = 9; b.vx = b.vz = 0; if ('wx' in b) b.wx = b.wy = b.wz = 0; }
  for (const [n, x, z] of list) Object.assign(B.balls[n], { x, z, pocketed: false, drop: 0, pocket: null });
}
function run(dx, dz, speed, spin = null, dt = DT, each = null) {
  B.shoot(dx, dz, speed, spin);
  B.takeSounds();
  let t = 0;
  for (; t < 40 && B.step(dt); t += dt) { B.takeSounds(); each?.(t); }
  return t;
}
const cue = B.balls[0];

// --- 手球だけ：進む距離 ------------------------------------------------------------
const gone = {};
for (const speed of [0.5, 1, 2, 4]) {
  put([[0, -1, 0]]);
  let d = 0;
  let px = cue.x;
  const t = run(1, 0, speed, null, DT, () => { d += Math.abs(cue.x - px); px = cue.x; });
  gone[`強さ ${speed}`] = { '進んだ距離 m': round(d), 秒: round(t, 1) };
}

// --- まっすぐ的球に当てたあと、手球がどこまで進む・戻るか（的球まで 40cm） ----------------------
const after = {};
for (const [name, up] of [['下いっぱい', -0.5], ['少し下', -0.25], ['真ん中', 0], ['少し上', 0.25], ['上いっぱい', 0.5]]) {
  const r = {};
  for (const speed of [1, 2.2]) {
    put([[0, -0.4, 0], [1, BALL_R * 2, 0]]);
    let end = null;
    // 当てたら的球をどけて、手球がクッションに着くか止まるまでを見る
    B.shoot(1, 0, speed, { side: 0, up });
    let far = 0;
    for (let t = 0; t < 20 && B.step(DT); t += DT) {
      B.takeSounds();
      if (!B.events.some((e) => e.type === 'hit')) continue;
      B.balls[1].pocketed = true;
      if (B.events.some((e) => e.type === 'rail' && e.n === 0)) break;
      far = cue.x;
    }
    r[`強さ ${speed} m`] = round(far);
  }
  after[name] = r;
}

// --- ひねり：クッションにまっすぐ当てたときの、はね返る向き（右が +） ------------------------------
const side = {};
for (const [name, s] of [['左いっぱい', -0.5], ['なし', 0], ['右いっぱい', 0.5]]) {
  put([[0, 0.5, 0]]);
  B.shoot(1, 0, 2, { side: s, up: 0 });
  for (let i = 0; i < 600 && cue.vx > 0; i++) B.step(DT);
  side[name] = { 'はね返る向き °': round((Math.atan2(cue.vz, -cue.vx) * 180) / Math.PI, 1) };
}

// --- fps による差 --------------------------------------------------------------------
const ends = [30, 72, 120].map((fps) => { put([[0, -0.6, 0.1], [1, 0.2, 0]]); run(0.99, -0.13, 1.6, { side: 0.3, up: -0.3 }, 1 / fps); return [cue.x, cue.z]; });
const fpsGap = Math.max(...ends.map((e) => Math.hypot(e[0] - ends[1][0], e[1] - ends[1][1])));

// --- 女の子：でたらめな並びから突いて、入る割合・手球も落ちる割合・ファウル -------------------------------
function girl(count, free) {
  const r = { 入った: 0, 手球も落ちた: 0, 最初に違う球: 0, 当たらない: 0, '平均 秒': 0 };
  for (let i = 0; i < count; i++) {
    const list = [];
    const n = 3 + Math.floor(Math.random() * 5);
    const ok = (x, z) => list.every(([, a, b]) => Math.hypot(a - x, b - z) > BALL_R * 2.2);
    for (const k of [0, ...Array.from({ length: n }, (_, j) => 9 - j)]) {
      for (;;) { const x = (Math.random() * 2 - 1) * (TABLE.halfL - 0.08); const z = (Math.random() * 2 - 1) * (TABLE.halfW - 0.08); if (ok(x, z)) { list.push([k, x, z]); break; } }
    }
    put(list);
    const low = Math.min(...list.slice(1).map((b) => b[0]));
    const s = free ? game.planGirlShot() : null;
    r['平均 秒'] += run(s.dirX, s.dirZ, s.speed, s.spin);
    const potted = B.events.filter((e) => e.type === 'pocket').map((e) => e.n);
    const first = B.events.find((e) => e.type === 'hit' && (e.a === 0 || e.b === 0));
    if (potted.includes(0)) r.手球も落ちた++;
    if (!first) r.当たらない++; else if ((first.a || first.b) !== low) r.最初に違う球++;
    if (potted.some((k) => k !== 0) && !potted.includes(0)) r.入った++;
  }
  r['平均 秒'] = round(r['平均 秒'] / count, 1);
  for (const k of ['入った', '手球も落ちた', '最初に違う球', '当たらない']) r[k] = round((r[k] / count) * 100, 1);
  return r;
}
// はじめのブレイクは終わったことにして（planGirlShot はブレイクだと 1 番へまっすぐ強く突く）
game.debugShoot(1, 0, 0.1);
const shots = girl(1500, true);

// --- ブレイク ------------------------------------------------------------------------
let broke = 0;
let scratch = 0;
let spread = 0;
const BREAKS = 120;
for (let i = 0; i < BREAKS; i++) {
  B.rack();
  const a = (Math.random() - 0.5) * 0.01;
  run(Math.cos(a), Math.sin(a), 6);
  const p = B.events.filter((e) => e.type === 'pocket').map((e) => e.n);
  broke += p.filter((n) => n).length;
  scratch += p.includes(0) ? 1 : 0;
  const live = B.balls.filter((b) => b.n && !b.pocketed);
  spread += live.reduce((s, b) => s + Math.hypot(b.x - TABLE.halfL / 2, b.z), 0) / live.length;
}
const breaks = { '落ちた球（平均）': round(broke / BREAKS), '手球も落ちた %': round((scratch / BREAKS) * 100), '散らばり m': round(spread / BREAKS) };

console.log('手球だけを突く'); console.table(gone);
console.log('まっすぐ当てたあとの手球（当てた所から。- は戻る）'); console.table(after);
console.log('ひねり（クッションへまっすぐ）'); console.table(side);
console.log(`fps（30〜120）による止まる所の差 ${round(fpsGap, 3)}m`);
console.log('女の子の 1500 回（%）'); console.table([shots]);
console.log('ブレイク'); console.table([breaks]);

if (process.argv.includes('--check')) {
  const goals = [
    ['真ん中を突いたときに進む距離は、前の版（強さ 1 で 2.3m、2 で 5m）と 15% 以内', Math.abs(gone['強さ 1']['進んだ距離 m'] / BEFORE[1] - 1) < 0.15 && Math.abs(gone['強さ 2']['進んだ距離 m'] / BEFORE[2] - 1) < 0.15],
    ['上を突くと進み、下を突くと戻る', after.上いっぱい['強さ 2.2 m'] > 0.3 && after.下いっぱい['強さ 2.2 m'] < -0.2],
    ['ひねりなしならまっすぐ戻り、右をひねると右へ、左は同じだけ左へ', side.なし['はね返る向き °'] === 0 && side.右いっぱい['はね返る向き °'] > 8 && side.右いっぱい['はね返る向き °'] < 35 && Math.abs(side.右いっぱい['はね返る向き °'] + side.左いっぱい['はね返る向き °']) < 0.2],
    ['女の子は、前の版（入る 30.7%、手球も落ちる 10.5%）と同じくらい', shots.入った > 27 && shots.入った < 35 && shots.手球も落ちた < 12.5],
    ['ブレイクで、球が前の版（0.58m）と同じくらい散らばる', breaks['散らばり m'] > 0.5 && breaks['散らばり m'] < 0.7],
    ['fps が違っても、止まる所の差は 3cm まで', fpsGap < 0.03],
  ];
  const bad = goals.filter(([, ok]) => !ok);
  for (const [name] of bad) console.log('外れ：', name);
  console.log(bad.length ? `目標から外れた項目 ${bad.length} 件` : `目標の ${goals.length} 項目は、すべて範囲の中`);
  process.exitCode = bad.length ? 1 : 0;
}

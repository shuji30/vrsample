import * as THREE from 'three';
import { audioContext, bus, spatial } from './mixer.js';
import { createFootsteps, sharedEngineNoise } from './audio.js';

/**
 * 庭の遊びと女の子の音（音のアップグレード計画書 第 3 段階）。
 *
 *   釣り・パットゴルフ・キャッチボール・シーソー・ブランコ・観覧車・女の子の足音
 *
 * 遊びの側には手を入れず、公開している状態（段階・速さ・角度）の変わり目を毎フレーム見て鳴らす。
 * 短い音は SOUNDS の表、鳴り続ける音（リール・転がり・風）は LOOPS の表。毎回、高さと大きさを少し変える。
 * 大きさは距離で決め（reach で半分、far で 0）、左右はまとめ役（mixer.js）の spatial が決める。
 */

/** 音の部品。tone は高さが from → to へ動く音、hiss は帯域を絞った雑音。at は遅れ（秒） */
function kit(context, out, loud) {
  const vary = 0.93 + Math.random() * 0.14;
  const level = loud * (0.9 + Math.random() * 0.2);
  const now = context.currentTime;
  function shape(source, gain, length, at, attack) {
    const t = now + at;
    const e = context.createGain();
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(gain * level, t + attack);
    e.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(length, attack + 0.01));
    source.connect(e);
    return { t, end: t + Math.max(length, attack + 0.01) + 0.02, e };
  }
  return {
    tone(from, gain, length, { to = from * 0.85, at = 0, attack = 0.003, type = 'sine' } = {}) {
      const o = context.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(from * vary, now + at);
      o.frequency.exponentialRampToValueAtTime(to * vary, now + at + length);
      const s = shape(o, gain, length, at, attack);
      s.e.connect(out);
      o.start(s.t);
      o.stop(s.end);
    },
    hiss(from, q, gain, length, { to = from, at = 0, attack = 0.003, type = 'bandpass' } = {}) {
      const n = context.createBufferSource();
      n.buffer = sharedEngineNoise(context);
      n.loop = true;
      const f = context.createBiquadFilter();
      f.type = type;
      f.Q.value = q;
      f.frequency.setValueAtTime(from * vary, now + at);
      f.frequency.exponentialRampToValueAtTime(to * vary, now + at + length);
      n.connect(f);
      const s = shape(f, gain, length, at, attack);
      s.e.connect(out);
      n.start(s.t, Math.random());
      n.stop(s.end);
    },
    /** きしみ：こすれて引っかかる音。低いのこぎり波で、2 つの鳴りやすい高さをたたく */
    creak(rate, body, gain, length) {
      const o = context.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(rate * vary, now);
      o.frequency.linearRampToValueAtTime(rate * vary * 1.35, now + length * 0.45);
      o.frequency.linearRampToValueAtTime(rate * vary * 0.9, now + length);
      const sum = context.createGain();
      for (const [k, g] of [[1, 1], [2.3, 0.45]]) {
        const f = context.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = body * k * vary;
        f.Q.value = 7;
        const m = context.createGain();
        m.gain.value = g;
        o.connect(f).connect(m).connect(sum);
      }
      const s = shape(sum, gain, length, 0, length * 0.3);
      s.e.connect(out);
      o.start(s.t);
      o.stop(s.end);
    },
  };
}

/** 短い音。k は部品、s は強さ（0〜1） */
const SOUNDS = {
  // 釣り
  cast: (k) => { k.hiss(700, 0.9, 0.3, 0.3, { to: 2000, attack: 0.1 }); },                                  // 竿をふる「ヒュッ」
  plop: (k) => { k.tone(360, 0.3, 0.09, { to: 820 }); k.tone(520, 0.14, 0.07, { to: 1050, at: 0.07 }); k.hiss(1400, 0.7, 0.22, 0.13, { to: 600 }); },  // 着水「ポチャン」
  sink: (k) => { k.tone(210, 0.34, 0.12, { to: 430 }); k.tone(290, 0.18, 0.09, { to: 560, at: 0.13 }); },    // 浮きが沈む「トプン」
  splash: (k) => { k.hiss(1900, 0.5, 0.5, 0.34, { to: 600, attack: 0.012 }); k.tone(430, 0.1, 0.06, { to: 900, at: 0.16 }); k.tone(600, 0.07, 0.05, { to: 1150, at: 0.25 }); },  // 水がはねる「バシャッ」
  flap: (k) => { k.hiss(1500, 0.9, 0.3, 0.05); k.tone(170, 0.16, 0.05); },                                  // 魚の尾「ピチッ」
  // ゴルフ
  putt: (k) => { k.tone(1250, 0.26, 0.045, { type: 'triangle' }); k.tone(2150, 0.08, 0.025); k.hiss(2300, 1.2, 0.26, 0.018); },
  rail: (k) => { k.tone(480, 0.28, 0.055, { type: 'triangle' }); k.hiss(1100, 1, 0.24, 0.025); },            // 木の縁「コン」
  lip: (k) => { k.tone(880, 0.16, 0.04, { type: 'triangle' }); k.hiss(1900, 1.2, 0.12, 0.02); },
  cup: (k) => {                                                                                              // カップの底ではねる「コロン」
    for (const [at, hz, g] of [[0, 620, 0.3], [0.09, 760, 0.2], [0.16, 690, 0.13], [0.21, 740, 0.07]]) { k.tone(hz, g, 0.075, { at, type: 'triangle' }); k.hiss(1500, 1.5, g * 0.5, 0.02, { at }); }
  },
  // キャッチボール・落ちた小物
  glove: (k) => { k.hiss(1150, 0.7, 0.6, 0.055, { to: 700 }); k.tone(190, 0.36, 0.07, { to: 130 }); },       // 「パシッ」
  toss: (k) => { k.hiss(500, 0.8, 0.22, 0.2, { to: 1300, attack: 0.07 }); },                                 // 「ヒュッ」
  grassThud: (k) => { k.tone(105, 0.42, 0.08, { to: 70 }); k.hiss(900, 0.5, 0.22, 0.07, { to: 500 }); },
  woodThud: (k) => { k.tone(190, 0.36, 0.075, { to: 140 }); k.hiss(800, 0.9, 0.24, 0.035); },
  stoneThud: (k) => { k.tone(240, 0.26, 0.05); k.hiss(1700, 0.9, 0.24, 0.03); },
  sandThud: (k) => { k.hiss(650, 0.5, 0.4, 0.11, { to: 350, attack: 0.008 }); },
  // 遊具
  seesawLand: (k) => { k.tone(92, 0.55, 0.15, { to: 58 }); k.hiss(420, 0.5, 0.45, 0.13, { to: 220 }); k.tone(310, 0.08, 0.1, { type: 'triangle' }); },
  seesawCreak: (k) => { k.creak(62, 480, 0.34, 0.34); },
  chainOut: (k) => { k.creak(118, 1050, 0.3, 0.2); },     // ブランコが前で折り返す「キィ」
  chainBack: (k) => { k.creak(92, 820, 0.3, 0.26); },     // 後ろで折り返す「コォ」
  ferrisCreak: (k) => { k.creak(44, 340, 0.3, 0.75); },
  latch: (k) => { k.tone(300, 0.26, 0.07, { type: 'triangle' }); k.hiss(1500, 1, 0.24, 0.03); k.tone(410, 0.14, 0.09, { at: 0.11, type: 'triangle' }); k.hiss(1900, 1.2, 0.14, 0.03, { at: 0.11 }); },  // 戸の掛け金「カチャ」
};
/** 聞こえる広さ：reach で半分、far で 0（m） */
const HEAR = { near: { reach: 3, far: 25 }, wide: { reach: 5, far: 40 } };
const WIDE = new Set(['glove', 'putt', 'cup', 'splash', 'seesawLand']);

/** 鳴り続ける音。osc は刻みの速さ（Hz）を持つ音（リールの「ジリジリ」）、ほかは雑音 */
const LOOPS = {
  reel: { osc: true, type: 'bandpass', freq: 2100, q: 1.6 },
  roll: { type: 'bandpass', freq: 420, q: 0.7 },
  wind: { type: 'bandpass', freq: 420, q: 0.5 },
};

/** 鳴り続ける音 1 つ。set を毎フレーム呼ぶ。0.5 秒のあいだ 0 なら、音源を片づける */
function createLoop(kind) {
  const spec = LOOPS[kind];
  let nodes = null;
  let quietSince = null;
  return {
    get playing() { return Boolean(nodes); },
    /** @param {number} level 大きさ  @param {number} freq 高さ（reel は 1 秒の刻み）  @param {{x,y,z}|null} at 鳴る所。null は耳もと */
    set(level, freq, at = null) {
      if (level < 0.0005 && !nodes) return;
      const context = audioContext();
      if (!context || context.state !== 'running') return;
      const now = context.currentTime;
      if (!nodes) {
        const source = spec.osc ? context.createOscillator() : context.createBufferSource();
        if (spec.osc) source.type = 'sawtooth'; else { source.buffer = sharedEngineNoise(context); source.loop = true; }
        const filter = context.createBiquadFilter();
        filter.type = spec.type;
        filter.frequency.value = spec.osc ? spec.freq : freq;
        filter.Q.value = spec.q;
        const gain = context.createGain();
        gain.gain.value = 0;
        const place = at ? spatial(at) : null;
        source.connect(filter).connect(gain).connect(place ? place.node : bus('sfx'));
        source.start(now);
        nodes = { source, gain, place, pitch: spec.osc ? source.frequency : filter.frequency };
      }
      if (at) nodes.place?.move(at);
      nodes.gain.gain.setTargetAtTime(level, now, 0.06);
      nodes.pitch.setTargetAtTime(freq, now, 0.06);
      if (level >= 0.0005) quietSince = null;
      else if (quietSince === null) quietSince = now;
      else if (now - quietSince > 0.5) { const { source, gain } = nodes; nodes = null; quietSince = null; source.onended = () => gain.disconnect(); source.stop(); }
    },
  };
}

/**
 * @param {object} w
 * @param {object} w.fishing pond.js  @param {object} w.golf golf.js  @param {object} w.ball キャッチボールの球  @param {() => object | null} w.catchStats catchball.js の stats
 * @param {object} w.seesaw  @param {object} w.buranko  @param {object} w.ferris  @param {object} w.character
 * @param {() => { buranko: boolean }} w.riding プレイヤーが乗っているか  @param {(x: number, z: number) => string} w.surfaceAt 地面の種類
 * @param {boolean} [w.mutedSteps] 足音を鳴らさない（?mute）
 */
export function createPlaySounds({ fishing, golf, ball, catchStats, seesaw, buranko, ferris, character, riding, surfaceAt, mutedSteps = false }) {
  const ear = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, -1);
  const at = new THREE.Vector3();
  /** 検証用：鳴らした回数 */
  const counts = {};
  const heard = (p, { reach, far }) => {
    const d = ear.distanceTo(p);
    return Math.min(1, Math.max(0, (far - d) / (far * 0.3))) / (1 + d / reach);
  };

  /** 短い音を 1 回。strength は 0〜1 */
  function play(name, strength, position) {
    const level = Math.min(1, strength) * heard(position, WIDE.has(name) ? HEAR.wide : HEAR.near);
    if (level < 0.015) return;
    const context = audioContext();
    if (!context || context.state !== 'running') return;
    counts[name] = (counts[name] ?? 0) + 1;
    SOUNDS[name](kit(context, spatial(position).node, level));
  }

  // --- 釣り -------------------------------------------------------------------
  const reel = createLoop('reel');
  const girlReel = createLoop('reel');
  let rodPhase = 'idle';
  let girlPhase = 'off';
  let fight = 0;
  const flaps = [];          // 釣れた魚がはねる時刻（残り秒）と強さ
  const flapSoon = (strength, source) => { for (let t = 0.35, k = 1; t < 2.4; t += 0.16 + Math.random() * 0.4, k *= 0.82) flaps.push({ in: t, strength: strength * k, source }); };
  function updateFishing(dt) {
    const { phase } = fishing.state;
    const float = fishing.bobber.position;
    if (phase !== rodPhase) {
      if (phase === 'cast') play('cast', 0.8, fishing.tip);
      else if (phase === 'wait' && rodPhase === 'cast') play('plop', 0.8, float);
      else if (phase === 'bite') play('sink', 1, float);
      else if (phase === 'hooked') { play('splash', 0.5, float); fight = 0.3; }
      else if (phase === 'caught') { play('splash', 0.9, float); flapSoon(0.9, fishing.bobber); }
      else if (phase === 'idle' && rodPhase === 'wait') play('plop', 0.35, float);      // 巻き上げてやり直し
      rodPhase = phase;
    }
    // かかっているあいだ、魚が水面であばれる
    if (phase === 'hooked' && (fight -= dt) < 0) { play('splash', 0.25 + Math.random() * 0.25, float); fight = 0.3 + Math.random() * 0.4; }
    reel.set(fishing.reeling ? 0.11 * heard(fishing.tip, HEAR.near) : 0, 24 + 3 * Math.sin(fishing.state.timer * 9), fishing.tip);

    const { phase: hers } = fishing.girl;
    const herFloat = fishing.girlBobber.position;
    if (hers !== girlPhase) {
      if (hers === 'bite') play('sink', 0.6, herFloat);
      else if (hers === 'reel') play('splash', 0.35, herFloat);
      else if (hers === 'show') { play('splash', 0.6, herFloat); flapSoon(0.7, fishing.girlBobber); }
      else if (hers === 'wait' && girlPhase === 'show') play('plop', 0.6, fishing.girl.bobberAt);
      girlPhase = hers;
    }
    girlReel.set(hers === 'reel' ? 0.07 * heard(herFloat, HEAR.near) : 0, 21 + 3 * Math.sin(fishing.girl.timer * 8), herFloat);
    for (let i = flaps.length - 1; i >= 0; i--) {
      const f = flaps[i];
      f.in -= dt;
      const shown = f.source === fishing.bobber ? phase === 'caught' : hers === 'show';
      if (f.in > 0 && shown) continue;
      if (shown) play('flap', f.strength, f.source.position);
      flaps.splice(i, 1);
    }
  }

  // --- パットゴルフ -------------------------------------------------------------
  const rolls = golf.balls.map(() => ({ loop: createLoop('roll'), x: 0, z: 0, knock: 0 }));
  function updateGolf(dt) {
    for (const { i, kind, strength } of golf.takeSounds()) {
      const r = rolls[i];
      if (kind === 'rail') { if (strength < 0.04 || r.knock > 0) continue; r.knock = 0.07; }
      play(kind, 0.25 + 0.75 * strength, golf.balls[i].mesh.position);
    }
    golf.balls.forEach((b, i) => {
      const r = rolls[i];
      r.knock -= dt;
      // 片づけたあと（更新が止まって、転がり中のまま残る）は鳴らさないよう、実際に動いたかも見る
      const moved = b.x !== r.x || b.z !== r.z;
      r.x = b.x;
      r.z = b.z;
      const v = b.moving && moved ? Math.hypot(b.vx, b.vz) : 0;
      r.loop.set(v > 0.05 ? 0.16 * Math.min(1, v / 2.5) ** 0.8 * heard(b.mesh.position, HEAR.near) : 0, 260 + 170 * Math.min(4, v), b.mesh.position);
    });
  }

  // --- キャッチボール -----------------------------------------------------------
  let holder = ball.userData.heldBy ?? null;
  let ballSpeed = 0;
  let fumbled = 0;
  function updateCatch() {
    const now = ball.userData.heldBy ?? null;
    const speed = ball.userData.velocity.length();
    ball.getWorldPosition(at);
    if (now !== holder) {
      if (now && ballSpeed > 1.5) play('glove', 0.35 + ballSpeed / 14, at);      // 飛んできた球を捕った
      else if (!now && speed > 1.5) play('toss', 0.3 + speed / 16, at);           // 投げた
      holder = now;
    }
    const dropped = catchStats()?.fumbled ?? 0;
    if (dropped > fumbled) play('glove', 0.4, at);                                // 手に当てて、こぼした
    fumbled = dropped;
    ballSpeed = speed;
  }

  // --- 遊具 -------------------------------------------------------------------
  let tilt = { end: true, omega: 0 };
  function updateSeesaw() {
    const { angle, omega } = seesaw.state;
    const end = Math.abs(angle) >= seesaw.maxAngle - 1e-3;
    seesaw.group.getWorldPosition(at);
    at.y += 0.6;
    if (tilt.end && !end && Math.abs(omega) > 0.3) play('seesawCreak', 0.5 + 0.3 * Math.abs(omega), at);
    else if (!tilt.end && !end && angle * tilt.angle < 0 && Math.abs(omega) > 0.2) play('seesawCreak', 0.35, at);
    if (end && !tilt.end && Math.abs(tilt.omega) > 0.05) {
      if (angle < 0) { seesaw.eye(at); at.y -= 0.8; } else seesaw.girlSeat(at);
      play('seesawLand', 0.25 + 0.75 * Math.min(1, Math.abs(tilt.omega) / 1.35), at);
    }
    tilt = { end, omega, angle };
  }

  const swingWind = createLoop('wind');
  const swings = [{ of: 'player', omega: 0 }, { of: 'girl', omega: 0 }];
  function updateBuranko(on) {
    for (const s of swings) {
      const { omega, amplitude } = buranko[s.of];
      if (omega * s.omega < 0 && amplitude > 0.12) {
        (s.of === 'player' ? buranko.eye(at) : buranko.girlSeat(at));
        at.y += s.of === 'player' ? 0.6 : 1.3;
        play(omega > 0 ? 'chainOut' : 'chainBack', 0.25 + 0.6 * Math.min(1, amplitude / 0.9), at);
      }
      if (omega) s.omega = omega;
    }
    // 頬に当たる風。真下がいちばん速い
    const v = on ? Math.min(1, Math.abs(buranko.player.omega * 1.9) / 4) : 0;
    swingWind.set(0.1 * v ** 1.6, 300 + 700 * v);
  }

  const ferrisWind = createLoop('wind');
  let ferrisPhase = 'idle';
  let ferrisCreakIn = 2;
  let clock = 0;
  function updateFerris(dt) {
    clock += dt;
    const { phase } = ferris.state;
    const aboard = ferris.riding;
    if (phase !== ferrisPhase) {
      if (aboard) play('latch', 0.8, ferris.eye(at));       // 戸が開く・閉まる
      ferrisPhase = phase;
    }
    const turning = aboard && phase === 'riding';
    if (turning && (ferrisCreakIn -= dt) < 0) {
      ferris.eye(at);
      at.y += 1.2;                                          // 頭の上の吊り軸
      play('ferrisCreak', 0.45 + Math.random() * 0.45, at);
      ferrisCreakIn = 3 + Math.random() * 5;
    }
    // 高いほど風が通る。2 つの周期で強まったり弱まったりする
    const high = turning ? Math.min(1, Math.max(0, ferris.height) / 24) : 0;
    const gust = 0.7 + 0.2 * Math.sin(clock * 0.9) + 0.1 * Math.sin(clock * 2.3);
    ferrisWind.set(0.075 * high * gust, 280 + 420 * high * gust);
  }

  // --- 女の子の足音 -------------------------------------------------------------
  const steps = createFootsteps({ volume: 0.42, muted: mutedSteps });
  const STEP = { reach: 3.5, far: 22 };
  let lastStep = null;
  function updateSteps() {
    const { body } = character;
    // 位相が π 進むごとに 1 歩（character.js の footPlan：左足は偶数、右足は奇数で地面に着く）
    const n = Math.floor(body.walkPhase / Math.PI);
    const landed = lastStep !== null && n !== lastStep;
    lastStep = n;
    const gait = body.gait;
    if (!landed || gait < 0.15) return;
    character.group.getWorldPosition(at);
    const level = heard(at, STEP);
    if (level < 0.02) return;
    steps.setSurface(surfaceAt(at.x, at.z));
    // 左右だけでは前と後ろが同じに聞こえるので、後ろの音は、耳のうしろに隠れるぶん、こもらせる
    const dx = at.x - ear.x;
    const dz = at.z - ear.z;
    const length = Math.hypot(dx, dz) * Math.hypot(forward.x, forward.z);
    const behind = length > 0.05 ? Math.max(0, -(dx * forward.x + dz * forward.z) / length) : 0;
    steps.step(gait, { position: at, level, behind });
  }

  return {
    /** 毎フレーム、女の子と遊びを動かしたあとで呼ぶ */
    update(dt, camera) {
      camera.getWorldPosition(ear);
      camera.getWorldDirection(forward);
      updateFishing(dt);
      updateGolf(dt);
      updateCatch();
      updateSeesaw();
      updateBuranko(riding().buranko);
      updateFerris(dt);
      updateSteps();
    },
    /** 小物が地面に落ちた。speed は落ちた速さ（m/s） */
    thud(position, speed) {
      const ground = surfaceAt(position.x, position.z);
      play(`${ground}Thud`, Math.min(1, speed / 6), position);
    },
    /** 検証用 */
    get counts() { return { ...counts, steps: steps.steps }; },
    get loops() { return { reel: reel.playing, girlReel: girlReel.playing, roll: rolls.some((r) => r.loop.playing), swingWind: swingWind.playing, ferrisWind: ferrisWind.playing }; },
  };
}

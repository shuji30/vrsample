import { CARS } from './cardynamics.js';

/**
 * 乗り物ごとのエンジン音の表と、その合成（音のアップグレード計画書 2-1）。
 *
 * エンジンの高さは、1 秒に何回爆発するかで決まる（回転数 ÷ 60 × 気筒数。4 ストロークは 2 回転に 1 回なので、その半分）。
 * ただ、気筒ごとに少しずつ強さが違うので、ひと回り（全部の気筒が 1 回ずつ爆発するあいだ）の低い音も混ざる。
 * これが「ドロドロ」「ザラザラ」した感じになる。そこで、ひと回りを基本の高さにした波形を作り、
 * 爆発の回数に当たる倍音を強く、そのあいだの倍音（uneven）を弱く入れる。
 *
 *   波形 → こもり（ローパス。回すほど・踏むほど明るく）→ 響き（body。排気管や船体の鳴り）→ 大きさ
 *   雑音（吸気・プロペラ・水）→ 帯域 → きざみ（爆発に合わせて強弱）→ 大きさ
 *
 * 各項目：
 *   rpm      [アイドリング, いちばん回したとき]。乗り物の rpm01（0〜1）をこのあいだに当てはめる
 *   cylinders / strokes  気筒数 / 2 か 4 ストローク
 *   tilt     高い倍音の減り方（大きいほど丸い音）
 *   uneven   気筒ごとのばらつき（0〜1。大きいほど荒い）
 *   cut      こもり（Hz）：[アイドリング, いちばん回したとき]
 *   body     [響く高さ（Hz）, 強さ（dB）, 鋭さ]
 *   noise    { level 大きさ, freq [低回転, 高回転]（Hz）, q 帯域の鋭さ, chop きざみの深さ（0〜1） }
 *   wobble   高さの揺れ（セント）。アイドリングで大きく、回すと小さい
 *   level    大きさ：[アイドリング, 踏んだぶん, 回したぶん]（足して 1）
 *   loud     全体の大きさ（聞いた感じがそろうように合わせた値）
 *   coast    アクセルを離して、回転が残っているあいだの音：{ growl 「ボボボ」の深さ（爆発の 1 回おきの強弱）, level 足す大きさ,
 *            pop はじける音の大きさ（全開のあとに離したときだけ。0 なら無し）, popHz はじける音の高さ }
 *   shift    変速の音（ギアのある車だけ）：{ cut 音が切れる秒数, pop つながるときの「バッ」の大きさ }
 */
export const ENGINES = {
  /** カート：軽くて高い、小さな 2 ストローク */
  kart: {
    rpm: [2400, 11000], cylinders: 1, strokes: 2, tilt: 0.55, uneven: 0, cut: [1700, 4400], body: [1500, 9, 1.5],
    noise: { level: 0.1, freq: [1400, 2600], q: 0.8, chop: 0.8 }, wobble: 22, level: [0.3, 0.42, 0.28], loud: 0.04,
    coast: { growl: 0.6, level: 0.08, pop: 0, popHz: 0 },
  },
  /** ポケバイ：カートよりさらに小さく、細く高い */
  bike: {
    rpm: [3000, 14500], cylinders: 1, strokes: 2, tilt: 0.45, uneven: 0, cut: [2200, 5000], body: [2500, 10, 2],
    noise: { level: 0.08, freq: [2000, 3400], q: 1, chop: 0.8 }, wobble: 28, level: [0.3, 0.42, 0.28], loud: 0.03,
    coast: { growl: 0.6, level: 0.08, pop: 0, popHz: 0 },
  },
  /** GT3 風の車：6 気筒。低い回転では太く荒く、回すほど鋭く高い */
  gt3: {
    rpm: [CARS.gt3.idle, CARS.gt3.redline], cylinders: 6, strokes: 4, tilt: 0.8, uneven: 0.34, cut: [520, 4200], body: [620, 6, 1.1],
    noise: { level: 0.14, freq: [700, 2400], q: 0.7, chop: 0.5 }, wobble: 12, level: [0.28, 0.4, 0.32], loud: 0.077,
    coast: { growl: 0.6, level: 0, pop: 6, popHz: 750 }, shift: { cut: CARS.gt3.shiftCut, pop: 7 },
  },
  /** カブリオレ：8 気筒。低くなめらか。ふつうに走るときは静かで、踏むと太く鳴る */
  cabriolet: {
    rpm: [CARS.cabriolet.idle, CARS.cabriolet.redline], cylinders: 8, strokes: 4, tilt: 1.35, uneven: 0.2, cut: [380, 1500], body: [140, 6, 0.9],
    noise: { level: 0.05, freq: [350, 1100], q: 0.6, chop: 0.3 }, wobble: 6, level: [0.26, 0.48, 0.26], loud: 0.06,
    coast: { growl: 0.35, level: 0.06, pop: 4, popHz: 320 }, shift: { cut: CARS.cabriolet.shiftCut, pop: 3.5 },
  },
  /** クルーザー：低くゆっくり回る、6 気筒のディーゼル（ガラガラした音は、きざみの深い雑音で） */
  cruiser: {
    rpm: [600, 3000], cylinders: 6, strokes: 4, tilt: 1.1, uneven: 0.42, cut: [380, 900], body: [150, 6, 1],
    noise: { level: 0.5, freq: [450, 750], q: 0.9, chop: 1 }, wobble: 14, level: [0.42, 0.3, 0.28], loud: 0.095,
    coast: { growl: 0.2, level: 0, pop: 0, popHz: 0 },
  },
  /** ジェットスキー：3 気筒のうなりと、水を噴き出す音（きざまない太い雑音） */
  jetski: {
    rpm: [1500, 7800], cylinders: 3, strokes: 4, tilt: 0.95, uneven: 0.25, cut: [500, 2000], body: [380, 7, 1.3],
    noise: { level: 0.75, freq: [700, 1900], q: 0.45, chop: 0.1 }, wobble: 16, level: [0.25, 0.4, 0.35], loud: 0.063,
    coast: { growl: 0.4, level: 0.04, pop: 0, popHz: 0 },
  },
  /** セスナ：4 気筒とプロペラ（2 枚羽根なので、風を切る回数は爆発の回数と同じ）。「ブーン」と一定 */
  cessna: {
    rpm: [650, 2700], cylinders: 4, strokes: 4, tilt: 0.7, uneven: 0.16, cut: [520, 1700], body: [300, 7, 1],
    noise: { level: 0.5, freq: [400, 1100], q: 0.6, chop: 0.95 }, wobble: 5, level: [0.25, 0.5, 0.25], loud: 0.08,
    coast: { growl: 0.25, level: 0, pop: 0, popHz: 0 },
  },
};

const HARMONICS = 96;
const mix = ([a, b], k) => a + (b - a) * k;

/** ひと回り（全部の気筒が 1 回ずつ爆発するあいだ）が 1 秒に何回か */
export const cycleHz = (spec, rpm01) => mix(spec.rpm, rpm01) / 60 / (spec.strokes === 4 ? 2 : 1);

/** ひと回りぶんの波形。位相は決まった式でばらす（そろえると、とがった音になる。乱数だと、乗るたびに音が変わる） */
function engineWave(ctx, { cylinders, tilt, uneven }) {
  const real = new Float32Array(HARMONICS + 1);
  const imag = new Float32Array(HARMONICS + 1);
  for (let k = 1; k <= HARMONICS; k++) {
    const order = k / cylinders;                 // 爆発の回数の何倍か
    const fires = k % cylinders === 0;
    const amp = (fires ? 1 : uneven * (0.6 + 0.4 * Math.sin(k * 2.4))) / Math.max(order, 0.5) ** tilt;
    const phase = k * k * 1.7;
    real[k] = amp * Math.cos(phase);
    imag[k] = amp * Math.sin(phase);
  }
  return ctx.createPeriodicWave(real, imag);
}

/**
 * エンジン 1 つぶんの音。ctx は AudioContext（オフラインでもよい）、noise は 1 秒以上の雑音。
 * @returns {{ update(rpm: number, throttle: number, options?: { gear?: number, at?: number }): void, stop(): void }}
 *   rpm・throttle は 0〜1。gear を渡すと、1 段変わったときに変速の音を出す
 */
export function createEngineVoice(ctx, destination, spec, noise) {
  const out = ctx.createGain();
  out.gain.value = 0;
  out.connect(destination);

  const osc = ctx.createOscillator();
  osc.setPeriodicWave(engineWave(ctx, spec));
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass';
  low.Q.value = 0.6;
  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  [body.frequency.value, body.gain.value, body.Q.value] = spec.body;
  // gate：変速のあいだ音を切る。lump：アクセルを離したとき、爆発の 1 回おきに強弱を付ける
  const gate = ctx.createGain();
  const lump = ctx.createGain();
  osc.connect(low).connect(body).connect(lump).connect(gate).connect(out);
  const half = ctx.createOscillator();
  const lumpDepth = ctx.createGain();
  lumpDepth.gain.value = 0;
  half.connect(lumpDepth).connect(lump.gain);
  // はじける音は、エンジンの大きさ（離すと小さくなる）に左右されないよう、別に出す
  const bangs = ctx.createGain();
  bangs.gain.value = spec.loud;
  bangs.connect(destination);

  // 雑音。chop のぶんだけ、爆発に合わせて強弱を付ける（1 - chop を中心に、± chop で振る）
  const hiss = ctx.createBufferSource();
  hiss.buffer = noise;
  hiss.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = spec.noise.q;
  const hissGain = ctx.createGain();
  hissGain.gain.value = spec.noise.level * (1 - spec.noise.chop * 0.5);
  const beat = ctx.createOscillator();
  const beatDepth = ctx.createGain();
  beatDepth.gain.value = spec.noise.level * spec.noise.chop * 0.5;
  beat.connect(beatDepth).connect(hissGain.gain);
  hiss.connect(band).connect(hissGain).connect(gate);

  /** 短くはじける音 1 つ（排気管の中で、燃え残りが燃える） */
  function bang(strength, hz, at) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = hz * (0.7 + Math.random() * 0.7);
    filter.Q.value = 0.9;
    const envelope = ctx.createGain();
    const length = 0.09 + Math.random() * 0.08;   // -60dB まで。耳に残るのは、この 3 分の 1 ほど
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(strength, at + 0.002);
    envelope.gain.exponentialRampToValueAtTime(strength * 0.001, at + length);
    source.connect(filter).connect(envelope).connect(bangs);
    source.start(at, Math.random() * (noise.duration - 0.2));
    source.stop(at + length + 0.01);
  }

  // アクセルを離したとき：踏んで回したぶん（heat）だけ、そのあと 1〜2 秒はじける
  let heat = 0;
  let lastAt = null;
  let nextBang = 0;
  function crackle(r, t, off, at) {
    const dt = lastAt === null ? 0 : Math.max(0, at - lastAt);
    lastAt = at;
    if (t > 0.5) heat = Math.min(1, heat + dt * 1.5 * r);
    else heat *= Math.exp(-dt / 0.7);
    const { pop, popHz } = spec.coast;
    if (!pop || off < 0.3 || r < 0.35 || heat < 0.12 || at < nextBang) return;
    bang(pop * heat * (0.4 + Math.random() * 0.6), popHz, at);
    nextBang = at + 0.03 + (Math.random() * 0.16) / (0.4 + heat);
  }

  // 変速：上げるときは、切れてから「バッ」とつながる。下げるときは、切れてから一瞬あおる
  let gear = null;
  function shift(up, r, at) {
    const { cut, pop } = spec.shift;
    const back = at + cut;
    gate.gain.cancelScheduledValues(at);
    gate.gain.setTargetAtTime(up ? 0.08 : 0.3, at, 0.01);
    if (up) gate.gain.setTargetAtTime(1, back, 0.012);
    else {
      gate.gain.setTargetAtTime(1.35, back, 0.02);
      gate.gain.setTargetAtTime(1, back + 0.1, 0.05);
    }
    bang(pop * (up ? 1 : 0.6) * (0.3 + 0.7 * r), spec.coast.popHz * 0.8, back);
  }

  const set = (rpm, throttle, at, glide) => {
    const r = Math.min(1, Math.max(0, rpm));
    const t = Math.min(1, Math.max(0, throttle));
    const to = glide ? (param, v, tc) => param.setTargetAtTime(v, at, tc) : (param, v) => { param.value = v; };
    const f = cycleHz(spec, r);
    to(osc.frequency, f, 0.05);
    to(beat.frequency, f * spec.cylinders, 0.05);
    to(half.frequency, (f * spec.cylinders) / 2, 0.05);
    // 離しているあいだ（off）：回転が残っているほど強い。アイドリングでは 0
    const off = Math.max(0, 1 - t * 5) * Math.min(1, Math.max(0, (r - 0.12) / 0.3));
    to(lumpDepth.gain, off * spec.coast.growl, 0.06);
    to(low.frequency, mix(spec.cut, r) * (0.6 + 0.4 * t - 0.12 * off), 0.06);
    to(band.frequency, mix(spec.noise.freq, r), 0.08);
    const [idle, load, rev] = spec.level;
    if (glide) to(out.gain, spec.loud * (idle + load * t + rev * r + off * spec.coast.level), 0.08);
    // 回転の揺れ：アイドリングでばらつき、回すとそろう
    if (glide) to(osc.detune, (Math.random() * 2 - 1) * spec.wobble * (1 - 0.8 * r), 0.05);
    if (glide) crackle(r, t, off, at);
  };
  set(0, 0, 0, false);
  osc.start();
  beat.start();
  half.start();
  hiss.start(0, Math.random() * noise.duration);

  return {
    update(rpm, throttle, { gear: now = null, at = ctx.currentTime } = {}) {
      // 2 段以上いちどに変わるのは、車を置き直したとき。変速ではないので鳴らさない
      if (spec.shift && now !== null && gear !== null && Math.abs(now - gear) === 1) shift(now > gear, Math.min(1, Math.max(0, rpm)), at);
      gear = now;
      set(rpm, throttle, at, true);
    },
    /** 0.1 秒ほどで消して、片付ける */
    stop() {
      for (const g of [out, bangs]) g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      const end = ctx.currentTime + 0.7;
      for (const source of [osc, beat, half, hiss]) source.stop(end);
      osc.onended = () => { out.disconnect(); bangs.disconnect(); };
    },
  };
}

/** 雑音（2 秒）。使い回す */
export function engineNoise(ctx) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

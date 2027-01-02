/**
 * BGM の生楽器の音色。録音は使わず、楽器が鳴るしくみを計算して 1 音ずつ波形にする（music.js が並べて鳴らす）。
 *
 *   ピアノ       … 弦の倍音（硬い弦なので、上の倍音ほど少し高くずれる）を 1 つずつ足す。高い倍音ほど早く消え、
 *                   はじめは速く、あとはゆっくり減る。1 音に 2 本の弦がわずかにずれて張ってあり、うなる。ハンマーの「コッ」も
 *   ギター       … はじいた弦（輪にした雑音が回るうちに丸くなる。Karplus-Strong）と、胴の鳴り
 *   コントラバス … 同じ弦の計算を、低く、柔らかく
 *   弦楽         … 7 人ぶんの弓の音。揺らし方（ビブラート）と出だしが、ひとりずつ違う
 *
 * 全部で 1 秒ほどかかるので、画面を止めないように別のスレッドで計算する（このファイルを Worker としても読む）。
 */

/** 波形の細かさ。12kHz より上は要らない楽器ばかりなので、少し粗くしてメモリーを減らす */
export const SAMPLE_RATE = 32000;
const TAU = Math.PI * 2;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** 決まった順の乱数（毎回同じ音色になるように） */
function seeded(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/** 鳴りやすい高さを 1 つ持つフィルター（楽器の胴）。x を通して、足す分を返す */
function resonator(frequency, width) {
  const r = Math.exp((-Math.PI * width) / SAMPLE_RATE);
  const a = 2 * r * Math.cos((TAU * frequency) / SAMPLE_RATE);
  const b = -r * r;
  const g = 1 - r;
  let y1 = 0;
  let y2 = 0;
  return (x) => { const y = g * x + a * y1 + b * y2; y2 = y1; y1 = y; return y; };
}

function finish(channels, peak = 0.9) {
  let top = 0;
  for (const c of channels) for (const v of c) top = Math.max(top, Math.abs(v));
  const n = channels[0].length;
  const fade = Math.floor(SAMPLE_RATE * 0.08);
  for (const c of channels) for (let i = 0; i < n; i++) c[i] *= (peak / (top || 1)) * Math.min(1, (n - i) / fade);
  return channels;
}

function piano(midi) {
  const random = seeded(midi);
  const n = Math.floor(SAMPLE_RATE * 4);
  const out = [new Float32Array(n), new Float32Array(n)];
  const f0 = hz(midi);
  const stiff = 0.00035 * 2 ** ((midi - 60) / 9);
  for (let k = 1; k <= 26; k++) {
    const f = f0 * k * Math.sqrt(1 + stiff * k * k);
    if (f > 11000) break;
    // ハンマーは弦の 1/8 の所をたたくので、8 の倍数の倍音は出ない
    const level = (Math.abs(Math.sin((Math.PI * k) / 8.1)) + 0.03) * k ** -1.15 * Math.exp(-f / 3800);
    const quick = (1.5 * 2 ** ((60 - midi) / 16)) / (1 + 0.28 * (k - 1) + (f / 5200) ** 2);
    for (let string = 0; string < 2; string++) {
      const cents = (string ? 1 : -1) * (0.35 + random() * 0.4);
      const w = (TAU * f * 2 ** (cents / 1200)) / SAMPLE_RATE;
      const phase = random() * 0.6;
      // 回転の漸化式で正弦波を作る（1 点ごとに sin を呼ばない）
      const c = 2 * Math.cos(w);
      let s0 = Math.sin(phase - w);
      let s1 = Math.sin(phase);
      let fast = level * 0.78;
      let slow = level * 0.22;
      const dFast = Math.exp(-1 / (quick * SAMPLE_RATE));
      const dSlow = Math.exp(-1 / (quick * 4.2 * SAMPLE_RATE));
      const pan = 0.5 + (string ? 0.16 : -0.16) + (random() - 0.5) * 0.16;
      for (let i = 0; i < n; i++) {
        const v = s1 * (fast + slow);
        out[0][i] += v * (1 - pan);
        out[1][i] += v * pan;
        const s2 = c * s1 - s0; s0 = s1; s1 = s2;
        fast *= dFast; slow *= dSlow;
      }
    }
  }
  // 立ち上がりはハンマーが弦に触れている 2ms ほど。木の鍵盤と響板の「コッ」を重ねる
  const board = [resonator(190, 60), resonator(420, 120), resonator(1100, 500)];
  const rise = SAMPLE_RATE * 0.0022;
  let loud = 0;
  for (let i = 0; i < 3000; i++) loud = Math.max(loud, Math.abs(out[0][i]));
  for (let i = 0; i < SAMPLE_RATE * 0.12; i++) {
    const t = i / SAMPLE_RATE;
    const click = (random() * 2 - 1) * Math.exp(-t / 0.006);
    const knock = (board[0](click) * 2.4 + board[1](click) * 1.5 + board[2](click) * 0.8) * loud * 0.55;
    const up = Math.min(1, i / rise);
    out[0][i] = out[0][i] * up + knock;
    out[1][i] = out[1][i] * up + knock * 0.9;
  }
  return finish(out);
}

/**
 * はじいた弦。bright は出だしの明るさ（0〜1）、sustain は基音が 1/1000 になるまでの秒、pick は弦のどこをはじくか
 */
function pluck(midi, { seconds, bright, damp, sustain, pick, body, direct, thumb }) {
  const random = seeded(midi * 7 + Math.round(seconds * 10));
  const n = Math.floor(SAMPLE_RATE * seconds);
  const out = new Float32Array(n);
  const period = SAMPLE_RATE / hz(midi);
  // 輪の中のフィルター（隣との平均）の遅れを引いた長さ。小数の分は全域通過フィルターで合わせる
  const loop = period - damp;
  let whole = Math.floor(loop);
  let part = loop - whole;
  if (part < 0.1) { whole -= 1; part += 1; }
  const allpass = (1 - part) / (1 + part);
  const line = new Float32Array(whole);
  let soft = 0;
  const raw = new Float32Array(whole);
  for (let i = 0; i < whole; i++) { soft += bright * (random() * 2 - 1 - soft); raw[i] = soft; }
  const mean = raw.reduce((a, v) => a + v, 0) / whole;
  const gap = Math.max(1, Math.round(whole * pick));
  for (let i = 0; i < whole; i++) line[i] = raw[i] - mean - (raw[(i - gap + whole) % whole] - mean) * 0.85;
  const keep = 10 ** ((-3 * period) / (SAMPLE_RATE * sustain));
  const bodies = body.map(([f, w, g]) => [resonator(f, w), g]);
  let last = 0;
  let apX = 0;
  let apY = 0;
  for (let i = 0, p = 0; i < n; i++) {
    const x = line[p];
    const y = ((1 - damp) * x + damp * last) * keep;
    last = x;
    const z = allpass * y + apX - allpass * apY;
    apX = y; apY = z;
    line[p] = z;
    p = p + 1 === whole ? 0 : p + 1;
    const t = i / SAMPLE_RATE;
    // 指が弦を離れるときの、小さな音
    const touch = t < 0.03 ? (random() * 2 - 1) * Math.exp(-t / 0.004) * thumb : 0;
    let v = x * direct;
    for (const [r, g] of bodies) v += r(x + touch) * g;
    out[i] = (v + touch * 0.12) * Math.min(1, i / 40);
  }
  return finish([out]);
}
const guitar = (midi) => pluck(midi, { seconds: 3, bright: 0.42, damp: 0.42, sustain: 4.2 * 2 ** ((52 - midi) / 20), pick: 0.19, direct: 0.55, thumb: 0.5, body: [[102, 22, 2.2], [204, 34, 2], [390, 70, 1.1], [820, 200, 0.7]] });
const bass = (midi) => pluck(midi, { seconds: 2.6, bright: 0.16, damp: 0.5, sustain: 3.4, pick: 0.24, direct: 0.8, thumb: 0.7, body: [[62, 20, 1.6], [98, 24, 1.8], [205, 60, 1.2], [610, 260, 0.6]] });

/** 弦楽の合奏。1 人ずつ、のこぎり波に近い弓の音を作り、楽器の胴と、離れて聞く丸さを通す */
function strings(midi) {
  const random = seeded(midi * 13);
  const n = Math.floor(SAMPLE_RATE * 4.6);
  const out = [new Float32Array(n), new Float32Array(n)];
  const f0 = hz(midi);
  for (let player = 0; player < 7; player++) {
    const cents = (random() - 0.5) * 13;
    const rate = 4.7 + random() * 1.3;
    const depth = 5 + random() * 6;
    const late = random() * 0.14;
    const rise = 0.32 + random() * 0.25;
    const wander = random() * TAU;
    const pan = 0.12 + (0.76 * player) / 6;
    const level = 0.8 + random() * 0.4;
    const bodies = [[resonator(280, 70), 1.3], [resonator(460, 110), 1.1], [resonator(1050, 320), 0.9], [resonator(2500, 900), 0.45]];
    let phase = random();
    let soft = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      // ビブラートは、音が落ち着いてからかかる
      const vib = depth * Math.min(1, Math.max(0, (t - 0.35) / 0.6)) * Math.sin(TAU * rate * t + wander) + 2.5 * Math.sin(0.7 * t + wander);
      const step = (f0 * (1 + (cents + vib) * 0.000578)) / SAMPLE_RATE;
      phase += step;
      if (phase >= 1) phase -= 1;
      // 角の折り返し雑音を抑えたのこぎり波（polyBLEP）
      let saw = 2 * phase - 1;
      if (phase < step) { const q = phase / step; saw -= q + q - q * q - 1; } else if (phase > 1 - step) { const q = (phase - 1) / step; saw -= q * q + q + q + 1; }
      const bow = Math.min(1, Math.max(0, (t - late) / rise));
      const x = (saw + (random() * 2 - 1) * 0.05) * bow * bow * (3 - 2 * bow) * (1 + 0.06 * Math.sin(1.9 * t + wander)) * level;
      let v = x * 0.16;
      for (const [r, g] of bodies) v += r(x) * g;
      soft += 0.34 * (v - soft);
      out[0][i] += soft * Math.cos((pan * Math.PI) / 2);
      out[1][i] += soft * Math.sin((pan * Math.PI) / 2);
    }
  }
  return finish(out);
}

const MAKERS = { piano, guitar, bass, strings };
/** 波形にする高さ（MIDI 番号）。あいだの音は、近い高さの再生の速さを変えて鳴らす（半音 1 つまで） */
export const NOTES = {
  piano: [41, 44, 47, 50, 53, 56, 59, 62, 65, 68, 71, 74, 77, 80],
  guitar: [41, 44, 47, 50, 53, 56, 59, 62, 65, 68, 71, 74, 77],
  bass: [33, 36, 39, 42, 45, 48],
  strings: [50, 53, 56, 59, 62, 65],
};
const JOBS = Object.entries(NOTES).flatMap(([name, notes]) => notes.map((midi) => [name, midi]));

/**
 * 全部の音を作る。{ piano: [{ midi, channels: Float32Array[] }, …], … }
 * 別のスレッドが使えない環境では、1 音ずつ休みを入れながらここで作る
 */
export function renderInstruments() {
  const bank = Object.fromEntries(Object.keys(NOTES).map((name) => [name, []]));
  const inline = async () => {
    for (const notes of Object.values(bank)) notes.length = 0;
    for (const [name, midi] of JOBS) { bank[name].push({ midi, channels: MAKERS[name](midi) }); await new Promise((r) => setTimeout(r, 30)); }
    return bank;
  };
  if (typeof Worker === 'undefined') return inline();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./instruments.js', import.meta.url), { type: 'module', name: 'instruments' });
    worker.onmessage = ({ data }) => {
      if (data === 'done') { worker.terminate(); resolve(bank); } else bank[data.name].push({ midi: data.midi, channels: data.channels });
    };
    worker.onerror = () => { worker.terminate(); reject(new Error('instruments worker')); };
    worker.postMessage('render');
  }).catch(inline);
}

// Worker として読まれたとき
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  globalThis.onmessage = () => {
    for (const [name, midi] of JOBS) {
      const channels = MAKERS[name](midi);
      globalThis.postMessage({ name, midi, channels }, channels.map((c) => c.buffer));
    }
    globalThis.postMessage('done');
  };
}

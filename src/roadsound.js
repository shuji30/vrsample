import { audioContext, bus } from './mixer.js';
import { sharedEngineNoise } from './audio.js';

/**
 * 自分の乗り物の、エンジンとタイヤ以外の音：風・縁石・芝・ぶつかった音・水（音のアップグレード計画書 2-4・2-5）。
 *
 *   風    … 雑音。速いほど大きく、高く。2 つの周期の揺れを重ねて、一定の「サー」にしない
 *   縁石  … 縞の並びを踏む「ダダダ」。速さ ÷ 縞の間隔が、1 秒に鳴る回数。乗った側から聞こえる
 *   芝    … 低い「ザザッ」。細かい凸凹で、不規則に揺れる
 *   衝突  … ドンという低い音と、つぶれる音。車は金属の鳴りが残る
 *   水    … 船体が水を切る「シャー」（流れ）、曲がるときに外側へ押し出す水しぶき、波が船体に当たる「バシャッ」
 *
 * 各項目（名前は engines.js の ENGINES と同じ）：
 *   wind   { level 大きさ（秒速 40m のとき）, freq [遅い, 速い]（Hz） }。屋根のある乗り物は小さく、こもらせる
 *   curb   縁石の縞の間隔（m）、curbLevel その大きさ。road が無い乗り物（船・飛行機）は、縁石・芝・衝突を鳴らさない
 *   rough  この速さ（m/s）で、縁石と芝の音がいちばん大きい
 *   crash  { full この速さ（m/s）で当たると、いちばん大きい, metal 金属の鳴り（0〜1）, thud 低い音の高さ（Hz） }
 *   water  船だけ：{ full この速さ（m/s）でいちばん大きい, flow 流れの大きさ, freq [遅い, 速い]（Hz）,
 *            spray 曲がるしぶきの大きさ, turn この強さ（曲がる速さ × 速さ）でいちばん大きい,
 *            slap 波が当たる音の大きさ, every [止まっているとき, 速いとき] の間隔（秒）, deep 当たる音の低さ（0〜1。大きい船ほど低い） }
 */
export const ROAD_SOUNDS = {
  kart: { wind: { level: 0.75, freq: [320, 1500] }, road: { curb: 0.28, curbLevel: 0.07, rough: 7, crash: { full: 7, metal: 0.25, thud: 105 } } },
  bike: { wind: { level: 0.75, freq: [320, 1500] }, road: { curb: 0.25, curbLevel: 0.06, rough: 6, crash: { full: 6, metal: 0.15, thud: 125 } } },
  gt3: { wind: { level: 0.065, freq: [180, 620] }, road: { curb: 0.9, curbLevel: 0.1, rough: 35, crash: { full: 18, metal: 1, thud: 62 } } },
  cabriolet: { wind: { level: 0.22, freq: [260, 1000] }, road: { curb: 0.9, curbLevel: 0.1, rough: 25, crash: { full: 16, metal: 0.8, thud: 58 } } },
  jetski: { wind: { level: 0.25, freq: [300, 1200] }, water: { full: 18, flow: 0.055, freq: [900, 2600], spray: 0.075, turn: 14, slap: 0.16, every: [2.6, 0.55], deep: 0.25 } },
  cruiser: { wind: { level: 0.35, freq: [260, 1000] }, water: { full: 10, flow: 0.13, freq: [320, 950], spray: 0.075, turn: 2.8, slap: 0.2, every: [3, 1.7], deep: 1 } },
  cessna: { wind: { level: 0.05, freq: [180, 620] } },
};

/** これより弱い当たり（m/s）は鳴らさない。壁に沿ってこすっているあいだ、鳴り続けないように */
const TOUCH = 0.8;
/** 続けて当たったときの間（秒）。これより短いあいだは、前より強い当たりだけ鳴らす */
const AGAIN = 0.35;

export function createRoadSound() {
  let spec = null;
  let nodes = null;
  let lastHit = { at: -Infinity, strength: 0 };
  let hits = 0;
  let nextSlap = 0;
  let slaps = 0;

  function build(context) {
    const now = context.currentTime;
    const out = context.createGain();
    out.connect(bus('ride'));
    const sources = [];
    const gain = (value, to) => { const g = context.createGain(); g.gain.value = value; g.connect(to); return g; };
    const filter = (type, frequency, q) => { const f = context.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = q; return f; };
    const oscillator = (type, frequency) => { const o = context.createOscillator(); o.type = type; o.frequency.value = frequency; o.start(now); sources.push(o); return o; };
    const hiss = context.createBufferSource();
    hiss.buffer = sharedEngineNoise(context);
    hiss.loop = true;
    hiss.start(now, Math.random());
    sources.push(hiss);

    // 風：level（速さで決まる）→ gust（揺れ。0.7 を中心に ±0.3）
    const gust = gain(0.7, out);
    const windLevel = gain(0, gust);
    const windBand = filter('bandpass', spec.wind.freq[0], 0.5);
    hiss.connect(windBand).connect(windLevel);
    oscillator('sine', 0.37).connect(gain(0.17, gust.gain));
    oscillator('sine', 1.13).connect(gain(0.13, gust.gain));
    if (spec.water) {
      // 流れとしぶきは、細かい雑音でゆらして、水らしく不ぞろいにする
      const ripple = filter('lowpass', 9, 0.7);
      hiss.connect(ripple);
      const layer = (q, to) => {
        const level = gain(0, to);
        const shake = gain(0.75, level);
        ripple.connect(gain(12, shake.gain));
        const band = filter('bandpass', spec.water.freq[0], q);
        hiss.connect(band).connect(shake);
        return { level, band };
      };
      const side = context.createStereoPanner?.() ?? null;
      side?.connect(out);
      return { out, sources, windLevel, windBand, flow: layer(0.6, out), spray: layer(0.45, side ?? out), side };
    }
    if (!spec.road) return { out, sources, windLevel, windBand };

    // 縁石：縞を踏む音。低い「ド」と、それに合わせて刻んだ雑音
    const pan = context.createStereoPanner?.() ?? null;
    pan?.connect(out);
    const curbLevel = gain(0, pan ?? out);
    const step = oscillator('sawtooth', 20);
    const low = filter('lowpass', 240, 0.8);
    step.connect(low).connect(gain(0.6, curbLevel));
    const chop = gain(0.5, curbLevel);
    step.connect(gain(0.5, chop.gain));
    const scrub = filter('bandpass', 620, 0.8);
    hiss.connect(scrub).connect(chop);

    // 芝：低い雑音を、ゆっくりした雑音で不規則に揺らす
    const grassLevel = gain(0, out);
    const flutter = gain(0.6, grassLevel);
    const bumps = filter('lowpass', 16, 0.7);
    hiss.connect(bumps).connect(gain(14, flutter.gain));
    const soil = filter('bandpass', 380, 0.5);
    hiss.connect(soil).connect(flutter);
    return { out, sources, windLevel, windBand, pan, curbLevel, step, grassLevel };
  }

  /** 波が船体に 1 回当たる。strength は 0〜1 */
  function slap(strength) {
    const context = audioContext();
    if (!context || !nodes) return;
    const { slap: loud, deep } = spec.water;
    const now = context.currentTime;
    const length = 0.16 + 0.22 * strength + 0.25 * deep * strength;
    const source = context.createBufferSource();
    source.buffer = sharedEngineNoise(context);
    // はじめは明るく、水が落ちるにつれてこもる
    const tone = context.createBiquadFilter();
    tone.type = 'lowpass';
    const top = (700 + 2300 * strength) * (1 - 0.45 * deep) * (0.8 + Math.random() * 0.4);
    tone.frequency.setValueAtTime(top, now);
    tone.frequency.exponentialRampToValueAtTime(top * 0.25, now + length);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(loud * strength, now + 0.012 + 0.025 * deep);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + length);
    const place = context.createStereoPanner?.() ?? null;
    if (place) { place.pan.value = (Math.random() * 2 - 1) * 0.45; place.connect(nodes.out); }
    source.connect(tone).connect(envelope).connect(place ?? nodes.out);
    source.start(now, Math.random());
    source.stop(now + length + 0.02);
  }

  /** 水の音。turn は曲がる速さ（rad/s。左が +） */
  function water(v, turn, now) {
    const w = spec.water;
    const k = Math.min(1, v / w.full);
    const hz = w.freq[0] + (w.freq[1] - w.freq[0]) * k;
    nodes.flow.level.gain.setTargetAtTime(w.flow * k ** 1.2, now, 0.15);
    nodes.flow.band.frequency.setTargetAtTime(hz, now, 0.2);
    const push = Math.min(1, (Math.abs(turn) * v) / w.turn);
    nodes.spray.level.gain.setTargetAtTime(w.spray * push ** 1.3, now, 0.12);
    nodes.spray.band.frequency.setTargetAtTime(hz * 1.35, now, 0.2);
    // 水は、曲がる外側へ飛ぶ（左へ曲がると右から）
    nodes.side?.pan.setTargetAtTime(0.65 * Math.sign(turn) * push, now, 0.1);
    if (now < nextSlap) return;
    // 乗ってすぐは鳴らさず、次の間隔から
    if (nextSlap) { slap((0.12 + 0.88 * k) * (0.6 + Math.random() * 0.4)); slaps++; }
    nextSlap = now + (w.every[0] + (w.every[1] - w.every[0]) * k) * (0.6 + Math.random() * 0.8);
  }

  /** 1 回ぶつかる。strength は 0〜1 */
  function crash(strength) {
    const context = audioContext();
    if (!context || !nodes) return;
    const { metal, thud } = spec.road.crash;
    const now = context.currentTime;
    const loud = 0.12 + 0.88 * strength;
    const play = (source, through, level, length) => {
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(level * loud, now + 0.004);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + length);
      (through ? source.connect(through) : source).connect(envelope).connect(nodes.out);
      if (source.buffer) source.start(now, Math.random()); else source.start(now);
      source.stop(now + length + 0.02);
    };
    const noise = () => { const s = context.createBufferSource(); s.buffer = sharedEngineNoise(context); return s; };
    const band = (type, hz, q) => { const f = context.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f; };
    const vary = 0.92 + Math.random() * 0.16;
    // ドン
    const drum = context.createOscillator();
    drum.frequency.setValueAtTime(thud * 1.9 * vary, now);
    drum.frequency.exponentialRampToValueAtTime(thud * vary, now + 0.07);
    play(drum, null, 0.34, 0.22 + 0.2 * strength);
    // つぶれる・こすれる
    play(noise(), band('lowpass', 500 + 1500 * strength, 0.5), 0.2, 0.1 + 0.16 * strength);
    // 金属の鳴り（倍音のそろわない 3 つ）
    for (const [hz, level, length] of [[410, 0.05, 0.5], [733, 0.035, 0.38], [1270, 0.022, 0.26]]) {
      const ring = context.createOscillator();
      ring.type = 'triangle';
      ring.frequency.value = hz * vary;
      play(ring, null, level * metal, length * (0.5 + 0.5 * strength));
    }
  }

  return {
    /** @param {string} kind ROAD_SOUNDS の名前。表に無い乗り物は鳴らさない */
    start(kind) {
      const context = audioContext();
      if (nodes || !context || !ROAD_SOUNDS[kind]) return;
      spec = ROAD_SOUNDS[kind];
      lastHit = { at: -Infinity, strength: 0 };
      nextSlap = 0;
      nodes = build(context);
    },
    /**
     * 毎フレーム呼ぶ
     * @param {object} t
     * @param {number} t.speed 速さ（m/s）
     * @param {boolean} t.onCurb 縁石に乗っている  @param {number} t.curb 乗っている側（1 = 左、-1 = 右、0 = 両方か不明）
     * @param {boolean} t.onGrass 芝に出ている
     * @param {number} t.hit このフレームで、壁やほかの車に当たった速さ（m/s。0 = 当たっていない）
     * @param {number} t.turn 曲がる速さ（rad/s。左が +。船のしぶきに使う）
     */
    update({ speed, onCurb = false, curb = 0, onGrass = false, hit = 0, turn = 0 }) {
      if (!nodes) return;
      const now = audioContext().currentTime;
      const v = Math.abs(speed);
      const k = Math.min(1.5, v / 40);
      nodes.windLevel.gain.setTargetAtTime(spec.wind.level * k ** 1.5, now, 0.15);
      const [slow, fast] = spec.wind.freq;
      nodes.windBand.frequency.setTargetAtTime(slow + (fast - slow) * Math.min(1, k), now, 0.2);
      if (spec.water) water(v, turn, now);
      if (!spec.road) return;
      const { rough, curbLevel, crash: c } = spec.road;
      const level = Math.min(1, v / rough) ** 0.7;
      const rolling = v > 0.4;
      nodes.step.frequency.setTargetAtTime(Math.min(70, Math.max(6, v / spec.road.curb)), now, 0.03);
      nodes.curbLevel.gain.setTargetAtTime(onCurb && rolling ? curbLevel * level : 0, now, 0.025);
      nodes.pan?.pan.setTargetAtTime(-0.6 * Math.sign(curb), now, 0.03);
      nodes.grassLevel.gain.setTargetAtTime(onGrass && rolling ? 0.16 * level : 0, now, 0.05);
      if (hit > TOUCH) {
        const strength = Math.min(1, (hit - TOUCH) / (c.full - TOUCH));
        if (now - lastHit.at > AGAIN || strength > lastHit.strength * 1.3) {
          crash(strength);
          hits++;
          lastHit = { at: now, strength };
        }
      }
    },
    stop() {
      if (!nodes) return;
      const { out, sources } = nodes;
      nodes = null;
      const now = audioContext().currentTime;
      out.gain.setTargetAtTime(0, now, 0.08);
      for (const s of sources) s.stop(now + 0.6);
      sources[0].onended = () => out.disconnect();
    },
    /** いまの大きさと、ぶつかった音・波の音を鳴らした回数（検証用） */
    get levels() { return nodes ? { wind: nodes.windLevel.gain.value, curb: nodes.curbLevel?.gain.value ?? 0, grass: nodes.grassLevel?.gain.value ?? 0, pan: (nodes.pan ?? nodes.side)?.pan.value ?? 0, flow: nodes.flow?.level.gain.value ?? 0, spray: nodes.spray?.level.gain.value ?? 0, slaps, hits, strength: lastHit.strength } : null; },
  };
}

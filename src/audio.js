import { audioContext, bus, spatial, resume } from './mixer.js';
import { ENGINES, createEngineVoice, engineNoise } from './engines.js';

/**
 * 足音の合成。
 *
 * 外部アセットを持たない方針なので、音もコードで作る。木の床を踏んだ音は
 * ざっくり 3 つの成分でできている。
 *
 * 1. 打撃  … 低い正弦波の一撃。床板そのものが鳴る「ドッ」
 * 2. 減衰ノイズ … ローパスした広帯域ノイズ。靴底と板が当たる「タッ」
 * 3. 擦れ  … 高めの帯域をごく小さく。重心が移るときの「シュッ」
 *
 * これを 1 歩ごとに少しずつ変えて鳴らす。まったく同じ音が続くと、
 * 逆に「録音を貼っている」感じになって不自然になる。
 */

const NOISE_SECONDS = 0.4;

export function createFootsteps({ muted = false, volume = 0.5 } = {}) {
  let context = null;
  let noiseBuffer = null;
  let master = null;
  /** いま鳴らす 1 歩の出口。位置のある足音（女の子）は、その向きの PannerNode へ */
  let out = null;

  /** AudioContext はユーザー操作のあとでないと鳴らないので、最初の 1 歩で作る。 */
  function ensureContext() {
    if (context) return context;
    context = audioContext();
    if (!context) return null;
    master = context.createGain();
    master.gain.value = volume;
    master.connect(bus('sfx'));

    // ホワイトノイズは 1 本作って使い回す。毎回作ると歩くたびに GC が走る。
    noiseBuffer = context.createBuffer(1, Math.floor(context.sampleRate * NOISE_SECONDS), context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    return context;
  }

  /** 減衰するノイズを 1 発鳴らす。 */
  function burst(now, { type, frequency, Q, gain, attack, decay, offset = 0 }) {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    // 毎回違うところから読むと、同じ音の繰り返しに聞こえない
    source.playbackRate.value = 0.9 + Math.random() * 0.25;

    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = Q;

    const envelope = context.createGain();
    const start = now + offset;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);

    source.connect(filter).connect(envelope).connect(out);
    source.start(start, Math.random() * (NOISE_SECONDS - 0.2));
    source.stop(start + attack + decay + 0.02);
  }

  /** 床板が鳴る低い一撃。 */
  function thump(now, { frequency, gain, decay }) {
    const oscillator = context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, now);
    // わずかに下がると「詰まった」打撃に聞こえる
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.7, now + decay);

    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(gain, now + 0.005);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    oscillator.connect(envelope).connect(out);
    oscillator.start(now);
    oscillator.stop(now + decay + 0.02);
  }

  /**
   * 1 歩ぶん鳴らす。
   * @param {number} [intensity] 0〜1。歩く速さに応じて小さくする
   */
  /** 足もとの地面。world.surfaceAt の値を main.js が毎フレーム入れる */
  let surface = 'wood';
  /** 左右の足。1 歩ごとに入れ替えて、音量 ±6%・高さ ±3%・間合い ±10ms をずらす */
  let foot = 1;
  let steps = 0;

  /**
   * 1 歩ぶん鳴らす。地面ごとに作りを変える。
   *   wood（家の中・桟橋）：低い打撃と、こもったノイズ（板が鳴る）
   *   grass：打撃はごく弱く、高めのノイズを 2 発（草を踏んで、戻る）
   *   sand：打撃なし。立ち上がりの遅いこもったノイズ（沈む）と、細かい粒の音
   *   stone（舗装）：硬く短い打撃と、「カッ」
   * @param {number} [intensity] 0〜1
   * @param {{ position: {x,y,z}, level: number, behind: number } | null} [place] ほかの人の足音。鳴る所・距離での大きさ（0〜1）・
   *   聞く人の後ろにいる度合い（0〜1。後ろほどこもらせる）
   */
  function step(intensity = 1, place = null) {
    if (muted || !ensureContext()) return;
    // VR の最中は画面の操作のイベントが無いので、止められたあとはここで再開を試みる
    resume();
    if (context.state !== 'running') return;

    out = master;
    if (place) {
      out = context.createGain();
      out.gain.value = volume * place.level;
      const shade = context.createBiquadFilter();
      shade.type = 'lowpass';
      shade.frequency.value = 9000 * (0.11 ** place.behind);
      out.connect(shade).connect(spatial(place.position).node);
    }

    foot = -foot;
    steps++;
    const now = context.currentTime + 0.01 + foot * 0.01;
    const strength = Math.max(0.15, Math.min(1, intensity));
    const variation = (0.85 + Math.random() * 0.3) * (1 + foot * 0.06);
    const pitch = 1 + foot * 0.03;

    if (surface === 'grass') {
      thump(now, { frequency: 60 * pitch, gain: 0.08 * strength * variation, decay: 0.06 });
      for (const offset of [0, 0.03]) {
        burst(now, { type: 'bandpass', frequency: (2300 + Math.random() * 600) * pitch, Q: 0.5, gain: 0.28 * strength * variation * (offset ? 0.6 : 1), attack: 0.006, decay: 0.11, offset });
      }
      return;
    }
    if (surface === 'sand') {
      burst(now, { type: 'lowpass', frequency: (850 + Math.random() * 150) * pitch, Q: 0.7, gain: 0.45 * strength * variation, attack: 0.015, decay: 0.165 });
      burst(now, { type: 'bandpass', frequency: 3500 * pitch, Q: 0.9, gain: 0.12 * strength, attack: 0.01, decay: 0.09, offset: 0.02 });
      return;
    }
    if (surface === 'stone') {
      thump(now, { frequency: 140 * pitch, gain: 0.25 * strength * variation, decay: 0.04 });
      // highpass だと 6kHz より上が多く耳ざわりなので、帯域を絞る
      burst(now, { type: 'bandpass', frequency: 2600 * pitch, Q: 1.0, gain: 0.3 * strength * variation, attack: 0.002, decay: 0.03 });
      return;
    }

    thump(now, {
      frequency: (78 + Math.random() * 26) * pitch,
      gain: 0.36 * strength * variation,
      decay: 0.075 + Math.random() * 0.03,
    });

    burst(now, {
      type: 'lowpass',
      frequency: (620 + Math.random() * 380) * pitch,
      Q: 1.1,
      gain: 0.30 * strength * variation,
      attack: 0.003,
      decay: 0.085 + Math.random() * 0.04,
    });

    // 擦れはごく小さく、わずかに遅らせる。重心が移る間合いが出る
    burst(now, {
      type: 'bandpass',
      frequency: 2600 + Math.random() * 1400,
      Q: 0.8,
      gain: 0.07 * strength,
      attack: 0.004,
      decay: 0.05 + Math.random() * 0.03,
      offset: 0.012 + Math.random() * 0.012,
    });
  }

  return {
    step,
    /** 足もとの地面：'wood' | 'grass' | 'sand' | 'stone' */
    setSurface(value) { surface = value; },
    get surface() { return surface; },
    /** 検証用：鳴らした歩数 */
    get steps() { return steps; },
    setMuted(value) { muted = value; },
    get muted() { return muted; },
  };
}

/**
 * 球が当たる音。ラケットで打った「ポコン」、弾んだ「トン」、ネットの「バサッ」。
 *
 * ラケットの音は、張った弦が鳴る 500〜600Hz あたりの短い響きと、フェルトの
 * 球がつぶれる「ポッ」というノイズの組み合わせ。足音と同じく、毎回少しずつ
 * 変えて鳴らす。AudioContext は最初に鳴らすときに作る（ユーザー操作のあと）。
 */
export function createImpactSound({ muted = false, volume = 0.6 } = {}) {
  let context = null;
  let master = null;
  let noiseBuffer = null;
  /** いま鳴らす音の出口。位置のある音は、その向きの PannerNode へ */
  let out = null;

  function ensureContext() {
    if (context) return context;
    context = audioContext();
    if (!context) return null;
    master = context.createGain();
    master.gain.value = volume;
    master.connect(bus('sfx'));
    out = master;
    noiseBuffer = context.createBuffer(1, Math.floor(context.sampleRate * 0.2), context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return context;
  }

  function tone(now, frequency, gain, decay, type = 'sine') {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.85, now + decay);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(gain, now + 0.002);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    oscillator.connect(envelope).connect(out);
    oscillator.start(now);
    oscillator.stop(now + decay + 0.02);
  }

  function noise(now, frequency, Q, gain, decay) {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = Q;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(gain, now + 0.002);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    source.connect(filter).connect(envelope).connect(out);
    source.start(now);
    source.stop(now + decay + 0.02);
  }

  /**
   * @param {'racket' | 'bounce' | 'net' | 'ballHit' | 'cushion' | 'pocket' | 'cue' | 'whaleBlow' | 'whaleSplash' | 'regIn' | 'bubbles' | 'ring' | 'ringGold' | 'ringDone'} kind
   * @param {number} strength 0〜1
   * @param {{x,y,z}} [position] 鳴った所。あれば、聞く人から見た向きに振り分ける（大きさは strength で決める）
   * @param {number} [pitch] 音の高さの倍率（ring だけ）
   */
  function play(kind, strength = 1, position = null, pitch = 1) {
    if (muted || strength < 0.02 || !ensureContext()) return;
    if (context.state === 'suspended') context.resume().catch(() => {});
    if (context.state !== 'running') return;
    out = master;
    const sp = position ? spatial(position) : null;
    if (sp) {
      out = context.createGain();
      out.gain.value = volume;
      out.connect(sp.node);
    } else if (kind === 'regIn' || kind === 'bubbles' || kind.startsWith('ring')) {
      // 自分の息は耳もとの音。水の中でも、外の音のようにはこもらせない
      out = context.createGain();
      out.gain.value = volume;
      out.connect(bus('near'));
    }
    const now = context.currentTime;
    const s = Math.min(1, strength);
    const vary = 0.92 + Math.random() * 0.16;
    if (kind === 'racket') {
      tone(now, 560 * vary, 0.35 * s, 0.09, 'triangle');
      tone(now, 1180 * vary, 0.12 * s, 0.05);
      noise(now, 1800 * vary, 1.2, 0.5 * s, 0.035);
    } else if (kind === 'bounce') {
      tone(now, 210 * vary, 0.3 * s, 0.07);
      noise(now, 900 * vary, 1.0, 0.25 * s, 0.03);
    } else if (kind === 'ballHit') {
      // ビリヤードの球どうし：硬くて高い「カチッ」（フェノール樹脂の球）
      tone(now, 2900 * vary, 0.28 * s, 0.035);
      tone(now, 4700 * vary, 0.1 * s, 0.02);
      noise(now, 5200 * vary, 2.5, 0.35 * s, 0.015);
    } else if (kind === 'cushion') {
      // クッション（ゴムと羅紗）：にぶい「トン」
      tone(now, 150 * vary, 0.3 * s, 0.06);
      noise(now, 600 * vary, 1.2, 0.18 * s, 0.03);
    } else if (kind === 'pocket') {
      // ポケットへ落ちる：「コトッ」と、奥で転がる「ゴロゴロ」
      tone(now, 330 * vary, 0.3 * s, 0.05, 'triangle');
      tone(now + 0.06, 180 * vary, 0.22 * s, 0.12);
      noise(now + 0.05, 380 * vary, 0.8, 0.2 * s, 0.25);
    } else if (kind === 'cue') {
      // キューの先（タップ）で手球を突く：短い「コッ」
      tone(now, 1100 * vary, 0.22 * s, 0.03, 'triangle');
      noise(now, 2600 * vary, 1.5, 0.3 * s, 0.02);
    } else if (kind === 'whaleBlow') {
      // クジラの潮吹き：「プシューッ」。息の音が 1.6 秒、はじめ強く、だんだん低く細く。胸にひびく低い音も少し
      const source = context.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.7;
      filter.frequency.setValueAtTime(1150 * vary, now);
      filter.frequency.exponentialRampToValueAtTime(380 * vary, now + 1.5);
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.exponentialRampToValueAtTime(0.9 * s, now + 0.06);
      envelope.gain.exponentialRampToValueAtTime(0.35 * s, now + 0.5);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
      source.connect(filter).connect(envelope).connect(out);
      source.start(now);
      source.stop(now + 1.7);
      tone(now, 70 * vary, 0.25 * s, 0.6);
    } else if (kind === 'regIn') {
      // レギュレーターで吸う：「シューッ」（高めの息の音が 1.3 秒）
      const source = context.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2600 * vary;
      filter.Q.value = 0.9;
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.exponentialRampToValueAtTime(0.18 * s, now + 0.35);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 1.3);
      source.connect(filter).connect(envelope).connect(out);
      source.start(now);
      source.stop(now + 1.4);
    } else if (kind === 'bubbles') {
      // 吐いた泡：「ぼこぼこ」（低い短い音がいくつも、少しずつ高く）
      for (let k = 0; k < 9; k++) {
        const t = now + k * (0.07 + Math.random() * 0.06);
        tone(t, (240 + Math.random() * 420) * vary, (0.1 + Math.random() * 0.08) * s, 0.06, 'sine');
      }
      noise(now, 500 * vary, 0.7, 0.12 * s, 0.6);
    } else if (kind.startsWith('ring')) {
      // バブルリングをくぐった：泡がはじける「ぽこっ」と、やわらかい鈴。金の輪と、ひと区切りは音を重ねて上がる
      tone(now, 420 * pitch, 0.16 * s, 0.07);
      tone(now + 0.05, 640 * pitch, 0.13 * s, 0.07);
      const notes = kind === 'ring' ? [784] : kind === 'ringGold' ? [784, 988, 1175] : [523, 659, 784, 1047];
      notes.forEach((f, k) => {
        tone(now + 0.08 + k * 0.1, f * pitch, 0.16 * s, 0.5);
        tone(now + 0.08 + k * 0.1, f * 2 * pitch, 0.05 * s, 0.3);
      });
    } else if (kind === 'whaleSplash') {
      // 大きな体が水に落ちる：「ザバーン」。低いどーんと、長く続く水の音
      const source = context.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400 * vary, now);
      filter.frequency.exponentialRampToValueAtTime(500 * vary, now + 1.8);
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.exponentialRampToValueAtTime(1.0 * s, now + 0.03);
      envelope.gain.exponentialRampToValueAtTime(0.25 * s, now + 0.6);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 2.0);
      source.connect(filter).connect(envelope).connect(out);
      source.start(now);
      source.stop(now + 2.1);
      tone(now, 55 * vary, 0.5 * s, 0.9);
    } else {
      noise(now, 700 * vary, 0.6, 0.3 * s, 0.12);
    }
  }

  return {
    play,
    setMuted(value) { muted = value; },
  };
}

/** エンジン音の雑音。AudioContext は 1 つだけなので、1 度作ったら使い回す */
let engineHiss = null;
export const sharedEngineNoise = (context) => (engineHiss ??= engineNoise(context));

/** 乗り物のエンジン音。音色は乗り物ごとの表（engines.js の ENGINES）で決まる */
export function createEngineSound() {
  let voice = null;

  return {
    /** @param {string} kind ENGINES の名前。知らない名前なら 'kart' */
    start(kind = 'kart') {
      const context = audioContext();
      if (voice || !context) return;
      voice = createEngineVoice(context, bus('ride'), ENGINES[kind] ?? ENGINES.kart, sharedEngineNoise(context));
    },
    /** @param {number} rpm 0..1  @param {number} throttle 0..1  @param {number | null} gear ギアのある車だけ（変速の音） */
    update(rpm, throttle, gear = null) { voice?.update(rpm, throttle, { gear }); },
    stop() {
      voice?.stop();
      voice = null;
    },
  };
}

/**
 * ほかの車（女の子のカートと GT3）のエンジン音。車のいる向きから聞こえ、離れるほど小さくなる。
 * 音色はプレイヤーの乗り物と同じ表で、回転だけ少し低くする（同じ高さだと、2 台の音が溶けてうなり、聞き分けられない）。
 * 距離の計算は自分で持つ（spatial の distance は、両耳へ回す 30% に効かず、遠くで消えない）
 * @param {string} kind ENGINES の名前
 * @param {object} options
 * @param {number} options.reach この距離で半分の大きさになる（m）
 * @param {number} options.far これより遠いと鳴らさない（m）。手前 3 割から、なめらかに消す
 */
export function createDistantEngine(kind, { reach, far }) {
  const spec = { ...ENGINES[kind], rpm: ENGINES[kind].rpm.map((rpm) => rpm * 0.94) };
  let voice = null;
  let gain = null;
  let place = null;

  function stop() {
    voice?.stop();
    voice = gain = place = null;
  }

  return {
    /**
     * 毎フレーム呼ぶ。近ければ鳴らし、遠ければ止める
     * @param {{x,y,z}} position 車の位置  @param {number} distance 聞く人からの距離（m）
     * @param {number} rpm 0..1  @param {number} throttle 0..1  @param {number | null} gear ギアのある車だけ（変速の音）
     */
    update(position, distance, rpm, throttle, gear = null) {
      // 止めるのは、鳴らし始めるより少し遠く（境目で、点いたり消えたりしないように）
      if (distance > far * (voice ? 1.05 : 1)) { stop(); return; }
      const context = audioContext();
      if (!context) return;
      const level = Math.min(1, Math.max(0, (far - distance) / (far * 0.3))) / (1 + distance / reach);
      if (!voice) {
        place = spatial(position, { to: 'ride' });
        gain = context.createGain();
        gain.gain.value = level;
        gain.connect(place.node);
        voice = createEngineVoice(context, gain, spec, sharedEngineNoise(context));
      }
      place.move(position);
      gain.gain.setTargetAtTime(level, context.currentTime, 0.05);
      voice.update(rpm, throttle, { gear });
    },
    stop,
    get playing() { return Boolean(voice); },
  };
}

/**
 * タイヤの鳴き。前輪と後輪で 1 つずつ、揺らしたのこぎり波（キューッ）と、狭い帯のノイズ（ザーッ）を重ねる。
 * 後輪は低めにして、外へふくらんでいる（前）のか、お尻が流れている（後ろ）のかを、音で分かるようにする。
 * 大きさと高さは cardynamics.js の tireSqueal から
 */
export function createTireSound({ volume = 0.5 } = {}) {
  let context = null;
  let voices = null;
  let noise = null;

  function voice(ratio) {
    const out = context.createGain();
    out.gain.value = 0;
    out.connect(bus('ride'));
    // 鳴き：高さをノイズで細かく揺らす（揺らさないと、笛の音に聞こえる）
    const cry = context.createOscillator();
    cry.type = 'sawtooth';
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 3;
    const cryGain = context.createGain();
    cryGain.gain.value = 0.55;
    cry.connect(band).connect(cryGain).connect(out);
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const slow = context.createBiquadFilter();
    slow.type = 'lowpass';
    slow.frequency.value = 45;
    const shake = context.createGain();
    shake.gain.value = 0;
    source.connect(slow).connect(shake).connect(cry.frequency);
    // こすれ
    const rub = context.createBiquadFilter();
    rub.type = 'bandpass';
    rub.Q.value = 1.6;
    const rubGain = context.createGain();
    rubGain.gain.value = 0.5;
    source.connect(rub).connect(rubGain).connect(out);
    cry.start();
    source.start(0, Math.random());
    return { ratio, out, cry, band, shake, source, rub, last: 0 };
  }

  return {
    start() {
      if (voices) return;
      context ??= audioContext();
      if (!context) return;
      if (!noise) {
        noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      voices = { front: voice(1), rear: voice(0.74) };
    },
    /** @param {{ front: number, rear: number, pitch: number, loud: number }} t front・rear は 0..1 */
    update(t) {
      if (!voices) return;
      const now = context.currentTime;
      for (const name of ['front', 'rear']) {
        const v = voices[name];
        const level = Math.min(1, Math.max(0, t[name]));
        // 大きく滑るほど、少し低く、荒く
        const f = t.pitch * v.ratio * (1.08 - level * 0.2);
        v.cry.frequency.setTargetAtTime(f, now, 0.04);
        v.band.frequency.setTargetAtTime(f * 1.6, now, 0.04);
        v.rub.frequency.setTargetAtTime(f * 2.2, now, 0.04);
        v.shake.gain.setTargetAtTime(f * (0.5 + level * 1.2), now, 0.05);
        // 鳴りはじめは速く、やむのは少しゆっくり。小さい鳴きも聞こえるように、大きさは控えめに曲げる（0.6 乗）
        v.out.gain.setTargetAtTime(volume * t.loud * 0.62 * level ** 0.6, now, level > v.last ? 0.03 : 0.07);
        v.last = level;
      }
    },
    stop() {
      if (!voices) return;
      const gone = Object.values(voices);
      voices = null;
      for (const v of gone) v.out.gain.setTargetAtTime(0, context.currentTime, 0.05);
      setTimeout(() => { for (const v of gone) { try { v.cry.stop(); v.source.stop(); v.out.disconnect(); } catch { /* 止まっている */ } } }, 400);
    },
  };
}

/**
 * レースのスタートの合図の音（ピッ・ピッ・ピッ・ポーン）。beep(high) で 1 回鳴らす。
 * high は緑になったときの高い長い音。AudioContext はユーザー操作のあとに作る。
 */
export function createSignalSound({ volume = 0.35 } = {}) {
  let context = null;
  function ensure() {
    if (context) return context;
    context = audioContext();
    return context;
  }
  return {
    beep(high = false) {
      if (!ensure()) return;
      if (context.state === 'suspended') context.resume().catch(() => {});
      const now = context.currentTime;
      const length = high ? 0.7 : 0.18;
      const osc = context.createOscillator();
      osc.type = 'square';
      osc.frequency.value = high ? 1320 : 660;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.01);
      gain.gain.setValueAtTime(volume, now + length - 0.05);
      gain.gain.linearRampToValueAtTime(0, now + length);
      osc.connect(gain).connect(bus('sfx'));
      osc.start(now);
      osc.stop(now + length + 0.02);
    },
  };
}

/**
 * 音のまとめ役。ゲーム全体で AudioContext を 1 つだけ持ち、音楽・声・効果音・環境音の 4 本のバスに分けて混ぜる。
 *
 * 前は足音・打球音・エンジン・波・メリーゴーランド・コースター・犬・花火・馬・BGM・かもめ・声が、それぞれ自分の
 * AudioContext を作っていた（13 個）。スマホ（とくに iOS の Safari）は同時に持てる数が少なく、あとから作った物が
 * 鳴らないことがあった。操作のたびに再開（resume）する所も 1 つで済む。
 *
 *   source → …各自の音作り… → bus('sfx' など) → コンプレッサー → master → 出力
 *   効果音と環境音は、コンプレッサーの手前で「外の音」の 1 本（outside）を通る。水の中ではここでこもらせる
 *   家の中では、声と効果音の一部を、部屋の響き（1 つだけ）へも送る
 *
 * - 声が鳴っているあいだ音楽を下げるのは music.js（update の ducked）
 * - 乗り物のエンジン・タイヤ・風は 'ride' へつなぐ（効果音のバスの手前の支流）。声が鳴っているあいだ、ここだけ少し下げる（duckRide）
 * - 聞く人（カメラ）の位置と向きは setListener で毎フレーム入れる。向きのある音は spatial() の PannerNode を通す
 * - AudioContext は、ユーザーの操作のあとでないと作らない（操作の前に作ると、止まったままの物ができて警告が出る）
 */

/** バスの音量の既定値（0..1）。各自の音作りの中の音量は今までどおりで、ここは全体のつり合いだけ */
export const BUS_LEVELS = { music: 1.0, voice: 1.0, sfx: 0.85, ambience: 0.8 };

/** 遊ぶ人が決めた音量（既定値にかける倍率 0..1）。AudioContext ができる前に決めても、できたときに効く */
const userLevels = { music: 1, voice: 1, sfx: 1, ambience: 1 };
/** 全部の音を消しているか（setSilent） */
let silent = false;
/** 最後の音量。コンプレッサーは小さい音を自動で持ち上げる（+2.8dB ほど）ので、そのぶん下げておく */
const MASTER = 0.65;

let context = null;
let failed = false;
let master = null;
const buses = {};
/** 家の外・水の上の音（効果音と環境音）が通るローパス */
let outside = null;
/** 部屋の響き：{ send, input, on, leftAt } */
let room = null;

/** 家の中の響き：何倍で送るか（響き全体で、声は直接の音より約 13dB、効果音は約 10dB 小さくなる。せりふをぼやけさせない）と、長さ（秒） */
const ROOM = { voice: 1.4, sfx: 2, seconds: 0.4 };
/** 水の中で、外の音に残す高さ（Hz）。これより上ほど小さくなる */
const WATER_CUT = 350;
/** ?reverb=off で、部屋の響きを作らない（重さの切り分け用） */
const ROOM_ON = typeof window === 'undefined' || new URLSearchParams(window.location?.search ?? '').get('reverb') !== 'off';

/** 部屋の響きの素：壁からの早いはね返りを数本と、だんだん暗く消える雑音。木と布の多い居間なので、短く、こもりぎみ */
function roomImpulse(c) {
  const length = Math.floor(c.sampleRate * ROOM.seconds);
  const buffer = c.createBuffer(2, length, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buffer.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const k = i / length;
      // 後ろほど高い音から先に消える
      low += (Math.random() * 2 - 1 - low) * (0.5 - 0.38 * k);
      const from = Math.min(1, Math.max(0, (i / c.sampleRate - 0.006) / 0.012));
      d[i] = low * from * 10 ** (-3 * k) * (1 - k);
    }
    for (const [ms, g] of ch ? [[8.3, 0.5], [14.9, 0.36], [23.7, 0.24]] : [[7.1, 0.5], [16.3, 0.36], [21.9, 0.24]]) {
      const at = Math.floor((ms / 1000) * c.sampleRate);
      for (let i = 0; i < 24; i++) d[at + i] += g * (1 - i / 24) * 0.25;
    }
  }
  return buffer;
}

function build() {
  const Class = window.AudioContext ?? window.webkitAudioContext;
  if (!Class) { failed = true; return null; }
  try { context = new Class(); } catch { failed = true; return null; }
  master = context.createGain();
  master.gain.value = silent ? 0 : MASTER;
  // 重なって割れないように、軽く圧縮してから出す（花火・エンジン・声が重なる所）
  const comp = context.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 6;
  comp.ratio.value = 3;
  comp.attack.value = 0.005;
  comp.release.value = 0.25;
  comp.connect(master).connect(context.destination);
  // ふだんは素通し（上限の高さのローパスは、音を変えない）
  outside = context.createBiquadFilter();
  outside.type = 'lowpass';
  outside.Q.value = -3;   // 境目を持ち上げない
  outside.frequency.value = context.sampleRate / 2;
  outside.connect(comp);
  for (const [name, level] of Object.entries(BUS_LEVELS)) {
    const g = context.createGain();
    g.gain.value = level * userLevels[name];
    g.connect(name === 'sfx' || name === 'ambience' ? outside : comp);
    buses[name] = g;
  }
  buses.ride = context.createGain();
  buses.ride.connect(buses.sfx);
  // 耳もとの音（ダイビングの自分の息）。効果音と同じ音量で、水の中でもこもらせない
  buses.near = context.createGain();
  buses.near.gain.value = BUS_LEVELS.sfx * userLevels.sfx;
  buses.near.connect(comp);
  if (ROOM_ON) {
    const convolver = context.createConvolver();
    convolver.buffer = roomImpulse(context);
    convolver.connect(comp);
    // 響きの計算を軽くするため、1 本にまとめてから入れる
    const input = context.createGain();
    input.channelCount = 1;
    input.channelCountMode = 'explicit';
    input.gain.value = 0;
    input.connect(convolver);
    const sends = {};
    for (const name of ['voice', 'sfx']) {
      sends[name] = context.createGain();
      sends[name].gain.value = ROOM[name];
      sends[name].connect(input);
    }
    room = { sends, input, on: false, linked: false, leftAt: 0 };
  }
  // 止められたら（電話・タブの切り替え・iOS の割り込み）、戻ってきたときに再開する
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
  // iOS：本体の消音スイッチで消えないように（対応している Safari だけ）
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* 無くても鳴る */ }
  // iOS：操作の中で無音を 1 回鳴らすと、そのあとは操作の外からも鳴らせる
  try {
    const src = context.createBufferSource();
    src.buffer = context.createBuffer(1, 1, context.sampleRate);
    src.connect(context.destination);
    src.start(0);
  } catch { /* 鳴らせなくても続ける */ }
  return context;
}

/**
 * 共有の AudioContext。まだ無ければ作る。操作の前・音の出せない環境では null。
 * 返ってきたら、止まっていれば再開も試みる
 */
export function audioContext() {
  if (failed || typeof window === 'undefined') return null;
  if (!context) {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
    if (!build()) return null;
  }
  resume();
  return context;
}

/** 止まっていたら再開する（ユーザーの操作のイベントの中で呼ぶと、iOS でも鳴り始める） */
export function resume() {
  if (context && context.state !== 'running' && context.state !== 'closed') context.resume().catch(() => {});
}

/** 音をつなぐ先。name は 'music' | 'voice' | 'sfx' | 'ambience' と、乗り物の 'ride'（sfx の支流）・耳もとの 'near'。audioContext() が返ったあとで呼ぶ */
export function bus(name = 'sfx') {
  if (!audioContext()) return null;
  return buses[name] ?? buses.sfx;
}

/** バスの音量を変える（既定値にかける倍率 0..1）。AudioContext がまだ無ければ、覚えておいて、できたときに使う */
export function setBusLevel(name, level) {
  if (!(name in userLevels)) return;
  userLevels[name] = Math.min(1, Math.max(0, level));
  if (!context) return;
  for (const bus of name === 'sfx' ? ['sfx', 'near'] : [name]) buses[bus].gain.setTargetAtTime(BUS_LEVELS[name] * userLevels[name], context.currentTime, 0.05);
}

/** 全部の音を消す・戻す。4 つの音量の設定は変えない */
export function setSilent(on) {
  silent = Boolean(on);
  // ブラウザの音声合成はここを通らない。いま話しているぶんを止め、次からは busLevel が 0 を返す
  if (silent) { try { window.speechSynthesis?.cancel(); } catch { /* 無くてもよい */ } }
  if (context) master.gain.setTargetAtTime(silent ? 0 : MASTER, context.currentTime, 0.03);
}
export function isSilent() { return silent; }

let underwater = false;
/**
 * 聞く人のいる所。毎フレーム呼ぶ（変わったときだけ、つなぎ替える）
 * @param {{ inside: boolean, underwater: boolean }} place 家の中か・水の中か
 */
export function setSpace(place) {
  if (!context) return;
  const now = context.currentTime;
  if (place.underwater !== underwater) {
    underwater = place.underwater;
    outside.frequency.cancelScheduledValues(now);
    outside.frequency.setTargetAtTime(underwater ? WATER_CUT : context.sampleRate / 2, now, 0.08);
  }
  if (!room) return;
  const on = place.inside && !underwater;
  if (on !== room.on) {
    room.on = on;
    room.leftAt = now;
    if (on && !room.linked) { for (const [name, send] of Object.entries(room.sends)) buses[name].connect(send); room.linked = true; }
    room.input.gain.cancelScheduledValues(now);
    room.input.gain.setTargetAtTime(on ? 1 : 0, now, 0.12);
  }
  // 外にいるあいだは切り離して、響きの計算を休ませる（残りの響きが消えるのを待ってから）
  if (!on && room.linked && now - room.leftAt > 1.5) {
    for (const [name, send] of Object.entries(room.sends)) buses[name].disconnect(send);
    room.linked = false;
  }
}

/** 声が鳴っているあいだの、エンジンと風の大きさ（ふだんの何倍か。0.55 は約 -5dB） */
const RIDE_LOW = 0.55;
let rideDown = false;
let spokeAt = -Infinity;
/**
 * 声が鳴っているあいだ、エンジンと風を少し下げる。毎フレーム呼ぶ。
 * 下げるのは速く、戻すのは 0.3 秒待ってからゆっくり（せりふの合間ごとに上下しないように）。声の音量が 0 なら下げない
 */
export function duckRide(speaking) {
  if (!context) return;
  const now = context.currentTime;
  if (speaking && userLevels.voice > 0) spokeAt = now;
  const down = now - spokeAt < 0.3;
  if (down === rideDown) return;
  rideDown = down;
  const { gain } = buses.ride;
  gain.cancelScheduledValues(now);
  gain.setTargetAtTime(down ? RIDE_LOW : 1, now, down ? 0.08 : 0.4);
}

/** いまの音量の設定（倍率 0..1）。このまとめ役を通らない音（ブラウザの音声合成）が、大きさを合わせるのに使う */
export function busLevel(name) { return silent ? 0 : userLevels[name] ?? 1; }

const setPos = (node, x, y, z) => {
  if (node.positionX) { node.positionX.value = x; node.positionY.value = y; node.positionZ.value = z; } else node.setPosition(x, y, z);
};

/**
 * 聞く人（カメラ）の位置と向きを入れる。毎フレーム呼ぶ。
 * @param {{x,y,z}} position @param {{x,y,z}} forward @param {{x,y,z}} up
 */
export function setListener(position, forward, up) {
  if (!context) return;
  const l = context.listener;
  if (l.positionX) {
    l.positionX.value = position.x; l.positionY.value = position.y; l.positionZ.value = position.z;
    l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
    l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
  } else {
    l.setPosition(position.x, position.y, position.z);
    l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
  }
}

/**
 * 向きのある音の出口（PannerNode）を作って、バスへつなぐ。返った node へ音をつなぐ。
 * 短い効果音は鳴らすたびに作ってよい（鳴り終わると、つながりごと捨てられる）。鳴り続ける音は 1 つ作って move で動かす。
 *
 * @param {{x,y,z}} position 音の出る所（ワールド座標）
 * @param {object} [options]
 * @param {string} [options.to] バスの名前
 * @param {boolean} [options.distance] true なら距離でも小さくする。false（既定）は向きだけ
 *   （距離で音量を決める計算を自分で持っている音：犬・かもめ・花火・馬）
 * @param {number} [options.ref] この距離までは小さくならない（m）
 * @param {number} [options.rolloff] 小さくなる速さ
 * @param {number} [options.max] これより遠くは同じ大きさ（m）
 */
export function spatial(position, { to = 'sfx', distance = false, ref = 2, rolloff = 1, max = 80 } = {}) {
  const out = bus(to);
  if (!out) return null;
  const node = context.createPanner();
  // equalpower：左右の振り分けだけ。HRTF は 1 つごとに畳み込みが要り、Quest などで数が増えると重い（声だけ HRTF）
  node.panningModel = 'equalpower';
  node.distanceModel = 'inverse';
  node.refDistance = ref;
  node.rolloffFactor = distance ? rolloff : 0;
  node.maxDistance = max;
  setPos(node, position.x, position.y, position.z);
  node.connect(out);
  // 真横の音は、振り分けだけだと反対の耳が 0 になり、ヘッドホンで不自然。少しだけ（30%）両耳へそのまま回す
  const input = context.createGain();
  const bleed = context.createGain();
  bleed.gain.value = 0.3;
  input.connect(node);
  input.connect(bleed).connect(out);
  return { node: input, panner: node, move(p) { setPos(node, p.x, p.y, p.z); } };
}

/** 検証用：出力の大きさ（RMS）を測る。呼ぶたびに、いまの値を返す */
let analyser = null;
export function outputLevel() {
  if (!context) return 0;
  if (!analyser) { analyser = context.createAnalyser(); analyser.fftSize = 2048; master.connect(analyser); }
  const data = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(data);
  let sum = 0;
  for (const v of data) sum += v * v;
  return Math.sqrt(sum / data.length);
}

const meters = {};
/**
 * 検証用：直前の約 0.34 秒の大きさ（scripts/loudness.mjs）。
 * name はバスの名前（圧縮の前）。省くと、最後に出ていく音。peak が 1 を超えると音が割れる
 */
export function measure(name = 'master') {
  const node = name === 'master' ? master : buses[name];
  if (!node) return { rms: 0, peak: 0 };
  if (!meters[name]) {
    const a = context.createAnalyser();
    a.fftSize = 16384;
    node.connect(a);
    meters[name] = { analyser: a, data: new Float32Array(a.fftSize) };
  }
  const { analyser: a, data } = meters[name];
  a.getFloatTimeDomainData(data);
  let sum = 0;
  let peak = 0;
  for (const v of data) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
  return { rms: Math.sqrt(sum / data.length), peak };
}

/** 検証用 */
export function mixerState() {
  return { created: Boolean(context), state: context?.state ?? null, silent, underwater, room: room && { on: room.on, linked: room.linked }, levels: Object.fromEntries(Object.entries(buses).map(([k, g]) => [k, g.gain.value])) };
}

// 操作のたびに、作る・再開する。iOS の Safari は、操作のイベントの中で同期して作って resume しないと鳴らない
// （touchend / pointerup が確実。割り込みで止まったあとも、次の操作で戻る）
if (typeof window !== 'undefined') {
  for (const name of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
    window.addEventListener(name, () => { audioContext(); }, { passive: true, capture: true });
  }
}

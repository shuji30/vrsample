import * as THREE from 'three';
import { SEA_LEVEL } from './hill.js';
import { audioContext, bus, spatial } from './mixer.js';
import { createPuffs } from './spray.js';

/**
 * 夜の花火。テーマが夜のあいだ、丘の北の沖の海（テニスコートのずっと向こう）から打ち上げる。
 * 庭からも家の窓からも、コートの向こうの海の上の空に見える。
 *
 * 1 発ごとに、火の粉をこぼしながら火の玉が海から昇り、丘の上から 32〜48m の高さで開く。種類は 5 つ（KINDS）。
 * 本物らしく見せる工夫：開く瞬間の閃光、白熱してから色の変わる星、はがれた火の粉の尾、空気の抵抗で止まって垂れる動き、
 * 残った煙が次の花火に照らされること、庭や人に当たる光。
 *
 * 星も尾も、動きは頂点シェーダーが時刻から出す。CPU は時刻を渡すだけ（1 発が 1 つの Points。同時に 10 発まで）。
 * 花火は霧を受けない（遠くても明るく見えるように）。
 * 音は、開いた所からの距離ぶん遅れて（音速 343m/s）、ドン・バン・ゴロゴロと鳴る（錦冠・土星・千輪はパチパチも）。
 */

const GRAVITY = -6.0;       // 火の玉が昇って止まるまでの重さ

/**
 * 花火の音。開いたところから、距離ぶん遅れて鳴る。
 *   ドン：低い正弦波を 90Hz から 35Hz へ下げる（胸に響く音）
 *   バン：雑音を 1.2kHz より下で鳴らす破裂音
 *   ゴロゴロ：低い雑音を 2 秒ほど残す（遠くの山にこだまする感じ）
 *   パチパチ：錦冠・土星・千輪のあとに、小さなはじける音を散らす
 * 以前は雑音を 260Hz より下だけ残した「ドン」ひとつで、元の音のエネルギーがほとんど削れ、
 * 70m 先の距離でさらに小さくしていたので、ほとんど聞こえなかった。
 */
function createBoom() {
  let context = null;
  let noise = null;
  let out = null;
  let main = null;
  function ensure() {
    if (context) return context;
    context = audioContext();
    if (!context) return null;
    noise = context.createBuffer(1, context.sampleRate * 2.5, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    // 重なって割れないようにする圧縮は、まとめ役（mixer.js）の 1 つに任せる
    main = context.createGain();
    main.gain.value = 1;
    main.connect(bus('sfx'));
    out = main;
    return context;
  }
  function envelope(gain, at, peak, attack, decay) {
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  }
  function noiseBurst(at, { type = 'lowpass', freq, q = 0.7, peak, attack = 0.004, decay, offset = 0 }) {
    const src = context.createBufferSource();
    src.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = context.createGain();
    envelope(gain, at, peak, attack, decay);
    src.connect(filter).connect(gain).connect(out);
    src.start(at, offset);
    src.stop(at + attack + decay + 0.05);
  }
  return {
    /** delay 秒あとに鳴らす。volume は 0〜1、crackle でパチパチも。position があれば、その向きから聞こえる（大きさは volume で決める） */
    play(delay, volume, crackle = false, position = null) {
      if (!ensure()) return;
      out = (position && spatial(position)?.node) || main;
      if (context.state === 'suspended') context.resume().catch(() => {});
      const at = context.currentTime + delay;
      // ドン
      const osc = context.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(90, at);
      osc.frequency.exponentialRampToValueAtTime(35, at + 0.6);
      const g = context.createGain();
      envelope(g, at, volume, 0.006, 0.9);
      osc.connect(g).connect(out);
      osc.start(at);
      osc.stop(at + 1.0);
      // バン
      noiseBurst(at, { freq: 1200, peak: volume * 0.8, decay: 0.45, offset: Math.random() });
      // ゴロゴロ
      noiseBurst(at + 0.05, { freq: 160, peak: volume * 0.9, attack: 0.08, decay: 2.2, offset: Math.random() });
      // パチパチ
      if (crackle) {
        for (let i = 0; i < 26; i++) {
          noiseBurst(at + 0.5 + Math.random() * 1.6, { type: 'bandpass', freq: 2500 + Math.random() * 3000, q: 2, peak: volume * (0.12 + Math.random() * 0.2), attack: 0.002, decay: 0.03, offset: Math.random() * 2 });
        }
      }
    },
  };
}

/** 時刻の関数として、星（火の粉）の位置と明るさを出すシェーダー。尾は、同じ星の少し前の位置に並べた粒 */
const VERTEX = `
  attribute vec3 aDir;      // 開く向き × 速さの割合
  attribute vec3 aSub;      // 千輪：小さな花の、開く向き
  attribute vec4 aStar;     // 尾の中の位置（0 = 先頭、1 = 尾の端）、乱数、組（0 外側、1 芯、2 閃光、3 昇る火の玉、4 輪）、遅れの乱数
  uniform float uTime, uScale, uMost, uRadius, uDrag, uFall, uLife, uTail, uDelay, uTwinkle, uSize, uRise;
  uniform vec3 uOrigin, uRocket, uColorA, uColorB, uColorC, uTailColor;
  uniform mat3 uTurn;
  varying vec3 vColor; varying float vCore;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  // 速く飛び出し、空気の抵抗ですぐ止まり、あとはゆっくり垂れる
  vec3 fly(vec3 dir, float t, float radius, float drag) {
    float e = 1.0 - exp(-drag * t);
    return dir * radius * e + vec3(0.9, 0.0, 0.3) * t - vec3(0.0, uFall * (t - e / drag), 0.0);
  }
  void main() {
    float u = aStar.x; float seed = aStar.y; float part = aStar.z;
    vec3 p = uOrigin; vec3 color = vec3(0.0); float size = 0.0; float gain = 0.0;
    vCore = 1.0;
    if (part > 2.5 && part < 3.5) {
      // 昇る火の玉と、こぼれる火の粉
      float lag = u * 1.5;
      float t = uTime - lag;
      float stop = step(t, uRise);
      if (t > 0.0) {
        vec3 wob = vec3(sin(t * 5.0 + 1.0), 0.0, cos(t * 4.3)) * 0.25;
        p = uOrigin + uRocket * t - vec3(0.0, 3.0 * t * t, 0.0) + wob;
        p += aDir * lag * 1.3 - vec3(0.0, 1.6 * lag * lag, 0.0);
        gain = stop * pow(1.0 - u, 2.0) * (u < 0.01 ? 2.2 : 0.35 + 0.9 * hash(seed * 91.0 + floor(uTime * 24.0)));
        size = u < 0.01 ? 1.5 : 0.55;
        color = mix(vec3(1.0, 0.72, 0.36), vec3(1.0, 0.34, 0.08), u);
      }
    } else if (part > 1.5 && part < 2.5) {
      // 開く瞬間の閃光と、まわりの空がぼうっと照らされる光
      bool flash = u < 0.5;
      size = flash ? uRadius * 1.1 : uRadius * 3.4;
      gain = flash ? 1.5 * exp(-uTime * 11.0) : 0.085 * exp(-uTime * 1.7) * smoothstep(0.0, 0.08, uTime);
      color = flash ? vec3(1.0, 0.95, 0.85) : uColorA;
      vCore = 0.0;
    } else {
      float t = uTime - u * uTail * (0.75 + 0.5 * aStar.w);
      if (t > 0.0) {
        vec3 dir = uTurn * aDir;
        bool inner = part > 0.5 && part < 1.5;
        float age = t; float life = uLife * (0.82 + 0.18 * seed) * (inner ? 0.9 : 1.0);
        if (uDelay > 0.0) {
          // 千輪：小さな玉に分かれ、少し遅れて、いっせいに小さく開く
          float open = uDelay * (0.9 + 0.2 * aStar.w);
          p = uOrigin + fly(dir, min(t, open), uRadius, uDrag);
          age = t - open;
          if (age > 0.0) p += fly(uTurn * aSub, age, uRadius * 0.3, 2.2);
          if (age < 0.0) { gain = -1.0; }
        } else p = uOrigin + fly(dir, t, uRadius, uDrag);
        float k = clamp(age / life, 0.0, 1.0);
        // 燃え始めは白く、途中で色が変わり（変わる所は星ごとに少しずれる）、最後はふっと消える
        float change = smoothstep(0.42, 0.56, k + (seed - 0.5) * 0.12);
        vec3 star = inner ? uColorC : part > 3.5 ? uColorB : mix(uColorA, uColorB, change);
        star = mix(vec3(1.0, 0.96, 0.88) * 1.4, star, smoothstep(0.0, 0.16, age));
        float burn = (1.0 - smoothstep(0.72, 1.0, k)) * (1.0 + 0.9 * exp(-age * 3.0));
        // 尾：星からはがれた火の粉。赤っぽく冷めながら、少し散る
        float cool = pow(1.0 - u, 1.7);
        color = mix(star, uTailColor, smoothstep(0.0, 0.25, u));
        p += (vec3(hash(seed * 17.0 + u * 53.0), hash(seed * 31.0 + u * 71.0), hash(seed * 47.0 + u * 37.0)) - 0.5) * u * uTail * 1.1;
        float flick = mix(1.0, step(0.45, hash(seed * 77.0 + u * 13.0 + floor(uTime * 16.0))) * 1.9, uTwinkle * smoothstep(0.35, 0.7, k));
        if (gain < 0.0) { gain = aStar.w < 0.07 && u < 0.01 ? 0.5 : 0.0; color = uTailColor; }
        else gain = burn * (u < 0.001 ? 1.7 : 0.85 * cool) * flick * pow(smoothstep(0.0, 0.34, uTime), 2.0);   // 開いた瞬間は全部の星が重なるので、暗く始める
        size = (u < 0.001 ? 1.0 : mix(0.62, 0.36, u)) * uSize * (uDelay > 0.0 ? 0.8 : 1.0);
      }
    }
    vColor = color * gain;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (gain > 0.004 && -mv.z > 1.0) {
      gl_Position = projectionMatrix * mv;
      float px = size * uScale / -mv.z;
      // 1.6 画素より小さい粒は、大きさを保って暗くする（ちらつかないように）
      if (px < 1.6) { vColor *= max(px * px / 2.56, 0.12); px = 1.6; }
      gl_PointSize = min(px, uMost);
    }
  }`;
const FRAGMENT = `
  varying vec3 vColor; varying float vCore;
  #include <common>
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float edge = 1.0 - d;
    // 白熱した小さな芯と、そのまわりのにじみ（画面を後から加工しないので、粒そのものに持たせる。VR でも出る）
    float core = vCore * 2.6 * smoothstep(0.42, 0.1, d);
    float halo = vCore > 0.5 ? 0.5 * edge * edge : edge * edge * edge;
    vec3 c = vColor * (core + halo) + vCore * vec3(dot(vColor, vec3(0.33))) * core * 0.14;
    gl_FragColor = vec4(1.0 - exp(-c), 1.0);
    #include <colorspace_fragment>
  }`;

const GOLD = 0xffa63d;
/** 花火の色（炎の色に近い、にごりのない色） */
const COLORS = [0xff2a1c, 0xff7a14, 0xffc21e, 0x35e04a, 0x1f8cff, 0x8a3dff, 0xff3f9a, 0xfff0d8];
/**
 * 花火の種類。radius 開く半径（m）、drag 空気の抵抗、fall 垂れる速さ（m/s）、life 星の寿命（秒）、tail 尾の長さ（秒）、
 * delay 小さく開くまで（千輪）、twinkle 終わりのまたたき、weight 出やすさ
 */
const KINDS = {
  /** 菊：金の尾を引いて丸く開き、先の色が変わる */
  kiku: { radius: 37, drag: 1.55, fall: 3.2, life: 3.0, tail: 0.62, twinkle: 0.25, size: 1.4, weight: 0.3 },
  /** 牡丹：尾がなく、くっきりした光の点で丸く開く。芯入り */
  peony: { radius: 33, drag: 1.75, fall: 2.8, life: 2.5, tail: 0.24, twinkle: 0, size: 1.35, weight: 0.24 },
  /** 錦冠：金の長い尾が、しだれて海の近くまで落ち、またたいて消える */
  willow: { radius: 34, drag: 1.25, fall: 6.4, life: 4.9, tail: 1.5, twinkle: 1, size: 1.25, weight: 0.2 },
  /** 土星：丸い花と、それを囲む輪 */
  ring: { radius: 26, drag: 1.7, fall: 2.8, life: 2.5, tail: 0.24, twinkle: 0, size: 1.35, weight: 0.12 },
  /** 千輪：ひと呼吸おいて、たくさんの小さな花がいっせいに開く */
  senrin: { radius: 31, drag: 1.9, fall: 2.4, life: 1.3, tail: 0.14, delay: 0.85, twinkle: 0, size: 1.15, weight: 0.14 },
};

/** 種類ごとの星の並び。detail は尾の粒の細かさ（?quality= で減らす） */
function starGeometry(kind, detail = 1) {
  const dir = []; const sub = []; const star = [];
  const put = (d, s, u, seed, part, late) => { dir.push(d.x, d.y, d.z); sub.push(s.x, s.y, s.z); star.push(u, seed, part, late); };
  const none = new THREE.Vector3();
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  /** 球の上にむらなく（黄金角）。わずかに乱す */
  const ball = (i, n, out, rough = 0.05) => {
    const y = 1 - (2 * (i + 0.5)) / n;
    const a = i * 2.399963;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    return out.set(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(1 + (Math.random() - 0.5) * rough);
  };
  const line = (d, s, n, part) => { const seed = Math.random(); const late = Math.random(); for (let j = 0; j < n; j++) put(d, s, n > 1 ? j / (n - 1) : 0, seed, part, late); };
  const tail = (n) => Math.max(2, Math.round(n * detail));
  if (kind === 'rocket') {
    put(none, none, 0, 0, 3, 0);
    for (let i = 0; i < 110 * detail; i++) put(v.randomDirection(), none, 0.02 + Math.random() * 0.98, Math.random(), 3, 0);
  } else {
    put(none, none, 0, 0, 2, 0);
    put(none, none, 1, 0, 2, 0);
    if (kind === 'kiku') {
      for (let i = 0; i < 190; i++) line(ball(i, 190, v), none, tail(22), 0);
      for (let i = 0; i < 46; i++) line(ball(i, 46, v, 0.1).multiplyScalar(0.42), none, tail(4), 1);
    } else if (kind === 'peony') {
      for (let i = 0; i < 300; i++) line(ball(i, 300, v, 0.04), none, tail(7), 0);
      for (let i = 0; i < 90; i++) line(ball(i, 90, v, 0.08).multiplyScalar(0.48), none, tail(4), 1);
    } else if (kind === 'willow') {
      for (let i = 0; i < 150; i++) line(ball(i, 150, v, 0.16), none, tail(30), 0);
    } else if (kind === 'ring') {
      for (let i = 0; i < 210; i++) line(ball(i, 210, v, 0.04), none, tail(6), 0);
      for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2; line(v.set(Math.cos(a) * 1.55, 0, Math.sin(a) * 1.55), none, tail(5), 4); }
    } else {
      for (let c = 0; c < 30; c++) {
        ball(c, 30, v, 0.5).multiplyScalar(0.85);
        const late = Math.random();
        for (let i = 0; i < 20; i++) { ball(i, 20, w, 0.15); const seed = Math.random(); const n = tail(3); for (let j = 0; j < n; j++) put(v, w, j / (n - 1), seed, 0, late); }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(dir, 3));   // 使わないが、three.js が粒の数を数えるのに要る
  geometry.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3));
  geometry.setAttribute('aSub', new THREE.Float32BufferAttribute(sub, 3));
  geometry.setAttribute('aStar', new THREE.Float32BufferAttribute(star, 4));
  return geometry;
}

const SHELLS = 10;          // 同時に空にある花火の数の上限
const GLOW = 1.1;           // 開いたとき、まわりを照らす強さ

/**
 * @param {{ scene: THREE.Scene, onBurst?: Function, quality?: number, isInside?: () => boolean }} options
 */
export function createFireworks({ scene, onBurst = null, quality = 1, isInside = () => false } = {}) {
  const group = new THREE.Group();
  group.name = 'fireworks';
  scene.add(group);
  const detail = quality < 0.6 ? 0.5 : 1;
  const geometries = Object.fromEntries(['rocket', ...Object.keys(KINDS)].map((k) => [k, starGeometry(k, detail)]));
  const base = new THREE.ShaderMaterial({
    uniforms: Object.fromEntries(Object.entries({
      uTime: 0, uScale: 400, uMost: 1000, uRadius: 28, uDrag: 1.6, uFall: 3, uLife: 2.5, uTail: 0.5, uDelay: 0, uTwinkle: 0, uSize: 1, uRise: 4,
      uOrigin: new THREE.Vector3(), uRocket: new THREE.Vector3(), uColorA: new THREE.Color(), uColorB: new THREE.Color(), uColorC: new THREE.Color(),
      uTailColor: new THREE.Color(GOLD), uTurn: new THREE.Matrix3(),
    }).map(([k, value]) => [k, { value }])),
    vertexShader: VERTEX, fragmentShader: FRAGMENT,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const view = new THREE.Vector4();
  const shells = Array.from({ length: SHELLS }, () => {
    const material = base.clone();
    const points = new THREE.Points(geometries.rocket, material);
    points.frustumCulled = false;
    points.visible = false;
    points.renderOrder = 6;
    points.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getCurrentViewport(view);
      material.uniforms.uScale.value = (view.w / 2) * (camera.projectionMatrix.elements[5] || 1);
      material.uniforms.uMost.value = Math.min(1000, view.w);
    };
    group.add(points);
    return { points, u: material.uniforms, phase: null, age: 0, kind: 'kiku', scale: 1, color: new THREE.Color() };
  });
  // 煙：開いたあとに残って、風で流れる。ふだんはほとんど見えず、次の花火に照らされると浮かぶ
  const smoke = createPuffs({ max: 130, name: 'fireworksSmoke' });
  group.add(smoke.points);
  const SMOKE = new THREE.Color(0.8, 0.8, 0.85);
  // 開いた瞬間、海のほうからの光で庭や人がほのかに照らされる。光源の数が変わると素材のシェーダーを全部作り直すので、いつも置いておく
  const glow = new THREE.HemisphereLight(0xffffff, 0x000000, 0);
  glow.position.set(0, 0.55, -0.85);
  group.add(glow);

  const boom = createBoom();
  let active = false;
  let nextLaunch = 1.0;
  const queue = [];           // 続けて上げる分（{ wait, options }）
  const listener = new THREE.Vector3();
  const apex = new THREE.Vector3();
  const euler = new THREE.Euler();
  const turn = new THREE.Matrix4();
  const { randFloat } = THREE.MathUtils;
  const any = (list) => list[Math.floor(Math.random() * list.length)];

  function pickKind() {
    let r = Math.random();
    for (const [k, { weight }] of Object.entries(KINDS)) { r -= weight; if (r <= 0) return k; }
    return 'kiku';
  }

  function launch({ kind = pickKind(), scale = randFloat(0.85, 1.12), x = randFloat(-34, 34), z = randFloat(-140, -110) } = {}) {
    const s = shells.find((q) => !q.phase);
    if (!s) return;
    const { u } = s;
    // 丘の北の沖の海から打ち上げる（海岸は z -90 あたり）。開く高さは丘の上から見て 32〜48m
    const height = randFloat(32, 48) - SEA_LEVEL;
    // 昇る速さ：その高さでちょうど止まる（v² = 2gh）
    u.uOrigin.value.set(x, SEA_LEVEL, z);
    u.uRocket.value.set(randFloat(-1, 1), Math.sqrt(-2 * GRAVITY * height), randFloat(-1, 1));
    u.uRise.value = u.uRocket.value.y / -GRAVITY;
    u.uTime.value = 0;
    s.kind = kind;
    s.scale = scale;
    s.phase = 'rise';
    s.age = 0;
    s.points.geometry = geometries.rocket;
    s.points.visible = true;
  }

  function burst(s) {
    const { u } = s;
    const K = KINDS[s.kind];
    const t = u.uRise.value;
    u.uOrigin.value.addScaledVector(u.uRocket.value, t);
    u.uOrigin.value.y += 0.5 * GRAVITY * t * t;
    u.uRadius.value = K.radius * s.scale;
    u.uDrag.value = K.drag; u.uFall.value = K.fall; u.uLife.value = K.life; u.uTail.value = K.tail;
    u.uDelay.value = K.delay ?? 0; u.uTwinkle.value = K.twinkle; u.uSize.value = K.size;
    u.uTurn.value.setFromMatrix4(turn.makeRotationFromEuler(euler.set(randFloat(-0.5, 0.5), randFloat(0, 6.28), randFloat(-0.5, 0.5))));
    const a = any(COLORS);
    let b = any(COLORS);
    if (b === a) b = 0xfff0d8;
    u.uColorA.value.setHex(s.kind === 'willow' ? GOLD : a);
    u.uColorB.value.setHex(s.kind === 'willow' ? 0xffd08a : b);
    u.uColorC.value.setHex(any(COLORS));
    u.uTailColor.value.setHex(s.kind === 'kiku' ? (Math.random() < 0.7 ? GOLD : a) : s.kind === 'willow' ? 0xff8a26 : a);
    u.uTime.value = 0;
    s.color.copy(u.uColorA.value);
    s.phase = 'open';
    s.age = 0;
    s.points.geometry = geometries[s.kind];
    const at = apex.copy(u.uOrigin.value);
    for (let i = 0; i < 11; i++) {
      const d = new THREE.Vector3().randomDirection().multiplyScalar(randFloat(5, 20) * s.scale);
      smoke.emit({ x: at.x + d.x * 0.3, y: at.y + d.y * 0.3, z: at.z + d.z * 0.3, vx: d.x, vy: d.y, vz: d.z, life: randFloat(5, 8), size: 9 * s.scale, grow: 17 * s.scale, alpha: 0.16, g: 0.5, drag: 1.3, color: SMOKE });
    }
    const distance = listener.distanceTo(at);
    // 遠いほど小さく。ただし 0.35 より小さくしない（庭から 70m 先でも、ちゃんと聞こえるように）
    boom.play(distance / 343, THREE.MathUtils.clamp(30 / distance, 0.35, 0.9) * Math.min(1, s.scale), s.kind !== 'peony' && s.kind !== 'kiku', at);
    onBurst?.(at, { type: s.kind, color: s.color });
  }

  const lit = new THREE.Color();
  function update(dt, camera) {
    camera?.getWorldPosition(listener);
    if (active) {
      nextLaunch -= dt;
      if (nextLaunch <= 0) {
        if (Math.random() < 0.13) {
          // たまに、少し小さい玉を横に並べて続けざまに
          const kind = any(['peony', 'kiku', 'willow']);
          for (let i = 0; i < 4; i++) queue.push({ wait: i * 0.28, options: { kind, scale: 0.7, x: -36 + i * 24, z: -122 } });
          nextLaunch = randFloat(4.5, 6);
        } else {
          launch();
          if (Math.random() < 0.25) launch();   // たまに 2 発いっしょに
          nextLaunch = randFloat(1.4, 3.0);
        }
      }
    }
    for (let i = queue.length - 1; i >= 0; i--) if ((queue[i].wait -= dt) <= 0) launch(queue.splice(i, 1)[0].options);
    lit.setRGB(0, 0, 0);
    for (const s of shells) {
      if (!s.phase) continue;
      s.age += dt;
      if (s.phase === 'rise' && s.age >= s.u.uRise.value) burst(s);
      s.u.uTime.value = s.age;
      if (s.phase !== 'open') continue;
      const K = KINDS[s.kind];
      const end = K.life + K.tail * 1.3 + (K.delay ?? 0) * 1.2;
      if (s.age > end) { s.phase = null; s.points.visible = false; continue; }
      // まわりを照らす光：閃光のあと、星の色で弱まっていく
      const power = (1.5 * Math.exp(-s.age * 9) + 0.75 * Math.exp(-s.age * 1.5)) * s.scale * s.scale;
      lit.r += (s.color.r * 0.75 + 0.25) * power; lit.g += (s.color.g * 0.75 + 0.25) * power; lit.b += (s.color.b * 0.75 + 0.25) * power;
    }
    const most = Math.max(lit.r, lit.g, lit.b, 1e-4);
    glow.intensity = GLOW * (1 - Math.exp(-most)) * (isInside() ? 0.12 : 1);
    glow.color.setRGB(lit.r / most, lit.g / most, lit.b / most);
    smoke.tint.setRGB(0.012 + lit.r * 0.2, 0.015 + lit.g * 0.2, 0.026 + lit.b * 0.2);
    smoke.update(dt);
  }

  return {
    update,
    /** 打ち上げを始める / やめる（上がっている分は最後まで見せる） */
    set active(v) {
      if (v && !active) nextLaunch = 1.0;
      active = Boolean(v);
      if (!active) queue.length = 0;
    },
    get active() { return active; },
    /** 検証用：すぐに 1 発（{ kind, scale, x, z }） */
    debugLaunch(options) { launch(options); },
    /** いま空にある花火の数 */
    get count() { return shells.filter((s) => s.phase).length; },
    kinds: Object.keys(KINDS),
  };
}

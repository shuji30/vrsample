import * as THREE from 'three';
import { SEA_LEVEL } from './hill.js';
import { setWakeLight } from './cruiser.js';
import { CARS } from './cardynamics.js';

/**
 * 舞い上がる粒：水しぶき・タイヤの煙・砂ぼこり（と、花火の煙。fireworks.js）。
 *
 * 粒は 1 つの Points にまとめる（描画命令は 1 回。1 粒も出ていなければ 0 回）。粒の動きは、出たときの速さと時間から
 * 頂点シェーダーで出すので、CPU の仕事は粒を出すときだけ。
 *
 * VR で重くならないように：粒の数に上限を付け（古い粒から使い回す）、目のすぐ前の粒は消し（半透明で視界を覆わない）、
 * 1 粒の大きさも画面の高さの 4 割までにする。?safe・?quality= では数を減らす。
 */

export const PUFF = 0;      // もやもやした煙・ほこり・霧
export const DROPS = 1;     // 水玉の集まり（海面より下へ落ちたら消える）
export const CLOD = 2;      // 土や草のかけら

const STRIDE = 18;

/** 左半分：もやもやした煙。右半分：水玉の集まり。どちらも濃さだけ（色は粒ごと） */
function makeTexture() {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S * 2;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  // なめらかな雑音を重ねて、ふちの崩れた煙にする
  const grid = Float32Array.from({ length: 33 * 33 }, () => Math.random());
  const at = (x, y) => grid[(y % 33) * 33 + (x % 33)];
  const noise = (x, y) => {
    const ix = Math.floor(x); const iy = Math.floor(y);
    const fx = x - ix; const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx); const w = fy * fy * (3 - 2 * fy);
    return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - w) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * w;
  };
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x + 0.5) / S - 0.5; const dy = (y + 0.5) / S - 0.5;
      const n = noise(x / 26, y / 26) * 0.5 + noise(x / 12 + 5, y / 12 + 9) * 0.3 + noise(x / 5 + 11, y / 5 + 3) * 0.2;
      const r = Math.hypot(dx, dy) * 2 + (n - 0.5) * 0.75;
      const edge = Math.min(1, Math.max(0, (1 - Math.hypot(dx, dy) * 2) * 5));
      const a = Math.min(1, Math.max(0, 1 - r)) ** 1.2 * (0.55 + n * 0.9) * edge;
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.min(255, a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  // 水玉：真ん中ほど多い。うすい霧も少し
  const mist = ctx.createRadialGradient(S * 1.5, S / 2, 0, S * 1.5, S / 2, S * 0.45);
  mist.addColorStop(0, 'rgba(255,255,255,0.28)');
  mist.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = mist;
  ctx.fillRect(S, 0, S, S);
  for (let i = 0; i < 80; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.random() ** 0.8 * S * 0.43;
    ctx.fillStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.6})`;
    ctx.beginPath();
    ctx.arc(S * 1.5 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 0.8 + Math.random() ** 3 * 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}
let sharedTexture = null;

/** 粒の入れ物。emit で出し、update を毎コマ呼ぶ */
export function createPuffs({ max = 1200, name = 'puffs' } = {}) {
  const data = new Float32Array(max * STRIDE);
  const buffer = new THREE.InterleavedBuffer(data, STRIDE).setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0));
  geometry.setAttribute('aVel', new THREE.InterleavedBufferAttribute(buffer, 3, 3));
  geometry.setAttribute('aTime', new THREE.InterleavedBufferAttribute(buffer, 4, 6));    // 出た時刻、寿命、はじめの大きさ、広がる大きさ
  geometry.setAttribute('aLook', new THREE.InterleavedBufferAttribute(buffer, 4, 10));   // 濃さ、重さ、抵抗、種類
  geometry.setAttribute('aColor', new THREE.InterleavedBufferAttribute(buffer, 4, 14));  // 色と、粒ごとの乱数
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uScale: { value: 400 }, uMost: { value: 400 }, uTint: { value: new THREE.Color(1, 1, 1) },
      uSea: { value: SEA_LEVEL }, uWind: { value: new THREE.Vector3(0.5, 0, 0.25) }, map: { value: null },
    }]),
    vertexShader: `
      attribute vec3 aVel; attribute vec4 aTime; attribute vec4 aLook; attribute vec4 aColor;
      uniform float uTime, uScale, uMost, uSea; uniform vec3 uWind;
      varying vec4 vColor; varying vec2 vTurn; varying float vKind;
      #include <fog_pars_vertex>
      void main() {
        float t = uTime - aTime.x;
        float k = t / max(aTime.y, 0.001);
        vKind = aLook.w;
        vColor = vec4(0.0);
        vTurn = vec2(1.0, 0.0);
        gl_PointSize = 0.0;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        if (t >= 0.0 && k < 1.0) {
          float drag = max(aLook.z, 0.01);
          // 抵抗と重さのつり合う速さへ、だんだん近づく
          vec3 last = uWind * min(1.0, drag) + vec3(0.0, -aLook.y / drag, 0.0);
          vec3 p = position + last * t + (aVel - last) * (1.0 - exp(-drag * t)) / drag;
          float size = aTime.z + aTime.w * (1.0 - exp(-3.0 * k));
          bool water = aLook.w > 0.5 && aLook.w < 1.5;
          if (!water) p.y = max(p.y, position.y) + (aLook.w < 0.5 ? size * 0.3 : 0.0);
          vec4 mvPosition = viewMatrix * vec4(p, 1.0);
          float away = -mvPosition.z;
          float a = aLook.x * smoothstep(0.0, 0.06, k) * pow(max(1.0 - k, 0.0), aLook.w > 1.5 ? 0.3 : 1.5) * smoothstep(0.45, water ? 1.1 : 1.8, away);
          if (water && p.y < uSea - 0.1) a = 0.0;
          if (a > 0.003 && away > 0.1) {
            gl_Position = projectionMatrix * mvPosition;
            gl_PointSize = min(size * uScale / away, uMost);
            float turn = aColor.w * 6.2832 + t * (aColor.w - 0.5) * 1.4;
            vTurn = vec2(cos(turn), sin(turn));
            vColor = vec4(aColor.rgb, a);
          }
          #include <fog_vertex>
        }
      }`,
    fragmentShader: `
      uniform vec3 uTint; uniform sampler2D map;
      varying vec4 vColor; varying vec2 vTurn; varying float vKind;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float a;
        float lit = 1.0;
        if (vKind > 1.5) a = smoothstep(0.5, 0.35, length(c));
        else {
          vec2 q = vec2(c.x * vTurn.x - c.y * vTurn.y, c.x * vTurn.y + c.y * vTurn.x);
          if (max(abs(q.x), abs(q.y)) > 0.49) discard;
          q += 0.5;
          a = texture2D(map, vec2((q.x + (vKind > 0.5 ? 1.0 : 0.0)) * 0.5, q.y)).a;
          lit = 0.86 - c.y * 0.5;     // 空に近い上側を明るく
        }
        a *= vColor.a;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vColor.rgb * uTint * lit, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true,
  });
  sharedTexture ??= makeTexture();
  material.uniforms.map.value = sharedTexture;
  const points = new THREE.Points(geometry, material);
  points.name = name;
  points.frustumCulled = false;
  points.renderOrder = 4;      // 海面や引き波より手前に
  points.visible = false;
  const view = new THREE.Vector4();
  // 1m が何ピクセルか。いま描いている画面（VR では片目ずつ、ミラーではその描き先）の高さと画角から
  points.onBeforeRender = (renderer, scene, camera) => {
    renderer.getCurrentViewport(view);
    material.uniforms.uScale.value = (view.w / 2) * (camera.projectionMatrix.elements[5] || 1);
    material.uniforms.uMost.value = view.w * 0.4;
  };

  let now = 0;
  let next = 0;
  let until = -1;
  let emitted = 0;
  /** 1 粒出す。g：重さ（m/s²。- なら昇る）、drag：空気の抵抗（1/s） */
  function emit({ x, y, z, vx = 0, vy = 0, vz = 0, life = 1, size = 0.3, grow = 1, alpha = 0.2, g = 0, drag = 1, kind = PUFF, color, shade = 1 }) {
    const o = next * STRIDE;
    data[o] = x; data[o + 1] = y; data[o + 2] = z;
    data[o + 3] = vx; data[o + 4] = vy; data[o + 5] = vz;
    data[o + 6] = now; data[o + 7] = life; data[o + 8] = size; data[o + 9] = grow;
    data[o + 10] = alpha; data[o + 11] = g; data[o + 12] = drag; data[o + 13] = kind;
    data[o + 14] = color.r * shade; data[o + 15] = color.g * shade; data[o + 16] = color.b * shade; data[o + 17] = Math.random();
    buffer.addUpdateRange(o, STRIDE);
    buffer.needsUpdate = true;
    next = (next + 1) % max;
    emitted++;
    until = Math.max(until, now + life);
  }
  function update(dt) {
    // 誰もいないあいだに時計を戻す（大きな数になると、細かい時間が表せなくなる）
    if (now >= until) { points.visible = false; if (now > 600) { now = 0; until = -1; data.fill(0); buffer.clearUpdateRanges(); buffer.needsUpdate = true; } }
    else points.visible = true;
    now += dt;
    material.uniforms.uTime.value = now;
  }
  return { points, emit, update, tint: material.uniforms.uTint.value, get busy() { return now < until; }, get emitted() { return emitted; } };
}

/** 時間帯ごとの、粒を照らす光 */
const LIGHT = { day: [1.0, 1.02, 1.05], sunset: [0.95, 0.66, 0.48], night: [0.13, 0.16, 0.25] };
const rand = (a, b) => a + Math.random() * (b - a);
const ramp = (x, a, b) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/**
 * 車ごとに違う「車輪の場所・芝に乗っているか・どれだけ滑っているか」を、同じ形にそろえる。
 * size は粒の大きさと速さの目安（GT3 が 1）。many は煙の数の倍率（滑る車輪が 1 つだけの乗り物）。wheels() は [{ x 前, y 左, front, grass, spin 回る速さ, smoke 煙の濃さ 0〜1 }]
 */
const SOURCES = {
  /** タイヤを 4 輪ぶん計算している車（GT3・カブリオレ・カート）。origin は、置く基準の点から重心までの前後のずれ */
  car(car, { spec, size = 1, rub: [from, full], origin = 0, grass }) {
    const share = (spec.mass * 9.8) / 4;
    return {
      size, object: car.group, yaw: () => car.state.yaw,
      wheels: () => car.dynamics.wheels.map((w, i) => {
        const spin = Math.abs(w.omega) * spec.wheelRadius;
        const rub = Math.hypot(w.slip, w.slide) * Math.max(Math.hypot(car.dynamics.vx, car.dynamics.vy), spin);
        // 限界を越えて滑り、荷重も乗っている車輪だけ
        return { x: w.x + origin, y: w.y, front: w.front, grass: grass(i), spin, smoke: ramp(w.use, 1.05, 2.4) * ramp(rub, from, full) * ramp(w.load / share, 0.15, 0.8) };
      }),
    };
  },
  /** ポケバイ：前後 2 輪。滑りは、タイヤの鳴きと同じ（bikedynamics.js） */
  bike(bike) {
    return {
      size: 0.45, many: 2.4, object: bike.group, yaw: () => bike.state.yaw,
      wheels: () => {
        const q = bike.squeal(); const grass = bike.state.onGrass; const spin = Math.abs(bike.speed);
        return [{ x: 0.78, y: 0, front: true, grass, spin, smoke: ramp(q.front, 0.5, 1) * 0.5 }, { x: 0, y: 0, front: false, grass, spin, smoke: ramp(q.rear, 0.2, 0.7) }];
      },
    };
  },
  /** 女の子の GT3：速さの表で走り、タイヤを計算していない。進む向きと車体の向きのずれ（当たって乱れた・お尻を流した）から */
  followed(root) {
    return {
      size: 1, object: root, yaw: () => root.rotation.y,
      wheels: (slip, going) => [[1.3, 0.8, true], [1.3, -0.8, true], [-1.3, 0.8, false], [-1.3, -0.8, false]]
        .map(([x, y, front]) => ({ x, y, front, grass: false, spin: going, smoke: ramp(Math.abs(slip), 0.1, 0.45) * ramp(going, 5, 15) * (front ? 0.4 : 1) })),
    };
  },
};

/**
 * 乗り物の粒。量は、走りの計算（タイヤの滑り・船の速さ・着水の強さ）から決める。
 * @param {{ scene: THREE.Scene, jetski?: object, cruiser?: object, cars?: [object, string][], karts?: object[], bike?: object, herCar?: THREE.Object3D, quality?: number }} options
 */
export function createVehicleSpray({ scene, jetski = null, cruiser = null, cars = [], karts = [], bike = null, herCar = null, quality = 1 }) {
  const share = Math.min(1, Math.max(0.3, quality));
  const puffs = createPuffs({ max: Math.round(1500 * share), name: 'vehicleSpray' });
  scene.add(puffs.points);
  const WATER = new THREE.Color(0.93, 0.97, 1);
  const SMOKE = new THREE.Color(0.8, 0.8, 0.82);
  const DUST = new THREE.Color(0xa8926a);
  const GRASS = new THREE.Color(0x46592a);
  const sources = [
    ...cars.map(([c, spec]) => SOURCES.car(c, { spec: CARS[spec], rub: [1.5, 9], grass: c.wheelGrass })),
    ...karts.map((k) => SOURCES.car(k, { spec: CARS.kart, size: 0.45, rub: [0.8, 3.2], origin: CARS.kart.b, grass: k.wheelGrass })),
    ...(bike ? [SOURCES.bike(bike)] : []),
    ...(herCar ? [SOURCES.followed(herCar)] : []),
  ];
  const owed = new Map();
  /** 1 秒に rate 粒。端数は次のコマへ持ち越す */
  function times(key, rate, dt) {
    const n = (owed.get(key) ?? 0) + rate * share * dt;
    owed.set(key, n % 1);
    return Math.min(24, Math.floor(n));
  }

  function jetskiSpray(dt) {
    const v = jetski.speed;
    const { landed, air } = jetski.motion;
    if (Math.abs(v) < 1.5 && !landed) return;
    const p = jetski.position;
    const yaw = jetski.state.yaw;
    const fx = Math.sin(yaw); const fz = Math.cos(yaw);      // 前
    const lx = fz; const lz = -fx;                            // 左
    const ty = jetski.state.travelYaw;
    const gx = Math.sin(ty) * v; const gz = Math.cos(ty) * v; // 進む速さ
    const top = SEA_LEVEL + 0.05 + jetski.model.position.y;
    const fast = ramp(v, 2, 17);
    const put = (ahead, left, o) => {
      const back = Math.random() * dt;                        // 速いと 1 コマで 30cm 進むので、あいだを埋める
      puffs.emit({ x: p.x + fx * ahead + lx * left - gx * back, z: p.z + fz * ahead + lz * left - gz * back, y: top, color: WATER, ...o });
    };
    if (air < 0.05) {
      // 後ろへ噴いた水：斜め後ろへ高く上がって、落ちる
      const jet = jetski.jetPower * ramp(v, 1, 9);
      for (let i = times('jet', 120 * jet, dt); i > 0; i--) {
        const up = rand(2.2, 5.2) * (0.5 + 0.5 * fast); const out = rand(-0.9, 0.9); const keep = rand(0.25, 0.5);
        put(-1.75, rand(-0.12, 0.12), { vx: gx * keep + lx * out, vz: gz * keep + lz * out, vy: up, life: rand(0.7, 1.2), size: rand(0.2, 0.45), grow: rand(0.6, 1.4), alpha: rand(0.55, 0.95), g: 9.8, drag: 0.7, kind: DROPS });
      }
      for (let i = times('mist', 34 * jet, dt); i > 0; i--) put(-1.9, rand(-0.3, 0.3), { vx: gx * 0.25, vz: gz * 0.25, vy: rand(1, 2.4), life: rand(0.8, 1.6), size: 0.5, grow: rand(1.5, 2.6), alpha: rand(0.2, 0.36), g: 1.6, drag: 1.4, kind: PUFF });
      // 舳先で割った水：船といっしょに進みながら、両わきへ開く（席から見える）。波に当たるほど多い
      const slap = 1 + Math.min(1.5, Math.abs(jetski.motion.vy));
      for (let i = times('bow', 70 * fast * slap, dt); i > 0; i--) {
        const side = Math.random() < 0.5 ? 1 : -1; const out = side * rand(1.8, 4.4); const keep = rand(0.7, 0.98);
        put(rand(0.9, 1.45), side * 0.3, { vx: gx * keep + lx * out, vz: gz * keep + lz * out, vy: rand(1.2, 2.5) * (0.5 + slap * 0.4), life: rand(0.45, 0.8), size: rand(0.1, 0.24), grow: rand(0.4, 0.9), alpha: rand(0.5, 0.9), g: 9.8, drag: 0.8, kind: DROPS });
      }
      // 船べりで切った水：左右へ。曲がると、外側（曲がる向きと逆）へ大きく押し出す
      const turn = jetski.turnRate * v;                       // 左へ曲がると +
      for (const side of [1, -1]) {
        const push = ramp(-turn * side, 1.5, 9);
        for (let i = times(`side${side}`, (70 + 130 * push) * fast, dt); i > 0; i--) {
          const along = rand(-1.2, 1.1); const out = side * (rand(1.4, 3.2) + push * rand(1, 4)); const keep = rand(0.45, 0.75);
          put(along, side * (along > 0.5 ? 0.42 : 0.6), { vx: gx * keep + lx * out, vz: gz * keep + lz * out, vy: rand(1.1, 2.7) * (0.6 + fast * 0.5) + push * rand(0.5, 2.6), life: rand(0.45, 0.95), size: rand(0.14, 0.32), grow: rand(0.4, 0.9) + push * 0.6, alpha: rand(0.5, 0.9), g: 9.8, drag: 0.8, kind: DROPS });
        }
      }
    }
    // 跳ねて着水：まわりへ、ばしゃっと
    if (landed > 0.6) {
      const hard = ramp(landed, 0.6, 4);
      for (let i = Math.round((18 + 50 * hard) * share); i > 0; i--) {
        const a = Math.random() * Math.PI * 2; const out = rand(1.5, 3.5) * (0.6 + hard);
        put(Math.cos(a) * 1.3, Math.sin(a) * 0.6, { vx: gx * 0.5 + (fx * Math.cos(a) + lx * Math.sin(a)) * out, vz: gz * 0.5 + (fz * Math.cos(a) + lz * Math.sin(a)) * out, vy: rand(1.2, 3.6) * (0.5 + hard * 0.7), life: rand(0.6, 1.1), size: rand(0.2, 0.45), grow: rand(0.6, 1.4), alpha: rand(0.6, 0.95), g: 9.8, drag: 0.8, kind: DROPS });
      }
    }
  }

  /** クルーザー：大きな船なので、舳先で割った波が両わきへ低く広がり、船尾は泡立つ */
  function cruiserSpray(dt) {
    const v = cruiser.speed;
    const fast = ramp(v, 2, 10);
    if (fast <= 0) return;
    const p = cruiser.boat.position;
    const { yaw, travelYaw } = cruiser.state;
    const fx = Math.sin(yaw); const fz = Math.cos(yaw);
    const lx = fz; const lz = -fx;
    const gx = Math.sin(travelYaw) * v; const gz = Math.cos(travelYaw) * v;
    const put = (ahead, left, o) => puffs.emit({ x: p.x + fx * ahead + lx * left - gx * Math.random() * dt, z: p.z + fz * ahead + lz * left - gz * Math.random() * dt, y: SEA_LEVEL + 0.1, color: WATER, ...o });
    // 波に舳先が突っ込むほど、大きく割れる
    const slap = Math.min(2.4, 1 + Math.abs(cruiser.motion.vy) * 1.2 + Math.abs(cruiser.motion.wp) * 4);
    for (let i = times('cbow', 150 * fast * slap, dt); i > 0; i--) {
      const side = Math.random() < 0.5 ? 1 : -1; const along = rand(3.6, 6.9); const out = side * rand(1.6, 3.8); const keep = rand(0.5, 0.85);
      put(along, side * THREE.MathUtils.mapLinear(along, 3.6, 6.9, 1.6, 0.35), { vx: gx * keep + lx * out, vz: gz * keep + lz * out, vy: rand(1.5, 3.3) * (0.4 + slap * 0.45), life: rand(0.75, 1.3), size: rand(0.45, 0.9), grow: rand(1.1, 2.4), alpha: rand(0.55, 0.95), g: 9.8, drag: 0.8, kind: DROPS });
    }
    for (let i = times('cstern', 110 * fast, dt); i > 0; i--) {
      const out = rand(-1, 1); const keep = rand(0.15, 0.4);
      put(rand(-6.1, -5.5), rand(-1.5, 1.5), { vx: gx * keep + lx * out, vz: gz * keep + lz * out, vy: rand(1.1, 2.9), life: rand(0.7, 1.2), size: rand(0.45, 0.9), grow: rand(1.1, 2.2), alpha: rand(0.5, 0.9), g: 9.8, drag: 0.8, kind: DROPS });
    }
    for (let i = times('cmist', 24 * fast, dt); i > 0; i--) put(-6, rand(-1.4, 1.4), { vx: gx * 0.2, vz: gz * 0.2, vy: rand(0.6, 1.4), life: rand(1, 1.9), size: 0.8, grow: rand(1.8, 3), alpha: rand(0.12, 0.26), g: 0.9, drag: 1.4, kind: PUFF });
  }

  function groundSpray(source, index, dt) {
    const p = source.object.position;
    const last = source.last ??= p.clone();
    const gx = (p.x - last.x) / dt; const gz = (p.z - last.z) / dt;
    last.copy(p);
    const going = Math.hypot(gx, gz);
    // 止めてある車と、乗り降りで別の場所へ移ったコマは、何も出さない
    if (going < 0.05 || going > 110) return;
    const yaw = source.yaw();
    const sin = Math.sin(yaw); const cos = Math.cos(yaw);
    const slip = going > 2 ? Math.atan2(gx * cos - gz * sin, gx * sin + gz * cos) : 0;
    const s = source.size;
    source.wheels(slip, going).forEach((w, i) => {
      const fastest = Math.max(going, w.spin);
      const key = `${index}:${i}`;
      const place = () => {
        const back = Math.random() * dt;
        return { x: p.x + sin * w.x + cos * w.y - gx * back + rand(-0.1, 0.1) * s, y: p.y + 0.06 * s, z: p.z + cos * w.x - sin * w.y - gz * back + rand(-0.1, 0.1) * s };
      };
      if (w.grass) {
        // 芝と土：ほこりと、はね上げたかけら。小さな乗り物は、遅くても舞うが、低く小さい
        const k = ramp(fastest, 2 * s, 16 * s);
        for (let n = times(`${key}d`, (w.front ? 12 : 32) * k, dt); n > 0; n--) puffs.emit({ ...place(), vx: gx * rand(0.1, 0.4) + rand(-0.8, 0.8) * s, vz: gz * rand(0.1, 0.4) + rand(-0.8, 0.8) * s, vy: rand(0.5, 1.9) * (0.5 + k) * s, life: rand(1.2, 2.8) * (0.4 + 0.6 * s), size: rand(0.3, 0.6) * s, grow: rand(1.4, 3) * (0.5 + k * 0.5) * s, alpha: rand(0.28, 0.5), g: 0.1, drag: 1.5, color: DUST, shade: rand(0.75, 1.05) });
        for (let n = times(`${key}c`, (w.front ? 6 : 24) * k, dt); n > 0; n--) puffs.emit({ ...place(), vx: gx * rand(0.2, 0.7) + rand(-1.2, 1.2) * s, vz: gz * rand(0.2, 0.7) + rand(-1.2, 1.2) * s, vy: rand(1.5, 4.2) * (0.4 + k * 0.6) * (0.3 + 0.7 * s), life: rand(0.5, 0.9) * (0.4 + 0.6 * s), size: rand(0.025, 0.07) * (0.4 + 0.6 * s), grow: 0, alpha: 1, g: 9.8, drag: 0.3, kind: CLOD, color: Math.random() < 0.5 ? GRASS : DUST, shade: rand(0.4, 0.9) });
        return;
      }
      // 舗装：限界を越えて滑ったタイヤの煙
      const k = w.smoke;
      for (let n = times(`${key}s`, 80 * k * (source.many ?? 1) * (0.4 + 0.6 * s), dt); n > 0; n--) puffs.emit({ ...place(), vx: gx * rand(0.1, 0.3) + rand(-0.5, 0.5) * s, vz: gz * rand(0.1, 0.3) + rand(-0.5, 0.5) * s, vy: rand(0.3, 1) * s, life: rand(1.1, 2.6) * (0.3 + 0.7 * s), size: rand(0.45, 0.85) * s, grow: rand(1.6, 3.2) * (0.5 + k * 0.5) * s, alpha: rand(0.2, 0.36) * (0.5 + k * 0.5), g: -0.35, drag: 1.3, color: SMOKE, shade: rand(0.9, 1.05) });
    });
  }

  let theme = null;
  function update(dt, key = 'day') {
    if (!(dt > 0)) return;
    if (key !== theme) { theme = key; const light = LIGHT[key] ?? LIGHT.day; puffs.tint.setRGB(...light); setWakeLight(...light); }
    puffs.update(dt);
    if (jetski?.riding) jetskiSpray(dt);
    if (cruiser?.riding) cruiserSpray(dt);
    sources.forEach((source, i) => { if (source.object.visible) groundSpray(source, i, dt); });
  }
  return { update, points: puffs.points, /** 検証用：これまでに出した粒の数 */ get emitted() { return puffs.emitted; } };
}

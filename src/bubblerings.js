import * as THREE from 'three';
import { SEA_LEVEL } from './hill.js';
import { REEF } from './reef.js';
import { textPlane } from './textplane.js';

/**
 * ダイビングのバブルリングくぐり。潜ると、目の前から 12 個の輪がサンゴ礁の中へ続く。順にくぐって点を稼ぐ。
 *
 *   - 輪をくぐる 10 点、まんなかを通ると +5 点、6 個目と 12 個目の金の輪は 30 点
 *   - 抜かさずに続けると、3 個目から +2・+4 …（最大 +10）。抜かした輪は消えて、続きは数え直し
 *   - 12 個でひと区切り。点とベスト（このブラウザに覚える）を出して、少しするといまいる所から次の 12 個
 *   - 時間切れや失敗は無い。輪から離れて迷ったら、残りの輪が目の前に出直す
 */
export const RINGS = 12;
const RADIUS = 0.85;          // 輪の半径（m）
const GAP = 5.2;              // 輪と輪の間（m）
const SHOWN = 3;              // いちどに見せる数
const CENTER = 0.4;           // まんなかとみなす範囲（半径に対する割合）
const LOST = 13;              // 次の輪からこれより離れて 3 秒たつと、出直す
const KEY = 'vrsample.dive';
const isGold = (i) => i % 6 === 5;

/** くぐった輪の点 */
export function ringPoints({ gold = false, center = false, chain = 1 } = {}) {
  return (gold ? 30 : 10) + (center ? 5 : 0) + Math.min(10, Math.max(0, chain - 2) * 2);
}

/**
 * 輪の並び。from から yaw の向きへ始めて、少しずつ曲がりながら続く。根（サンゴの山）と海の底・水面を避ける
 * @returns {{ x, y, z, yaw, pitch }[]}
 */
export function layCourse({ from, yaw, count = RINGS, floorAt, random = Math.random }) {
  const rings = [];
  let { x, y, z } = from;
  let bend = 0;
  for (let i = 0; i < count; i++) {
    let best = null;
    for (let t = 0; t < 14; t++) {
      // はじめの輪は正面。あとは、前と同じほうへ曲がりやすく（きれいな弧になる）
      const turn = i === 0 ? (t ? (random() - 0.5) * t * 0.15 : 0) : THREE.MathUtils.clamp(bend * 0.6 + (random() - 0.5) * 0.9, -0.6, 0.6);
      const a = yaw + turn;
      const nx = x + Math.sin(a) * GAP;
      const nz = z + Math.cos(a) * GAP;
      // 途中の根も越えられる高さ
      let floor = -Infinity;
      for (let k = 0.25; k <= 1; k += 0.25) for (const s of [-0.7, 0, 0.7]) {
        floor = Math.max(floor, floorAt(x + (nx - x) * k + Math.cos(a) * s, z + (nz - z) * k - Math.sin(a) * s));
      }
      const low = floor + RADIUS + 0.5;
      const high = SEA_LEVEL - RADIUS - 0.5;
      const want = y + (random() - 0.5) * 2.2;
      const ny = Math.min(high, Math.max(low, Math.max(y - 1.3, Math.min(y + 1.3, want))));
      const out = Math.max(0, Math.hypot(nx - REEF.x, nz - REEF.z) - REEF.r * 0.85);
      // 外へ出る・急に上がる・前の輪と重なるほど悪い
      const near = rings.slice(0, -1).some((r) => Math.hypot(r.x - nx, r.y - ny, r.z - nz) < 3);
      const bad = out * 2 + Math.max(0, Math.abs(ny - y) - 1.3) * 6 + Math.max(0, low - high) * 20 + (near ? 3 : 0) + random() * 0.5;
      if (!best || bad < best.bad) best = { bad, turn, x: nx, y: ny, z: nz, yaw: a };
    }
    // ふちに近づいたら、いつもより大きく、礁のまん中のほうへ曲がる
    if (i > 0 && Math.hypot(best.x - REEF.x, best.z - REEF.z) > REEF.r * 0.95) {
      const home = Math.atan2(REEF.x - x, REEF.z - z);
      const d = Math.atan2(Math.sin(home - yaw), Math.cos(home - yaw));
      const a = yaw + THREE.MathUtils.clamp(d, -0.85, 0.85);
      const nx = x + Math.sin(a) * GAP;
      const nz = z + Math.cos(a) * GAP;
      let floor = floorAt(nx, nz);
      for (let k = 0.25; k < 1; k += 0.25) floor = Math.max(floor, floorAt(x + (nx - x) * k, z + (nz - z) * k));
      best = { turn: a - yaw, x: nx, y: Math.min(SEA_LEVEL - RADIUS - 0.5, Math.max(y, floor + RADIUS + 0.5)), z: nz, yaw: a };
    }
    rings.push({ x: best.x, y: best.y, z: best.z, yaw: best.yaw, pitch: 0 });
    bend = best.turn;
    ({ x, y, z, yaw } = best);
  }
  // 輪の向き：前の輪から次の輪への向き（くぐると、次の輪が正面に見える）
  rings.forEach((r, i) => {
    const a = rings[i - 1] ?? from;
    const b = rings[i + 1] ?? r;
    r.yaw = Math.atan2(b.x - a.x, b.z - a.z);
    r.pitch = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)) * 0.6;
  });
  return rings;
}

/** 泡の輪：ふちが明るく、まんなかは透ける。表面はゆらゆら波打つ */
function ringMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uColor: { value: new THREE.Color(0xe6fbff) }, uAlpha: { value: 1 }, uLight: { value: 1 },
    }]),
    fog: true,
    vertexShader: `
      #include <fog_pars_vertex>
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float a = atan(position.y, position.x);
        vec3 p = position + normal * (0.016 * sin(a * 7.0 + uTime * 3.1) + 0.012 * sin(a * 12.0 - uTime * 4.3));
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        vN = normalMatrix * normal;
        vV = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uColor;
      uniform float uAlpha;
      uniform float uLight;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec3 n = normalize(vN);
        float rim = 1.0 - abs(dot(n, normalize(vV)));
        float top = smoothstep(0.1, 1.0, n.y * (gl_FrontFacing ? 1.0 : -1.0));
        gl_FragColor = vec4(uColor * (0.55 + 0.6 * rim + 0.5 * top) * uLight, clamp(0.22 + 0.75 * rim * rim + 0.4 * top, 0.0, 1.0) * uAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/**
 * @param {object} o
 * @param {THREE.Object3D} o.parent 潜っているあいだだけ見えるグループ
 * @param {(x: number, z: number) => number} o.floorAt 根と海の底の高さ
 * @param {THREE.Texture} o.bubbleTexture
 * @param {(p: THREE.Vector3, n: number) => void} o.blow 泡を出す
 */
export function createBubbleRings({ parent, floorAt, bubbleTexture, blow }) {
  const group = new THREE.Group();
  group.name = 'bubbleRings';
  parent.add(group);
  const torus = new THREE.TorusGeometry(RADIUS, 0.075, 12, 56);
  const POP = 0.6;
  // 輪のまわりの小さな泡
  const N = 46;
  const dots = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = RADIUS + (Math.random() - 0.5) * 0.3;
    dots.set([Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * 0.22], i * 3);
  }
  const dotGeo = new THREE.BufferGeometry();
  dotGeo.setAttribute('position', new THREE.BufferAttribute(dots, 3));
  const meshes = Array.from({ length: RINGS }, (_, i) => {
    const g = new THREE.Group();
    g.rotation.order = 'YXZ';
    const mat = ringMaterial();
    if (isGold(i)) mat.uniforms.uColor.value.setHex(0xffc63a);
    const mesh = new THREE.Mesh(torus, mat);
    mesh.renderOrder = 3;
    const pts = new THREE.Points(dotGeo, new THREE.PointsMaterial({ map: bubbleTexture, size: 0.06, color: isGold(i) ? 0xffe08a : 0xffffff, transparent: true, depthWrite: false }));
    pts.renderOrder = 3;
    g.add(mesh, pts);
    g.visible = false;
    group.add(g);
    return { g, mat, pts, pop: 0, show: 0 };
  });
  const plus = textPlane(512, 192, 0.42);
  const result = textPlane(768, 320, 0.8);
  const panel = textPlane(512, 128, 0.12);
  parent.add(plus.sprite, result.sprite, panel.sprite);

  let course = [];
  let next = 0;
  let score = 0;
  let chain = 0;
  let passed = 0;
  let time = 0;
  let plusFor = 0;
  let resultFor = 0;
  let lost = 0;
  let light = 1;
  let onPass = null;
  let onFinish = null;
  let best = 0;
  try { best = Number(JSON.parse(localStorage.getItem(KEY) ?? 'null')?.best) || 0; } catch { /* 覚えていない */ }
  const last = new THREE.Vector3();
  let hasLast = false;
  const v = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const m = new THREE.Matrix4();

  function place(from, yaw, start = 0) {
    const laid = layCourse({ from, yaw, count: RINGS - start, floorAt });
    course = [...course.slice(0, start), ...laid];
    for (let i = start; i < RINGS; i++) {
      const { g } = meshes[i];
      g.position.copy(course[i]);
      g.rotation.set(-course[i].pitch, course[i].yaw, 0);
      meshes[i].pop = 0;
      meshes[i].show = 0;
    }
    lost = 0;
    hasLast = false;
  }
  function begin(from, yaw) {
    next = score = chain = passed = 0;
    resultFor = plusFor = 0;
    course = [];
    place(from, yaw);
  }

  function pass(i, off) {
    chain = i === next ? chain + 1 : 1;
    const gold = isGold(i);
    const center = off < RADIUS * CENTER;
    const got = ringPoints({ gold, center, chain });
    score += got;
    passed += 1;
    meshes[i].pop = POP;
    for (let k = 0; k < 10; k++) {
      const t = (k / 10) * Math.PI * 2;
      blow(meshes[i].g.localToWorld(v.set(Math.cos(t) * RADIUS, Math.sin(t) * RADIUS, 0)), 3);
    }
    next = i + 1;
    const r = course[next] ?? course[i];
    // 点は、次の輪のほうに出す（くぐった輪は、もう後ろ）
    plus.sprite.position.lerpVectors(course[i], r, next < RINGS ? 0.55 : 0);
    if (next >= RINGS) plus.sprite.position.addScaledVector(v.set(Math.sin(course[i].yaw), 0, Math.cos(course[i].yaw)), 2.6);
    plus.sprite.position.y += 0.5;
    plus.write([`+${got}`, ...(center ? ['まんなか！'] : chain >= 3 ? [`${chain} れんぞく`] : [])], { color: gold ? '#ffd94a' : '#ffffff' });
    plusFor = 1.3;
    onPass?.({ index: i, chain, gold, center, got });
    if (next >= RINGS) {
      const record = score > best;
      if (record) {
        best = score;
        try { localStorage.setItem(KEY, JSON.stringify({ best })); } catch { /* 覚えられなくてもよい */ }
      }
      result.write([`${score} 点`, record ? 'ベスト こうしん！' : `ベスト ${best} 点`, `くぐった輪 ${passed} / ${RINGS}`], { color: '#ffe27a', box: true });
      resultFor = 6;
      onFinish?.({ score, best, record, passed });
    }
  }

  return {
    group,
    begin,
    set onPass(fn) { onPass = fn; },
    set onFinish(fn) { onFinish = fn; },
    /** 水の中の明るさ（夜は輪も暗めに） */
    setLight(k) { light = k; },
    get course() { return course; },
    get next() { return next; },
    get score() { return score; },
    get best() { return best; },
    /** PC・スマホの表示の文 */
    get text() { return `リング ${Math.min(next, RINGS)}/${RINGS}・${score} 点（ベスト ${best}）`; },
    /**
     * @param {number} dt
     * @param {THREE.Vector3} at 体（VR は目）の位置
     * @param {number} yaw 泳ぐ向き
     * @param {{ camera: THREE.Camera, xr: boolean }} view
     */
    update(dt, at, yaw, { camera, xr }) {
      time += dt;
      // くぐったか：前のコマからの動きが、輪の面を横切って、輪の中を通ったか。先の輪でもよい（抜かした輪は消える）
      if (hasLast && resultFor <= 0) {
        for (let i = next; i < Math.min(RINGS, next + SHOWN); i++) {
          const { g } = meshes[i];
          g.updateMatrixWorld();
          m.copy(g.matrixWorld).invert();
          a.copy(last).applyMatrix4(m);
          b.copy(at).applyMatrix4(m);
          if ((a.z < 0) === (b.z < 0)) continue;
          v.lerpVectors(a, b, a.z / (a.z - b.z));
          const off = Math.hypot(v.x, v.y);
          if (off < RADIUS) { pass(i, off); break; }
        }
      }
      last.copy(at);
      hasLast = true;
      // 迷ったら、残りの輪を目の前から並べ直す
      if (next < RINGS) {
        lost = at.distanceTo(course[next]) > LOST ? lost + dt : 0;
        if (lost > 3) { chain = 0; place(at, yaw, next); }
      }
      for (let i = 0; i < RINGS; i++) {
        const r = meshes[i];
        const wanted = i >= next && i < next + SHOWN && next < RINGS;
        r.pop = Math.max(0, r.pop - dt);
        r.show += ((wanted ? 1 : 0) - r.show) * Math.min(1, dt * 4);
        const alpha = r.pop > 0 ? r.pop / POP : r.show;
        r.g.visible = alpha > 0.02;
        if (!r.g.visible) continue;
        const now = i === next;                    // 次にくぐる輪は、明るく、ゆっくり脈打つ
        const grow = r.pop > 0 ? 1 + (1 - r.pop / POP) * 0.6 : 1 + (now ? 0.03 * Math.sin(time * 3) : 0);
        r.g.scale.setScalar(grow);
        r.pts.rotation.z = time * (i % 2 ? 0.5 : -0.5);
        r.mat.uniforms.uTime.value = time + i;
        r.mat.uniforms.uAlpha.value = alpha * (now || r.pop > 0 ? 1 : 0.55);
        r.mat.uniforms.uLight.value = (now ? 1.15 : 0.85) * (0.55 + 0.45 * light);
        r.pts.material.opacity = alpha * (now ? 0.9 : 0.5);
      }
      plusFor = Math.max(0, plusFor - dt);
      plus.sprite.visible = plusFor > 0;
      plus.sprite.material.opacity = Math.min(1, plusFor * 2.5);
      if (plusFor > 0) plus.sprite.position.y += dt * 0.25;
      // 結果：目の前に出す。消えたら、いまの向きへ次の 12 個
      camera.getWorldDirection(v);
      camera.getWorldPosition(a);
      if (resultFor > 0) {
        resultFor -= dt;
        b.copy(a).addScaledVector(v, 2.4);
        if (!result.sprite.visible) result.sprite.position.copy(b);
        result.sprite.position.lerp(b, Math.min(1, dt * 2.5));
        result.sprite.visible = plusFor <= 0;
        if (resultFor <= 0) { result.sprite.visible = false; begin(at, yaw); }
      } else result.sprite.visible = false;
      // VR：得点を視界の下のほうに（少し遅れてついてくる）
      panel.sprite.visible = xr && resultFor <= 0;
      if (xr) {
        b.copy(a).addScaledVector(v.setY(0).normalize(), 1.15);
        b.y -= 0.5;
        if (panel.sprite.position.distanceTo(b) > 2) panel.sprite.position.copy(b);
        panel.sprite.position.lerp(b, Math.min(1, dt * 3));
        panel.write([`リング ${next}/${RINGS}　${score} 点`], { box: true });
      }
    },
  };
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SEA_LEVEL, hillHeight } from './hill.js';
import { mulberry, textured, addGlow, reefGlow, rockGeometry, brainGeometry, branchGeometry, tableGeometry, tubeGeometry, softGeometry, anemoneGeometry, fanGeometry, fanTexture } from './coral.js';

/**
 * 浜の沖のサンゴ礁（スキューバダイビングで潜って見る）。
 *
 * 砂浜の西の沖（REEF、水深 6〜7.5m）に、岩の上に育ったサンゴの山（根）が 10 か所ほどと、そのあいだの砂地。
 *   - 岩（根の土台）：でこぼこの岩をいくつか重ねる
 *   - サンゴ：枝サンゴ（ミドリイシ）・テーブルサンゴ・脳サンゴ・柱のサンゴ（筒の海綿）・ソフトコーラル
 *   - ウミウチワ（扇の形。波でゆれる）・イソギンチャク（触手がゆれる。クマノミの家）・海草（砂地でゆれる）
 *   - 砂地のヒトデ・ウニ・シャコガイ（青い外套膜）
 *   - 砂地にゆれる光の網（コースティクス）と、水面から差しこむ光の筋
 * サンゴと岩の形と質感は coral.js。形はインスタンス（同じ形を色と大きさを変えて何度も）で描く。潜っているあいだだけ見せる（visible）。
 * 揺れはシェーダー（onBeforeCompile で頂点を時間でずらす）なので、毎フレームの計算は時間を進めるだけ
 */
export const REEF = { x: -52, z: -155, r: 26 };

const rand = mulberry(20260929);
const R = (a, b) => a + rand() * (b - a);
const pick = (list) => list[Math.floor(rand() * list.length)];

/** 揺れる材料：y が高いほど（根元から離れるほど）、時間と場所で左右にゆれる */
function swayMaterial(mat, time, { amp = 0.08, freq = 1.3, height = 1, glow = 0 } = {}) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vSway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
            vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          #else
            vec3 base = vec3(0.0);
          #endif
          float h = clamp(position.y / ${height.toFixed(3)}, 0.0, 1.5);
          float ph = base.x * 0.7 + base.z * 0.9;
          vSway = ph;
          transformed.x += sin(uTime * ${freq.toFixed(3)} + ph) * ${amp.toFixed(3)} * h * h;
          transformed.z += cos(uTime * ${(freq * 0.8).toFixed(3)} + ph * 1.3) * ${(amp * 0.6).toFixed(3)} * h * h;
        }`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSway;');
    if (glow) addGlow(shader, glow, 'vSway');
  };
  mat.customProgramCacheKey = () => `sway${amp}${freq}${height}|${glow}`;
  return mat;
}

/** 足し算の光（光の筋・光の網）を、遠くでは霧の色に寄せずに消す（寄せると、遠くほど明るく浮いて見える） */
function fadeInFog(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', '#ifdef USE_FOG\n  gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);\n#endif');
  };
  mat.customProgramCacheKey = () => 'fadeInFog';
  return mat;
}

/** インスタンスを並べる。items は { x, y, z, s, sy?, yaw?, tilt?, color } */
function instanced(geo, mat, items) {
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  items.forEach((it, i) => {
    e.set(it.tilt ?? 0, it.yaw ?? 0, it.roll ?? 0, 'YXZ');
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.s * (it.sx ?? 1), it.s * (it.sy ?? 1), it.s * (it.sz ?? 1)));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(it.color ?? 0xffffff));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** 砂地のゆれる光の網（コースティクス）のテクスチャ */
function causticTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  const img = x.createImageData(S, S);
  // いくつかの点のまわりの、ボロノイの境目を明るく
  const rng = mulberry(5);
  const pts = Array.from({ length: 26 }, () => [rng() * S, rng() * S]);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      let d1 = 1e9;
      let d2 = 1e9;
      for (const [px, py] of pts) {
        for (const ox of [-S, 0, S]) {
          for (const oy of [-S, 0, S]) {
            const d = Math.hypot(i - px - ox, j - py - oy);
            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
          }
        }
      }
      const edge = Math.max(0, 1 - (d2 - d1) / 7);
      const v = Math.round(255 * edge ** 1.6);
      const k = (j * S + i) * 4;
      img.data[k] = v;
      img.data[k + 1] = v;
      img.data[k + 2] = v;
      img.data[k + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function createReef() {
  const group = new THREE.Group();
  group.name = 'reef';
  group.visible = false;
  const time = { value: 0 };
  const groundAt = (x, z) => hillHeight(x, z);
  const C = REEF;

  // --- 根（岩の上のサンゴの山）の場所 -------------------------------------------
  const heads = [];
  for (let k = 0; k < 15; k++) {
    for (let tries = 0; tries < 60; tries++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * C.r * 0.92;
      const x = C.x + Math.cos(a) * r;
      const z = C.z + Math.sin(a) * r;
      if (heads.some((h) => Math.hypot(h.x - x, h.z - z) < 6.5)) continue;
      heads.push({ x, z, y: groundAt(x, z), size: R(1.8, 3.2) });
      break;
    }
  }

  // --- 岩 --------------------------------------------------------------------------
  const rocks = [];
  const ROCK = [0x6d6358, 0x7a6f66, 0x5f5a5f, 0x7b6a70, 0x86796a];
  for (const h of heads) {
    const n = 3 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * h.size * 0.6;
      const x = h.x + Math.cos(a) * d;
      const z = h.z + Math.sin(a) * d;
      const s = h.size * R(0.45, 0.8) * (1 - d / (h.size * 1.4));
      rocks.push({ x, y: groundAt(x, z) + s * 0.25, z, s, sy: R(0.55, 0.85), yaw: rand() * 6, color: pick(ROCK) });
    }
  }
  // 砂地の小さな石
  for (let k = 0; k < 30; k++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * C.r;
    const x = C.x + Math.cos(a) * r;
    const z = C.z + Math.sin(a) * r;
    rocks.push({ x, y: groundAt(x, z) + 0.05, z, s: R(0.15, 0.4), sy: 0.6, yaw: rand() * 6, color: pick(ROCK) });
  }
  const big = rocks.length - 30;
  const rockMat = textured(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'rock');
  group.add(instanced(rockGeometry(9), rockMat, rocks.slice(0, big)), instanced(rockGeometry(4), rockMat, rocks.slice(big)));
  /** 岩の上の面の高さ（岩の外は砂地） */
  const rockTop = (x, z) => rocks.reduce((y, r) => { const d = ((x - r.x) ** 2 + (z - r.z) ** 2) / (r.s * 0.95) ** 2; return d < 1 ? Math.max(y, r.y + r.s * r.sy * 0.93 * Math.sqrt(1 - d)) : y; }, groundAt(x, z));

  // 根の上の置き場所（岩の上面のあたり）
  const onHead = (h, spread = 0.9) => {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * h.size * spread;
    const x = h.x + Math.cos(a) * d;
    const z = h.z + Math.sin(a) * d;
    return { x, z, y: rockTop(x, z) - 0.02 };
  };
  const onSand = () => {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * C.r;
    const x = C.x + Math.cos(a) * r;
    const z = C.z + Math.sin(a) * r;
    return { x, z, y: groundAt(x, z) };
  };

  // --- 脳サンゴ -----------------------------------------------------------------------
  const brainGeo = brainGeometry();
  const brainMat = textured(new THREE.MeshStandardMaterial({ roughness: 0.8 }), 'maze');
  const BRAIN = [0xa8965a, 0x86985a, 0xa87c58, 0x8f8298, 0x6a9a7c, 0xb8a06a];
  const brains = [];
  for (const h of heads) for (let k = 0; k < 5; k++) { const p = onHead(h); brains.push({ ...p, s: R(0.25, 0.55), sy: R(0.7, 1), yaw: rand() * 6, color: pick(BRAIN) }); }
  group.add(instanced(brainGeo, brainMat, brains));

  // --- 枝サンゴ（3 つの形） -----------------------------------------------------------
  const polypMat = textured(new THREE.MeshStandardMaterial({ roughness: 0.75 }), 'polyp');
  const BRANCH = [0xd8698a, 0x9468d0, 0x4fa9c8, 0xd0a044, 0x8cb85a, 0xd87850, 0xb98a5e];
  for (let v = 0; v < 3; v++) {
    const items = [];
    for (const h of heads) for (let k = 0; k < 4; k++) { const p = onHead(h, 0.85); items.push({ ...p, s: R(0.5, 1.1), yaw: rand() * 6, color: pick(BRANCH) }); }
    group.add(instanced(branchGeometry(100 + v, v), polypMat, items));
  }

  // 砂地にも小さなサンゴを散らす（根と根のあいだが、ただの砂にならないように）
  {
    const small = [];
    for (let k = 0; k < 70; k++) { const p = onSand(); small.push({ ...p, s: R(0.15, 0.35), sy: R(0.6, 1), yaw: rand() * 6, color: pick(BRAIN) }); }
    group.add(instanced(brainGeo, brainMat, small));
    const twigs = [];
    for (let k = 0; k < 50; k++) { const p = onSand(); twigs.push({ ...p, s: R(0.25, 0.5), yaw: rand() * 6, color: pick(BRANCH) }); }
    group.add(instanced(branchGeometry(300, 1), polypMat, twigs));
  }

  // --- テーブルサンゴ -------------------------------------------------------------------
  const tables = [];
  for (const h of heads) for (let k = 0; k < 2; k++) if (rand() < 0.75) { const p = onHead(h, 0.7); tables.push({ ...p, s: R(0.9, 1.7), yaw: rand() * 6, tilt: R(-0.12, 0.12), color: pick([0xb89a62, 0x8aa868, 0xb88460, 0x7f9fb0]) }); }
  group.add(instanced(tableGeometry(), polypMat, tables));

  // --- 柱のサンゴ・筒の海綿 -----------------------------------------------------------
  const tubeMat = textured(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 'sponge');
  const TUBE = [0xd87a38, 0x9a62c8, 0xd0b840, 0xc85078, 0x4a90c0];
  for (let v = 0; v < 2; v++) {
    const items = [];
    for (let k = 0; k < 18; k++) { const p = rand() < 0.75 ? onHead(pick(heads), 1) : onSand(); items.push({ ...p, s: R(0.4, 0.9), yaw: rand() * 6, color: pick(TUBE) }); }
    group.add(instanced(tubeGeometry(200 + v), tubeMat, items));
  }

  // --- ソフトコーラル（ゆれる、ふさふさ） --------------------------------------------
  const soft = [];
  for (const h of heads) for (let k = 0; k < 4; k++) { const p = onHead(h); soft.push({ ...p, s: R(0.6, 1.1), yaw: rand() * 6, color: pick([0xe8709a, 0xe0b850, 0xc85a70, 0xe08850, 0xa880d8]) }); }
  const softMat = swayMaterial(new THREE.MeshStandardMaterial({ roughness: 0.9, emissive: 0x221018 }), time, { amp: 0.05, freq: 1.1, height: 0.5, glow: 0.5 });
  softMat.vertexColors = true;
  group.add(instanced(softGeometry(71), softMat, soft));

  // --- イソギンチャク（クマノミの家） -------------------------------------------------
  const anemones = [];
  for (let k = 0; k < 6; k++) {
    const h = heads[k % heads.length];
    const p = onHead(h, 0.7);
    anemones.push({ ...p, s: R(1.3, 1.8), yaw: rand() * 6, color: pick([0xd9e8a0, 0xf0b8d0, 0xb0e0d0]) });
  }
  const anemoneMat = swayMaterial(new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: 0x1a1a10 }), time, { amp: 0.07, freq: 1.6, height: 0.45, glow: 0.8 });
  anemoneMat.vertexColors = true;
  group.add(instanced(anemoneGeometry(), anemoneMat, anemones));

  // --- ウミウチワ -----------------------------------------------------------------------
  const fans = [];
  for (const h of heads) for (let k = 0; k < 2; k++) if (rand() < 0.8) { const p = onHead(h, 1); fans.push({ ...p, s: R(0.8, 1.5), yaw: rand() * Math.PI, color: pick([0xb04ad0, 0xe0503a, 0xf0a030, 0xd84890]) }); }
  const fanGeo = fanGeometry();
  const fanMat = swayMaterial(new THREE.MeshStandardMaterial({ map: fanTexture(), alphaTest: 0.35, vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), time, { amp: 0.12, freq: 0.9, height: 1, glow: 0.45 });
  group.add(instanced(fanGeo, fanMat, fans));

  // --- 海草（砂地） -------------------------------------------------------------------
  const blades = [];
  for (let k = 0; k < 7; k++) {
    const c0 = onSand();
    for (let j = 0; j < 40; j++) {
      const x = c0.x + R(-1.6, 1.6);
      const z = c0.z + R(-1.6, 1.6);
      blades.push({ x, y: groundAt(x, z), z, s: R(0.35, 0.8), sx: 0.06, yaw: rand() * 6, color: pick([0x4f8f3a, 0x6aa64a, 0x3d7a3a]) });
    }
  }
  const bladeGeo = new THREE.PlaneGeometry(1, 1, 1, 5);
  bladeGeo.translate(0, 0.5, 0);
  const bladeMat = swayMaterial(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), time, { amp: 0.18, freq: 1.2, height: 1, glow: 0.12 });
  group.add(instanced(bladeGeo, bladeMat, blades));

  // --- ヒトデ・ウニ・シャコガイ --------------------------------------------------------
  const star = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const r = k % 2 === 0 ? 1 : 0.38;
    if (k === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r); else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
  starGeo.rotateX(-Math.PI / 2);
  const stars = [];
  for (let k = 0; k < 14; k++) { const p = onSand(); stars.push({ ...p, y: p.y + 0.02, s: R(0.09, 0.14), yaw: rand() * 6, color: pick([0xe8662a, 0x3a6fd0, 0xd23a3a, 0xf0b040]) }); }
  group.add(instanced(starGeo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), stars));
  // ウニ：黒いとげの玉
  const urchinParts = [new THREE.SphereGeometry(0.35, 10, 8).toNonIndexed()];
  for (let k = 0; k < 60; k++) {
    const v = new THREE.Vector3().randomDirection();
    if (v.y < -0.2) continue;
    const sp = new THREE.ConeGeometry(0.025, 0.7, 4);
    sp.translate(0, 0.35, 0);
    sp.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v));
    urchinParts.push(sp.toNonIndexed());
  }
  const urchinGeo = mergeGeometries(urchinParts);
  urchinGeo.computeVertexNormals();
  const urchins = [];
  for (let k = 0; k < 12; k++) { const p = rand() < 0.6 ? onHead(pick(heads), 1.1) : onSand(); urchins.push({ ...p, y: p.y + 0.05, s: R(0.12, 0.2), yaw: rand() * 6, color: 0x1a1420 }); }
  group.add(instanced(urchinGeo, new THREE.MeshStandardMaterial({ roughness: 0.5 }), urchins));
  // シャコガイ：波打つ殻と、青緑に光る外套膜
  const clamShell = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
  {
    const p = clamShell.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      p.setY(i, p.getY(i) * 0.55 + Math.sin(a * 6) * 0.06);
      p.setX(i, p.getX(i) * 1.4);
    }
    clamShell.computeVertexNormals();
  }
  const clams = [];
  for (let k = 0; k < 6; k++) { const p = onHead(pick(heads), 0.9); clams.push({ ...p, y: p.y + 0.12, s: R(0.16, 0.26), yaw: rand() * 6, color: 0xcfc6b4 }); }
  group.add(instanced(clamShell, new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), clams));
  const mantle = new THREE.CircleGeometry(1, 20);
  mantle.rotateX(-Math.PI / 2);
  mantle.scale(1.3, 1, 0.34);
  group.add(instanced(mantle, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x1f6fa8, emissiveIntensity: 0.6, roughness: 0.3 }), clams.map((c) => ({ ...c, y: c.y + 0.005, color: pick([0x2f8ad8, 0x3ac0b0, 0x6a4ad8]) }))));

  // --- コースティクス（砂地にゆれる光の網）：地形に沿った網目を、足し算の光で2枚重ねる -----------
  const causticTex = causticTexture();
  const N = 48;
  const size = (C.r + 14) * 2;
  const cg = new THREE.PlaneGeometry(size, size, N, N);
  cg.rotateX(-Math.PI / 2);
  {
    const p = cg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + C.x;
      const z = p.getZ(i) + C.z;
      p.setXYZ(i, x, groundAt(x, z) + 0.06, z);
    }
    cg.computeVertexNormals();
  }
  const causticMats = [0, 1].map((k) => {
    const t = causticTex.clone();
    t.needsUpdate = true;
    t.repeat.set(size / (k ? 5.5 : 4), size / (k ? 5.5 : 4));
    return fadeInFog(new THREE.MeshBasicMaterial({ map: t, color: k ? 0x7fd6ff : 0xa0f0ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }));
  });
  for (const m of causticMats) {
    const mesh = new THREE.Mesh(cg, m);
    mesh.renderOrder = 1;
    group.add(mesh);
  }

  // --- 水面から差しこむ光の筋 --------------------------------------------------------
  const rayTex = (() => {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 128;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 32, 128);
    const h = x.createLinearGradient(0, 0, 32, 0);
    h.addColorStop(0, 'rgba(0,0,0,1)');
    h.addColorStop(0.5, 'rgba(0,0,0,0)');
    h.addColorStop(1, 'rgba(0,0,0,1)');
    x.globalCompositeOperation = 'destination-out';
    x.fillStyle = h;
    x.fillRect(0, 0, 32, 128);
    return new THREE.CanvasTexture(c);
  })();
  const rays = [];
  const rayMat = fadeInFog(new THREE.MeshBasicMaterial({ map: rayTex, color: 0xcff6ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true }));
  for (let k = 0; k < 14; k++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * C.r;
    const x = C.x + Math.cos(a) * r;
    const z = C.z + Math.sin(a) * r;
    const len = SEA_LEVEL - groundAt(x, z);
    const w = R(0.8, 2.2);
    const ray = new THREE.Group();
    for (const yaw of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), rayMat);
      m.position.y = -len / 2;
      m.rotation.y = yaw;
      ray.add(m);
    }
    ray.position.set(x, SEA_LEVEL, z);
    ray.rotation.z = 0.18;           // 日の差す向きへ少し傾ける
    ray.userData.phase = rand() * 6;
    group.add(ray);
    rays.push(ray);
  }

  function update(dt, eye = null) {
    time.value += dt;
    reefGlow.time.value = time.value;
    causticMats[0].map.offset.set(time.value * 0.03, time.value * 0.018);
    causticMats[1].map.offset.set(-time.value * 0.022, time.value * 0.027);
    for (const ray of rays) {
      ray.rotation.z = 0.18 + Math.sin(time.value * 0.4 + ray.userData.phase) * 0.05;
      // 近づくと薄く（筋の中に入ると板が見えてしまう）
      if (eye) ray.visible = Math.hypot(eye.x - ray.position.x, eye.z - ray.position.z) > 2.5;
    }
  }

  return {
    group,
    update,
    /** 上から差す光の強さ（昼 1）。光の筋と、砂の上の光の網 */
    setLight(k) { rayMat.opacity = 0.16 * k; for (const m of causticMats) m.opacity = 0.12 * k; },
    /** 夜、サンゴがほのかに光る強さ（0 で光らない） */
    setGlow(k) { reefGlow.amount.value = k; },
    heads,
    /** イソギンチャクの場所（クマノミの家）。y は触手の上のあたり */
    anemones: anemones.map((a) => new THREE.Vector3(a.x, a.y + 0.25 * a.s, a.z)),
    /** 海の底の高さ */
    groundAt,
    /** 根（岩とサンゴ）の上の高さ。根の外は砂地 */
    floorAt(x, z) {
      let y = groundAt(x, z);
      for (const h of heads) {
        const d = Math.hypot(x - h.x, z - h.z);
        if (d < h.size * 1.1) y = Math.max(y, h.y + h.size * 0.75 * (1 - (d / (h.size * 1.1)) ** 2));
      }
      return y;
    },
    time,
  };
}

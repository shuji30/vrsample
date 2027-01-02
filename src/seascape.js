import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { floatOnWaves, waveHeight } from './waves.js';

/**
 * 沖の景色：灯台・ヨット・島の飾り（岩肌の材質、森、岸の岩、海の鳥居）。置くのは hill.js（灯台・ヨット）と nature.js（島）。
 *
 * 部品は、色を頂点に焼いて材質ごとに 1 つにまとめる（灯台もヨットも、描画命令は数回）。原点はどれも海面の高さ
 */

// --- 小さな道具 -----------------------------------------------------------------
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const mix = (a, b, t) => a + (b - a) * t;
function noise(x, y, z) {
  const ix = Math.floor(x); const iy = Math.floor(y); const iz = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t);
  const fx = s(x - ix); const fy = s(y - iy); const fz = s(z - iz);
  const row = (j, k) => mix(hash(ix, iy + j, iz + k), hash(ix + 1, iy + j, iz + k), fx);
  return mix(mix(row(0, 0), row(1, 0), fy), mix(row(0, 1), row(1, 1), fy), fz);
}
const fbm = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3, z * 4.3) * 0.15;
function seeded(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

/** 形に色を焼く（color は 16 進か、(x, y, z, 出力の Color) の関数）。まとめられるように、位置・法線・色だけにする */
function paint(geometry, color, matrix = null) {
  const g = geometry.index ? geometry : mergeVertices(geometry);
  if (matrix) g.applyMatrix4(matrix);
  const p = g.attributes.position;
  const c = new THREE.Color();
  const out = new Float32Array(p.count * 3);
  if (typeof color !== 'function') c.set(color);
  for (let i = 0; i < p.count; i++) {
    if (typeof color === 'function') color(p.getX(i), p.getY(i), p.getZ(i), c);
    c.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  return g;
}
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const at = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
const box = (w, h, d, color, ...place) => paint(new THREE.BoxGeometry(w, h, d), color, at(...place));
const tube = (r0, r1, h, color, seg, ...place) => paint(new THREE.CylinderGeometry(r0, r1, h, seg), color, at(...place));
/** 2 点を結ぶ細い棒（手すり・索具） */
function rod(a, b, r, color, seg = 5) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const g = new THREE.CylinderGeometry(r, r, A.distanceTo(B), seg);
  const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1));
  return paint(g, color, m);
}
const ring = (r, t, y, color, x = 0, z = 0) => paint(new THREE.TorusGeometry(r, t, 6, 40), color, at(x, y, z, Math.PI / 2));
const mesh = (parts, material, shadow = true) => { const m = new THREE.Mesh(mergeGeometries(parts), material); for (const g of parts) g.dispose(); m.castShadow = shadow; m.receiveShadow = shadow; return m; };

/** 波に洗われる岩：層の段と割れ目のある、いびつなかたまり。top より上は平らに削る */
function rockGeometry(rx, ry, rz, { seed = 0, detail = 12, top = Infinity } = {}) {
  const raw = new THREE.IcosahedronGeometry(1, detail);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw, 1e-4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i);
    const big = fbm(x * 1.6 + seed, y * 1.6, z * 1.6 + seed) - 0.5;
    const crack = Math.abs(noise(x * 4.2 + seed, y * 2.4, z * 4.2) * 2 - 1);
    const r = 0.94 + big * 0.5 - (1 - Math.min(1, crack * 3.2)) * 0.09;
    let py = y * ry * r;
    // 地層：少しずつ段になる
    const step = ry * 0.17;
    py = mix(py, Math.round(py / step) * step, 0.45);
    if (py > top) py = top + (py - top) * 0.06;
    p.setXYZ(i, x * rx * r, py, z * rz * r);
  }
  g.computeVertexNormals();
  return g;
}
const WET = new THREE.Color(0x24282a);

// --- 灯台 -----------------------------------------------------------------------
/** 塔の壁：白に赤の帯。石積みの目地、雨だれ、錆の筋 */
function towerTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 1024;
  const x = c.getContext('2d');
  x.fillStyle = '#efeee8';
  x.fillRect(0, 0, 1024, 1024);
  x.fillStyle = '#b5281f';
  for (const [a, b] of [[0.17, 0.36], [0.55, 0.74]]) x.fillRect(0, 1024 * a, 1024, 1024 * (b - a));
  const r = seeded(77);
  // 石積みの目地（塗りの下にうっすら）
  x.strokeStyle = 'rgba(40,40,45,0.13)';
  x.lineWidth = 2;
  for (let k = 0; k <= 32; k++) {
    const y = k * 32;
    x.beginPath(); x.moveTo(0, y); x.lineTo(1024, y); x.stroke();
    for (let i = 0; i < 16; i++) { const px = (i + (k % 2) / 2) * 64; x.beginPath(); x.moveTo(px, y); x.lineTo(px, y + 32); x.stroke(); }
  }
  // 塗りのむら・雨だれ
  for (let i = 0; i < 260; i++) {
    const px = r() * 1024; const y = r() * 900; const h = 60 + r() * 260;
    const g = x.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgba(80,74,62,${0.03 + r() * 0.07})`);
    g.addColorStop(1, 'rgba(80,74,62,0)');
    x.fillStyle = g;
    x.fillRect(px, y, 2 + r() * 12, h);
  }
  // 回廊の金具から垂れた錆
  for (let i = 0; i < 26; i++) {
    const px = r() * 1024; const h = 50 + r() * 190;
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(128,66,28,0.42)');
    g.addColorStop(1, 'rgba(128,66,28,0)');
    x.fillStyle = g;
    x.fillRect(px, 0, 2 + r() * 5, h);
  }
  // すその潮の汚れ
  const g = x.createLinearGradient(0, 900, 0, 1024);
  g.addColorStop(0, 'rgba(86,92,70,0)');
  g.addColorStop(1, 'rgba(86,92,70,0.5)');
  x.fillStyle = g;
  x.fillRect(0, 900, 1024, 124);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

const GROUND = 4.6;       // 岩の上の平らな所の高さ（海面から）
const TOWER = 14;         // 塔の高さ（回廊の床まで）
const DECK = GROUND + 0.5 + TOWER;
const LIGHT_Y = DECK + 2.0;
const towerRadius = (k) => 1.55 + 1.35 * (1 - k) ** 2.2;

/** 灯台。原点は海面。明かりの材質・光の帯は、setNight と update で動かす */
export function createLighthouse({ seaLevel }) {
  const group = new THREE.Group();
  group.name = 'lighthouse';
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25 });

  // 土台の岩と、まわりの小さな岩
  const rocks = [paint(rockGeometry(11.4, 7.2, 10.6, { seed: 3, detail: 18, top: GROUND }), 0xffffff)];
  for (const [x, z, s, k] of [[9.2, 5.2, 2.4, 1], [-9.6, 3.6, 2.8, 2], [-7.2, -8.0, 2.0, 5], [8.4, -7.0, 2.6, 8], [1.5, 10.4, 2.2, 9]]) {
    rocks.push(paint(rockGeometry(s * 1.2, s * 0.9, s, { seed: k * 7, detail: 7 }).translate(x, 0.1, z), 0xffffff));
  }
  group.add(mesh(rocks, islandMaterial(seaLevel, { rock: true })));

  // 塔
  const pts = [];
  for (let i = 0; i <= 40; i++) pts.push(new THREE.Vector2(towerRadius(i / 40), (i / 40) * TOWER));
  const wall = new THREE.Mesh(new THREE.LatheGeometry(pts, 56), new THREE.MeshStandardMaterial({ map: towerTexture(), roughness: 0.62 }));
  wall.position.y = GROUND + 0.5;
  wall.castShadow = wall.receiveShadow = true;
  group.add(wall);

  const STONE = 0xa8a294;
  const WHITE = 0xecebe5;
  const RED = 0xa9241c;
  const IRON = 0x2a2e33;
  const parts = [tube(3.5, 3.8, 0.9, STONE, 40, 0, GROUND + 0.1, 0), tube(3.1, 3.2, 0.3, WHITE, 40, 0, GROUND + 0.6, 0)];
  // 入口（船の道の側 = -Z）：石の枠、赤い扉、ひさし
  parts.push(box(1.7, 2.7, 0.5, STONE, 0, GROUND + 1.85, -2.72), box(1.1, 2.1, 0.2, RED, 0, GROUND + 1.6, -2.95), box(2.0, 0.22, 0.9, STONE, 0, GROUND + 3.25, -2.85));
  // 窓：塔を回りながら上る
  for (let i = 0; i < 5; i++) {
    const k = 0.3 + i * 0.145;
    const a = -Math.PI / 2 + (i - 1) * 1.15;
    const r = towerRadius(k) - 0.04;
    const y = GROUND + 0.5 + k * TOWER;
    const ry = Math.PI / 2 - a;
    parts.push(box(0.82, 1.3, 0.24, WHITE, Math.cos(a) * r, y, Math.sin(a) * r, 0, ry), box(0.5, 0.95, 0.3, 0x18222c, Math.cos(a) * r, y, Math.sin(a) * r, 0, ry), box(0.98, 0.12, 0.42, STONE, Math.cos(a) * r, y - 0.7, Math.sin(a) * r, 0, ry));
  }
  // 回廊の下の持ち送り（外へ広がる蛇腹と腕木）
  const flare = [[1.56, -1.1], [1.62, -0.8], [1.85, -0.45], [2.3, -0.15], [2.55, 0]].map(([r, y]) => new THREE.Vector2(r, y));
  parts.push(paint(new THREE.LatheGeometry(flare, 48), WHITE, at(0, DECK, 0)), tube(2.72, 2.66, 0.2, STONE, 48, 0, DECK + 0.1, 0));
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; parts.push(box(0.14, 0.6, 0.75, WHITE, Math.sin(a) * 2.05, DECK - 0.38, Math.cos(a) * 2.05, 0, a)); }
  // 灯室の腰壁・天井の縁
  parts.push(tube(1.5, 1.5, 0.85, WHITE, 40, 0, DECK + 0.6, 0), tube(1.62, 1.62, 0.1, RED, 40, 0, DECK + 1.07, 0));
  // 番小屋：白い壁、赤い切妻屋根、煙突
  const hx = 5.9; const hz = 1.4; const hy = GROUND - 0.3;
  parts.push(box(3.0, 2.7, 3.8, WHITE, hx, hy + 1.35, hz), box(3.15, 0.5, 3.95, STONE, hx, hy + 0.2, hz));
  const gable = new THREE.Shape([new THREE.Vector2(-1.5, 0), new THREE.Vector2(1.5, 0), new THREE.Vector2(0, 1.3)]);
  parts.push(paint(new THREE.ExtrudeGeometry(gable, { depth: 3.8, bevelEnabled: false }), WHITE, at(hx, hy + 2.7, hz - 1.9)));
  for (const s of [-1, 1]) parts.push(box(2.3, 0.14, 4.4, RED, hx + s * 0.86, hy + 3.3, hz, 0, 0, -s * 0.714));
  parts.push(box(0.5, 1.2, 0.5, STONE, hx + 0.7, hy + 3.9, hz + 1.1), box(0.9, 1.9, 0.12, 0x2f5272, hx - 0.5, hy + 1.2, hz - 1.92));
  for (const [dx, dz, ry] of [[0.8, -1.92, 0], [-1.52, 0.7, Math.PI / 2], [-1.52, -0.8, Math.PI / 2]]) parts.push(box(0.86, 0.96, 0.1, STONE, hx + dx, hy + 1.6, hz + dz, 0, ry), box(0.68, 0.78, 0.16, 0x1d2b38, hx + dx, hy + 1.6, hz + dz, 0, ry));
  // 石段と船着き場（-Z の側）
  for (let i = 0; i < 14; i++) parts.push(box(1.7, 1.6, 0.56, STONE, 0, GROUND - 0.72 - i * 0.27, -4.0 - i * 0.5));
  parts.push(box(3.6, 1.9, 2.2, STONE, 0, 0.1, -11.2));
  group.add(mesh(parts, solid));

  // 金物：回廊と灯室の手すり、窓の桟、丸屋根、避雷針、階段の手すり
  const iron = [];
  const rail = (r, y, h, n) => {
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; iron.push(rod([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a) * r, y + h, Math.sin(a) * r], 0.028, WHITE)); }
    for (const k of [0.34, 0.67, 1]) iron.push(ring(r, k === 1 ? 0.045 : 0.025, y + h * k, WHITE));
  };
  rail(2.6, DECK + 0.2, 1.1, 24);
  const G0 = DECK + 1.1;
  const G1 = DECK + 3.0;
  for (let i = 0; i < 12; i++) {
    // 灯室の桟は、斜めに交わる菱形
    const a = (i / 12) * Math.PI * 2;
    const b = a + Math.PI / 6;
    const p = (t, y) => [Math.cos(t) * 1.46, y, Math.sin(t) * 1.46];
    iron.push(rod(p(a, G0), p(b, G1), 0.03, IRON), rod(p(b, G0), p(a, G1), 0.03, IRON));
  }
  iron.push(ring(1.46, 0.05, G0, IRON), ring(1.46, 0.05, G1, IRON));
  const dome = [[1.85, 0], [1.8, 0.14], [1.55, 0.3], [1.3, 0.62], [0.95, 0.95], [0.5, 1.18], [0.24, 1.26], [0.22, 1.5], [0.001, 1.52]].map(([r, y]) => new THREE.Vector2(r, y));
  iron.push(paint(new THREE.LatheGeometry(dome, 40), RED, at(0, G1, 0)), paint(new THREE.CircleGeometry(1.85, 40), IRON, at(0, G1 + 0.01, 0, Math.PI / 2)));
  iron.push(paint(new THREE.SphereGeometry(0.24, 16, 10), RED, at(0, G1 + 1.68, 0)), rod([0, G1 + 1.8, 0], [0, G1 + 3.3, 0], 0.03, IRON), rod([-0.5, G1 + 2.5, 0], [0.5, G1 + 2.5, 0], 0.025, IRON), box(0.35, 0.24, 0.03, IRON, -0.5, G1 + 2.5, 0));
  for (const s of [-0.85, 0.85]) {
    iron.push(rod([s, GROUND + 1, -4.0], [s, 2.1, -10.6], 0.035, WHITE));
    for (let i = 0; i <= 4; i++) { const k = i / 4; const z = -4 - k * 6.6; iron.push(rod([s, mix(GROUND, 1.0, k), z], [s, mix(GROUND + 1, 2.1, k), z], 0.03, WHITE)); }
  }
  group.add(mesh(iron, metal));

  // 灯室：レンズ（フレネルの輪を重ねた樽形）とガラス
  const lampMaterial = new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffd98a, emissiveIntensity: 0.4, roughness: 0.15 });
  const lens = [];
  for (let i = 0; i <= 28; i++) { const k = i / 28; lens.push(new THREE.Vector2(0.3 + 0.42 * Math.sin(Math.PI * k) + (i % 2) * 0.05, -0.75 + k * 1.5)); }
  const lamp = new THREE.Mesh(new THREE.LatheGeometry(lens, 28), lampMaterial);
  lamp.position.y = LIGHT_Y;
  group.add(lamp);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, G1 - G0, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xbfd8e4, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false }));
  glass.position.y = (G0 + G1) / 2;
  group.add(glass);

  // 光の帯：2 本が向かい合って回る。夜だけ（strength 0 なら描かない。形は出したままにして、夜になったときに引っかからないように）
  const LENGTH = 170;
  const beamGeometry = new THREE.CylinderGeometry(7.5, 0.5, LENGTH, 28, 12, true).translate(0, LENGTH / 2, 0).rotateZ(-Math.PI / 2);
  const beamUniforms = { strength: { value: 0 } };
  const beamMaterial = new THREE.ShaderMaterial({
    uniforms: beamUniforms,
    vertexShader: `
      uniform float strength; varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main() {
        vAlong = position.x / ${LENGTH.toFixed(1)};
        vec4 mv = modelViewMatrix * vec4( position, 1.0 );
        vN = normalMatrix * normal; vV = -mv.xyz;
        gl_Position = strength > 0.0 ? projectionMatrix * mv : vec4( 2.0, 2.0, 2.0, 1.0 );
      }`,
    fragmentShader: `
      uniform float strength; varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main() {
        float edge = pow( abs( dot( normalize( vN ), normalize( vV ) ) ), 1.6 );
        float fade = pow( 1.0 - clamp( vAlong, 0.0, 1.0 ), 1.7 );
        gl_FragColor = vec4( vec3( 1.0, 0.9, 0.66 ) * edge * fade * strength, 1.0 );
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const beam = new THREE.Group();
  beam.name = 'lighthouseBeam';
  beam.position.y = LIGHT_Y;
  for (const turn of [0, Math.PI]) { const b = new THREE.Mesh(beamGeometry, beamMaterial); b.rotation.y = turn; b.renderOrder = 4; beam.add(b); }
  group.add(beam);

  return {
    group,
    lampMaterial,
    update(dt) { beam.rotation.y -= dt * (Math.PI * 2 / 14); },   // 14 秒で 1 回り（2 本なので 7 秒ごとに光る）
    setNight(on) { lampMaterial.emissiveIntensity = on ? 3.2 : 0.4; beamUniforms.strength.value = on ? 0.34 : 0; },
  };
}

// --- ヨット ---------------------------------------------------------------------
const STERN = -4.7;
const BOW = 5.5;
const sheer = (t) => 0.98 + 0.34 * t * t + 0.06 * (1 - t) ** 2;
const beamAt = (t) => 1.62 * (t < 0.42 ? mix(0.72, 1, THREE.MathUtils.smoothstep(t, 0, 0.42)) : Math.max(0, 1 - ((t - 0.42) / 0.58) ** 2.3));
/** 船体：船首は鋭く、まん中がふくらみ、船尾は平らに切れる。水面から上の線（喫水線・船べりの帯）は色で描く */
function hullParts(hull, stripe) {
  const N = 36; const M = 22;
  const pos = []; const idx = [];
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const deep = -0.62 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) ** 0.7;
      for (let j = 0; j <= M; j++) {
        const u = j / M;
        // 船首は上へ行くほど前へ出る
        pos.push(side * beamAt(t) * u ** mix(0.42, 0.85, t), mix(deep, sheer(t), u ** 1.35), mix(STERN, BOW, t) - (1 - u) * 1.1 * t ** 3);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = base + i * (M + 1) + j; const b = a + M + 1; if (side > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const H = new THREE.Color(hull); const S = new THREE.Color(stripe); const B = new THREE.Color(0x7c2620);
  const parts = [paint(g, (x, y, z, c) => { const top = sheer((z - STERN) / (BOW - STERN)); c.copy(y < 0.06 ? B : y > top - 0.25 && y < top - 0.08 ? S : H); })];
  // 甲板（チーク）と、船べりの縁、船尾の板
  const deck = []; const di = [];
  for (let i = 0; i <= N; i++) { const t = i / N; const z = mix(STERN, BOW, t); for (const s of [-1, 0, 1]) deck.push(s * beamAt(t) * 0.985, sheer(t) - 0.03 + (s ? 0 : 0.05), z); }
  for (let i = 0; i < N; i++) for (const k of [0, 1]) { const a = i * 3 + k; di.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(deck, 3));
  dg.setIndex(di);
  dg.computeVertexNormals();
  parts.push(paint(dg, (x, y, z, c) => c.set(0xb08a5a).multiplyScalar(0.86 + 0.25 * hash(Math.round(x * 9), 0, Math.round(z * 2)))));
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) { const a = i / N; const b = (i + 1) / N; parts.push(rod([s * beamAt(a), sheer(a), mix(STERN, BOW, a)], [s * beamAt(b), sheer(b), mix(STERN, BOW, b)], 0.035, 0xe8e6de)); }
  const back = new THREE.Shape();
  for (let j = 0; j <= M; j++) { const u = j / M; const px = beamAt(0) * u ** 0.42; const py = mix(-0.62 * Math.sin(Math.PI * 0.1) ** 0.7, sheer(0), u ** 1.35); if (j) back.lineTo(px, py); else back.moveTo(px, py); }
  for (let j = M; j > 0; j--) { const u = j / M; back.lineTo(-beamAt(0) * u ** 0.42, mix(-0.62 * Math.sin(Math.PI * 0.1) ** 0.7, sheer(0), u ** 1.35)); }
  parts.push(paint(new THREE.ShapeGeometry(back), hull, at(0, 0, STERN, 0, Math.PI)));
  return parts;
}

/** 帆の布：縫い目・バテン（当て木）・番号 */
function sailTexture(number, accent) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 1024;
  const x = c.getContext('2d');
  x.fillStyle = '#f6f4ec';
  x.fillRect(0, 0, 512, 1024);
  x.strokeStyle = 'rgba(70,80,96,0.22)';
  x.lineWidth = 2;
  for (let y = 40; y < 1024; y += 74) { x.beginPath(); x.moveTo(0, y); x.lineTo(512, y + 26); x.stroke(); }
  x.fillStyle = 'rgba(70,80,96,0.2)';
  for (const y of [250, 440, 640, 830]) x.fillRect(190, y, 322, 7);
  x.fillStyle = accent;
  x.fillRect(0, 985, 512, 39);
  if (number) {
    x.font = 'bold 92px system-ui, sans-serif';
    x.textAlign = 'center';
    x.fillText(number, 210, 560);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** 帆の曲面：luff(v) は前の縁の点、chord(v) は [長さ, 開く角度]。風をはらんで +X へふくらむ */
function sailGeometry(luff, chord, belly) {
  const U = 14; const V = 24;
  const g = new THREE.PlaneGeometry(1, 1, U, V);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i); const v = uv.getY(i);
    const a = luff(v);
    const [len, open] = chord(v);
    const out = belly * len * Math.sin(Math.PI * u ** 0.75);
    p.setXYZ(i, a[0] + Math.sin(open) * len * u + Math.cos(open) * out, a[1] + (a[3] ?? 0) * u, a[2] - Math.cos(open) * len * u + Math.sin(open) * out);
  }
  g.computeVertexNormals();
  return g;
}

/** ヨット（全長約 10m、マストの先まで約 14m）。前は +Z。rig（帆と帆げた）は、風下の側へ裏返せる */
function makeYacht({ hull, stripe, number, accent }) {
  const group = new THREE.Group();
  const body = new THREE.Group();   // 傾く部分
  group.add(body);
  const gloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, side: THREE.DoubleSide });
  const WHITE = 0xf2f1ec;
  const ALU = 0xc9ced2;
  const parts = hullParts(hull, stripe);
  // 船室（角の丸い低い箱を 2 段）と、黒い窓、ハッチ
  parts.push(paint(new RoundedBoxGeometry(1.9, 0.5, 3.5, 4, 0.18), WHITE, at(0, 1.24, 0.75)), paint(new RoundedBoxGeometry(1.5, 0.34, 2.0, 4, 0.14), WHITE, at(0, 1.5, 0.1)));
  for (const s of [-1, 1]) for (const [z, w] of [[-0.35, 0.8], [0.7, 0.8], [1.7, 0.55]]) parts.push(box(0.04, 0.17, w, 0x141c24, s * 0.945, 1.3, z));
  parts.push(box(0.6, 0.06, 0.6, 0x2a3640, 0, 1.7, 0.2));
  // 操縦する所：くぼみ・座席・舵輪
  parts.push(box(1.0, 0.04, 2.1, 0x6f5335, 0, 1.03, -2.5), box(0.42, 0.26, 2.3, WHITE, 0.82, 1.14, -2.5), box(0.42, 0.26, 2.3, WHITE, -0.82, 1.14, -2.5), box(0.22, 0.75, 0.22, WHITE, 0, 1.4, -3.15));
  parts.push(paint(new THREE.TorusGeometry(0.42, 0.025, 6, 28), ALU, at(0, 1.72, -3.3)));
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI; parts.push(rod([Math.cos(a) * 0.42, 1.72 + Math.sin(a) * 0.42, -3.3], [-Math.cos(a) * 0.42, 1.72 - Math.sin(a) * 0.42, -3.3], 0.014, ALU)); }
  // 乗っている人：舵を取る人と、風上に座る人
  const person = (x, y, z, coat, turn) => {
    const m = at(x, y, z, 0, turn);
    const put = (g, c, ...p) => parts.push(paint(g, c, at(...p).premultiply(m)));
    put(new THREE.CapsuleGeometry(0.17, 0.34, 4, 12), coat, 0, 0.36, 0);
    put(new THREE.SphereGeometry(0.12, 14, 10), 0xd9a98a, 0, 0.8, 0.01);
    put(new THREE.SphereGeometry(0.13, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xf2f1ec, 0, 0.82, 0);
    for (const s of [-1, 1]) { put(new THREE.CapsuleGeometry(0.075, 0.34, 3, 8), 0x2b3346, s * 0.1, 0.1, 0.2, Math.PI / 2); put(new THREE.CapsuleGeometry(0.055, 0.36, 3, 8), coat, s * 0.2, 0.42, 0.2, 1.0); }
  };
  person(0, 1.3, -3.85, 0xc8442f, 0);
  person(0.82, 1.3, -2.0, 0xe2b53a, -Math.PI / 2);
  // マスト・スプレッダー・索具
  const MAST = 0.95; const TOP = 13.9;
  parts.push(paint(new THREE.CylinderGeometry(0.06, 0.1, TOP - 1.4, 10), ALU, at(0, (TOP + 1.4) / 2, MAST)));
  for (const y of [5.6, 9.6]) for (const s of [-1, 1]) parts.push(rod([0, y, MAST], [s * 0.85, y + 0.08, MAST - 0.12], 0.025, ALU));
  const WIRE = 0x8b9298;
  parts.push(rod([0, 1.45, BOW - 0.15], [0, TOP - 1.2, MAST], 0.014, WIRE, 4), rod([0, 1.1, STERN + 0.1], [0, TOP, MAST], 0.014, WIRE, 4));
  for (const s of [-1, 1]) parts.push(rod([s * 1.52, 1.08, MAST - 0.25], [s * 0.85, 5.68, MAST - 0.12], 0.014, WIRE, 4), rod([s * 0.85, 5.68, MAST - 0.12], [s * 0.85, 9.68, MAST - 0.12], 0.014, WIRE, 4), rod([s * 0.85, 9.68, MAST - 0.12], [0, TOP - 0.2, MAST], 0.014, WIRE, 4));
  // 船べりの手すり
  for (const s of [-1, 1]) {
    let last = null;
    for (let i = 0; i <= 8; i++) {
      const t = 0.02 + i * 0.118;
      const p = [s * (beamAt(t) * 0.95), sheer(t), mix(STERN, BOW, t)];
      const q = [p[0], p[1] + 0.6, p[2]];
      parts.push(rod(p, q, 0.016, ALU, 4));
      if (last) parts.push(rod(last, q, 0.01, ALU, 4), rod([last[0], last[1] - 0.3, last[2]], [q[0], q[1] - 0.3, q[2]], 0.008, ALU, 4));
      last = q;
    }
    parts.push(rod(last, [0, 1.95, BOW - 0.05], 0.016, ALU, 4));
  }
  body.add(mesh(parts, gloss));

  // 帆：メインセイルとジブ、帆げた（ブーム）
  const rig = new THREE.Group();
  body.add(rig);
  const OPEN = 0.36;
  const main = sailGeometry((v) => [0, mix(2.5, TOP - 0.3, v), MAST - 0.1, -0.06], (v) => [4.5 * (1 - v) ** 0.78 * (1 + 0.1 * Math.sin(Math.PI * v)) + 0.16, OPEN + v * 0.16], 0.1);
  const jib = sailGeometry((v) => [0, mix(1.65, TOP - 1.9, v), mix(BOW - 0.35, MAST + 0.2, v), (1 - v) * 0.3], (v) => [5.0 * (1 - v) + 0.04, 0.24 + v * 0.14], 0.12);
  const cloth = (tex) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.1 });
  const mainMat = cloth(sailTexture(number, accent));
  // 帆の番号は、どちら側から見ても読めるように、裏返って見える面では番号の所だけ左右を返す（本物も両面に貼ってある）
  mainMat.onBeforeCompile = (shader) => {
    const flip = (chunk) => THREE.ShaderChunk[chunk].replaceAll(/v(Map|EmissiveMap)Uv/g, 'sailUv');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', `vec2 sailUv = vMapUv;
      if ( dFdx( vMapUv.x ) * dFdy( vMapUv.y ) - dFdy( vMapUv.x ) * dFdx( vMapUv.y ) < 0.0 && abs( sailUv.y - 0.485 ) < 0.055 && abs( sailUv.x - 0.41 ) < 0.3 ) sailUv.x = 0.82 - sailUv.x;
      ${flip('map_fragment')}`)
      .replace('#include <emissivemap_fragment>', flip('emissivemap_fragment'));
  };
  mainMat.customProgramCacheKey = () => 'sail1';
  const jibMat = cloth(sailTexture('', accent));
  for (const [g, m] of [[main, mainMat], [jib, jibMat]]) { const s = new THREE.Mesh(g, m); s.castShadow = true; rig.add(s); }
  rig.add(mesh([rod([0, 2.38, MAST], [Math.sin(OPEN) * 4.7, 2.34, MAST - Math.cos(OPEN) * 4.7], 0.065, ALU, 8), rod([Math.sin(OPEN) * 3.6, 2.3, MAST - Math.cos(OPEN) * 3.6], [0, 1.2, -2.3], 0.014, WIRE, 4)], gloss));
  return { group, body, rig, cloths: [mainMat, jibMat] };
}

/** 引き波：船尾から後ろへ、V 字に広がって消える泡 */
function wakeTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const x = c.getContext('2d');
  const r = seeded(9);
  for (let i = 0; i < 2600; i++) {
    const k = r() ** 1.3;
    const edge = 7 + k * 48;
    const px = 64 + (r() < 0.6 ? (r() < 0.5 ? -1 : 1) * (edge - r() * 9) : (r() - 0.5) * edge * 0.9);
    x.fillStyle = `rgba(255,255,255,${(1 - k) ** 1.4 * (0.12 + r() * 0.38)})`;
    x.beginPath();
    x.ellipse(px, 250 - k * 246, 0.8 + r() * 3, 0.8 + r() * 4.5, 0, 0, Math.PI * 2);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * ヨットの群れ。それぞれ決まった輪（楕円）をゆっくり帆走する。風（西から東へ、少し岸へ）を受けて風下へ傾き、
 * 帆は風下の側へ出る。向きを変えて風をまたぐと、帆が反対の側へ返る
 */
export function createYachts({ seaLevel, calm }) {
  const group = new THREE.Group();
  group.name = 'yachts';
  const WIND = new THREE.Vector2(0.94, 0.34);
  const wakeMaterial = floatOnWaves(new THREE.MeshBasicMaterial({ map: wakeTexture(), transparent: true, opacity: 0.8, depthWrite: false, fog: true }));
  const wakeGeometry = new THREE.PlaneGeometry(6, 20, 6, 20).rotateX(-Math.PI / 2).translate(0, 0, -12);
  const list = [
    { x: -110, z: -318, a: 42, b: 20, hull: 0xf3f2ee, stripe: 0x1f3c6e, number: 'J 27', accent: '#1f3c6e', speed: 2.1, phase: 0.4 },
    { x: 112, z: -425, a: 44, b: 22, hull: 0x1b2f52, stripe: 0xd9b45a, number: 'J 108', accent: '#b3261e', speed: 2.5, phase: 2.6 },
    { x: 215, z: -470, a: 46, b: 30, hull: 0x8e221d, stripe: 0xf2f1ec, number: 'J 5', accent: '#8e221d', speed: 2.2, phase: 4.3 },
  ].map((o) => {
    const y = makeYacht(o);
    const wake = new THREE.Mesh(wakeGeometry, wakeMaterial);
    wake.renderOrder = 2;
    group.add(y.group, wake);
    return { ...o, ...y, wake, side: 1, calm: calm(o.x, o.z) };
  });
  let time = 0;
  function update(dt) {
    time += dt;
    for (const s of list) {
      s.phase += (s.speed * dt) / Math.hypot(s.a * Math.sin(s.phase), s.b * Math.cos(s.phase));
      const x = s.x + Math.cos(s.phase) * s.a;
      const z = s.z + Math.sin(s.phase) * s.b;
      const yaw = Math.atan2(-Math.sin(s.phase) * s.a, Math.cos(s.phase) * s.b);
      // 船の左（+X）へ押す風の強さ（-1..1）
      const push = WIND.x * Math.cos(yaw) - WIND.y * Math.sin(yaw);
      s.side += ((push >= 0 ? 1 : -1) * Math.min(1, 0.35 + Math.abs(push)) - s.side) * Math.min(1, dt * 0.9);
      s.rig.scale.x = Math.abs(s.side) < 0.08 ? 0.08 * (Math.sign(s.side) || 1) : s.side;
      const gust = 1 + 0.18 * Math.sin(time * 0.37 + s.a) + 0.08 * Math.sin(time * 1.1 + s.b);
      const fore = waveHeight(x + Math.sin(yaw) * 3.5, z + Math.cos(yaw) * 3.5, s.calm);
      const aft = waveHeight(x - Math.sin(yaw) * 3.5, z - Math.cos(yaw) * 3.5, s.calm);
      s.group.position.set(x, seaLevel + (fore + aft) * 0.4, z);
      s.group.rotation.y = yaw;
      s.body.rotation.set(-Math.atan2(fore - aft, 7) * 0.8, 0, -0.24 * push * gust);
      s.wake.position.set(x, seaLevel + 0.06, z);
      s.wake.rotation.y = yaw;
    }
  }
  update(0.001);
  return {
    group,
    list,
    update,
    setNight(on) { wakeMaterial.color.setHex(on ? 0x31405c : 0xffffff); for (const s of list) for (const m of s.cloths) m.emissiveIntensity = on ? 0.015 : 0.1; },
  };
}

// --- 島 -------------------------------------------------------------------------
const NOISE_GLSL = `
      float lHash( vec3 p ) { p = fract( p * 0.3183 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
      float lNoise( vec3 x ) {
        vec3 i = floor( x ); vec3 f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( mix( lHash( i ), lHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( lHash( i + vec3( 0, 1, 0 ) ), lHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                    mix( mix( lHash( i + vec3( 0, 0, 1 ) ), lHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( lHash( i + vec3( 0, 1, 1 ) ), lHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
      }`;
/** 高さ h（メートル）の凹凸で法線を傾ける */
const BUMP_GLSL = (h) => `
      {
        vec3 dpx = dFdx( -vViewPosition ); vec3 dpy = dFdy( -vViewPosition );
        vec3 r1 = cross( dpy, normal ); vec3 r2 = cross( normal, dpx );
        float det = dot( dpx, r1 );
        normal = normalize( abs( det ) * normal - sign( det ) * ( dFdx( ${h} ) * r1 + dFdy( ${h} ) * r2 ) );
      }`;

/** 島の地肌：急な所は岩の層、なだらかな所は草と森の下草、水ぎわは砂と濡れた岩。模様はワールドの位置で決める。rock: true は全部が岩（岸の岩・灯台の岩） */
export function islandMaterial(seaLevel, { rock = false } = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLand;\nvarying vec3 vLandN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nmat4 landM = modelMatrix;\n#ifdef USE_INSTANCING\nlandM = modelMatrix * instanceMatrix;\n#endif\nvLand = ( landM * vec4( position, 1.0 ) ).xyz;\nvLandN = normalize( transpose( inverse( mat3( landM ) ) ) * normal );');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec3 vLand; varying vec3 vLandN;
      ${NOISE_GLSL}
      float lFade( float k ) { return clamp( 1.5 - length( fwidth( vLand ) ) * k, 0.0, 1.0 ); }
      float landRock; float landH;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float y = vLand.y - ${seaLevel.toFixed(1)};
        float broad = lNoise( vLand * 0.045 );
        float mid = lNoise( vLand * 0.21 );
        float fine = mix( 0.5, lNoise( vLand * 1.3 ), lFade( 1.3 ) );
        // 岩：急な斜面と、岸の低い崖。横の層と縦の割れ目
        float steep = 1.0 - normalize( vLandN ).y;
        landRock = smoothstep( 0.17, 0.36, steep + ( mid - 0.5 ) * 0.22 + ( fine - 0.5 ) * 0.1 );
        float low = 1.0 - smoothstep( 2.6, 5.5, y + ( mid - 0.5 ) * 5.0 );
        landRock = max( landRock, low * smoothstep( 0.42, 0.58, broad ) );
        ${rock ? 'landRock = 1.0;' : ''}
        vec3 w = vLand + 5.0 * vec3( lNoise( vLand * 0.13 ), lNoise( vLand * 0.11 + 7.0 ), lNoise( vLand * 0.12 + 13.0 ) );
        float layer = lNoise( vec3( w.x * 0.06 + w.z * 0.04, w.y * 0.62 + w.x * 0.11, w.z * 0.06 ) );
        float cleft = lNoise( vec3( w.x * 0.24 + w.z * 0.13, w.y * 0.1, w.z * 0.24 - w.x * 0.13 ) );
        vec3 stone = mix( vec3( 0.13, 0.115, 0.1 ), vec3( 0.34, 0.295, 0.235 ), layer * 0.65 + fine * 0.35 ) * ( 0.55 + 0.75 * smoothstep( 0.2, 0.6, cleft ) );
        vec3 green = mix( vec3( 0.032, 0.07, 0.02 ), vec3( 0.1, 0.15, 0.04 ), broad * 0.5 + mid * 0.5 ) * ( 0.7 + 0.6 * fine );
        vec3 sand = vec3( 0.46, 0.385, 0.265 ) * ( 0.85 + 0.25 * fine );
        vec3 land = mix( green, sand, low );
        ${rock ? 'stone = mix( stone * 1.25, vec3( 0.07, 0.085, 0.035 ), ( 1.0 - smoothstep( 0.9, 2.4, y + ( mid - 0.5 ) * 1.6 ) ) * 0.7 );   /* 潮の満ち干の帯の藻 */' : ''}
        land = mix( land, stone, landRock );
        // 波が洗う帯：濡れて暗い。そのすぐ下に白い波
        land *= mix( 0.38, 1.0, smoothstep( 0.35, 1.3, y + ( fine - 0.5 ) * 0.7 ) );
        land = mix( land, vec3( 0.82, 0.86, 0.88 ), ( 1.0 - smoothstep( 0.1, 0.5, y + ( lNoise( vLand * 0.9 ) - 0.5 ) * 0.7 ) ) * 0.75 );
        diffuseColor.rgb = land;
        landH = landRock * ( layer * 0.55 + cleft * 0.75 + fine * 0.12 ) * lFade( 0.9 ) + ( 1.0 - landRock ) * fine * 0.14 * lFade( 1.3 );
      }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMP_GLSL('landH'));
  };
  material.customProgramCacheKey = () => `island2${rock}`;
  return material;
}

/**
 * 森の樹冠の材質：形は軽い玉（1 本 80 面）のまま、葉のかたまりの明暗と凹凸を模様で描き、ふちは葉の形にちぎる。
 * 遠くて模様が画素より細かくなる所では、平らな平均の色へ戻す（ちらつかないように）
 */
function crownMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeafAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeafAt = ( modelMatrix * instanceMatrix * vec4( position, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec3 vLeafAt; float leafH;
      ${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float px = length( fwidth( vLeafAt ) );
        float k1 = clamp( 1.6 - px * 1.1, 0.0, 1.0 );
        float k2 = clamp( 1.6 - px * 3.6, 0.0, 1.0 );
        vec3 q = vLeafAt + 0.6 * vec3( lNoise( vLeafAt * 1.7 ), lNoise( vLeafAt * 1.7 + 9.0 ), lNoise( vLeafAt * 1.7 + 21.0 ) );
        float clump = mix( 0.5, lNoise( q * 1.15 ), k1 );
        float leaf = mix( 0.5, lNoise( q * 4.6 ) * 0.6 + lNoise( q * 10.0 ) * 0.4, k2 );
        float h = clump * 0.62 + leaf * 0.38;
        float rim = abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
        if ( rim < 0.5 && h < 0.66 - rim * 1.1 ) discard;
        diffuseColor.rgb *= mix( 0.22, 1.75, smoothstep( 0.26, 0.76, h ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.35, 1.12, 0.6 ), smoothstep( 0.55, 0.8, leaf ) * 0.6 );
        leafH = clump * 0.9 * k1 + leaf * 0.34 * k2;
      }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMP_GLSL('leafH'));
  };
  material.customProgramCacheKey = () => 'islandCrown1';
  return material;
}

/** 森のこんもりした樹冠（遠くから見る用の軽い形）。下と谷は暗く、上は明るい */
function crownGeometry() {
  const raw = new THREE.IcosahedronGeometry(1, 1);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw, 1e-4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i);
    const r = 0.78 + 0.5 * noise(x * 2.6 + 5, y * 2.6, z * 2.6);
    p.setXYZ(i, x * r, y * r * (y > 0 ? 0.95 : 0.6), z * r);
  }
  g.computeVertexNormals();
  return paint(g, (x, y, z, c) => c.setScalar(0.34 + 0.66 * THREE.MathUtils.smoothstep(y, -0.5, 0.75)));
}

/**
 * 島を飾る：森・岸の岩・（torii があれば）海の鳥居。
 * @param {THREE.Mesh} island 置いた島（matrixWorld が合っていること）
 * @param {{ seaLevel: number, seed: number, crowns: number, rocks: number, torii?: number }} o torii は、島の中心から見た向き（atan2(x, z)）
 * @returns {{ group: THREE.Group, trees: number[][], torii: {x:number,z:number}|null }} trees は、岸に近い所の本物の木を植える所 [x, y, z]
 */
export function dressIsland(island, { seaLevel, seed, crowns, rocks, torii = null }) {
  const group = new THREE.Group();
  group.name = 'islandDress';
  const rand = seeded(seed);
  const pos = island.geometry.attributes.position;
  const index = island.geometry.index;
  const count = (index ? index.count : pos.count) / 3;
  const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3(); const n = new THREE.Vector3();
  // 面を、広さに応じて選ぶための表
  const sums = new Float64Array(count);
  const load = (f) => { [a, b, c].forEach((v, k) => v.fromBufferAttribute(pos, index ? index.getX(f * 3 + k) : f * 3 + k).applyMatrix4(island.matrixWorld)); n.copy(b).sub(a).cross(_v.copy(c).sub(a)); };
  let total = 0;
  for (let f = 0; f < count; f++) { load(f); total += Math.max(a.y, b.y, c.y) > seaLevel - 0.5 ? n.length() : 0; sums[f] = total; }
  const pick = (out) => {
    const want = rand() * total;
    let lo = 0; let hi = count - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sums[m] < want) lo = m + 1; else hi = m; }
    load(lo);
    n.normalize();
    let u = rand(); let v = rand();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    return out.copy(a).addScaledVector(b.sub(a), u).addScaledVector(c.sub(a), v);
  };
  const spot = new THREE.Vector3();
  const forest = [];
  const trees = [];
  const shore = [];
  for (let k = 0; k < crowns * 12 && (forest.length < crowns || shore.length < rocks); k++) {
    pick(spot);
    const y = spot.y - seaLevel;
    const up = Math.abs(n.y);
    if (y > 4 && up > 0.66 && forest.length < crowns) {
      // 林のまとまりと、草地の空き
      if (noise(spot.x * 0.035 + seed, 0, spot.z * 0.035) < 0.34) continue;
      if (y < 11 && trees.length < 40 && rand() < 0.5) trees.push([spot.x, spot.y, spot.z]);
      else forest.push([spot.x, spot.y, spot.z, 1.5 + rand() ** 1.8 * 2.1]);
    } else if (y > -0.4 && y < 0.9 && shore.length < rocks) shore.push([spot.x, spot.z, 0.7 + rand() ** 2.4 * 3.4]);
  }
  const crownMesh = new THREE.InstancedMesh(crownGeometry(), crownMaterial(), forest.length);
  const color = new THREE.Color();
  forest.forEach(([x, y, z, s], i) => {
    crownMesh.setMatrixAt(i, _m.compose(_v.set(x, y + s * 0.5, z), _q.setFromEuler(_e.set(0, rand() * 6.28, 0)), new THREE.Vector3(s, s * (0.85 + rand() * 0.5), s)));
    crownMesh.setColorAt(i, color.setHSL(0.215 + rand() * 0.075, 0.46 + rand() * 0.16, 0.1 + rand() * 0.065));
  });
  crownMesh.computeBoundingSphere();
  group.add(crownMesh);
  const rockMaterial = islandMaterial(seaLevel, { rock: true });
  const rockMesh = new THREE.InstancedMesh(rockGeometry(1.15, 0.95, 1, { seed: seed * 0.37, detail: 3 }), rockMaterial, shore.length);
  shore.forEach(([x, z, s], i) => rockMesh.setMatrixAt(i, _m.compose(_v.set(x, seaLevel + s * 0.12, z), _q.setFromEuler(_e.set((rand() - 0.5) * 0.4, rand() * 6.28, (rand() - 0.5) * 0.4)), new THREE.Vector3(s, s * (0.7 + rand() * 0.8), s))));
  rockMesh.computeBoundingSphere();
  group.add(rockMesh);

  let gate = null;
  if (torii !== null) {
    // 岸の線：その向きで、いちばん外の、海面より上の頂点
    const centre = new THREE.Vector3().setFromMatrixPosition(island.matrixWorld);
    let far = 0;
    for (let i = 0; i < pos.count; i++) {
      a.fromBufferAttribute(pos, i).applyMatrix4(island.matrixWorld);
      if (a.y < seaLevel + 0.1) continue;
      const dx = a.x - centre.x; const dz = a.z - centre.z;
      const off = Math.atan2(dx, dz) - torii;
      if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.06) far = Math.max(far, Math.hypot(dx, dz));
    }
    gate = { x: centre.x + Math.sin(torii) * (far + 9), z: centre.z + Math.cos(torii) * (far + 9) };
    const g = makeTorii();
    g.position.set(gate.x, seaLevel, gate.z);
    g.rotation.y = torii;
    group.add(g);
  }
  return { group, trees, torii: gate };
}

/** 海に立つ朱の鳥居（高さ約 10m、両部鳥居：控え柱つき）。正面は ±Z */
function makeTorii() {
  const RED = 0xb8331c;
  const BLACK = 0x1d1b1a;
  const redAt = (x, y, z, c) => { c.set(RED).multiplyScalar(0.82 + 0.3 * noise(x * 3, y * 0.5, z * 3)); c.lerp(WET, THREE.MathUtils.smoothstep(1.3 - y, 0, 1.1) * 0.85); };
  const parts = [];
  const post = (x, z, r, h, lean) => parts.push(paint(new THREE.CylinderGeometry(r * 0.86, r, h + 2, 18), redAt, at(x, h / 2 - 1, z, 0, 0, lean)));
  for (const s of [-1, 1]) {
    post(s * 3.9, 0, 0.5, 8.6, s * 0.04);
    for (const z of [-2.1, 2.1]) { post(s * 4.0, z, 0.27, 4.2, 0); parts.push(box(0.75, 0.16, 0.75, BLACK, s * 4.0, 4.28, z)); }
    for (const y of [1.9, 3.6]) parts.push(box(0.2, 0.34, 4.9, RED, s * 3.97, y, 0));
  }
  parts.push(box(10.0, 0.62, 0.42, RED, 0, 6.5, 0), box(0.5, 1.5, 0.36, RED, 0, 7.5, 0), box(1.0, 1.3, 0.16, BLACK, 0, 7.5, -0.28), box(1.0, 1.3, 0.16, BLACK, 0, 7.5, 0.28));
  // 島木と笠木：両端が反り上がる
  const beam = (w, h, d, y, color) => {
    const g = new THREE.BoxGeometry(w, h, d, 24, 1, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.62 * Math.abs(p.getX(i) / (w / 2)) ** 2.6);
    g.computeVertexNormals();
    parts.push(paint(g, color, at(0, y, 0)));
  };
  beam(11.4, 0.6, 0.8, 8.5, RED);
  beam(12.4, 0.34, 1.1, 8.96, BLACK);
  return mesh(parts, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
}

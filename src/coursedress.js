import * as THREE from 'three';

/**
 * カートとポケバイのコースの仕上げ（ビジュアルアップデート計画書 5-5）。karttrack.js と biketrack.js が使う。
 *
 *   路面 … 走行ラインにタイヤのゴムが付いて黒ずみ、端には砂ぼこりがたまる（頂点の色）
 *   ブレーキ跡 … 曲がり角の手前に、2 本（ポケバイは 1 本）の黒い筋。1 つのメッシュにまとめる
 *   タイヤの壁 … 溝のある太いタイヤ。赤と白に塗ったものを混ぜる
 *   旗 … 柱の先ではためく。動きは頂点シェーダーなので、毎フレームの仕事はほとんどない
 *
 * どれも見た目だけ。コースの形・走り・当たり判定には関わらない。
 */

function makeRandom(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * 走行ライン。中心線の点ごとに、右（+）へのずれ（m）。曲がり角では内側へ寄る。
 * corners は、いちばんきつく曲がる所の番号
 */
export function raceLine(points, tangents, reach) {
  const n = points.length;
  const at = (i) => ((i % n) + n) % n;
  const bend = points.map((_, i) => {
    const a = tangents[at(i - 4)];
    const b = tangents[at(i + 4)];
    return (b.x - a.x) * -tangents[i].z + (b.z - a.z) * tangents[i].x;    // + が右へ曲がる
  });
  const R = Math.round(n / 40);
  const smooth = bend.map((_, i) => { let s = 0; for (let k = -R; k <= R; k++) s += bend[at(i + k)]; return s / (2 * R + 1); });
  const most = Math.max(...smooth.map(Math.abs));
  const offset = smooth.map((v) => THREE.MathUtils.clamp((v / most) * 1.7, -1, 1) * reach);
  const corners = [];
  for (let i = 0; i < n; i++) {
    const v = Math.abs(smooth[i]);
    if (v < most * 0.45) continue;
    let top = true;
    for (let k = -R; k <= R && top; k++) if (Math.abs(smooth[at(i + k)]) > v) top = false;
    if (top && (!corners.length || i - corners[corners.length - 1] > R)) corners.push(i);
  }
  return { offset, corners };
}

/** 路面（ribbon の並び：長さ方向 × 横 cols+1）に、ゴムの黒ずみと端の砂ぼこりの色を付ける */
export function grooveColors(geometry, { line, cols, half, spread = 0.5 }) {
  const count = geometry.attributes.position.count;
  const row = cols + 1;
  const n = line.offset.length;
  const color = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const k = Math.floor(i / row) % n;
    const lateral = -half + ((i % row) / cols) * half * 2;
    const wander = 0.12 * Math.sin(k * 0.09) + 0.07 * Math.sin(k * 0.23 + 1.7);
    const d = (lateral - line.offset[k] - wander) / spread;
    const rubber = Math.exp(-d * d) * (0.3 + 0.06 * Math.sin(k * 0.31));
    const dust = THREE.MathUtils.smoothstep(Math.abs(lateral) / half, 0.72, 1) * (0.3 + 0.1 * Math.sin(k * 0.17 + lateral));
    const base = (1.12 - rubber) * (1 - dust * 0.15);
    color[i * 3] = base * (1 + dust * 0.32);
    color[i * 3 + 1] = base * (1 + dust * 0.14);
    color[i * 3 + 2] = base * (1 - dust * 0.14);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return geometry;
}

/**
 * ブレーキ跡。曲がり角の手前から角の中ほどまで。treads は車輪の横の位置（カートは左右 2 本）。
 * height(x, z) は地面の高さ、y は路面から浮かせる高さ
 */
export function skidMarks({ points, tangents, line, treads, half, height = () => 0, y, width = 0.1, seed = 5 }) {
  const n = points.length;
  const rand = makeRandom(seed);
  const pos = [];
  const col = [];
  const index = [];
  for (const corner of line.corners) {
    for (let mark = 0; mark < 3; mark++) {
      const length = Math.round(n * (0.02 + rand() * 0.035));
      const from = corner - length - Math.round(n * 0.012 * (rand() * 2 - 0.4));
      const shift = (rand() - 0.5) * half * 0.7;
      const drift = (rand() - 0.5) * 0.35;          // 途中で外へ流れる
      const dark = 0.22 + rand() * 0.32;
      for (const tread of treads) {
        const start = pos.length / 3;
        for (let i = 0; i <= length; i++) {
          const k = (((from + i) % n) + n) % n;
          const t = i / length;
          const off = THREE.MathUtils.clamp(line.offset[k] + shift + tread + drift * t * t, -half + 0.27, half - 0.27);
          const p = points[k];
          const d = tangents[k];
          const alpha = dark * Math.min(1, t * 6) * Math.min(1, (1 - t) * 3) * (0.75 + 0.25 * Math.sin(i * 1.9 + tread));
          for (const e of [-0.5, 0.5]) {
            const x = p.x - d.z * (off + e * width);
            const z = p.z + d.x * (off + e * width);
            pos.push(x, height(x, z) + y, z);
            col.push(0.012, 0.012, 0.014, alpha);
          }
          if (i < length) {
            const a = start + i * 2;
            index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
          }
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  mesh.name = 'skidMarks';
  mesh.renderOrder = 1;
  return mesh;
}

/** 寝かせたタイヤ 1 本（軸が Y）。r は外の半径、h は厚み。接地面に 3 本の溝 */
export function tyreGeometry(r, h) {
  const a = h / 2;
  const points = [
    [0.52, -0.62], [0.6, -0.92], [0.78, -1], [0.93, -0.88], [1, -0.66],
    [1, -0.4], [0.965, -0.37], [0.965, -0.29], [1, -0.26],
    [1, -0.06], [0.965, -0.035], [0.965, 0.035], [1, 0.06],
    [1, 0.26], [0.965, 0.29], [0.965, 0.37], [1, 0.4],
    [1, 0.66], [0.93, 0.88], [0.78, 1], [0.6, 0.92], [0.52, 0.62],
  ].map(([x, y]) => new THREE.Vector2(x * r, y * a));
  return new THREE.LatheGeometry(points, 22);
}

/** タイヤの色。3 本に 1 本ほどを赤か白に塗る（日焼けして、少しくすんだ色） */
export function tyreMaterials() {
  return [0x1d1e20, 0xb23a30, 0x232426, 0xd2cfc6].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.88 }));
}

const flagTime = { value: 0 };

/**
 * はためく旗。poles は { x, y, z, yaw, kind }。kind は 'check'（市松）か色の番号。
 * 旗はまとめて 1 つのメッシュ。柱は別に返すので、merge.js がほかの柱とまとめる
 */
export function createFlags(poles, { height = 2.4, w = 0.78, h = 0.5 } = {}) {
  const group = new THREE.Group();
  const NX = 10;
  const NY = 6;
  const pos = [];
  const col = [];
  const wave = [];                                  // 柱からの距離（0..1）、旗ごとのずれ、はためく向き x・z
  const c = new THREE.Color();
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0xdcdcd6, roughness: 0.45, metalness: 0.3 });
  poles.forEach(({ x, y, z, yaw, kind }, index) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, height, 8), poleMaterial);
    pole.position.set(x, y + height / 2, z);
    pole.castShadow = true;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), poleMaterial);
    knob.position.set(x, y + height + 0.02, z);
    group.add(pole, knob);
    const dx = Math.cos(yaw);
    const dz = -Math.sin(yaw);
    const put = (i, j) => {
      const u = i / NX;
      // 重さで先が少し垂れる
      pos.push(x + dx * u * w, y + height - 0.05 - (j / NY) * h - u * u * 0.09, z + dz * u * w);
      wave.push(u, index * 1.7 + j * 0.12, -dz, dx);
      col.push(c.r, c.g, c.b);
    };
    for (let i = 0; i < NX; i++) {
      for (let j = 0; j < NY; j++) {
        if (kind === 'check') c.setHex((Math.floor(i / 2) + Math.floor(j / 1.5)) % 2 ? 0x18191b : 0xeceae2);
        else c.setHex(kind);
        put(i, j); put(i, j + 1); put(i + 1, j);
        put(i + 1, j); put(i, j + 1); put(i + 1, j + 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('wave', new THREE.Float32BufferAttribute(wave, 4));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.boundingSphere.radius += 0.3;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.flagTime = flagTime;
    shader.vertexShader = 'uniform float flagTime;\nattribute vec4 wave;\n' + shader.vertexShader
      .replace('#include <color_vertex>', `#include <color_vertex>
      vColor.rgb *= 1.0 - 0.2 * wave.x * cos( wave.x * 7.5 - flagTime * 6.5 + wave.y );`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      float flagBend = sin( wave.x * 7.5 - flagTime * 6.5 + wave.y ) * 0.075 * wave.x + sin( flagTime * 1.3 + wave.y ) * 0.1 * wave.x * wave.x;
      transformed.xz += wave.zw * flagBend;`);
  };
  material.customProgramCacheKey = () => 'courseFlag';
  const cloth = new THREE.Mesh(g, material);
  cloth.name = 'courseFlags';
  cloth.castShadow = true;
  cloth.onBeforeRender = () => { flagTime.value = (performance.now() / 1000) % 1000; };
  group.add(cloth);
  return group;
}

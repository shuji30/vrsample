import * as THREE from 'three';

/**
 * 池の水草（ビジュアルアップデート計画書 5-2）。睡蓮の葉と花、岸ぎわのガマ（長い葉と茶色の穂）。
 * 全部で 1 つの形（頂点の色つき）。浮きの飛ぶ真ん中と、桟橋の前は空けておく。
 */
const rand = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

/** [x, z, 半径] 睡蓮の葉 */
const PADS = [
  [-27.4, -13.4, 0.35], [-27.9, -12.6, 0.28], [-27.0, -12.9, 0.22], [-27.9, -13.5, 0.2], [-28.3, -12.0, 0.24], [-27.3, -14.1, 0.26],
  [-21.6, -14.0, 0.32], [-22.3, -14.6, 0.24], [-21.0, -13.5, 0.22], [-21.9, -14.6, 0.18], [-21.2, -14.3, 0.17],
  [-26.2, -15.0, 0.3], [-26.8, -14.8, 0.2], [-21.0, -11.2, 0.26], [-20.6, -11.7, 0.2], [-21.5, -11.5, 0.17],
];
/** [x, z, 大きさ, 桃色の強さ] 睡蓮の花 */
const FLOWERS = [[-27.62, -13.02, 1, 0.75], [-21.95, -14.28, 0.85, 0.15], [-20.8, -11.42, 0.9, 0.5]];
/** [角度（池の楕円）, 葉の数, 高さ] ガマの株。桟橋（角度 π/2）の側は空ける */
const REEDS = [[-0.3, 26, 1.05], [-0.72, 18, 0.85], [-2.2, 24, 1.0], [-2.55, 30, 1.2], [-2.95, 20, 0.9], [2.75, 22, 0.95], [0.42, 20, 0.85]];

export function createPondPlants(pond, waterY) {
  const position = [];
  const normal = [];
  const color = [];
  const vert = (p, n, c) => { position.push(p.x, p.y, p.z); normal.push(n.x, n.y, n.z); color.push(c.r, c.g, c.b); };
  const tri = (a, b, c) => { vert(...a); vert(...b); vert(...c); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const C = (hex) => new THREE.Color(hex);
  const r = rand(4711);

  // 睡蓮の葉：切れ込みのある丸い葉。葉脈は暗く、縁は少し赤く、縁だけわずかに反る
  const leaf = [C(0x3f7a2c), C(0x57913a), C(0x6b9a3c)];
  for (const [x, z, size] of PADS) {
    const turn = r() * Math.PI * 2;
    const base = leaf[Math.floor(r() * 3)];
    const lift = 0.004 + r() * 0.006;
    const N = 36;
    const ring = [0, 0.5, 0.9, 1];
    const at = (i, k) => {
      const a = turn + 0.16 + (i / N) * (Math.PI * 2 - 0.32);
      const d = ring[k] * size * (1 + 0.025 * Math.sin(a * 7 + x * 9));
      const vein = i % 4 === 0 ? 0.72 : 1;
      const c = base.clone().multiplyScalar(vein * (0.88 + 0.16 * ring[k]));
      if (k === 3) c.lerp(C(0x7a4a2a), 0.45);
      const n = V(Math.cos(a) * (k > 1 ? -0.25 : 0), 1, Math.sin(a) * (k > 1 ? -0.25 : 0)).normalize();
      return [V(x + Math.cos(a) * d, waterY + lift + (k === 3 ? 0.012 : 0), z + Math.sin(a) * d), n, c];
    };
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
      if (k) tri(at(i, k), at(i + 1, k), at(i, k + 1));
      tri(at(i + 1, k), at(i + 1, k + 1), at(i, k + 1));
    }
  }

  // 花：外から内へ 3 重の花びら。まん中に黄色いしべ
  for (const [x, z, size, pink] of FLOWERS) {
    const tipC = C(0xfff6f2).lerp(C(0xe37fa6), pink);
    const rootC = C(0xfffaf0).lerp(C(0xf3c3d2), pink);
    [[9, 0.12, 0.35], [8, 0.1, 0.75], [6, 0.075, 1.1]].forEach(([n, len, up], row) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + row * 0.35;
        const out = V(Math.cos(a), 0, Math.sin(a));
        const side = V(-Math.sin(a), 0, Math.cos(a));
        const p = (t, w) => V(x, waterY + 0.02, z).addScaledVector(out, t * len * size * Math.cos(up)).addScaledVector(side, w * len * 0.24 * size).add(V(0, t * t * len * size * Math.sin(up) + 0.01, 0));
        const nn = V(0, 1, 0).addScaledVector(out, -0.5).normalize();
        const [o, l, m, h] = [[p(0, 0), nn, rootC], [p(0.55, -1), nn, rootC], [p(0.55, 1), nn, rootC], [p(1, 0), nn, tipC]];
        tri(o, m, l); tri(l, m, h);
      }
    });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const c = C(0xf0b429);
      tri([V(x, waterY + 0.035, z), V(0, 1, 0), c], [V(x + Math.cos(a) * 0.022 * size, waterY + 0.065, z + Math.sin(a) * 0.022 * size), V(0, 1, 0), c],
        [V(x + Math.cos(a + 0.6) * 0.022 * size, waterY + 0.065, z + Math.sin(a + 0.6) * 0.022 * size), V(0, 1, 0), c]);
    }
  }

  // ガマ：根もとから広がって、先がしなる細長い葉。何本かは茶色の穂を立てる
  for (const [theta, count, tall] of REEDS) {
    const cx = pond.cx + Math.cos(theta) * pond.rx * 0.9;
    const cz = pond.cz + Math.sin(theta) * pond.rz * 0.9;
    for (let i = 0; i < count; i++) {
      const spot = r() * Math.PI * 2;
      const spread = 0.3 * Math.sqrt(r());
      const root = V(cx + Math.cos(spot) * spread * 1.4, waterY - 0.02, cz + Math.sin(spot) * spread);
      const lean = spot + (r() - 0.5) * 1.6;
      const out = V(Math.cos(lean), 0, Math.sin(lean));
      const side = V(-Math.sin(lean), 0, Math.cos(lean));
      const h = tall * (0.55 + 0.45 * r());
      const bend = 0.1 + 0.3 * r();
      const n = V(0, 1, 0).addScaledVector(out, 0.7).normalize();
      const low = C(0x2c4a1c);
      const high = C(0x7d9a45).lerp(C(0xb29a55), r() * 0.45);
      const w = 0.009 + 0.006 * r();
      const S = 6;
      const at = (k, e) => {
        const t = k / S;
        return [root.clone().addScaledVector(out, bend * h * t * t).addScaledVector(side, e * w * (1 - t ** 3)).add(V(0, h * (t - 0.18 * bend * t ** 3), 0)), n, low.clone().lerp(high, t)];
      };
      for (let k = 0; k < S; k++) { tri(at(k, -1), at(k, 1), at(k + 1, -1)); if (k < S - 1) tri(at(k, 1), at(k + 1, 1), at(k + 1, -1)); }
      if (i % 6 !== 0) continue;
      // 穂：まっすぐな茎の先に、茶色の筒
      const top = tall * (0.95 + 0.25 * r());
      const tube = (y0, y1, r0, r1, c) => {
        for (let k = 0; k < 7; k++) {
          const [a, b] = [(k / 7) * Math.PI * 2, ((k + 1) / 7) * Math.PI * 2];
          const q = (g, y, d) => [V(root.x + Math.cos(g) * d + out.x * 0.05 * y, y + waterY, root.z + Math.sin(g) * d + out.z * 0.05 * y), V(Math.cos(g), 0.2, Math.sin(g)).normalize(), c];
          tri(q(a, y0, r0), q(a, y1, r1), q(b, y0, r0)); tri(q(b, y0, r0), q(a, y1, r1), q(b, y1, r1));
        }
      };
      tube(0, top, 0.005, 0.004, C(0x6f8a45));
      tube(top - 0.24, top - 0.22, 0.004, 0.013, C(0x5a3417));
      tube(top - 0.22, top - 0.08, 0.013, 0.013, C(0x5a3417));
      tube(top - 0.08, top - 0.06, 0.013, 0.003, C(0x5a3417));
      tube(top, top + 0.05, 0.003, 0.0005, C(0xb79a5a));
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
  mesh.name = 'pondPlants';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
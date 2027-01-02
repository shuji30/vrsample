import * as THREE from 'three';

/**
 * 魚 1 匹の体（reeffish.js が種類ごとに作る）。輪切りをつないだ胴に、目・えらぶた・口・ひれ（背・しり・尾・胸・腹）を付け、
 * 模様・うろこ・ひれのすじは 1 枚の絵に描く。+Z が前、原点は体の真ん中。
 *
 * 絵の使い方：上の 3/4 が胴（横 = 口 → 尾の付け根、縦 = 腹 → 背）、下の 1/4 の左がひれ（縦 = 付け根 → 先）、右が目。
 */
const BODY = 0.8;      // 全長のうち胴の割合（残りは尾びれ）
const FIN_V = 0.24;    // 絵の下から、ひれと目に使う高さ
const EYE_U = 0.76;    // ひれの絵の右はし
const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;

/** 体の輪郭：口（u=0）から尾の付け根（u=1）。背・腹・横の半分の大きさ（H/2・W/2 を 1 とする） */
function outline(sp, u) {
  const peak = sp.peak ?? 0.4;
  const snout = sp.snout ?? 0.16;      // 口先の太さ
  const stalk = sp.stalk ?? 0.26;      // 尾の付け根の太さ
  const front = Math.min(1, u / peak);
  const rise = snout + (1 - snout) * (1 - (1 - front) ** (sp.blunt ?? 2)) ** 0.85;
  const fall = 1 - (1 - stalk) * smooth(u, peak, 0.98);
  const h = u < peak ? rise : fall;
  const w = u < 0.3 ? 0.3 + 0.7 * Math.sin((u / 0.3) * Math.PI * 0.5) : 1 - 0.86 * smooth(u, 0.32, 1.02);
  const nose = Math.min(1, Math.sqrt(u / 0.035));   // 口先を丸く閉じる
  return { top: h * (0.25 + 0.75 * nose), bottom: h * (sp.belly ?? 0.94) * (0.25 + 0.75 * nose), width: w * (0.2 + 0.8 * nose) };
}

/** 模様・うろこ・ひれ・目の絵 */
function paint(sp) {
  const W = sp.paint ?? 512;      // 小さな魚は小さな絵で足りる
  const H = W;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(W, H);
  const c = new THREE.Color();
  const srgb = new THREE.Color();
  const finTop = Math.round(H * (1 - FIN_V));
  const fin = new THREE.Color(sp.finColor ?? sp.color(0.95, 0));
  const edge = new THREE.Color(sp.finEdge ?? sp.finColor ?? sp.color(0.95, 0));
  const across = sp.scales ?? 26;      // 腹から背までのうろこの数
  const aspect = (BODY * sp.len) / (sp.len * sp.height * 0.5 * Math.PI);
  const along = across * aspect;
  const put = (x, y, r, g, b) => { const i = (y * W + x) * 4; image.data[i] = r * 255; image.data[i + 1] = g * 255; image.data[i + 2] = b * 255; image.data[i + 3] = 255; };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let k = 1;
      if (y < finTop) {
        const u = x / (W - 1);
        const v = 1 - (y / (finTop - 1)) * 2;   // 背 1 → 腹 -1
        c.setHex(sp.color(u, v));
        // 背は暗く、腹は明るく（海の魚の色のつき方）
        k *= v > 0 ? 1 - 0.28 * v * v : 1 + 0.22 * v * v;
        // うろこ：後ろへ重なる半円を、1 段ごとに半分ずらす。頭にはない
        const body = smooth(u, 0.2, 0.3);
        const row = (v * 0.5 + 0.5) * across;
        const line = Math.floor(row);
        const col = u * along + (line % 2) * 0.5;
        const dx = col - Math.floor(col);
        const dy = (row - line) * 2 - 1;
        const rim = dx - (0.45 + 0.5 * Math.sqrt(Math.max(0, 1 - dy * dy)));
        const shine = 0.10 * (1 - Math.abs(rim + 0.25) * 2);
        k *= 1 + body * (Math.abs(rim) < 0.13 ? -0.3 : shine);
        // 1 枚ごとの明るさのむら
        k *= 1 + body * 0.07 * Math.sin(Math.floor(col) * 12.9 + line * 78.2);
        // 側線
        if (body > 0.5 && Math.abs(v - 0.28 + 0.25 * u) < 0.012) k *= 0.8;
        // えらぶたのふち・口
        const gill = 0.235 - 0.075 * (v + 0.1) * (v + 0.1);
        if (v > -0.75 && v < 0.6) k *= 1 - 0.5 * Math.exp(-(((u - gill) / 0.006) ** 2)) + 0.12 * Math.exp(-(((u - gill + 0.018) / 0.012) ** 2));
        if (u < 0.055 && Math.abs(v + 0.22 + u * 2.4) < 0.07) k *= 0.35;
      } else {
        const t = 1 - (y - finTop) / (H - 1 - finTop);   // 先 1 → 付け根 0
        const u = x / (W * EYE_U);
        if (u <= 1) {
          // ひれ：すじと、薄い先
          c.copy(fin).lerp(edge, smooth(t, 0.72, 0.9));
          k *= 0.78 + 0.3 * (0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 22)) * (0.6 + 0.4 * t) + 0.08 * t;
        } else {
          // 目：黒いひとみ、金（種類で違う）の虹彩、暗いふち、光
          const ex = (x / W - (EYE_U + 1) / 2) / ((1 - EYE_U) / 2);
          const ey = t * 2 - 1;
          const r = Math.hypot(ex, ey);
          if (r < 0.5) c.setHex(0x05070a);
          else if (r < 0.86) c.setHex(sp.iris ?? 0xe6c878).multiplyScalar(0.75 + 0.35 * Math.sin(Math.atan2(ey, ex) * 9) * 0.3 + (r - 0.5) * 0.6);
          else c.setHex(0x17181a);
          if (Math.hypot(ex + 0.2, ey - 0.26) < 0.13) c.setHex(0xffffff);
        }
      }
      srgb.copy(c).multiplyScalar(k).convertLinearToSRGB();
      put(x, y, clamp(srgb.r, 0, 1), clamp(srgb.g, 0, 1), clamp(srgb.b, 0, 1));
    }
  }
  ctx.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * @param {object} sp 種類（reeffish.js の SPECIES）
 * @returns {{ geometry: THREE.BufferGeometry, map: THREE.Texture }}
 */
export function createFishBody(sp) {
  const RINGS = sp.rings ?? 30;  // 胴の輪切りの数と、1 周の分け方（小さな魚は少なく）
  const SEG = sp.seg ?? 14;
  const L = sp.len;
  const H = (L * sp.height) / 2;
  const W = (L * sp.width) / 2;
  const zAt = (u) => L / 2 - u * L * BODY;
  const pos = [];
  const uv = [];
  const idx = [];
  const vertex = (x, y, z, u, v) => { pos.push(x, y, z); uv.push(u, v); return pos.length / 3 - 1; };

  // 胴：腹の真ん中から一周
  for (let r = 0; r <= RINGS; r++) {
    const u = (r / RINGS) ** 1.25;     // 頭のほうを細かく
    const o = outline(sp, u);
    for (let k = 0; k <= SEG; k++) {
      const a = (k / SEG) * Math.PI * 2 - Math.PI / 2;
      const s = Math.sin(a);
      // 背と腹のふちを少しとがらせる（左右に平たい魚の断面）
      const x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 1.25;
      vertex(x * W * o.width, s * H * (s > 0 ? o.top : o.bottom), zAt(u), u, FIN_V + (1 - FIN_V) * (0.5 + 0.496 * s));
    }
  }
  for (let r = 0; r < RINGS; r++) {
    for (let k = 0; k < SEG; k++) {
      const a = r * (SEG + 1) + k;
      const b = a + SEG + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  /** ひれ：base(t)・tip(t) → [x, y, z] を張る */
  const membrane = (cols, base, tip) => {
    const first = pos.length / 3;
    for (let i = 0; i <= cols; i++) {
      const t = i / cols;
      const b = base(t);
      const e = tip(t);
      for (const h of [0, 0.5, 1]) vertex(b[0] + (e[0] - b[0]) * h, b[1] + (e[1] - b[1]) * h, b[2] + (e[2] - b[2]) * h, (0.01 + t * 0.98) * EYE_U, 0.004 + h * (FIN_V - 0.012));
    }
    for (let i = 0; i < cols; i++) for (let h = 0; h < 2; h++) { const a = first + i * 3 + h; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  };
  // 尾びれ
  const root = outline(sp, 1);
  const spread = H * (sp.tailSpread ?? 0.95);
  const fork = sp.tail === 'fork' ? 0.55 : -0.12;
  membrane(12, (t) => [0, (t * 2 - 1) * H * root.top * 0.9, zAt(0.985)], (t) => {
    const a = t * 2 - 1;
    return [0, a * spread, zAt(1) - L * 0.26 * (1 - fork * (1 - a * a))];
  });
  // 背びれ・しりびれ（体の輪郭に沿う。後ろへ寝る）
  const df = sp.dorsal ?? [0.22, 0.92, 0.3];
  membrane(16, (t) => { const u = df[0] + (df[1] - df[0]) * t; return [0, H * outline(sp, u).top * 0.96, zAt(u)]; }, (t) => {
    const u = df[0] + (df[1] - df[0]) * t;
    const high = H * df[2] * 2 * Math.sin(Math.PI * clamp(0.1 + t * 0.85, 0, 1)) ** 0.6;
    const crest = sp.crest ? H * 2.0 * Math.exp(-(((t - 0.12) / 0.09) ** 2)) : 0;
    return [0, H * outline(sp, u).top * 0.96 + high + crest, zAt(u) - L * 0.05 - crest * 0.75];
  });
  const af = sp.anal ?? [0.55, 0.92, 0.26];
  membrane(10, (t) => { const u = af[0] + (af[1] - af[0]) * t; return [0, -H * outline(sp, u).bottom * 0.96, zAt(u)]; }, (t) => {
    const u = af[0] + (af[1] - af[0]) * t;
    return [0, -H * outline(sp, u).bottom * 0.96 - H * af[2] * 2 * Math.sin(Math.PI * clamp(0.12 + t * 0.8, 0, 1)) ** 0.6, zAt(u) - L * 0.05];
  });
  // 胸びれ・腹びれ（左右）
  for (const side of [-1, 1]) {
    const o = outline(sp, 0.29);
    const x = side * W * o.width * 0.92;
    membrane(6, (t) => [x, H * (-0.18 + (t - 0.5) * 0.22), zAt(0.29)], (t) => [x + side * L * 0.085, H * (-0.2 + (t - 0.5) * 0.75), zAt(0.29) - L * (0.13 - 0.05 * Math.abs(t - 0.5))]);
    const o2 = outline(sp, 0.34);
    membrane(4, (t) => [side * W * 0.25, -H * o2.bottom * 0.92, zAt(0.32 + t * 0.05)], (t) => [side * W * 0.7, -H * o2.bottom * 0.92 - H * 0.34 * (1 - t * 0.4), zAt(0.42 + t * 0.06)]);
  }
  // 目：頭の横に、少しだけ出る
  const eu = sp.eyeAt?.[0] ?? 0.13;
  const ev = sp.eyeAt?.[1] ?? 0.3;
  const er = Math.max(L * 0.03, H * 0.13) * (sp.eyeSize ?? 1);
  const eo = outline(sp, eu);
  const ex = W * eo.width * Math.max(0.2, 1 - ev * ev) ** 0.62;
  for (const side of [-1, 1]) {
    const first = pos.length / 3;
    const M = 12;
    const N = 4;
    for (let i = 0; i <= N; i++) {
      const q = (i / N) * (Math.PI / 2);
      for (let k = 0; k <= M; k++) {
        const a = (k / M) * Math.PI * 2;
        const cy = Math.cos(a) * Math.sin(q);
        const cz = Math.sin(a) * Math.sin(q);
        vertex(side * (ex + er * (0.42 * Math.cos(q) - 0.1)), H * eo.top * ev + cy * er, zAt(eu) + cz * er, (EYE_U + 1) / 2 + cz * ((1 - EYE_U) / 2) * 0.96, FIN_V * (0.5 + cy * 0.47));
      }
    }
    for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) {
      const a = first + i * (M + 1) + k;
      const b = a + M + 1;
      if (side < 0) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  return { geometry, map: paint(sp) };
}

/** 体をくねらせる素材。インスタンスごとの aSwim = (泳ぎの位相, 振れの大きさ) を使う */
export function createFishMaterial(map, len) {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.34, metalness: 0.12, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aSwim;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float back = clamp(0.5 - position.z / ${len.toFixed(4)}, 0.0, 1.2);
          transformed.x += sin(aSwim.x - back * 3.4) * aSwim.y * ${len.toFixed(4)} * (0.012 + 0.13 * back * back);
        }`);
  };
  mat.customProgramCacheKey = () => `reefFish${len}`;
  return mat;
}

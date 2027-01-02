import * as THREE from 'three';
import { VERSION } from './version.js';

/**
 * 潜っているあいだのウェットスーツ（divegame.js）。首から手首・足先までを覆う（足はブーツ）。
 *
 * 形は models/divesuit.bin（作り方は blender/divesuit/）。体の形をならした 1 枚の網目で、体つきの違う 3 つの形が入っている。
 * モデルの骨の位置に合わせて伸び縮みさせ、手首・足首・首では、見えている肌のすぐ外に沿わせる。
 * 服の部品は消し、スーツの内側になる体は描かない（動いたときに突き抜けない）。色は、ふだんの服に合わせる。
 */
const COLORS = {
  dress: { main: 0x1a1426, side: 0x8e62d6, line: 0xd9c6ff },
  blouse: { main: 0x16203a, side: 0xdfe6ee, line: 0x8fb4e6 },
  street: { main: 0x1b1e1c, side: 0x6c7d3e, line: 0xd8e08a },
  swim: { main: 0x14202a, side: 0x2aa6b8, line: 0xffffff },
  'one-piece': { main: 0x17161f, side: 0xd0468f, line: 0xffc4e2 },
  'one-piece 2': { main: 0x1b2a3c, side: 0x7db6e0, line: 0xffffff },
  knit: { main: 0x191a20, side: 0xb8323f, line: 0xf3d9cf },
};
/** 体つきの近い形（無いものは one-piece） */
const SHAPE = { knit: 'knit', 'one-piece 2': 'one-piece 2' };
const NEXT = { hips: 'spine', spine: 'chest', chest: 'upperChest', upperChest: 'neck', neck: 'head', Shoulder: 'UpperArm', UpperArm: 'LowerArm', LowerArm: 'Hand', UpperLeg: 'LowerLeg', LowerLeg: 'Foot', Foot: 'Toes' };

let file = null;
/** 形を先に読んでおく。読めないときは服のまま潜る */
export function loadDiveSuit() {
  file ??= fetch(`./models/divesuit.bin?v=${encodeURIComponent(VERSION)}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((buf) => {
    const len = new DataView(buf).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
    let o = 4 + len;
    const take = (T, n) => { const a = new T(buf, o, n); o += a.byteLength; return a; };
    const joints = take(Uint8Array, head.verts * 4);
    const weights = take(Uint8Array, head.verts * 4);
    for (const s of head.shapes) s.position = take(Int16Array, head.verts * 3);
    loaded = { ...head, joints, weights, triangles: take(Uint16Array, head.index) };
  }).catch((err) => console.warn('[divesuit] ウェットスーツの形を読めませんでした。服のまま潜ります', err));
  return file;
}
let loaded = null;

const EDGE = /* glsl */`
uniform vec3 uCuff[ 6 ];      // 手首 2・首 の、位置と、先へ向く長さ 1 の向き
/** 布のふちまでの長さ（m）。中が正。up は、ふちを先へずらす量（x：手首、y：首） */
float suitEdge( vec3 p, vec2 up ) {
  float e = 1.0;
  for ( int i = 0; i < 3; i ++ ) {
    vec3 d = p - uCuff[ i * 2 ];
    float along = dot( d, uCuff[ i * 2 + 1 ] );
    float off = length( d - uCuff[ i * 2 + 1 ] * along );
    if ( off < ( i == 2 && along < 0.0 ? 0.088 : 0.16 ) ) e = min( e, ( i == 2 ? up.y : up.x ) - along );      // ほかの所まで切らないように、筒の中だけ（首は、肩先に掛からない太さ）
  }
  return e;
}
`;
const nameOf = (vrm) => /\((.+)\)/.exec(vrm.meta?.name ?? vrm.meta?.title ?? '')?.[1] ?? '';

/** @returns {{ ready: boolean, on(v): void }} */
export function createDiveSuit(vrm) {
  if (!loaded) { loadDiveSuit(); return { ready: false, on() {} }; }
  const name = nameOf(vrm);
  const colors = COLORS[name] ?? COLORS['one-piece'];
  const H = vrm.humanoid;
  const skins = [];
  vrm.scene.traverse((o) => { if (o.isSkinnedMesh) skins.push(o); });
  const shape = loaded.shapes.find((s) => s.name === (SHAPE[name] ?? 'one-piece'));

  // 骨：モデルに無い骨は、ひとつ手前の骨で代える
  const owner = (bone) => skins.find((m) => m.skeleton.bones.includes(bone));
  const index = Object.fromEntries(loaded.bones.map((b, i) => [b, i]));
  const bones = loaded.bones.map((b) => [b, 'upperChest', 'chest', 'spine', 'hips'].map((n) => H.getRawBoneNode(n)).find((x) => x && owner(x)));
  const inverses = bones.map((b) => { const s = owner(b).skeleton; return s.boneInverses[s.bones.indexOf(b)].clone(); });
  const rest = inverses.map((m) => new THREE.Vector3().setFromMatrixPosition(m.clone().invert()));
  const was = shape.bones.map((b) => new THREE.Vector3(...b));
  const move = rest.map((r, i) => (H.getRawBoneNode(loaded.bones[i]) ? r.clone().sub(was[i]) : null));
  for (let i = 0; i < move.length; i++) move[i] ??= move[index.chest] ?? move[index.spine];
  const next = loaded.bones.map((b) => { const s = b.match(/^(left|right)/)?.[0] ?? ''; const n = NEXT[b.slice(s.length)]; return n ? index[s + n] : -1; });

  const V = (b) => rest[index[b]];
  const cuffs = [];
  for (const s of ['left', 'right']) { const d = V(`${s}Hand`).clone().sub(V(`${s}LowerArm`)).normalize(); cuffs.push(V(`${s}Hand`).clone().addScaledVector(d, -0.018), d); }
  cuffs.push(V('neck').clone().add(new THREE.Vector3(0, 0.05, 0)), new THREE.Vector3(0, 0.94, 0.34).normalize());
  let sleeve = false;      // 直前に edgeAt で測った点が、首ではなく手首の側か
  const edgeAt = (p) => {
    let e = 1;
    sleeve = false;
    for (let i = 0; i < 3; i++) { const d = p.clone().sub(cuffs[i * 2]); const along = d.dot(cuffs[i * 2 + 1]); if (d.addScaledVector(cuffs[i * 2 + 1], -along).length() < (i === 2 && along < 0 ? 0.088 : 0.16) && -along < e) { e = -along; sleeve = i < 2; } }
    return e;
  };

  const N = loaded.verts;
  const at = new Float32Array(N * 3);
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const a = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    p.set(shape.position[i * 3], shape.position[i * 3 + 1], shape.position[i * 3 + 2]).divideScalar(loaded.scale);
    q.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = loaded.weights[i * 4 + k] / 255;
      if (!w) continue;
      const b = loaded.joints[i * 4 + k];
      const n = next[b];
      if (n < 0) { q.addScaledVector(move[b], w); continue; }
      a.copy(was[n]).sub(was[b]);
      const t = THREE.MathUtils.clamp(p.clone().sub(was[b]).dot(a) / (a.lengthSq() || 1), 0, 1);
      q.addScaledVector(move[b], w * (1 - t)).addScaledVector(move[n], w * t);
    }
    p.add(q).toArray(at, i * 3);
  }

  const bodies = skins.filter((m) => /^X_Body/.test(m.name) && /^X_(Skin|Outfit)/.test([m.material].flat()[0].name));
  const clothes = skins.filter((m) => /^X_Outfit/.test(m.name));
  // 手首・足首・首では、見えている肌のすぐ外に沿わせる
  const CELL = 0.02;
  const grid = new Map();
  const key = (x, y, z) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
  const nrm = new THREE.Vector3();
  for (const m of bodies.filter((b) => /Skin/.test([b.material].flat()[0].name))) {
    const { position, normal } = m.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(m.bindMatrix);
      if (Math.abs(edgeAt(p)) > 0.08) continue;
      nrm.fromBufferAttribute(normal, i).transformDirection(m.bindMatrix);
      const c = key(p.x, p.y, p.z);
      if (!grid.has(c)) grid.set(c, []);
      grid.get(c).push([p.x, p.y, p.z, nrm.x, nrm.y, nrm.z]);
    }
  }
  // 動かす量を先に全部決めて、となりどうしでならしてから動かす（1 点ずつ動かすと、襟がギザギザになる）
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(at, 3));
  geo.setIndex(new THREE.BufferAttribute(loaded.triangles, 1));
  geo.computeVertexNormals();
  const face = geo.attributes.normal;
  const own = new THREE.Vector3();
  const shift = new Map();
  for (let i = 0; i < N; i++) {
    p.fromArray(at, i * 3);
    const e = edgeAt(p);
    if (sleeve || Math.abs(e) > 0.07) continue;      // 手首は、下の wrists で形を決める
    own.fromBufferAttribute(face, i);
    let best = null;
    let far = 0.03 ** 2;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const s of grid.get(key(p.x + x * CELL, p.y + y * CELL, p.z + z * CELL)) ?? []) {
      const d = (s[0] - p.x) ** 2 + (s[1] - p.y) ** 2 + (s[2] - p.z) ** 2;
      if (d < far && own.x * s[3] + own.y * s[4] + own.z * s[5] > 0.6) { far = d; best = s; }
    }
    if (!best) { shift.set(i, { v: new THREE.Vector3(), w: 0 }); continue; }
    nrm.set(best[3], best[4], best[5]);
    const gap = (p.x - best[0]) * nrm.x + (p.y - best[1]) * nrm.y + (p.z - best[2]) * nrm.z;
    const w = 1 - THREE.MathUtils.smoothstep(Math.abs(e), 0.03, 0.07);
    shift.set(i, { v: nrm.clone().multiplyScalar((0.0035 - gap) * w), w: 1 });
  }
  const near = new Map([...shift.keys()].map((i) => [i, new Set()]));
  const T = loaded.triangles;
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const i = T[t + k]; if (near.has(i)) for (const j of [T[t + (k + 1) % 3], T[t + (k + 2) % 3]]) if (near.has(j)) near.get(i).add(j); }
  for (let pass = 0; pass < 6; pass++) {
    const next = new Map();
    for (const [i, set] of near) {
      const me = shift.get(i);
      const v = me.v.clone().multiplyScalar(me.w);
      let w = me.w;
      for (const j of set) { const o = shift.get(j); v.addScaledVector(o.v, o.w); w += o.w; }
      next.set(i, w ? { v: v.divideScalar(w), w: Math.min(1, w) } : me);
    }
    for (const [i, o] of next) shift.set(i, o);
  }
  for (const [i, { v }] of shift) p.fromArray(at, i * 3).add(v).toArray(at, i * 3);

  // 手首と首：肌の太さを測って、だ円で表す。スーツの先はこの形へなめらかに細くなり、ふちは輪で閉じる
  const LIMIT = [0.05, 0.05, 0.085];      // 測る点の、中心からの距離
  const TAPER = [0.13, 0.13, 0.05];       // この長さをかけて細くする
  const wrists = ['left', 'right', 'neck'].map((side, s) => {
    const [c, d] = [cuffs[s * 2], cuffs[s * 2 + 1]];
    const u = new THREE.Vector3(0, 0, 1).cross(d).normalize();
    const v = d.clone().cross(u);
    const pts = [];
    const take = (x, y, z) => { p.set(x, y, z).sub(c); const t = p.dot(d); if (t < 0.011 && t > (s === 2 ? -0.002 : -0.011)) { const [a, b] = [p.dot(u), p.dot(v)]; if (Math.hypot(a, b) < LIMIT[s]) pts.push([a, b]); } };
    for (const list of grid.values()) for (const g of list) take(g[0], g[1], g[2]);
    if (pts.length < 8) for (let i = 0; i < N; i++) { p.fromArray(at, i * 3); take(p.x, p.y, p.z); }
    // 長いほうの向き
    const m = [0, 1].map((k) => pts.reduce((a, q) => a + q[k], 0) / pts.length);
    let [xx, yy, xy] = [0, 0, 0];
    for (const q of pts) { const [a, b] = [q[0] - m[0], q[1] - m[1]]; xx += a * a; yy += b * b; xy += a * b; }
    const turn = Math.atan2(2 * xy, xx - yy) / 2;
    const e1 = u.clone().multiplyScalar(Math.cos(turn)).addScaledVector(v, Math.sin(turn));
    const e2 = d.clone().cross(e1);
    const flat = pts.map(([a, b]) => { q.set(0, 0, 0).addScaledVector(u, a).addScaledVector(v, b); return [q.dot(e1), q.dot(e2)]; });
    const range = [0, 1].map((k) => [Math.min(...flat.map((f) => f[k])), Math.max(...flat.map((f) => f[k]))]);
    const mid = range.map(([a, b]) => (a + b) / 2);
    const half = range.map(([a, b]) => (b - a) / 2);
    const grow = THREE.MathUtils.clamp(Math.max(...flat.map((f) => Math.hypot((f[0] - mid[0]) / half[0], (f[1] - mid[1]) / half[1]))), 1, 1.1);
    const center = c.clone().addScaledVector(e1, mid[0]).addScaledVector(e2, mid[1]);
    const size = half.map((h) => h * grow + 0.001);
    let radius = (x, y) => 1 / (Math.hypot(Math.cos(Math.atan2(y, x)) / size[0], Math.sin(Math.atan2(y, x)) / size[1]));
    if (s === 2) {
      // 首はだ円ではない（のどが出て、うなじが平ら）ので、向きごとの太さをならして使う
      const SEC = 24;
      const raw = Array(SEC).fill(0);
      for (const f of flat) { const [x, y] = [f[0] - mid[0], f[1] - mid[1]]; const k = Math.round(Math.atan2(y, x) / (Math.PI * 2) * SEC + SEC) % SEC; raw[k] = Math.max(raw[k], Math.hypot(x, y)); }
      for (let k = 0; k < SEC; k++) if (!raw[k]) raw[k] = radius(Math.cos(k / SEC * Math.PI * 2), Math.sin(k / SEC * Math.PI * 2));
      let ring = raw;
      for (let pass = 0; pass < 4; pass++) ring = ring.map((r, k) => Math.max((ring[(k + SEC - 1) % SEC] + 2 * r + ring[(k + 1) % SEC]) / 4, Math.min(raw[k], r + 0.003)));
      radius = (x, y) => { const f = ((Math.atan2(y, x) / (Math.PI * 2) + 1) % 1) * SEC; const k = Math.floor(f); return THREE.MathUtils.lerp(ring[k % SEC], ring[(k + 1) % SEC], f - k) + 0.0012; };
    }
    return { radius, long: TAPER[s], wide: s === 2 ? 0.1 : 0.08, tall: s === 2 ? 1.7 : 1, d, e1, e2, center };
  });
  for (let i = 0; i < N; i++) for (const w of wrists) {
    p.fromArray(at, i * 3);
    a.copy(p).sub(w.center);
    const t = a.dot(w.d);
    if (t < -w.long || t > 0.05 || a.length() > 0.16) continue;
    const [x, y] = [a.dot(w.e1), a.dot(w.e2)];
    if (Math.hypot(x, y) > w.wide) continue;
    const k = w.radius(x, y) / (Math.hypot(x, y) || 1);
    q.copy(w.center).addScaledVector(w.d, t).addScaledVector(w.e1, x * k).addScaledVector(w.e2, y * k);
    p.lerp(q, 1 - THREE.MathUtils.smoothstep(-t, 0.012, w.long)).toArray(at, i * 3);
  }

  geo.setAttribute('skinIndex', new THREE.BufferAttribute(loaded.joints, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(loaded.weights, 4, true));
  // 色の切り替えに使う、腕と足先の割合
  const part = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
    const b = loaded.bones[loaded.joints[i * 4 + k]];
    const w = loaded.weights[i * 4 + k] / 255;
    if (/Arm|Hand/.test(b)) part[i * 2] += w;
    if (/Foot|Toes/.test(b)) part[i * 2 + 1] += w;
  }
  geo.setAttribute('suitPart', new THREE.BufferAttribute(part, 2));
  geo.computeVertexNormals();

  const uniforms = {
    uCuff: { value: cuffs }, uSuitOn: { value: 0 },
    uSide: { value: new THREE.Color(colors.side) }, uLine: { value: new THREE.Color(colors.line) },
    uMid: { value: new THREE.Vector4(V('hips').y, V('neck').y, V('leftLowerLeg').y, V('leftUpperLeg').x) },
    uArmLen: { value: V('leftUpperArm').distanceTo(V('leftHand')) },
    uBoot: { value: V('leftFoot').y + 0.055 },
    uArm: { value: ['left', 'right'].flatMap((s) => [V(`${s}UpperArm`), V(`${s}Hand`).clone().sub(V(`${s}UpperArm`)).normalize()]) },
  };
  const mat = new THREE.MeshStandardMaterial({ name: 'DiveSuit', color: colors.main, roughness: 0.6, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSuit;\nvarying vec2 vPart;\nattribute vec2 suitPart;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSuit = position;\nvPart = suitPart;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vSuit;
varying vec2 vPart;
uniform vec3 uSide;
uniform vec3 uLine;
uniform vec4 uMid;
uniform float uBoot;
uniform float uArmLen;
uniform vec3 uArm[ 4 ];
${EDGE}
float suitLine( float d, float w ) { float f = fwidth( d ); return 1.0 - smoothstep( w - f, w + f, abs( d ) ); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    float edge = suitEdge( vSuit, vec2( 0.0 ) );
    if ( edge < 0.0 ) discard;
    vec3 p = vSuit;
    vec3 shoulder = p.x < 0.0 ? uArm[ 2 ] : uArm[ 0 ];
    vec3 dir = p.x < 0.0 ? uArm[ 3 ] : uArm[ 1 ];
    vec3 d = p - shoulder;
    float along = dot( d, dir );
    vec3 off = d - dir * along;
    float arm = smoothstep( 0.35, 0.65, vPart.x );
    float h = ( p.y - uMid.x ) / ( uMid.y - uMid.x );        // 腰 0 〜 首 1
    // 胴のわきの切り替え（腰で細く見える曲線）。腕は外側の帯、脚は外側の帯
    float body = abs( p.x ) - ( 0.088 + 0.03 * ( h - 0.45 ) * ( h - 0.45 ) * 4.0 );
    float sleeve = dot( normalize( off ), normalize( vec3( sign( p.x ) * 0.6, 0.8, 0.0 ) ) ) - 0.55 - 2.0 * smoothstep( 0.34, 0.62, along / uArmLen );      // 肩からひじの手前まで、先細りに
    float leg = ( abs( p.x ) - uMid.w - 0.03 ) ;
    body -= 0.3 * smoothstep( 0.6, 0.9, h );      // 肩には入れない
    float field = mix( mix( leg, body, smoothstep( 0.0, 0.25, h ) ), sleeve * 0.05, arm );
    float panel = smoothstep( - fwidth( field ), fwidth( field ), field );
    diffuseColor.rgb = mix( diffuseColor.rgb, uSide, panel );
    // 縫い目・ふち・ひざ当て
    diffuseColor.rgb = mix( diffuseColor.rgb, uLine, 0.85 * suitLine( field, 0.0011 ) );
    float knee = length( vec2( ( abs( p.x ) - uMid.w * 1.02 ) * 1.25, p.y - uMid.z ) ) - 0.062;
    if ( p.z > 0.07 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.012 ), 0.75 * smoothstep( 0.001, - 0.001, knee ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.01 ), smoothstep( 0.0135, 0.0125, edge ) );
    float ankle = vPart.y > 0.001 || p.y < uBoot ? p.y - uBoot : 1.0;      // ブーツの口は、床からの高さで水平に切る
    float boot = smoothstep( fwidth( p.y ), - fwidth( p.y ), ankle );
    diffuseColor.rgb = mix( mix( diffuseColor.rgb, vec3( 0.012 ), boot ), uLine, 0.8 * suitLine( ankle, 0.0016 ) );
    // 背中のファスナー
    if ( p.z < 0.0 && h > 0.25 && h < 1.1 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.02 ), suitLine( p.x, 0.005 ) );
    diffuseColor.rgb *= 0.95 + 0.05 * sin( p.x * 1900.0 ) * sin( p.y * 1900.0 ) * smoothstep( 0.0016, 0.0006, fwidth( p.y ) );
  }`);
  };
  mat.customProgramCacheKey = () => 'diveSuitMesh4';
  const suit = new THREE.SkinnedMesh(geo, mat);
  suit.name = 'DiveSuit';
  suit.frustumCulled = false;
  suit.castShadow = true;
  suit.visible = false;
  bodies[0].parent.add(suit);
  suit.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());

  // 袖口の輪（スーツと肌の網目の境目を隠す）
  const bands = wrists.map(({ tall, d, e1, e2, center, radius }) => {
    const SEG = 40;
    const rows = [[-0.0125, -0.0015], [-0.012, 0.0008], [-0.01, 0.0017], [0.006, 0.0017], [0.0078, 0.0008], [0.008, -0.0025]];
    const [vs, ix] = [[], []];
    rows.forEach(([t, o], r) => {
      for (let i = 0; i <= SEG; i++) {
        const a = i / SEG * Math.PI * 2;
        q.copy(center).addScaledVector(d, t * tall).addScaledVector(e1, Math.cos(a) * (radius(Math.cos(a), Math.sin(a)) + o * tall)).addScaledVector(e2, Math.sin(a) * (radius(Math.cos(a), Math.sin(a)) + o * tall));
        vs.push(q.x, q.y, q.z);
        if (r && i) { const k = r * (SEG + 1) + i; ix.push(k - SEG - 2, k - SEG - 1, k, k - SEG - 2, k, k - 1); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    // まわりのスーツと同じ動きになるように、近くの点の重みを平均して使う
    const [si, sw] = [[], []];
    for (let i = 0; i < vs.length; i += 3) {
      const sum = new Map();
      for (let j = 0; j < N; j++) {
        const r2 = (at[j * 3] - vs[i]) ** 2 + (at[j * 3 + 1] - vs[i + 1]) ** 2 + (at[j * 3 + 2] - vs[i + 2]) ** 2;
        if (r2 > 0.0016) continue;
        const k = Math.exp(-r2 / 0.0002);
        for (let m = 0; m < 4; m++) { const b = loaded.joints[j * 4 + m]; sum.set(b, (sum.get(b) ?? 0) + k * loaded.weights[j * 4 + m]); }
      }
      const top = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4);
      const all = top.reduce((x, y) => x + y[1], 0) || 1;
      for (let m = 0; m < 4; m++) { si.push(top[m]?.[0] ?? 0); sw.push((top[m]?.[1] ?? 0) / all); }
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    const band = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.75, side: THREE.DoubleSide }));
    band.name = 'DiveCuff';
    band.visible = false;
    band.castShadow = true;
    band.frustumCulled = false;
    bodies[0].parent.add(band);
    band.bind(suit.skeleton, new THREE.Matrix4());
    return band;
  });

  // スーツの内側になる体は描かない
  const dressed = bodies.map((m) => m.material);
  const suited = bodies.map((m) => {
    const src = [m.material].flat()[0];
    const skin = src.clone();
    const before = src.onBeforeCompile;
    skin.onBeforeCompile = (shader, renderer) => {
      before?.call(skin, shader, renderer);
      shader.uniforms.uCuff = uniforms.uCuff;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSuit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSuit = ( bindMatrix * vec4( position, 1.0 ) ).xyz;');
      // 肌は、袖口・襟の輪の先の少し内側まで消す（輪より太い所が、輪の外へ出ないように）
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSuit;\n${EDGE}`).replace('#include <map_fragment>', `#include <map_fragment>\nif ( suitEdge( vSuit, vec2( ${/Skin/.test(src.name) ? '0.005, 0.0105' : '0.035'} ) ) > 0.0 ) discard;`);
    };
    const k = src.customProgramCacheKey?.bind(src);
    skin.customProgramCacheKey = () => `${k ? k() : ''}|diveSuit2${/Skin/.test(src.name) ? '' : 'Cloth'}`;
    return skin;
  });
  let before = null;
  return {
    ready: true,
    on(v) {
      suit.visible = v;
      for (const b of bands) b.visible = v;
      if (v && !before) {
        before = clothes.map((m) => m.visible);
        clothes.forEach((m) => { m.visible = false; });
        bodies.forEach((m, i) => { m.material = suited[i]; });
      } else if (!v && before) {
        clothes.forEach((m, i) => { m.visible = before[i]; });
        bodies.forEach((m, i) => { m.material = dressed[i]; });
        before = null;
      }
    },
  };
}
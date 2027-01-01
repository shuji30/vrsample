// 書き出した kn5 を読み直して、絵にし、走れるかを調べる（書き出す前のデータは使わない）
import * as THREE from 'three';

function parse(buf) {
  const d = new DataView(buf); let o = 6; const td = new TextDecoder();
  const i32 = () => { o += 4; return d.getInt32(o - 4, true); }; const f = () => { o += 4; return d.getFloat32(o - 4, true); }; const u8 = () => d.getUint8(o++);
  const str = () => { const n = i32(); o += n; return td.decode(new Uint8Array(buf, o - n, n)); };
  i32(); const textures = {};
  for (let n = i32(); n--;) { i32(); const name = str(); const size = i32(); const h = d.getUint32(o + 12, true), w = d.getUint32(o + 16, true); const src = new Uint8Array(buf, o + 128, w * h * 4); const px = new Uint8Array(src.length); for (let i = 0; i < px.length; i += 4) { px[i] = src[i + 2]; px[i + 1] = src[i + 1]; px[i + 2] = src[i]; px[i + 3] = src[i + 3]; } const t = new THREE.DataTexture(px, w, h); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; textures[name] = t; o += size; }
  const mats = []; for (let n = i32(); n--;) { const m = { name: str(), shader: str(), blend: u8(), at: u8() }; i32(); for (let k = i32(); k--;) { str(); o += 40; } for (let k = i32(); k--;) { str(); i32(); m.tex = str(); } mats.push(m); }
  const meshes = []; const dummies = {};
  const node = () => { const c = i32(), name = str(), kids = i32(); u8(); if (c === 1) { const m = Array.from({ length: 16 }, f); if (name.startsWith('AC_')) dummies[name] = m; } else { o += 3; const nv = i32(); const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2); for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = f(); for (let k = 0; k < 3; k++) nor[i * 3 + k] = f(); uv[i * 2] = f(); uv[i * 2 + 1] = f(); o += 12; } const ni = i32(); const idx = new Uint16Array(ni); for (let i = 0; i < ni; i++) { idx[i] = d.getUint16(o, true); o += 2; } const mat = i32(); o += 4 + 8 + 16 + 1; meshes.push({ name, pos, nor, uv, idx, mat }); } for (let k = 0; k < kids; k++) node(); };
  node(); return { textures, mats, meshes, dummies, clean: o === buf.byteLength };
}

window.viewAll = async ({ map, id, line }) => {
  const k = parse(await (await fetch(`/ac/out/content/tracks/${id}/${id}.kn5`)).arrayBuffer());
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xa9cbe6); scene.fog = new THREE.Fog(0xa9cbe6, 500, 3500);
  scene.add(new THREE.HemisphereLight(0xdcecff, 0x66705a, 1.9)); const sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.position.set(300, 420, 200); scene.add(sun);
  const mats = k.mats.map((m) => new THREE.MeshLambertMaterial({ map: k.textures[m.tex], alphaTest: m.at ? 0.35 : 0, transparent: m.blend === 1, depthWrite: m.blend !== 1, side: THREE.FrontSide }));
  const meshes = k.meshes.map((m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2)); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); const x = new THREE.Mesh(g, mats[m.mat]); x.name = m.name; scene.add(x); return x; });
  scene.updateMatrixWorld(true);
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); const images = {};
  const shot = (name, w, h, eye, to, fov = 60, type = 'image/jpeg') => { r.setSize(w, h, false); const c = new THREE.PerspectiveCamera(fov, w / h, 0.2, 9000); c.position.set(...eye); c.lookAt(...to); r.render(scene, c); images[name] = r.domElement.toDataURL(type, 0.88); };

  // ---- 走れるかの検査：真下への光線（タイヤと同じ）で路面を拾う ----
  const phys = meshes.filter((m) => /^\d/.test(m.name)); const ray = new THREE.Raycaster();
  const down = (x, y, z) => { ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0)); ray.far = 30; return ray.intersectObjects(phys)[0]; };
  const n = line.length; const tests = { clean: k.clean, meshes: meshes.length, physics: phys.length, holes: [], steps: [], wallsOnRoad: [], names: {}, badWinding: [] };
  const P = (i) => line[((i % n) + n) % n];
  let y = down(line[0][0], 20, line[0][1]).point.y; const ys = [];
  for (let i = 0; i < n; i += 2) {   // 中心のほか、左右 ±1.2m・±0.6m（走るラインは路面の端から 1.5m まで寄る）。上の道と下の道を取り違えないよう、前の高さの 2m 上から落とす
    const [x, z] = P(i); const a = P(i - 1), b = P(i + 1); const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    let mid = null; for (const w of [0, -0.6, 0.6, -1.2, 1.2]) { const h = down(x + t[1] * w, y + 2, z - t[0] * w); if (!h) { tests.holes.push([i, w]); continue; } if (!h.object.name.startsWith('1ROAD')) tests.holes.push([i, w, h.object.name]); if (w === 0) mid = h.point.y; }
    if (mid !== null) { if (Math.abs(mid - y) > 0.45) tests.steps.push([i, +(mid - y).toFixed(2)]); y = mid; } ys.push(y);
    // 前方 3m・左右 ±4m に壁がないか（高さ 0.5m）
    for (const w of [-4, 0, 4]) { ray.set(new THREE.Vector3(x + t[1] * w * 0.5, y + 0.5, z - t[0] * w * 0.5), new THREE.Vector3(t[0], 0, t[1])); ray.far = 3; const h = ray.intersectObjects(phys.filter((m) => m.name.startsWith('1WALL')))[0]; if (h) tests.wallsOnRoad.push([i, w, h.object.name]); }
  }
  tests.height = [Math.min(...ys), Math.max(...ys)].map((v) => +v.toFixed(2)); tests.closes = +Math.abs(ys[0] - ys[ys.length - 1]).toFixed(3);
  for (const m of meshes) { const key = m.name.match(/^1?[A-Za-z]+/)[0]; tests.names[key] = (tests.names[key] ?? 0) + 1; }
  for (const m of phys.filter((q) => !q.name.startsWith('1WALL'))) { const g = m.geometry, ix = g.index.array, p = g.attributes.position; let bad = 0; for (let i = 0; i < ix.length; i += 3) { const a = new THREE.Vector3().fromBufferAttribute(p, ix[i]), b = new THREE.Vector3().fromBufferAttribute(p, ix[i + 1]), c = new THREE.Vector3().fromBufferAttribute(p, ix[i + 2]); const q = b.sub(a).cross(c.sub(a)); if (q.y < -1e-6) bad++; } if (bad) tests.badWinding.push([m.name, bad]); }
  const on = {}; for (const [name, m] of Object.entries(k.dummies)) { const h = down(m[12], m[13] + 1, m[14]); const q = h?.object.name.replace(/_.*/, '') ?? 'なし'; const c = name.replace(/_\d.*/, ''); (on[c] ??= {})[q] = (on[c][q] ?? 0) + 1; if (/START|PIT/.test(name) && h && (m[13] - h.point.y < 0.1 || m[13] - h.point.y > 0.6)) tests.steps.push([name, m[13] - h.point.y]); } tests.dummies = on;

  // ---- 確認の絵 ----
  const d = (name, back, up, ahead) => { const m = k.dummies[name]; const f = [m[8], m[10]]; return [[m[12] - f[0] * back, m[13] + up, m[14] - f[1] * back], [m[12] + f[0] * ahead, m[13], m[14] + f[1] * ahead]]; };
  const drive = (i, name) => { const a = P(i), b = P(i + 14); const h = ys[Math.floor((((i % n) + n) % n) / 2)], g = ys[Math.floor((((i + 14) % n + n) % n) / 2)]; shot(name, 960, 540, [a[0], h + 1.3, a[1]], [b[0], g + 0.9, b[1]], 65); };
  shot('aerial.jpg', 1280, 800, [100, 780, 760], [100, 0, 30], 55);
  shot('grid.jpg', 960, 540, ...d('AC_START_11', 12, 3, 40)); shot('pit.jpg', 960, 540, ...d('AC_PIT_0', 20, 5, 40));
  for (const q of [0, 1, 2, 3, 4, 5, 6, 7]) drive(Math.round((q * n) / 8) + 20, `drive${q}.jpg`);
  // 看板：コース中心から遠い（逃げ場の外の）ものと、ふつうの所を、コースの側から
  { const list = meshes.filter((m) => m.name.startsWith('boards')).flatMap((m) => { const p = m.geometry.attributes.position; return Array.from({ length: Math.floor(p.count / 32) }, (_, q) => { const i = q * 16 + 8; return [p.getX(i), p.getY(i), p.getZ(i)]; }); }).map((c) => { let e = 1e9, b = 0; for (let i = 0; i < n; i++) { const h = Math.hypot(P(i)[0] - c[0], P(i)[1] - c[2]); if (h < e) { e = h; b = i; } } return { c, e, b }; }).sort((a, b) => b.e - a.e);
    [0, 0.12, 0.3, 0.6].forEach((f, j) => { const q = list[Math.floor(f * (list.length - 1))]; if (!q) return; const a = P(q.b - 14); const u = Math.max(0, 1 - 16 / Math.hypot(a[0] - q.c[0], a[1] - q.c[2])); shot(`board${j}.jpg`, 960, 540, [a[0] + (q.c[0] - a[0]) * u, q.c[1] + 2, a[1] + (q.c[2] - a[1]) * u], [q.c[0], q.c[1] + 0.5, q.c[2]], 65); }); }
  { let b = 0; let e = 1e9; for (let i = Math.floor(n * 0.3); i < n * 0.7; i++) { const q = Math.hypot(P(i)[0], P(i)[1]); if (q < e) { e = q; b = i; } } const a = P(b - 32), c = P(b); shot('bridge.jpg', 960, 540, [a[0], 2.2, a[1]], [c[0], 3, c[1]], 65); drive(-20, 'bridgetop.jpg'); images['mapcheck.png'] = (() => { const q = document.createElement('canvas'); q.width = map.w; q.height = map.h; const g = q.getContext('2d'); g.fillStyle = '#223'; g.fillRect(0, 0, map.w, map.h); g.strokeStyle = '#fff'; g.lineWidth = 10; g.beginPath(); line.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](x + map.ox, z + map.oz)); g.closePath(); g.stroke(); return q.toDataURL('image/png'); })(); }
  { const m = k.dummies.AC_START_0, f = [m[8], m[10]]; shot('preview.png', 355, 200, [m[12] - f[0] * 110 - f[1] * 90, 50, m[14] - f[1] * 110 + f[0] * 90], [m[12] + f[0] * 60, 0, m[14] + f[1] * 60], 55, 'image/png'); }
  // ---- 地図 ----
  const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return c.toDataURL('image/png'); };
  const path = (g, s, ox, oz) => { g.beginPath(); line.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo']((x + ox) * s, (z + oz) * s)); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = '#fff'; g.stroke(); };
  images['map.png'] = canvas(map.w, map.h, (g) => { g.lineWidth = 10; path(g, 1, map.ox, map.oz); });
  { const s = Math.min(340 / map.w, 190 / map.h); images['outline.png'] = canvas(Math.ceil(map.w * s), Math.ceil(map.h * s), (g) => { g.lineWidth = 3; path(g, s, map.ox, map.oz); }); }
  for (const key of ['holes', 'steps', 'wallsOnRoad', 'badWinding']) tests[key] = { count: tests[key].length, first: tests[key].slice(0, 6) };
  return { images, tests };
};
window.viewReady = true;

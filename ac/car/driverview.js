// 書き出したドライバーを読み直し、座る姿勢（knh）とハンドルの動き（ksanim）をゲームと同じ手順で当てて、絵と検査結果を返す
import * as THREE from 'three';
import { parse } from '/car/view.js';

const td = new TextDecoder(); const bytes = async (u) => (await fetch(`/car/out/content/${u}`)).arrayBuffer();
function reader(buf) { const d = new DataView(buf); let o = 0; return { i32: () => { o += 4; return d.getInt32(o - 4, true); }, f: () => { o += 4; return d.getFloat32(o - 4, true); }, str() { const n = this.i32(); o += n; return td.decode(new Uint8Array(buf, o - n, n)); }, m() { return new THREE.Matrix4().fromArray(Array.from({ length: 16 }, () => this.f())); }, end: () => o === buf.byteLength }; }
async function readDriver(name) {
  const buf = await bytes(`driver/${name}.kn5`); const d = new DataView(buf); let o = 6; const i32 = () => { o += 4; return d.getInt32(o - 4, true); }, f = () => { o += 4; return d.getFloat32(o - 4, true); }, u8 = () => d.getUint8(o++), str = () => { const n = i32(); o += n; return td.decode(new Uint8Array(buf, o - n, n)); };
  i32(); const tex = {}; for (let n = i32(); n--;) { i32(); const nm = str(); const s = i32(); tex[nm] = new Uint8Array(buf, o, s); o += s; }
  const mats = []; for (let n = i32(); n--;) { const m = { name: str(), shader: str(), blend: u8(), test: u8(), props: {}, tex: {} }; i32(); for (let k = i32(); k--;) { const q = str(); m.props[q] = f(); o += 36; } for (let k = i32(); k--;) { const q = str(); i32(); m.tex[q] = str(); } mats.push(m); }
  const skins = []; const node = () => {
    const c = i32(), nm = str(), kids = i32(); u8(); let x;
    if (c === 1) { x = new THREE.Group(); x.matrixAutoUpdate = false; x.matrix.fromArray(Array.from({ length: 16 }, f)); } else {
      o += 3; const bones = []; if (c === 3) for (let n = i32(); n--;) bones.push({ name: str(), inv: new THREE.Matrix4().fromArray(Array.from({ length: 16 }, f)) });
      const nv = i32(); const pos = [], nor = [], uv = [], w = [], bi = []; for (let i = 0; i < nv; i++) { pos.push(f(), f(), f()); nor.push(f(), f(), f()); uv.push(f(), f()); o += 12; if (c === 3) { w.push(f(), f(), f(), f()); bi.push(f(), f(), f(), f()); } }
      const idx = []; for (let n = i32(); n--;) { idx.push(d.getUint16(o, true)); o += 2; } const mat = i32(); o += 12; if (c === 2) o += 17; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); x = new THREE.Mesh(g); x.frustumCulled = false; x.userData = { mat: mats[mat], pos, nor, w, bi, bones }; if (c === 3) skins.push(x);
    } x.name = nm; for (let k = 0; k < kids; k++) x.add(node()); return x;
  }; const root = node(); return { root, mats, tex, skins, clean: o === buf.byteLength };
}

window.viewDriver = async ({ id, driver, eye, steer, lock }) => {
  const car = parse(await bytes(`cars/${id}/${id}.kn5`)); const g = await readDriver(driver); const tests = { ドライバーの読み切り: g.clean }, images = {};
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xb9c6d2); scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f96, 2.6)); const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(4, 7, 5); scene.add(sun); scene.add(car.root, g.root);
  const cm = new Map(); const glass = [], roof = []; car.root.traverse((o) => { if (!o.isMesh) return; const m = o.userData.mat, c = car.tex[m.tex]; if (!cm.has(m.name)) cm.set(m.name, new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace), roughness: 0.7, transparent: m.blend === 1, opacity: m.blend === 1 ? c[3] / 255 : 1, depthWrite: m.blend !== 1 })); o.material = cm.get(m.name); if (m.blend) glass.push(o); if (/^(BODY_|GLASS_)/.test(o.name)) roof.push(o); });
  const textures = {}; for (const [n, b] of Object.entries(g.tex)) { if (n.endsWith('.dds')) continue; const t = new THREE.Texture(await createImageBitmap(new Blob([b], { type: n.endsWith('png') ? 'image/png' : 'image/jpeg' }))); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; textures[n] = t; }
  g.root.traverse((o) => { if (!o.isMesh) return; const m = o.userData.mat; o.material = new THREE.MeshStandardMaterial({ map: textures[m.tex.txDiffuse], roughness: 0.8, transparent: m.blend === 1, depthWrite: m.blend !== 1, alphaTest: m.test ? m.props.ksAlphaRef : 0, side: THREE.FrontSide }); });
  // 座る姿勢と動き
  const byName = new Map(); g.root.traverse((o) => byName.set(o.name, o)); const absent = [];
  { const r = reader(await bytes(`cars/${id}/driver_base_pos.knh`)); const walk = () => { const n = r.str(), m = r.m(); const o = byName.get(n); if (o) o.matrix.copy(m); else if (/RIG/.test(n)) absent.push(n); for (let k = r.i32(); k--;) walk(); }; walk(); tests.姿勢の読み切り = r.end(); }
  const anim = []; { const r = reader(await bytes(`cars/${id}/animations/steer.ksanim`)); r.i32(); for (let n = r.i32(); n--;) { const nm = r.str(); const c = r.i32(); anim.push([nm, Array.from({ length: c }, () => r.m())]); if (!byName.has(nm)) absent.push(nm); } tests.動きの読み切り = r.end(); tests.コマ数 = anim[0][1].length; } tests.見つからない骨 = absent;
  const V = (...a) => new THREE.Vector3(...a); const axis = V(...steer.axis).normalize(); if (axis.z > 0) axis.negate(); const centre = V(...steer.at); const wheel = car.root.getObjectByName('STEER_HR'); const q0 = wheel.quaternion.clone(); let bad = 0;
  const pose = (frame) => {   // frame が null なら knh のまま
    if (frame !== null) for (const [n, m] of anim) byName.get(n).matrix.copy(m[frame]);
    g.root.updateMatrixWorld(true); const left = frame === null ? 0 : ((frame - 50) / 50) * lock * (Math.PI / 180); wheel.quaternion.copy(q0).premultiply(new THREE.Quaternion().setFromAxisAngle(axis, left)); car.root.updateMatrixWorld(true);
    const a = V(), s = V(), n = V(), t = V(); for (const o of g.skins) { const { pos, nor, w, bi, bones } = o.userData; const M = bones.map((b) => byName.get(b.name).matrixWorld.clone().multiply(b.inv)); const P = o.geometry.attributes.position, N = o.geometry.attributes.normal; for (let i = 0; i < pos.length / 3; i++) { s.set(0, 0, 0); n.set(0, 0, 0); let sum = 0; for (let k = 0; k < 4; k++) { const g2 = w[i * 4 + k]; if (!g2) continue; if (!M[bi[i * 4 + k]]) { bad++; continue; } sum += g2; s.addScaledVector(a.fromArray(pos, i * 3).applyMatrix4(M[bi[i * 4 + k]]), g2); n.addScaledVector(t.fromArray(nor, i * 3).transformDirection(M[bi[i * 4 + k]]), g2); } if (Math.abs(sum - 1) > 0.001) bad++; P.setXYZ(i, s.x, s.y, s.z); N.setXYZ(i, n.x, n.y, n.z); } P.needsUpdate = N.needsUpdate = true; }
  };
  // 手の肌と、実際の輪の頂点とのいちばん近い距離
  const handGap = (side) => { const rim = []; wheel.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 2) { const v = V().fromBufferAttribute(p, i); if (Math.hypot(v.x, v.y) > 0.11) rim.push(v.applyMatrix4(o.matrixWorld)); } }); let best = 9; for (const o of g.skins) { const { w, bi, bones } = o.userData; const k = bones.findIndex((b) => b.name === `DRIVER:RIG_HAND_${side}`); if (k < 0) continue; const P = o.geometry.attributes.position; const v = V(); for (let i = 0; i < P.count; i += 3) { if (bi[i * 4] !== k || w[i * 4] < 0.9) continue; v.fromBufferAttribute(P, i); for (const r of rim) best = Math.min(best, r.distanceToSquared(v)); } } return +(Math.sqrt(best) * 1000).toFixed(1); };
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.toneMapping = THREE.ACESFilmicToneMapping; car.root.getObjectByName('COCKPIT_LR').visible = false; const head = byName.get('DRIVER:HELMET'), neck = byName.get('DRIVER:GIRL_NECK'); tests.首の部品 = Boolean(neck);
  const shot = (name, w, h, from, to, fov, { bare = false, inside = false } = {}) => { roof.forEach((o) => { o.visible = !bare; }); head.visible = neck.visible = !inside; r.setSize(w, h, false); const c = new THREE.PerspectiveCamera(fov, w / h, 0.03, 100); c.position.set(...from); c.lookAt(...to); r.render(scene, c); images[name] = r.domElement.toDataURL('image/jpeg', 0.9); roof.forEach((o) => { o.visible = true; }); head.visible = neck.visible = true; };
  const gaps = {}; const look = [eye[0], eye[1] - 0.2, eye[2] + 1];
  pose(null); shot('girl_side.jpg', 1000, 800, [2.6, 0.95, 0.1], [0.38, 0.75, -0.05], 34, { bare: true }); shot('girl_front.jpg', 900, 800, [0.9, 1.35, 2.1], [0.38, 0.8, -0.1], 32, { bare: true }); shot('girl_hands.jpg', 1000, 700, [0.95, 1.2, -0.25], [0.38, 0.8, 0.12], 42, { bare: true }); shot('girl_car.jpg', 1100, 620, [3, 1.5, 3.6], [0.1, 0.75, 0], 32);
  const head0 = new THREE.Box3().setFromObject(head); tests.頭の範囲 = [head0.min, head0.max].map((v) => v.toArray().map((x) => +x.toFixed(3)));
  const rest = g.skins.map((o) => Float32Array.from(o.geometry.attributes.position.array)); pose(50); let d = 0; g.skins.forEach((o, i) => o.geometry.attributes.position.array.forEach((x, k) => { d = Math.max(d, Math.abs(x - rest[i][k])); })); tests['真ん中のコマと座る姿勢の差(mm)'] = +(d * 1000).toFixed(2);
  for (const f of [0, 25, 40, 50, 60, 75, 99]) { pose(f); gaps[f] = [handGap('L'), handGap('R')]; if (f === 0 || f === 40 || f === 60 || f === 99) shot(`girl_steer_${f}.jpg`, 900, 600, [0.38, 1.22, -0.4], [0.38, 0.78, 0.15], 66, { inside: true }); if (f === 50) shot('girl_eye.jpg', 1100, 620, eye, look, 62, { inside: true }); }
  tests['手と輪のすき間(mm) 左・右'] = gaps; tests.重みの異常 = bad; return { images, tests };
};
window.driverReady = true;

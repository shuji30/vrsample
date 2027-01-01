// ドレスコーデの女の子（vrsample/models/girl-dress.vrm）を、アセットコルサのドライバーにする。
//   1. 108 本の骨で、GT3 の席に座ってハンドルを握る姿勢を作り、頂点に焼き込む
//   2. 頂点の重みを、ゲームが動かす 13 本の骨（DRIVER:RIG_…）にまとめる
//   3. ハンドルの角度ごとに腕の形を解いて、steer.ksanim にする
// 座標は車のモデルと同じ（+Z が前、+X が左、原点は車の真ん中の地面）
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DRIVER = 'vr_dress_girl';
const FRAMES = 100;

export async function buildDriver({ src, Bin, solid, steer, lock }) {
  const THREE = await import(pathToFileURL(path.join(src, 'node_modules', 'three', 'build', 'three.module.js')));
  const V = (...a) => new THREE.Vector3(...a); const Q = () => new THREE.Quaternion(); const turn = (ax, a) => Q().setFromAxisAngle(ax, a); const X = V(1, 0, 0);
  // ---------- 読む ----------
  const file = fs.readFileSync(path.join(src, 'models', 'girl-dress.vrm')); const n = file.readUInt32LE(12); const J = JSON.parse(file.toString('utf8', 20, 20 + n)); const bin = file.subarray(28 + n);
  const accessor = (i) => { const a = J.accessors[i], v = J.bufferViews[a.bufferView]; const c = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]; const [fn, size] = { 5121: ['readUInt8', 1], 5123: ['readUInt16LE', 2], 5125: ['readUInt32LE', 4], 5126: ['readFloatLE', 4] }[a.componentType]; const st = v.byteStride ?? c * size; const o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0); const r = new Array(a.count * c); for (let k = 0; k < a.count; k++) for (let q = 0; q < c; q++) r[k * c + q] = bin[fn](o + k * st + q * size); return r; };
  const parent = {}; J.nodes.forEach((q, i) => q.children?.forEach((c) => { parent[c] = i; }));
  const rest = {}; const worldRest = (i) => { const q = J.nodes[i]; const m = new THREE.Matrix4().compose(V(...(q.translation ?? [0, 0, 0])), Q().set(...(q.rotation ?? [0, 0, 0, 1])), V(...(q.scale ?? [1, 1, 1]))); return parent[i] === undefined ? m : worldRest(parent[i]).multiply(m); };
  const joints = J.skins[0].joints; const nameOf = (i) => J.nodes[i].name; for (const i of joints) rest[nameOf(i)] = V().setFromMatrixPosition(worldRest(i)); const up = Object.fromEntries(joints.map((i) => [nameOf(i), parent[i] === undefined ? null : nameOf(parent[i])])); const order = []; const visit = (b) => { if (order.includes(b)) return; if (up[b] && rest[up[b]]) visit(up[b]); order.push(b); }; Object.keys(rest).forEach(visit);

  // ---------- 姿勢 ----------
  const ST = V(...steer.at), AX = V(...steer.axis).normalize(); if (AX.z > 0) AX.negate();   // AX：ハンドルの面から運転席のほうへ
  const FWD = AX.clone().negate(), SU = V(0, -AX.z, AX.y).normalize(); const MAXTURN = THREE.MathUtils.degToRad(62);
  /** 2 本の棒を、付け根 a から先 t へ。曲がる向きは pole。届かなければ伸ばしきる */
  function twoBone(a, t, l1, l2, pole) { const d = t.clone().sub(a); const far = d.length(); const len = Math.min(far, (l1 + l2) * 0.998); d.normalize(); const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len); const h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(); return { mid: a.clone().addScaledVector(d, x).addScaledVector(p, h), end: a.clone().addScaledVector(d, len), over: far - (l1 + l2) * 0.998 }; }
  const basis = (x, y, z) => Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  /** 骨ごとの、休みの姿勢からの回転（ワールド）と位置。left：左へ切った角度（rad） */
  function solve(hip, left) {
    const rot = {}, pos = {}; let over = 0;
    const lean = { hips: -0.1, spine: -0.12, chest: -0.1, upperChest: -0.06, neck: 0.02, head: 0.05 }; const set = (b, q, p) => { rot[b] = q; pos[b] = p; };
    const follow = (b) => { const u = up[b]; return pos[u].clone().add(rest[b].clone().sub(rest[u]).applyQuaternion(rot[u])); };
    const legs = {}; const grip = MAXTURN * Math.tanh(left / MAXTURN); const gq = turn(AX, grip);   // 大きく切ったときは、手が輪の上を滑る
    for (const b of order) {
      const s = b.startsWith('left') ? 1 : b.startsWith('right') ? -1 : 0; const S = s > 0 ? 'left' : 'right';
      if (!up[b] || !rest[up[b]] || up[b] === 'Girl_Rig') { set(b, Q(), b === 'hips' ? hip.clone() : rest[b].clone()); if (b === 'hips') rot[b] = turn(X, lean.hips); continue; }
      if (lean[b] !== undefined) { set(b, turn(X, lean[b]), follow(b)); continue; }
      if (/UpperLeg$/.test(b)) {   // 足は床に、膝は上へ。そろえて座る
        const p = follow(b); const l1 = rest[`${S}LowerLeg`].distanceTo(rest[b]), l2 = rest[`${S}Foot`].distanceTo(rest[`${S}LowerLeg`]); const k = twoBone(p, V(hip.x + s * 0.065, 0.255, p.z + 0.66), l1, l2, V(-s * 0.12, 1, 0.1)); legs[S] = k;
        set(b, Q().setFromUnitVectors(rest[`${S}LowerLeg`].clone().sub(rest[b]).normalize(), k.mid.clone().sub(p).normalize()), p); continue;
      }
      if (/LowerLeg$/.test(b)) { const k = legs[S]; set(b, Q().setFromUnitVectors(rest[`${S}Foot`].clone().sub(rest[b]).normalize(), k.end.clone().sub(k.mid).normalize()), k.mid.clone()); continue; }
      if (/Foot$/.test(b)) { set(b, turn(X, -0.35), follow(b)); continue; }
      if (/Shoulder$/.test(b)) { set(b, turn(V(0, 1, 0), -s * 0.36).multiply(rot[up[b]]), follow(b)); continue; }
      if (/UpperArm$/.test(b)) {
        const p = follow(b); const inward = V(-s, 0, 0); const dir = FWD.clone().multiplyScalar(0.78).addScaledVector(SU, 0.5).addScaledVector(inward, 0.12).normalize(); const palm = inward.clone().addScaledVector(dir, -inward.dot(dir)).normalize();
        const g = ST.clone().addScaledVector(V(s, 0, 0), 0.15).addScaledVector(SU, 0.03); const wrist = g.clone().addScaledVector(dir, -0.072).addScaledVector(palm, -0.026);
        const spin = (v) => v.applyQuaternion(gq); wrist.sub(ST); spin(wrist).add(ST); spin(dir); spin(palm);
        const l1 = rest[`${S}LowerArm`].distanceTo(rest[b]), l2 = rest[`${S}Hand`].distanceTo(rest[`${S}LowerArm`]); const k = twoBone(p, wrist, l1, l2, V(s * 0.55, -1, -0.15)); over = Math.max(over, k.over);
        // 休みの手：指先が外（±X）、手のひらが下、親指が前
        const r0 = basis(V(s, 0, 0), V(0, -1, 0), V(s, 0, 0).cross(V(0, -1, 0))), r1 = basis(dir.clone(), palm.clone(), dir.clone().cross(palm)); const hq = r1.multiply(r0.invert());
        const aim = (from, to) => { const a = V(s, 0, 0), d = to.clone().sub(from).normalize(); return { d, q: Q().setFromUnitVectors(a, d) }; };
        // 上腕は、休みの「ひじの内側＝前」を保ちつつ向ける。前腕は、手首のひねりを半分受け持つ
        const plane = (from, to) => { const d = to.clone().sub(from).normalize(); const e = k.mid.clone().sub(p).cross(k.end.clone().sub(k.mid)).normalize(); const a0 = V(s, 0, 0); const e0 = V(0, s > 0 ? 1 : -1, 0).multiplyScalar(-1); return basis(d, e, d.clone().cross(e)).multiply(basis(a0, e0, a0.clone().cross(e0)).invert()); };
        const uq = plane(p, k.mid), fq = plane(k.mid, k.end); const fd = aim(k.mid, k.end).d; const diff = hq.clone().multiply(fq.clone().invert()); const proj = V(diff.x, diff.y, diff.z).dot(fd); let tw = 2 * Math.atan2(proj, diff.w); if (tw > Math.PI) tw -= 2 * Math.PI; if (tw < -Math.PI) tw += 2 * Math.PI;
        legs[`${S}Arm`] = { k, uq, fq: turn(fd, tw * 0.5).multiply(fq), hq, tw }; set(b, uq, p); continue;
      }
      if (/LowerArm$/.test(b)) { const a = legs[`${S}Arm`]; set(b, a.fq, a.k.mid.clone()); continue; }
      if (/Hand$/.test(b)) { const a = legs[`${S}Arm`]; set(b, a.hq, a.k.end.clone()); continue; }
      const f = b.match(/(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)$/);
      if (f && s) {   // 指を、輪に巻きつける（指先 → 手のひらの向きへ曲げる）
        const ax0 = V(s, 0, 0).cross(V(0, -1, 0)); const thumb = f[1] === 'Thumb'; const a = thumb ? { Metacarpal: 0.25, Proximal: 0.35, Distal: 0.45 }[f[2]] : { Proximal: 0.95, Intermediate: 1.2, Distal: 0.7 }[f[2]];
        set(b, rot[up[b]].clone().multiply(turn(ax0, a ?? 0)), follow(b)); continue;
      }
      if (/^hem(Front|Back)$/.test(b)) { const q = rot.leftUpperLeg.clone().slerp(rot.rightUpperLeg, 0.5); set(b, rot.hips.clone().slerp(q, b === 'hemFront' ? 0.97 : 0.9), follow(b)); continue; }
      if (/^hairLock_._._01$/.test(b)) { set(b, turn(X, b[9] === 'F' ? -0.1 : -0.02), follow(b)); continue; }   // 前の髪は胸に沿わせる
      set(b, rot[up[b]].clone(), follow(b));
    }
    return { rot, pos, over, legs };
  }
  const maxLeft = THREE.MathUtils.degToRad(lock); const leftOf = (f) => ((f - FRAMES / 2) / (FRAMES / 2)) * maxLeft;   // 0 コマ目が右いっぱい、50 が真ん中
  // どの角度でも手が届く、いちばん後ろの座る位置を探す
  const hip = V(steer.at[0], 0.515, -0.42); const reach = () => Math.max(...[0, 15, 30, 40, 50, 60, 70, 85, 99].map((f) => solve(hip, leftOf(f)).over)); while (reach() > 0 && hip.z < -0.1) hip.z += 0.005;
  const base = solve(hip, 0);
  const report = { 座る位置: hip.toArray().map((x) => +x.toFixed(3)), 手の届かない長さ: +Math.max(0, reach()).toFixed(3) };
  const eye = ['leftEye', 'rightEye'].reduce((a, b) => a.add(base.pos[b]), V()).multiplyScalar(0.5); report.目 = eye.toArray().map((x) => +x.toFixed(3)); report.手首のひねり = ['left', 'right'].map((s) => Math.round(THREE.MathUtils.radToDeg(base.legs[`${s}Arm`].tw)));

  // ---------- ゲームの骨 ----------
  const RIG = { hips: 'DRIVER:RIG_Center', spine: 'DRIVER:RIG_Hips', chest: 'DRIVER:RIG_Chest_Low', upperChest: 'DRIVER:RIG_Cest', neck: 'DRIVER:RIG_Nek', head: 'DRIVER:RIG_Head', leftShoulder: 'DRIVER:RIG_Clave_L', leftUpperArm: 'DRIVER:RIG_Arm_L', leftLowerArm: 'DRIVER:RIG_ForeArm_L', leftHand: 'DRIVER:RIG_HAND_L', rightShoulder: 'DRIVER:RIG_Clave_R', rightUpperArm: 'DRIVER:RIG_Arm_R', rightLowerArm: 'DRIVER:RIG_ForeArm_R', rightHand: 'DRIVER:RIG_HAND_R' };
  const keep = Object.keys(RIG); const owner = (b) => { let q = b; while (q && !RIG[q]) q = up[q]; return q ?? 'hips'; }; const ups = (b) => (up[b] && b !== 'hips' ? owner(up[b]) : null); const kids = (b) => keep.filter((q) => ups(q) === b);
  const worldOf = (pose, b) => new THREE.Matrix4().compose(pose.pos[b], pose.rot[b].clone().multiply(base.rot[b].clone().invert()), V(1, 1, 1));   // 焼き込んだ姿勢を、骨の向きの基準（回転なし）にする
  const localOf = (pose, b) => { const w = worldOf(pose, b); const u = ups(b); return u ? worldOf(pose, u).invert().multiply(w) : w; };

  // ---------- 頂点の焼き込み ----------
  const skinM = {}; for (const b of order) skinM[b] = new THREE.Matrix4().compose(base.pos[b], base.rot[b], V(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(rest[b].clone().negate()));
  const parts = [];
  for (const q of J.nodes) {
    if (q.mesh === undefined) continue;
    for (const p of J.meshes[q.mesh].primitives) {
      const pos = accessor(p.attributes.POSITION), nor = accessor(p.attributes.NORMAL), uv = accessor(p.attributes.TEXCOORD_0), ji = accessor(p.attributes.JOINTS_0), wt = accessor(p.attributes.WEIGHTS_0); const idx = accessor(p.indices); const mat = J.materials[p.material].name; const verts = [];
      for (let i = 0; i < pos.length / 3; i++) {
        const a = V(...pos.slice(i * 3, i * 3 + 3)), m = V(...nor.slice(i * 3, i * 3 + 3)); const o = V(), on = V(); const w = {}; let sum = 0;
        for (let k = 0; k < 4; k++) { const g = wt[i * 4 + k]; if (!g) continue; const b = nameOf(joints[ji[i * 4 + k]]); o.addScaledVector(a.clone().applyMatrix4(skinM[b]), g); on.addScaledVector(m.clone().applyQuaternion(base.rot[b]), g); const r = owner(b); w[r] = (w[r] ?? 0) + g; sum += g; }
        o.divideScalar(sum); on.normalize(); if (mat === 'X_Lace') o.addScaledVector(on, 0.003 * Math.min(1, 2 * ((w.leftLowerArm ?? 0) + (w.rightLowerArm ?? 0))));   // レースから肌が出ないように、少し浮かせる
        const top = Object.entries(w).sort((x, y) => y[1] - x[1]).slice(0, 4); const t = top.reduce((x, y) => x + y[1], 0); verts.push({ p: o, n: on, uv: uv.slice(i * 2, i * 2 + 2), w: top.map(([b, g]) => [b, g / t]) });
      }
      parts.push({ mat, verts, idx, mesh: q.name });
    }
  }
  // 頭だけで動く面は、頭の骨に付けた固い部品に分ける（車内視点では、まとめて隠す）。首や体の面は骨で曲げる
  const solidHead = [], bent = []; const isHead = (v) => v.w[0][0] === 'head' && v.w[0][1] > 0.995;
  for (const p of parts) { const hair = p.mesh === 'X_Hair'; const A = [], B = []; for (let i = 0; i < p.idx.length; i += 3) { const t = p.idx.slice(i, i + 3); (hair || t.every((k) => isHead(p.verts[k])) ? A : B).push(...t); } if (A.length) solidHead.push({ ...p, idx: A }); const N = [], R = []; const onNeck = (v) => v.w.some(([q, x]) => (q === 'head' || q === 'neck') && x > 0.3); for (let i = 0; i < B.length; i += 3) { const t = B.slice(i, i + 3); (p.mat === 'X_Skin' && t.some((k) => onNeck(p.verts[k])) ? N : R).push(...t); } if (N.length) bent.push({ ...p, idx: N, neck: true }); if (R.length) bent.push({ ...p, idx: R }); }   // 首は曲がるが、車内視点では隠す
  const pack = (p, two) => { const map = new Map(), vs = [], idx = []; for (const i of p.idx) { if (!map.has(i)) { map.set(i, vs.length); vs.push(p.verts[i]); } idx.push(map.get(i)); } const c = vs.length; if (two) { for (let i = 0; i < c; i++) vs.push({ ...vs[i], n: vs[i].n.clone().negate() }); const f = idx.length; for (let i = 0; i < f; i += 3) idx.push(idx[i] + c, idx[i + 2] + c, idx[i + 1] + c); } if (vs.length > 65535) throw new Error(`${p.mat}: 頂点が多すぎます`); return { vs, idx }; };
  const TWO = new Set(['X_Hair_M', 'X_Outfit', 'X_Lace']);

  // ---------- kn5 ----------
  const b = new Bin(); b.raw(Buffer.from('sc6969', 'latin1')).i32(5); const texOf = {}; const images = [];
  for (const m of J.materials) { const im = J.images[J.textures[m.pbrMetallicRoughness.baseColorTexture.index].source]; const v = J.bufferViews[im.bufferView]; const name = `girl_${im.name}.${im.mimeType === 'image/png' ? 'png' : 'jpg'}`; texOf[m.name] = name; if (!images.some((q) => q[0] === name)) images.push([name, bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)]); }
  images.push(['girl_flat_nm.dds', solid([128, 128, 255])], ['girl_white.dds', solid([255, 255, 255])]); b.i32(images.length); for (const [nm, d] of images) b.i32(1).str(nm).i32(d.length).raw(Buffer.from(d));
  const LOOK = { X_Skin: [0.5, 0.45, 0.04, 8], X_Eye: [0.55, 0.4, 0.5, 90], X_Outfit: [0.45, 0.45, 0.1, 12], X_Hair_M: [0.48, 0.42, 0.1, 14], X_Blend: [0.5, 0.45, 0, 8], X_Lace: [0.45, 0.45, 0.02, 8] };
  const mats = []; const matId = (m, skinned) => { const k = `${m}${skinned ? '_skin' : ''}`; let i = mats.findIndex((q) => q.k === k); if (i < 0) i = mats.push({ k, m, skinned }) - 1; return i; };
  const H = solidHead.map((p) => ({ ...p, ...pack(p, TWO.has(p.mat)), id: matId(p.mat, false) })); const K = bent.map((p) => ({ ...p, ...pack(p, TWO.has(p.mat)), id: matId(p.mat, true) })); const clear = (m) => m === 'X_Blend' || m === 'X_Lace';
  H.sort((x, y) => clear(x.mat) - clear(y.mat)); K.sort((x, y) => clear(x.mat) - clear(y.mat));
  b.i32(mats.length);
  for (const { k, m, skinned } of mats) {
    const [a, d, s, e] = LOOK[m]; const cut = m === 'X_Hair_M'; b.str(`GIRL_${k}`).str(skinned ? 'ksSkinnedMesh' : cut ? 'ksPerPixelAT' : 'ksPerPixel').u8(clear(m) ? 1 : 0, cut && !skinned ? 1 : 0).i32(0);
    const pr = { ...(skinned ? { bones: 0 } : {}), ksAmbient: a, ksDiffuse: d, ksSpecular: s, ksSpecularEXP: e, ksEmissive: 0, ksAlphaRef: cut ? J.materials.find((q) => q.name === m).alphaCutoff ?? 0.5 : 0, ...(skinned ? { fresnelC: 0, fresnelEXP: 0, fresnelMaxLevel: 0, nmObjectSpace: 0, isAdditive: 0, useDetail: 0, detailUVMultiplier: 0, boh: 0 } : {}) };
    b.i32(Object.keys(pr).length); for (const [q, v] of Object.entries(pr)) b.str(q).f32(v, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    const smp = skinned ? [['txDiffuse', texOf[m]], ['txNormal', 'girl_flat_nm.dds'], ['txMaps', 'girl_white.dds'], ['txDetail', 'girl_white.dds']] : [['txDiffuse', texOf[m]]]; b.i32(smp.length); smp.forEach(([q, t], i) => b.str(q).i32(i).str(t));
  }
  const I16 = new THREE.Matrix4().elements; const node = (name, m, c) => b.i32(1).str(name).i32(c).u8(1).f32(...m); const tangent = (q) => (Math.abs(q.x) < 0.9 ? V(1, 0, 0) : V(0, 0, 1)).cross(q).normalize();
  const indices = (ix) => { const r = Buffer.alloc(ix.length * 2); ix.forEach((x, i) => r.writeUInt16LE(x, i * 2)); b.i32(ix.length).raw(r); };
  const headPos = base.pos.head;
  const bone = (q) => {
    const c = kids(q); node(RIG[q], localOf(base, q).elements, c.length + (q === 'head' ? 1 : 0));
    if (q === 'head') {
      node('DRIVER:HELMET', I16, H.length);
      H.forEach((p, i) => { b.i32(2).str(`DRIVER:GIRL_HEAD_${i}`).i32(0).u8(1).u8(clear(p.mat) ? 0 : 1, 1, clear(p.mat) ? 1 : 0).i32(p.vs.length); const box = new THREE.Box3(); const r = Buffer.alloc(p.vs.length * 44); p.vs.forEach((v, k) => { const l = v.p.clone().sub(headPos); box.expandByPoint(l); [...l.toArray(), ...v.n.toArray(), ...v.uv, ...tangent(v.n).toArray()].forEach((x, z) => r.writeFloatLE(x, k * 44 + z * 4)); }); b.raw(r); indices(p.idx); const s = box.getBoundingSphere(new THREE.Sphere()); b.i32(p.id, 0).f32(0, 0, ...s.center.toArray(), s.radius).u8(1); });
    }
    c.forEach(bone);
  };
  node(`FBX: ${DRIVER}.fbx`, I16, 1); node('DRIVER:DRIVER', I16, 1 + K.length); bone('hips');
  K.forEach((p, i) => {
    const used = keep.filter((q) => p.vs.some((v) => v.w.some(([a]) => a === q))); b.i32(3).str(p.neck ? 'DRIVER:GIRL_NECK' : `DRIVER:GIRL_BODY_${i}`).i32(0).u8(1).u8(1, 1, clear(p.mat) ? 1 : 0).i32(used.length); for (const q of used) b.str(RIG[q]).f32(...worldOf(base, q).invert().elements);
    b.i32(p.vs.length); const r = Buffer.alloc(p.vs.length * 76); p.vs.forEach((v, k) => { const w = [0, 1, 2, 3].map((z) => v.w[z]?.[1] ?? 0), g = [0, 1, 2, 3].map((z) => (v.w[z] ? used.indexOf(v.w[z][0]) : -1)); [...v.p.toArray(), ...v.n.toArray(), ...v.uv, ...tangent(v.n).toArray(), ...w, ...g].forEach((x, z) => r.writeFloatLE(x, k * 76 + z * 4)); }); b.raw(r); indices(p.idx); b.i32(p.id, 0).f32(0, 0);
  });
  report.三角形 = [...H, ...K].reduce((a, p) => a + p.idx.length / 3, 0); report.部品 = { 頭: H.map((p) => p.mat), 体: K.map((p) => p.mat) };

  // ---------- 座る姿勢（knh）とハンドルの動き（ksanim） ----------
  const h = new Bin(); const put = (name, m, c) => h.str(name).f32(...m).i32(c); put('SCENE_ROOT', I16, 1); put(`MODEL: ${DRIVER}.fbx`, I16, 1); put(`FBX: ${DRIVER}.fbx`, I16, 1); put('DRIVER:DRIVER', I16, 1); const hb = (q) => { put(RIG[q], localOf(base, q).elements, kids(q).length); kids(q).forEach(hb); }; hb('hips');
  const poses = Array.from({ length: FRAMES }, (_, f) => solve(hip, leftOf(f))); const anim = (list) => { const a = new Bin(); a.i32(1, keep.length); for (const q of keep) { a.str(RIG[q]).i32(FRAMES); for (const p of list) a.f32(...localOf(p, q).elements); } return a.done(); };
  // 手首が 1 コマで飛ばないか
  let jump = 0; for (let f = 1; f < FRAMES; f++) for (const q of ['leftHand', 'rightHand', 'leftLowerArm', 'rightLowerArm']) jump = Math.max(jump, poses[f].pos[q].distanceTo(poses[f - 1].pos[q])); report['1コマの動きの最大(mm)'] = +(jump * 1000).toFixed(1);
  // 背中の、高さごとのいちばん後ろ（座席を合わせるのに使う。髪は含めない）
  const back = {}; for (const p of bent) for (const v of p.verts) { if (Math.abs(v.p.x - hip.x) > 0.1 || v.p.y < 0.5 || v.p.y > 1) continue; const k = Math.floor(v.p.y / 0.05); back[k] = Math.min(back[k] ?? 9, v.p.z); }
  return { back, kn5: b.done(), knh: h.done(), steer: anim(poses), eye: eye.toArray(), report };
}

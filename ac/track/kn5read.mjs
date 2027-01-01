// kn5 を読んで構造を表示する（読み取りのみ）
import fs from 'node:fs';
export function readKn5(file) {
  const b = fs.readFileSync(file);
  let o = 6;
  const i32 = () => { const v = b.readInt32LE(o); o += 4; return v; };
  const f = () => { const v = b.readFloatLE(o); o += 4; return v; };
  const u8 = () => b[o++];
  const str = () => { const n = i32(); const s = b.toString('utf8', o, o + n); o += n; return s; };
  const magic = b.toString('latin1', 0, 6);
  const version = i32();
  const extra = version > 5 ? i32() : null;
  const textures = [];
  for (let n = i32(); n > 0; n--) { const active = i32(); const name = str(); const size = i32(); textures.push({ active, name, size, head: b.toString('latin1', o, o + 4) }); o += size; }
  const materials = [];
  for (let n = i32(); n > 0; n--) {
    const m = { name: str(), shader: str(), blend: u8(), alphaTest: u8(), depth: version > 4 ? i32() : 0, props: {}, samples: [] };
    for (let k = i32(); k > 0; k--) { const name = str(); m.props[name] = Array.from({ length: 10 }, f); }
    for (let k = i32(); k > 0; k--) m.samples.push([str(), i32(), str()]);
    materials.push(m);
  }
  const node = () => {
    const d = { cls: i32(), name: str() };
    const kids = i32(); d.active = u8();
    if (d.cls === 1) d.matrix = Array.from({ length: 16 }, f);
    else {
      d.flags = [u8(), u8(), u8()];
      if (d.cls === 3) { for (let n = i32(); n > 0; n--) { str(); o += 64; } }
      const nv = i32(); const stride = d.cls === 3 ? 76 : 44; d.nv = nv; d.vo = o; d.stride = stride; o += nv * stride;
      const ni = i32(); d.ni = ni; d.io = o; o += ni * 2;
      d.mat = i32(); d.layer = i32(); d.lod = [f(), f()];
      if (d.cls === 2) { d.sphere = [f(), f(), f(), f()]; d.renderable = u8(); }
    }
    d.children = []; for (let k = 0; k < kids; k++) d.children.push(node());
    return d;
  };
  const root = node();
  return { magic, version, extra, textures, materials, root, end: o, length: b.length, b };
}
/** 三角形の向き（頂点の法線と一致する割合）と、最初の頂点 */
export function winding(k, d) {
  const P = (i, off) => [0, 4, 8].map((x) => k.b.readFloatLE(d.vo + i * d.stride + off + x));
  let same = 0; let all = 0;
  for (let t = 0; t < Math.min(d.ni, 900); t += 3) {
    const [a, b, c] = [0, 2, 4].map((x) => k.b.readUInt16LE(d.io + t * 2 + x));
    const A = P(a, 0), B = P(b, 0), C = P(c, 0), n = P(a, 12);
    const u = B.map((v, i) => v - A[i]), w = C.map((v, i) => v - A[i]);
    const cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const dot = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2];
    if (dot > 0) same++; all++;
  }
  return same / all;
}
const args = process.argv.slice(2);
if (args.length && /kn5read/.test(process.argv[1])) {
  const k = readKn5(args[0]);
  console.log(k.magic, 'v', k.version, k.extra, 'tex', k.textures.length, 'mat', k.materials.length, 'end', k.end, k.length);
  const seen = new Set();
  for (const m of k.materials) { if (seen.has(m.shader)) continue; seen.add(m.shader); console.log('MAT', m.name, m.shader, m.blend, m.alphaTest, m.depth, JSON.stringify(Object.fromEntries(Object.entries(m.props).map(([a, v]) => [a, v.map((x) => +x.toFixed(3)).join(',')]))), JSON.stringify(m.samples)); }
  let phys = 0;
  const walk = (d, depth) => {
    if (/^AC_/.test(d.name)) console.log('DUMMY', d.cls, d.name, d.matrix && d.matrix.map((x) => +x.toFixed(2)).join(' '), 'kids', d.children.length);
    if (depth < 2 && d.cls === 1 && !/^AC_/.test(d.name)) console.log('NODE', depth, d.name, 'kids', d.children.length);
    if (d.cls === 2 && /^\d/.test(d.name) && phys++ < 12) console.log('PHYS', d.name, 'nv', d.nv, 'flags', d.flags, 'mat', k.materials[d.mat]?.shader, 'layer', d.layer, 'lod', d.lod, 'sphere', d.sphere.map((x) => +x.toFixed(1)).join(' '), 'rend', d.renderable, 'winding', winding(k, d));
    d.children.forEach((c) => walk(c, depth + 1));
  };
  walk(k.root, 0);
}

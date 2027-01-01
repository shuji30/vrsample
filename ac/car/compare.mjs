// 自分の車の data を、ゲームで動いているほかの車の data（フォルダーのままの車）と見比べる。読むだけ
import fs from 'node:fs';
import path from 'node:path';
const cars = path.join(process.env.AC_ROOT ?? 'D:\\SteamLibrary\\steamapps\\common\\assettocorsa', 'content', 'cars'); const mine = path.join(import.meta.dirname, 'out', 'content', 'cars', 'vr_gt3', 'data');
const parse = (f) => { const r = {}; let s = null; for (const l0 of fs.readFileSync(f, 'latin1').split(/\r?\n/)) { const l = l0.replace(/(;|\/\/).*/, '').trim(); const m = l.match(/^\[(.+)\]$/); if (m) { s = r[m[1].toUpperCase()] = {}; continue; } const e = l.indexOf('='); if (s && e > 0) s[l.slice(0, e).trim().toUpperCase()] = l.slice(e + 1).trim(); } return r; };
const dirs = fs.readdirSync(cars).filter((c) => c !== 'vr_gt3').map((c) => path.join(cars, c, 'data')).filter((d) => fs.existsSync(path.join(d, 'car.ini'))); console.log('見比べた車', dirs.length);
// ほとんどの車にあって、自分に無いファイル
const count = {}; for (const d of dirs) for (const f of fs.readdirSync(d)) count[f.toLowerCase()] = (count[f.toLowerCase()] ?? 0) + 1; const own = fs.readdirSync(mine); const has = new Set(own.map((f) => f.toLowerCase()));
console.log('無いファイル（8割以上の車にある）', Object.entries(count).filter(([f, n]) => n > dirs.length * 0.8 && !has.has(f) && f.endsWith('.ini')).map(([f, n]) => `${f} ${n}`));
for (const f of own.filter((x) => x.endsWith('.ini'))) {
  const me = parse(path.join(mine, f)); const all = dirs.map((d) => path.join(d, f)).filter((p) => fs.existsSync(p)).map(parse); if (!all.length) { console.log(`## ${f}: 比べる相手なし`); continue; } const out = []; const secs = {}; for (const a of all) for (const s of Object.keys(a)) secs[s] = (secs[s] ?? 0) + 1;
  for (const [s, n] of Object.entries(secs)) if (n > all.length * 0.9 && !me[s]) out.push(`無い欄 [${s}] ${n}/${all.length}`);
  for (const [s, kv] of Object.entries(me)) {
    const peers = all.map((a) => a[s]).filter(Boolean); if (peers.length < 3) { out.push(`珍しい欄 [${s}] ${peers.length}/${all.length}`); continue; } const keys = {}; for (const p of peers) for (const k of Object.keys(p)) (keys[k] ??= []).push(p[k]);
    for (const [k, v] of Object.entries(keys)) if (v.length > peers.length * 0.9 && kv[k] === undefined) out.push(`無い項目 [${s}] ${k} 例:${v[0]}`);
    for (const [k, v] of Object.entries(kv)) { const p = keys[k]; if (!p) { out.push(`ほかに無い項目 [${s}] ${k}=${v}`); continue; } const nums = p.map(Number).filter(Number.isFinite).sort((a, b) => a - b); if (v !== '' && Number.isFinite(Number(v)) && nums.length > 5) { const lo = nums[0], hi = nums.at(-1); if (Number(v) < lo || Number(v) > hi) out.push(`範囲外 [${s}] ${k}=${v}（${lo}〜${hi}）`); else if (Number(v) === 0 && nums.filter((x) => x === 0).length < nums.length * 0.05) out.push(`珍しい0 [${s}] ${k}（中央 ${nums[nums.length >> 1]}）`); } else if (v === '' && p.filter((x) => x === '').length < p.length * 0.05) out.push(`珍しい空 [${s}] ${k} 例:${p[0]}`); }
  }
  if (out.length) console.log(`## ${f} (${all.length}台)\n  ${out.join('\n  ')}`);
}

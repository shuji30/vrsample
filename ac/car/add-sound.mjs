// ゲームに入っている車の音を、この PC の GTカー（vr_gt3）に割り当てる（Content Manager の音の差し替えと同じやり方）
//   node ac/car/add-sound.mjs [--from ks_porsche_911_gt3_r_2016]
// 音のファイルは元の車の権利物なので、out/ には入れない。mod を人に配るときは、sfx フォルダーを含めないこと
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ID = 'vr_gt3'; const i = process.argv.indexOf('--from'); const from = i < 0 ? 'ks_porsche_911_gt3_r_2016' : process.argv[i + 1];
const content = path.join(process.env.AC_ROOT ?? 'D:\\SteamLibrary\\steamapps\\common\\assettocorsa', 'content'); const car = path.join(content, 'cars', ID); const sfx = path.join(car, 'sfx');
if (!fs.existsSync(car)) throw new Error(`${car} がありません`);
const bank = path.join(content, 'cars', from, 'sfx', `${from}.bank`); const own = path.join(content, 'cars', from, 'sfx', 'GUIDs.txt');
const lines = fs.readFileSync(fs.existsSync(own) ? own : path.join(content, 'sfx', 'GUIDs.txt'), 'utf8').split(/\r?\n/);
const pick = lines.filter((l) => { const p = l.slice(l.indexOf('}') + 2); return p === 'bank:/common' || p === `bank:/${from}` || /^(bus|vca):\//.test(p) || p.startsWith(`event:/cars/${from}/`); });
const text = pick.map((l) => l.replace(`bank:/${from}`, `bank:/${ID}`).replace(`event:/cars/${from}/`, `event:/cars/${ID}/`));
const events = text.filter((l) => l.includes('event:/')).map((l) => l.split('/').at(-1)); for (const e of ['engine_ext', 'engine_int']) if (!events.includes(e)) throw new Error(`${from} に ${e} がありません`);
// 番号（GUID）が、本当にその bank の中にあるか
const data = fs.readFileSync(bank); const raw = (g) => { const h = g.replace(/[{}-]/g, ''); const b = Buffer.from(h, 'hex'); return Buffer.concat([Buffer.from(b.subarray(0, 4)).reverse(), Buffer.from(b.subarray(4, 6)).reverse(), Buffer.from(b.subarray(6, 8)).reverse(), b.subarray(8)]); };
const lost = text.filter((l) => l.includes('event:/') && !data.includes(raw(l.slice(0, 38)))).map((l) => l.split('/').at(-1));
if (lost.includes('engine_ext') || lost.includes('engine_int')) throw new Error(`bank の中にエンジン音が見つかりません: ${lost}`);
fs.mkdirSync(sfx, { recursive: true }); fs.copyFileSync(bank, path.join(sfx, `${ID}.bank`)); fs.writeFileSync(path.join(sfx, 'GUIDs.txt'), `${text.join('\r\n')}\r\n`);
const hash = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
console.log({ 元の車: from, 音の一致: hash(bank) === hash(path.join(sfx, `${ID}.bank`)), MB: +(data.length / 1e6).toFixed(1), 音の種類: events, bankにない音: lost, 行数: text.length });

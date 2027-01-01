// 決まった場所・時間帯で自動撮影し、描画命令・三角形・明るさも記録する（ビジュアルアップデート計画書 0-2）。
//
//   node scripts/shoot.mjs --out shots/before                      # 全部（昼・夕・夜）
//   node scripts/shoot.mjs --out shots/after --theme day --only garden,cliff
//   node scripts/shoot.mjs --out shots/check --black 30            # 時間帯を 30 回切り替えて、真っ黒にならないかも調べる
//   node scripts/shoot.mjs --out shots/safe --query "safe"         # 軽い設定で撮る
//
// 出るもの：<out>/<場所>-<時間帯>.jpg と <out>/stats-<時間帯>.json。Chrome は環境変数 CHROME で変えられる。
// 時間帯ごとに別々に同時に走らせてよい（--port を変える）。依存なし
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const root = path.resolve(import.meta.dirname, '..');
const out = path.resolve(arg('out', 'shots'));
const themes = arg('theme', 'day,sunset,night').split(',');
const only = arg('only', '')?.split(',').filter(Boolean);
const port = Number(arg('port', 8950));
const black = Number(arg('black', 0));
const query = arg('query', '');
const CHROME = process.env.CHROME ?? (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : 'google-chrome');

/** [場所, カメラの位置, 見る点, 影の範囲の中心（省くと、その場所の決まり）] 目の高さは 1.62m */
const SHOTS = [
  ['room', [1.6, 1.62, 1.2], [-0.8, 1.1, -4]],
  ['room-sofa', [-2.3, 1.62, -1.6], [2.6, 0.9, 1.0]],
  ['room-shelf', [1.7, 1.62, -2.4], [-1.4, 0.9, 3.4]],
  ['room-left', [2.0, 1.62, 1.6], [-3, 1.1, 0.2]],
  ['room-floor', [-0.6, 1.62, 2.6], [0.4, 0, 0.2]],
  ['garden', [0, 1.62, -7], [0, 1.2, -20]],
  ['house', [3, 1.62, -15], [0, 1.6, -4]],
  ['lawn', [-4, 1.62, -24], [-14, 0, -34]],
  ['edge', [-12, 1.62, 13], [5, -1, 60]],
  ['park', [-7, 1.62, -9], [-20, 3, -3]],
  ['pond', [-18.5, 1.62, -15], [-24, 0, -10]],
  ['kart', [12, 1.62, -12], [19, 0.3, -24]],
  ['south', [-12, 1.62, 13], [5, 2, 60]],
  ['cliff', [2, 1.62, -39], [0, -6, -120]],
  ['beach', [-8, -23.2, -78], [-40, -24.5, -100], [2, -82, -25]],
  ['cliffup', [8, -23.4, -86], [0, -14, -60], [6, -78, -25]],
  ['circuit', [470, 14, -140], [470, -10, 0], [470, 0, -8]],
  ['aerial', [-70, 40, 60], [0, 0, -10]],
  ['airfield', [-372, -18.35, 234], [-330, -18, 205]],
  ['runway', [-60, -18.2, 215], [-200, -19, 215]],
  // 置き場所が動く物は、カメラと見る点を返す式で書く（V = world。ページの中で動く）。4 つめ以降は影の中心・撮ったあとの片付け
  ['highway', '(() => { const a = V.road.track.frame(10300).p.clone(), b = V.road.track.frame(10340).p.clone(); return [[a.x, a.y + 1.6, a.z], [b.x, b.y + 1.2, b.z]]; })()'],
  ['cockpit-gt3', 'seat(V.gt3)'],
  ['cockpit-cabriolet', 'seat(V.f40)'],
  ['cockpit-cessna', 'seat(V.cessna)'],
  ['underwater', '(() => { V.diver.begin(); const p = V.diver.eye(new __vrsample.THREE.Vector3()); for (let i = 0; i < 60; i++) V.reefFish.update(1 / 60, [p]); return [[p.x, p.y, p.z], [-52, p.y - 2.5, -155]]; })()', null, null, 'V.diver.end()'],
];
/** 運転席の目の位置と、15m 先・少し下 */
const SEAT_VIEW = 'const V = __vrsample.world; const seat = (car) => { const e = car.eye(); const g = car.group ?? car.object; const q = g.getWorldQuaternion(new __vrsample.THREE.Quaternion()); const d = new __vrsample.THREE.Vector3(0, -0.16, 1).applyQuaternion(q).multiplyScalar(15).add(e); return [[e.x, e.y, e.z], [d.x, d.y, d.z]]; };';

// その場かぎりの場所：--shot "room-a:1.6,1.2,-0.5:2.9,0.6,0.3;..."（名前:カメラ:見る点。名前が room で始まると室内の明るさ）
const extra = arg('shot', '').split(';').filter(Boolean).map((s) => { const [n, p, q] = s.split(':'); return [n, p.split(',').map(Number), q.split(',').map(Number)]; });
if (extra.length) SHOTS.splice(0, SHOTS.length, ...extra);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer((req, res) => {
  let f = path.join(root, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!f.startsWith(root)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] ?? 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(port, '127.0.0.1');

fs.mkdirSync(out, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vrsample-shoot-'));
const chrome = spawn(CHROME, ['--headless=new', '--force-webxr-runtime=no-vr-runtime', `--remote-debugging-port=${port + 500}`, `--user-data-dir=${profile}`, '--mute-audio', '--no-first-run', '--window-size=1264,705', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), 'about:blank'], { stdio: 'ignore', env: { ...process.env, XR_RUNTIME_JSON: 'none' } });
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function main() {
  let ws;
  for (let i = 0; i < 60 && !ws; i++) {
    await sleep(250);
    try { ws = (await (await fetch(`http://127.0.0.1:${port + 500}/json`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* まだ起きていない */ }
  }
  const sock = new WebSocket(ws);
  await new Promise((r) => { sock.onopen = r; });
  let id = 0;
  const wait = new Map();
  const errors = [];
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 300) ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) errors.push(`${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`);
  };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); sock.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  const started = Date.now();
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?bgm=off&voice=off&bridge=off&walk=off&dpr=1${query ? `&${query}` : ''}` });
  for (let i = 0; i < 160; i++) { await sleep(250); if (errors.some((e) => /Error/.test(e)) || await ev('Boolean(window.__vrsample?.world)')) break; }
  if (!(await ev('Boolean(window.__vrsample?.world)'))) throw new Error("世界を作れませんでした：" + errors.join(' / '));
  const loadSeconds = +((Date.now() - started) / 1000).toFixed(1);
  await ev('Promise.race([window.__vrsample.world.character?.ready, new Promise((r) => setTimeout(r, 30000))]).then(() => 1)');
  await ev('Promise.race([window.__vrsample.world.natureReady, new Promise((r) => setTimeout(r, 20000))]).then(() => 1)');
  await sleep(1500);   // .glb（木・馬・車）の読み込みを待つ
  // 毎回同じ絵になるよう、ループを止めて、決まった回数だけ世界を進める
  await ev(`(() => { const v = __vrsample; v.renderer.setAnimationLoop(null); v.renderer.setPixelRatio(1); v.renderer.setSize(1264, 705);
    window.__cam = new v.THREE.PerspectiveCamera(70, 1264 / 705, 0.1, 4000); return 1; })()`);
  const shots = SHOTS.filter(([name]) => !only.length || only.includes(name));
  for (const theme of themes) {
    await ev(`(() => { const v = __vrsample; v.world.setTheme(${JSON.stringify(theme)}); for (let i = 0; i < 6; i++) v.world.update(1 / 60); return 1; })()`);
    const stats = {};
    for (const [name, place, look, shadow, after] of shots) {
      const [position, target] = typeof place === 'string' ? await ev(`(() => { ${SEAT_VIEW} return ${place}; })()`) : [place, look];
      const r = await ev(`(async () => { const v = __vrsample; const C = window.__cam; const L = v.world.lighting;
        C.position.set(${position}); C.lookAt(${target}); C.updateMatrixWorld(true); v.scene.traverse((o) => { if (o.name === 'belowCliff') { const on = C.position.y < -8 || C.position.y > 12 || C.position.z < -31; o.visible = on; for (const part of o.userData.parts ?? []) part.visible = on; } });   /* 崖の下の物は、目が丘の上にあると隠れる（world.js の updateBelowCliff）。撮る場所に合わせる */
        v.world.farCull?.update(1, false, C.position, v.world.walkCull?.(C.position.y) ?? 0);   /* 遠くの小さな物を省くのも、撮る場所に合わせる（farcull.js） */
        L.setInside(${name.startsWith('room')}); ${shadow ? `L.setShadowFocus(${shadow});` : `L.setShadowFocus(${name.startsWith('room') || name === 'house' ? '0, -3' : `${(position[0] + target[0]) / 2}, ${(position[2] + target[2]) / 2}`});`}
        const old = v.renderer.info.autoReset; v.renderer.render(v.scene, C); v.renderer.info.autoReset = false; v.renderer.info.reset(); v.renderer.shadowMap.needsUpdate = true;   /* 影のぶんも必ず数える */
        const t = performance.now(); v.renderer.render(v.scene, C); const gl = v.renderer.getContext(); const px = new Uint8Array(4 * 1264 * 176); gl.readPixels(0, 0, 1264, 176, gl.RGBA, gl.UNSIGNED_BYTE, px); const ms = performance.now() - t;
        let sum = 0; for (let i = 0; i < px.length; i += 4) sum += px[i] * 0.21 + px[i + 1] * 0.72 + px[i + 2] * 0.07;
        const info = { calls: v.renderer.info.render.calls, triangles: v.renderer.info.render.triangles, ms: +ms.toFixed(1), bottomLuma: +(sum / (px.length / 4)).toFixed(1) }; v.renderer.info.autoReset = old;
        return { info, jpg: v.renderer.domElement.toDataURL('image/jpeg', 0.9) }; })()`);
      if (after) await ev(`(() => { const V = __vrsample.world; ${after}; return 1; })()`);
      stats[name] = r.info;
      fs.writeFileSync(path.join(out, `${name}-${theme}.jpg`), Buffer.from(r.jpg.split(',')[1], 'base64'));
    }
    const totals = await ev(`(() => { const v = __vrsample; const mats = new Set(); let meshes = 0; v.scene.traverse((o) => { if (o.isMesh) { meshes++; for (const m of [].concat(o.material)) mats.add(m); } }); return { meshes, materials: mats.size, geometries: v.renderer.info.memory.geometries, textures: v.renderer.info.memory.textures, programs: v.renderer.info.programs.length }; })()`);
    fs.writeFileSync(path.join(out, `stats-${theme}.json`), JSON.stringify({ theme, loadSeconds, totals, shots: stats }, null, 1));
    const check = await ev('JSON.stringify(window.__vrsample.world.merged?.check() ?? null)');
    if (check && !check.includes('"bad":{}')) console.log('まとめた部品が動いた', check);
    console.log(theme, JSON.stringify(totals), `読み込み ${loadSeconds}s`);
    for (const [name, s] of Object.entries(stats)) console.log(`  ${name.padEnd(8)} 命令 ${String(s.calls).padStart(5)}  三角形 ${(s.triangles / 1e4).toFixed(0).padStart(4)} 万  ${s.ms}ms  下の明るさ ${s.bottomLuma}`);
  }
  if (black) {
    const r = await ev(`(() => { const v = __vrsample; const C = window.__cam; const gl = v.renderer.getContext(); const px = new Uint8Array(4 * 1264 * 176); const bad = []; let low = 255;
      for (const inside of [false, true]) { if (inside) { C.position.set(1.6, 1.62, 1.2); C.lookAt(-0.8, 1.1, -4); } else { C.position.set(0, 1.62, -7); C.lookAt(0, 1.2, -20); } C.updateMatrixWorld(true);
        for (let n = 0; n < ${black}; n++) { v.world.cycleTheme(); v.world.update(1 / 60); v.world.lighting.setInside(inside); v.renderer.render(v.scene, C); gl.readPixels(0, 0, 1264, 176, gl.RGBA, gl.UNSIGNED_BYTE, px);
          let s = 0; for (let i = 0; i < px.length; i += 4) s += px[i] + px[i + 1] + px[i + 2]; s /= px.length / 4 * 3; low = Math.min(low, s); if (s < 1) bad.push((inside ? 'room' : 'garden') + n); } }
      return { bad, low: +low.toFixed(2) }; })()`);
    console.log(`時間帯の切り替え ${black} 回 × 庭・室内：真っ黒 ${r.bad.length} 回、いちばん暗いとき ${r.low}`, r.bad.join(' '));
    if (r.bad.length) process.exitCode = 1;
  }
  console.log(`エラー ${errors.length} 件`, [...new Set(errors)].slice(0, 6).join('\n'));
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => {
  chrome.kill();
  server.close();
  await sleep(600);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 使用中なら残す（一時フォルダ） */ }
  process.exit();
});

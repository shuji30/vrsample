// 場面ごとの音の大きさを、実際のページを画面なしの Chrome で動かして測る（音のアップグレード計画書 0-1）。
//
//   node scripts/loudness.mjs                         # 全部の場面
//   node scripts/loudness.mjs --only garden-day,gt3   # 場面をしぼる
//   node scripts/loudness.mjs --seconds 10            # 1 場面を測る長さ（既定 6 秒）
//   node scripts/loudness.mjs --jobs 1                # 同時に動かす Chrome の数（既定 5。PC が重いときは減らす）
//   node scripts/loudness.mjs --out before.json       # 前後を比べるために、結果を書き出す
//   node scripts/loudness.mjs --check                 # 音が割れないか・曲が重ならないか・鳴るはずの音が鳴っているかも調べる
//
// 表の数字は dB（0 が上限。6 小さいと、だいたい半分の振れ幅）。「全体」は最後に出ていく音、「最大」はその中のいちばん大きい瞬間。
// 音楽・声・効果音・環境音は、混ぜて圧縮する前の大きさ。「-」は無音。鳥のさえずりなど、たまに鳴る音のぶん、測るたびに少し変わる。
// スピーカーからは鳴らない。Chrome は環境変数 CHROME で変えられる。依存なし
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const root = path.resolve(import.meta.dirname, '..');
const only = arg('only', '').split(',').filter(Boolean);
const seconds = Number(arg('seconds', 6));
const out = arg('out', '');
const check = process.argv.includes('--check');
const jobs = Math.max(1, Number(arg('jobs', 5)));
const port = Number(arg('port', 8970));
const CHROME = process.env.CHROME ?? (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : 'google-chrome');

/**
 * name 名前 / label 表に出す名前 / theme 時間帯 / go 始める式 / until 測り始める条件（30 秒まで待つ） / wait そのあと待つ秒 / needs 鳴るはずのバス（--check）
 * 式の中では V = __vrsample、W = V.world、ride(乗り物, アクセルを踏むか)、stand(x, 足もとの高さ, z, 向き x, 向き z) が使える
 */
const SCENES = [
  { name: 'room', label: '家の中（昼）', go: 'stand(1.6, 0, 1.2, -0.5, -1)', wait: 3, needs: ['music', 'ambience'] },
  { name: 'garden-day', label: '庭（昼）', go: 'stand(0, 0, -7, 0, -1)', wait: 3, needs: ['music', 'ambience'] },
  { name: 'garden-sunset', label: '庭（夕方）', theme: 'sunset', go: 'stand(0, 0, -7, 0, -1)', wait: 3, needs: ['music', 'ambience'] },
  { name: 'garden-night', label: '庭（夜・花火）', theme: 'night', go: 'stand(0, 0, -7, 0, -1)', wait: 8, needs: ['music', 'ambience'] },
  { name: 'voice', label: '女の子の声（1.2m）', go: 'talk()', wait: 1, needs: ['voice'] },
  { name: 'beach', label: '砂浜', go: "W.travel('beach')", wait: 3, needs: ['music', 'ambience'], end: "W.travel('hill')" },
  { name: 'dive', label: 'ダイビング', go: 'ride(W.diver, false)', until: 'W.diver.active', wait: 3, needs: ['ambience'] },
  { name: 'carousel', label: 'メリーゴーランド', go: 'W.carousel.girlSeated = true; ride(W.carousel, false)', until: 'W.carousel.musicPlaying', wait: 3, needs: ['music'] },
  { name: 'coaster', label: 'コースター', go: 'W.coaster.girlSeated = true; ride(W.coaster, false)', until: 'W.coaster.state.speed > 2', wait: 3, needs: ['sfx'] },
  { name: 'kart', label: 'カート', go: 'ride(W.karts.player, true)', wait: 8, needs: ['sfx'] },
  { name: 'bike', label: 'ポケバイ', go: 'ride(W.bike, true)', wait: 8, needs: ['sfx'] },
  { name: 'gt3', label: 'GT3', go: 'ride(W.gt3, true)', wait: 10, needs: ['sfx'] },
  // ここから下は、ふつうは女の子が座るまで動けない。待たずに走らせる（カブリオレは world.js が毎コマ locked を入れるので、固定する）
  { name: 'cabriolet', label: 'カブリオレ', go: "W.f40.locked = false; Object.defineProperty(W.f40, 'locked', { get: () => false, set() {} }); ride(W.f40, true)", until: 'W.f40.speed > 5', wait: 3, needs: ['sfx'] },
  { name: 'cessna', label: 'セスナ', go: 'ride(W.cessna, true); W.cessna.hold = false', until: 'W.cessna.speed > 10', wait: 2, needs: ['sfx'] },
  { name: 'cruiser', label: 'クルーザー', go: 'ride(W.cruiser, true); W.cruiser.girlSeated = true; W.cruiser.debugPlace(37, -172, Math.PI)', until: 'W.cruiser.speed > 7', wait: 1, needs: ['sfx'] },
  { name: 'jetski', label: 'ジェットスキー', go: 'ride(W.jetski, true); W.jetski.hold = false', until: 'W.jetski.speed > 12', wait: 1, needs: ['sfx'] },
];
const unknown = only.filter((n) => !SCENES.some((s) => s.name === n));
if (unknown.length) { console.error(`知らない場面：${unknown.join(', ')}\n使える名前：${SCENES.map((s) => s.name).join(', ')}`); process.exit(1); }

/** ページの中で使う道具 */
const HELPERS = `
  const V = window.__vrsample, W = V.world;
  const key = (type, code, k) => window.dispatchEvent(new KeyboardEvent(type, { code, key: k, bubbles: true }));
  const stand = (x, y, z, lx, lz) => { V.camera.position.set(x, y + 1.62, z); V.desktop.controls.target.set(x + lx * 3, y + 1.3, z + lz * 3); V.desktop.controls.update(); };
  const ride = (v, go) => { V.kartDrive.enter(v); if (go) key('keydown', 'KeyW', 'w'); };
  // 女の子の 1.2m 前に立ちつづけて（歩いても離れないように）、同じせりふをくり返してもらう
  const talk = () => { clearInterval(window.__talk); const say = () => { const g = W.girlPosition(); if (g) stand(g.x + 1.2, g.y, g.z, -1, 0); if (!W.voice.speaking) W.voice.speak('このこえ、どうかな？'); }; say(); window.__talk = setInterval(say, 200); };
  const reset = () => { clearInterval(window.__talk); key('keyup', 'KeyW', 'w'); if (V.kartDrive.driving) V.kartDrive.exit(); };
`;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer((req, res) => {
  const f0 = path.join(root, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (f0 !== root && !f0.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  const f = fs.existsSync(f0) && fs.statSync(f0).isDirectory() ? path.join(f0, 'index.html') : f0;
  if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] ?? 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(port, '127.0.0.1');

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const dB = (v) => (v > 1e-5 ? 20 * Math.log10(v) : null);
const show = (v) => (v === null ? '-' : v.toFixed(1)).padStart(8);

/** scenes を 1 つの Chrome で順に測る。index は何番目の Chrome か */
async function run(scenes, index) {
  const debugPort = port + 500 + index;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vrsample-loudness-'));
  const chrome = spawn(CHROME, ['--headless=new', '--force-webxr-runtime=no-vr-runtime', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--window-size=640,360', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), 'about:blank'], { stdio: 'ignore', env: { ...process.env, XR_RUNTIME_JSON: 'none' } });
  try {
    return await measureAll(scenes, debugPort);
  } finally {
    chrome.kill();
    await sleep(600);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 使用中なら残す（一時フォルダ） */ }
  }
}

async function measureAll(scenes, debugPort) {
  let ws;
  for (let i = 0; i < 60 && !ws; i++) {
    await sleep(250);
    try { ws = (await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* まだ起きていない */ }
  }
  if (!ws) throw new Error('Chrome を起動できませんでした（環境変数 CHROME で場所を指定できます）');
  const sock = new WebSocket(ws);
  await new Promise((r) => { sock.onopen = r; });
  let id = 0;
  const wait = new Map();
  const errors = [];
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 300) ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); sock.send(JSON.stringify({ id: n, method, params })); });
  // userGesture：音は、人の操作のあとでないと鳴らせないので、操作したことにする
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.error) throw new Error(r.error.message);
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  const inPage = (body) => ev(`(async () => { ${HELPERS} ${body} })()`);
  await send('Runtime.enable');
  await send('Page.enable');
  // つながっているハンコンやパッドは読まない（ハンドルが切れたまま置いてあると、車が曲がって壁に当たり、結果が変わる）
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'navigator.getGamepads = () => [];' });
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?bridge=off&walk=off&dpr=1&safe&mirror=off` });
  for (let i = 0; i < 240; i++) { await sleep(250); if (await ev('Boolean(window.__vrsample?.vrMenu)')) break; }
  if (!(await ev('Boolean(window.__vrsample?.vrMenu)'))) throw new Error(`ページを開けませんでした：${errors.join(' / ')}`);
  // 絵は要らないので、ここから先は描かない（位置の計算だけする）。描くと、GT3 などが重くて正しく測れない
  await ev('(() => { const V = window.__vrsample; V.renderer.render = (scene, camera) => { scene.updateMatrixWorld(); if (!camera.parent) camera.updateMatrixWorld(); }; return 1; })()');
  await ev('Promise.race([window.__vrsample.world.character?.ready, new Promise((r) => setTimeout(r, 30000))]).then(() => 1)');
  const state = await ev('(async () => { const m = window.__vrsample.mixer; const c = m.audioContext(); await c?.resume(); window.__vrsample.music.unlock(); return m.mixerState(); })()');
  if (state.state !== 'running') throw new Error(`音を鳴らせませんでした：${JSON.stringify(state)}`);

  const results = {};
  const problems = [];
  for (const s of scenes) {
    await inPage(`W.setTheme(${JSON.stringify(s.theme ?? 'day')}); ${s.go};`);
    if (s.until) {
      let ready = false;
      for (let i = 0; i < 120 && !ready; i++) { await sleep(250); ready = await inPage(`return Boolean(${s.until});`); }
      if (!ready) problems.push(`${s.label}：30 秒待っても始まらない`);
    }
    await sleep(s.wait * 1000);
    const r = await inPage(`
      const names = ['master', 'music', 'voice', 'sfx', 'ambience'];
      const sum = Object.fromEntries(names.map((n) => [n, 0])); let peak = 0; let n = 0; let bgm = 0;
      for (const k of names) V.mixer.measure(k);
      let frames = 0; let counting = true; const count = () => { if (counting) { frames++; requestAnimationFrame(count); } }; requestAnimationFrame(count);
      const from = performance.now();
      const end = from + ${seconds * 1000};
      while (performance.now() < end) {
        await new Promise((r) => setTimeout(r, 300));
        for (const k of names) { const m = V.mixer.measure(k); sum[k] += m.rms ** 2; if (k === 'master') peak = Math.max(peak, m.peak); }
        n++; bgm = Math.max(bgm, V.music.level);
      }
      counting = false;
      return { fps: frames / ((performance.now() - from) / 1000), ...Object.fromEntries(names.map((k) => [k, Math.sqrt(sum[k] / n)])), peak, bgm, otherMusic: Boolean(W.carousel?.musicPlaying) };`);
    const row = { all: dB(r.master), peak: dB(r.peak), music: dB(r.music), voice: dB(r.voice), sfx: dB(r.sfx), ambience: dB(r.ambience) };
    results[s.name] = row;
    // 20fps より遅いと、ゲームの中の時間が実際より遅れて、いつもと違う鳴り方になる
    if (r.fps < 20) problems.push(`${s.label}：重くて正しく測れていない（${r.fps.toFixed(0)}fps）。--jobs を減らして測り直す`);
    if (r.peak >= 1) problems.push(`${s.label}：音が割れる（最大 ${r.peak.toFixed(2)}）`);
    for (const k of s.needs) if (row[k] === null) problems.push(`${s.label}：鳴るはずの音（${k}）が鳴っていない`);
    if (s.name === 'carousel') {
      if (!r.otherMusic) problems.push(`${s.label}：曲が始まっていない`);
      if (r.bgm > 0.005) problems.push(`${s.label}：BGM が重なっている（音量 ${r.bgm.toFixed(3)}）`);
    }
    await inPage(`reset(); ${s.end ?? ''};`);
    await sleep(2500);
    if (s.name === 'carousel' && !(await ev('window.__vrsample.music.level > 0.05'))) problems.push(`${s.label}：降りても BGM が戻らない`);
  }
  const loop = await ev('window.__vrsample.loopErrors()');
  if (loop) errors.push(`描画ループのエラー ${loop} 件`);
  return { results, problems, errors };
}

async function main() {
  const scenes = SCENES.filter((s) => !only.length || only.includes(s.name));
  // 時間のかかる場面から順に、いちばん空いている Chrome へ割り振る
  const cost = (s) => s.wait + (s.until ? 8 : 0) + seconds + 2.5;
  const groups = Array.from({ length: Math.min(jobs, scenes.length) }, () => ({ scenes: [], cost: 0 }));
  for (const s of [...scenes].sort((a, b) => cost(b) - cost(a))) {
    const g = groups.reduce((a, b) => (b.cost < a.cost ? b : a));
    g.scenes.push(s);
    g.cost += cost(s);
  }
  const done = await Promise.allSettled(groups.map((g, i) => run(g.scenes, i)));
  const failed = done.filter((d) => d.status === 'rejected');
  const ok = done.filter((d) => d.status === 'fulfilled').map((d) => d.value);
  const results = Object.assign({}, ...ok.map((r) => r.results));
  const problems = ok.flatMap((r) => r.problems);
  const errors = [...ok.flatMap((r) => r.errors), ...failed.map((d) => String(d.reason?.stack ?? d.reason))];

  console.log(`場面${' '.repeat(16)}    全体    最大    音楽      声  効果音  環境音`);
  for (const s of scenes) {
    if (!results[s.name]) { problems.push(`${s.label}：測れなかった`); continue; }
    // 全角の字は 2 つぶんの幅で数える
    const width = [...s.label].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? 2 : 1), 0);
    console.log(s.label + ' '.repeat(Math.max(1, 20 - width)) + Object.values(results[s.name]).map(show).join(''));
  }
  console.log(`エラー ${errors.length} 件`, [...new Set(errors)].slice(0, 6).join('\n'));
  if (out) fs.writeFileSync(path.resolve(out), JSON.stringify(results, null, 1));
  if (check || failed.length) console.log(problems.length ? `だめな所 ${problems.length} 件\n  ${problems.join('\n  ')}` : '検査：問題なし');
  if (failed.length || (check && (problems.length || errors.length))) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { server.close(); process.exit(); });

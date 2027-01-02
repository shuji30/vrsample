// UI の検査：PC・スマホの縦・スマホの横で場面を順に開き、重なり・はみ出し・押せないボタン・小さすぎる字・例外を数える。
//
//   node scripts/uishot.mjs [pc|portrait|landscape|all] [画像の置き場所]
//
// 何も付けないと 3 つを同時に流す（2 分ほど）。問題が 1 つでもあれば、終了コードが 1 になる。
// 画像は目で見るためのもの（既定は OS の一時フォルダの vrsample-ui）。Chrome の場所は環境変数 CHROME で替えられる。
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME ?? { win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }[process.platform] ?? 'google-chrome';
const MODES = { pc: [1280, 720, false, 8961], portrait: [390, 844, true, 8962], landscape: [844, 390, true, 8963] };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** サーバーとヘッドレス Chrome を立ち上げて、ゲームが始められるまで待つ */
export async function openGame(mode, { dir = root, portShift = 0, query = '', inject = '' } = {}) {
  const [W, H, touch, basePort] = MODES[mode];
  const port = basePort + portShift;
  const server = createServer((req, res) => {
    let f = path.join(dir, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    // 変更前の控え（src などだけ）を見るときは、無いファイルを今のフォルダから出す
    if (!fs.existsSync(f)) f = path.join(root, path.relative(dir, f));
    if (!f.startsWith(dir) && !f.startsWith(root)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] ?? 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(port, '127.0.0.1');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vrsample-ui-'));
  const chrome = spawn(CHROME, ['--headless=new', '--force-webxr-runtime=no-vr-runtime', `--remote-debugging-port=${port + 500}`, `--user-data-dir=${profile}`, '--mute-audio', '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', env: { ...process.env, XR_RUNTIME_JSON: 'none' } });
  const close = async () => { chrome.kill(); server.close(); await sleep(600); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* まだ使っている */ } };
  try {
    let ws;
    for (let i = 0; i < 60 && !ws; i++) { await sleep(250); try { ws = (await (await fetch(`http://127.0.0.1:${port + 500}/json`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* まだ */ } }
    const sock = new WebSocket(ws);
    await new Promise((r) => { sock.onopen = r; });
    const errors = [];
    let id = 0;
    const waiting = new Map();
    sock.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    };
    const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); sock.send(JSON.stringify({ id: n, method, params })); });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? '評価できない');
      return r.result.result.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: touch });
    if (inject) await send('Page.addScriptToEvaluateOnNewDocument', { source: inject });
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?bgm=off&voice=off&walk=off&dpr=1&touch=${touch ? 'on' : 'off'}${query || '&bridge=off'}` });
    for (let i = 0; i < 400; i++) { await sleep(250); if (await ev("document.getElementById('start')?.disabled === false && Boolean(window.__vrsample?.mapScreen)")) break; }
    return { mode, touch, W, H, send, ev, errors, close };
  } catch (e) { await close(); throw e; }
}

/** いま画面に出ている UI を測る */
const MEASURE = `(() => {
  const vis = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 1 && r.height > 1; };
  const name = (e) => (e.id || e.className || e.tagName) + '「' + (e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 14) + '」';
  const dialog = document.querySelector('dialog[open]');
  const fixed = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).position === 'fixed' && vis(e) && !['touch-ui', 'hud-cards', 'perf'].includes(e.id) && e.tagName !== 'CANVAS');
  const parts = [...document.querySelectorAll('.hud-card, #touch-ui .touch-btn, #touch-ui .touch-stick')].filter(vis);
  const items = dialog ? [dialog] : [...fixed, ...parts];
  const box = (e) => e.getBoundingClientRect();
  // 開始画面とハンコンの設定は、ほかの物の上に重ねる画面
  const screen = (e) => ['overlay', 'wheel-panel'].includes(e.id);
  const problems = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    if (screen(items[i]) || screen(items[j])) continue;
    const a = box(items[i]), b = box(items[j]);
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 2 && h > 2) problems.push('重なり ' + name(items[i]) + ' × ' + name(items[j]) + ' ' + Math.round(w) + 'x' + Math.round(h));
  }
  for (const e of items) { const r = box(e); if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) problems.push('はみ出し ' + name(e) + ' ' + [r.x, r.y, r.width, r.height].map(Math.round)); }
  const scope = dialog ?? (items.some((e) => e.id === 'overlay') ? document.getElementById('overlay') : document.body);
  for (const e of scope.querySelectorAll('button, a[href], select, #spin-pad')) {
    if (!vis(e) || e.disabled || e.closest('dialog:not([open])')) continue;
    const r = box(e), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const s = e.closest('.scroll, .map-list, #wheel-panel, dialog, #overlay')?.getBoundingClientRect();
    if (s && (y < s.top || y > s.bottom)) continue;   // 中でスクロールすると出る
    const hit = document.elementFromPoint(x, y);
    if (!e.contains(hit)) problems.push('押せない ' + name(e) + ' ← ' + (hit ? name(hit) : '画面の外'));
    if (document.body.classList.contains('touch') && (r.height < 43 || r.width < 43) && !e.closest('p, li')) problems.push('小さい ' + name(e) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  for (const root of items) for (const e of [root, ...root.querySelectorAll('*')]) {
    if (!vis(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const px = parseFloat(getComputedStyle(e).fontSize);
    if (px < 11) problems.push('字が小さい ' + name(e) + ' ' + px + 'px');
  }
  return [...new Set(problems)]; })()`;

async function run(mode, out) {
  const g = await openGame(mode);
  const { ev, send, touch } = g;
  const found = [];
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    fs.writeFileSync(path.join(out, `${mode}-${name}.jpg`), Buffer.from(r.result.data, 'base64'));
    for (const p of await ev(MEASURE)) found.push(`${name}: ${p}`);
  };
  const until = async (expression, tries = 30) => { for (let i = 0; i < tries; i++) { if (await ev(expression)) return true; await sleep(300); } found.push(`待っても起きない: ${expression.slice(0, 80)}`); return false; };
  const go = (k) => ev(`import('/src/map.js').then(({ PLACES }) => { const p = PLACES.find((q) => q.key === '${k}'); __vrsample.world.mapTravel(p.x, p.z, p.look ?? null, p.travel); return 1; })`);
  const click = (q) => ev(`(document.querySelector(${JSON.stringify(q)}).click(), 1)`);
  try {
    await sleep(1500);
    await shot('01-title');
    const over = await ev("(() => { const o = document.getElementById('overlay'); return o.scrollHeight - o.clientHeight; })()");
    if (over > 1 && mode !== 'landscape') found.push(`01-title: 開始画面が ${over}px スクロールする`);
    for (const [name, q] of [['02-plays', '[data-open="plays-screen"]'], ['03-help', '[data-open="help-screen"]'], ['04-credits', '[data-open="credits-screen"]'], ['05-settings', '#settings-open']]) {
      await click(q); await sleep(250); await shot(name); await click('dialog[open] .close');
    }
    await click('#start'); await sleep(2200); await shot('06-walk');
    await click('#map-open'); await sleep(700); await shot('07-map'); await click('dialog[open] .close');
    let n = 8;
    for (const name of ['billiard', 'golf']) {
      await go(name); await sleep(900); await ev(`(__vrsample.world.${name}Game.start(), 1)`);
      await until(`__vrsample.contextAction()?.code === 'Space'`, 130); await sleep(500);
      await shot(`${String(n++).padStart(2, '0')}-${name}`);
      await ev(`(__vrsample.world.${name}Game.quit(), 1)`); await sleep(300);
    }
    const rides = { kart: 'karts.player', bike: 'bike', gt3: 'gt3', cessna: 'cessna', diver: 'diver', cruiser: 'cruiser', horse: 'horse' };
    for (const [name, at] of Object.entries(rides)) {
      await ev(`(__vrsample.kartDrive.enter(__vrsample.world.${at}), 1)`); await sleep(1300);
      await shot(`${String(n++).padStart(2, '0')}-${name}`);
      await ev('(__vrsample.kartDrive.exit(), 1)'); await sleep(300);
    }
    await go('parasol'); await sleep(900);
    await ev("(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', bubbles: true })), 1)");
    await sleep(600);
    if (!(await ev('__vrsample.world.talk.active'))) await ev("(__vrsample.world.talk.open({ where: 'beach' }), 1)");
    await ev('(() => { for (let i = 0; i < 200 && __vrsample.world.talk.phase !== "choose"; i++) __vrsample.world.talk.update(0.1); return 1; })()');
    await until("__vrsample.world.talk.phase === 'choose'"); await shot(`${n++}-talk`);
    if (!touch) {
      await ev('(__vrsample.kartDrive.exit(), __vrsample.kartDrive.openWheelPanel(), 1)'); await sleep(600); await shot(`${n++}-wheel`);
    }
    found.push(...g.errors.map((e) => `例外: ${String(e).slice(0, 200)}`));
    const loop = await ev('__vrsample.loopErrors()');
    if (loop) found.push(`描画ループの例外 ${loop} 件`);
  } finally { await g.close(); }
  return found;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const which = process.argv[2] ?? 'all';
  const out = path.resolve(process.argv[3] ?? path.join(os.tmpdir(), 'vrsample-ui'));
  fs.mkdirSync(out, { recursive: true });
  const modes = which === 'all' ? Object.keys(MODES) : [which];
  const results = await Promise.all(modes.map(async (m) => [m, await run(m, out).catch((e) => [`検査が止まった: ${e.stack}`])]));
  for (const [m, found] of results) console.log(`\n== ${m}：問題 ${found.length} 件\n${found.join('\n')}`);
  console.log(`\n画像：${out}`);
  process.exit(results.some(([, f]) => f.length) ? 1 : 0);
}

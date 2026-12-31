// ゴンドラの風で前髪がめくれるところを撮る。MODE=lap なら、撮らずに 1 周ぶんの突風の間隔を調べる。使い方: K=番号 VRM=models/x.vrm OUTN=名前 Code.exe(ELECTRON_RUN_AS_NODE=1) wind.cjs <repo> <outdir>
const K = +(process.env.K || 0); const http = require('http'); const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]); fs.mkdirSync(out, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let f = path.join(root, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))); if (!f.startsWith(root)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(8851 + K, '127.0.0.1');
const chrome = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--remote-debugging-port=' + (9391 + K), `--user-data-dir=${path.join(out, '_profile' + K)}`, '--mute-audio', '--no-first-run', '--window-size=1280,800', '--use-angle=d3d11', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let ws; for (let i = 0; i < 100 && !ws; i++) { await sleep(500); try { ws = (await (await fetch(`http://127.0.0.1:${9391 + K}/json`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} }
  const sock = new WebSocket(ws); await new Promise((r) => { sock.onopen = r; }); let id = 0; const wait = new Map();
  sock.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.exception?.description?.slice(0, 400)); else if (m.method === 'Runtime.consoleAPICalled' && /error|warn/.test(m.params.type)) console.log(m.params.type, m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 600)); };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); sock.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result.result.value; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${8851 + K}/index.html?bgm=off&voice=off&bridge=off&walk=off&dpr=1&${process.env.VRM ? 'vrm=' + process.env.VRM : 'model=' + (process.env.MODEL || 'knit')}` });
  for (let i = 0; i < 120; i++) { await sleep(500); if (await ev('Boolean(window.__vrsample?.world)')) break; }
  await ev('Promise.race([window.__vrsample.world.character?.ready, new Promise(r=>setTimeout(r,30000))]).then(()=>1)'); await sleep(1000);
  const r = await ev(`(async()=>{const v=window.__vrsample,T=v.THREE,R=v.renderer,S=v.scene,W=v.world,ch=W.character,B=ch.body,F=W.ferris,G=W.ferrisGame;const vrm=await ch.ready;R.setAnimationLoop(null);R.setPixelRatio(1);
    const info=[],shots={},eye=new T.Vector3(),h=new T.Vector3();const step=(n)=>{for(let i=0;i<n;i++){F.update(1/60);W.update(1/60);F.eye(eye);v.camera.position.copy(eye);v.camera.updateMatrixWorld();}};
    // 乗る（歩いてくるところは省き、乗り場の前から始める）
    W.onKartEnter(F);F.girlBoard(h);B.requestStand?.();let n=0;while(G.state!=='toBoard'&&n++<900)step(1);B.position.set(h.x+.3,h.y,h.z);n=0;while(G.state!=='ride'&&n++<3600)step(1);
    info.push('乗るまで '+G.state+' '+F.phase);n=0;const lapOnly=${process.env.MODE==='lap'};while(F.height<9&&n++<4000){if(!lapOnly)F.update(1/8);step(1);}
    const LAP=${process.env.MODE==='lap'};if(!LAP){G.setPose('lap');step(150);G.setPose('lap');G.blow(.01);step(70);}
    const C=new T.PerspectiveCamera(30,1,.02,3000),hd=vrm.humanoid.getRawBoneNode('head');R.setSize(560,560);
    const snap=(name,kind)=>{hd.getWorldPosition(h);h.y+=.06;F.eye(eye);if(kind==='side')C.position.set(h.x+.75,h.y+.05,h.z+.35);else if(kind==='near')C.position.set(h.x-.12,h.y,h.z+.62);else C.position.copy(eye);C.fov=kind==='eye'?55:32;C.lookAt(h);C.updateProjectionMatrix();C.updateMatrixWorld();R.render(S,C);shots[name]=R.domElement.toDataURL('image/jpeg',.92);};
    snap('x','near');const w=B.hairWind;if(!LAP){const all=(t)=>{snap(t+'-near','near');snap(t+'-side','side');snap(t+'-eye','eye');info.push(t+' めくれ '+(w?w.lift.toFixed(2):'なし')+' 姿勢 '+G.pose+' 高さ '+F.height.toFixed(1));};
    all('1前');G.blow(1.4);step(14);all('2上がる');step(40);all('3最大');step(45);all('4下りる');step(90);all('5後');delete shots.x;return {info,shots};}
    // 自然に吹く間隔と長さ（1 周の残り）
    let ang='-',on=0,times=[],t=0,brk=0;const f=new T.Vector3(),q=new T.Quaternion();const hb=vrm.humanoid.getNormalizedBoneNode('head');while(F.phase==='riding'&&t<165){F.update(1/30);W.update(1/30);F.eye(eye);v.camera.position.copy(eye);v.camera.updateMatrixWorld();t+=1/30;const u=w&&w.lift>.5;if(u&&!on){on=t;}else if(!u&&on){times.push(on.toFixed(0)+'秒('+(t-on).toFixed(1)+'秒間・'+G.pose+'・プレイヤーとの向きの差'+ang+'度)');on=0;}if(u&&w.lift>.7){hb.getWorldQuaternion(q);f.set(0,0,1).applyQuaternion(q);hb.getWorldPosition(h);ang=Math.round(f.angleTo(eye.clone().sub(h))*57.3);}if(!Number.isFinite(w?.lift??0))brk++;}
    info.push('突風 '+times.join(' / ')+' 異常 '+brk);n=0;while(F.phase!=='arrived'&&n++<9000)step(1);step(120);info.push('到着 めくれ '+w?.lift.toFixed(3)+' '+F.phase);
    delete shots.x;return {info,shots};})()`);
  console.log(r.info.join('\n')); for (const n in r.shots) fs.writeFileSync(path.join(out, `${process.env.OUTN}-${n}.jpg`), Buffer.from(r.shots[n].split(',')[1], 'base64'));
})().catch((e) => console.log('ERR', e.stack)).finally(() => { chrome.kill(); server.close(); setTimeout(() => { try { fs.rmSync(path.join(out, '_profile' + K), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} process.exit(0); }, 700); });
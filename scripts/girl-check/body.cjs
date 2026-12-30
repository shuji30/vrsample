const K=+(process.env.K||0);
// 使い方: Code.exe(ELECTRON_RUN_AS_NODE=1) shoot.cjs <repo> <outdir>
const http = require('http'); const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const root = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]);
fs.mkdirSync(out, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let f = path.join(root, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!f.startsWith(root)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(8851+K, '127.0.0.1');
const chrome = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--remote-debugging-port='+(9391+K), `--user-data-dir=${path.join(out, '_profile')}`, '--mute-audio', '--no-first-run', '--window-size=1280,800', '--use-angle=d3d11', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOTS = [
  // [名前, 時間帯, 位置, 注視点]
  ['room', 'day', [1.6, 1.62, 1.2], [-0.8, 1.1, -4]], ['room', 'night', [1.6, 1.62, 1.2], [-0.8, 1.1, -4]],
  ['garden', 'day', [0, 1.62, -7], [0, 1.2, -20]], ['garden', 'sunset', [0, 1.62, -7], [0, 1.2, -20]], ['garden', 'night', [0, 1.62, -7], [0, 1.2, -20]],
  ['house', 'day', [3, 1.62, -15], [0, 1.6, -4]],
  ['park', 'day', [-7, 1.62, -9], [-20, 3, -3]], ['park', 'night', [-7, 1.62, -9], [-20, 3, -3]],
  ['south', 'day', [-12, 1.62, 13], [5, 2, 60]],
  ['cliff', 'day', [2, 1.62, -39], [0, -6, -120]], ['cliff', 'sunset', [2, 1.62, -39], [-60, -6, -90]],
  ['beach', 'day', [0, -23.4, -80], [30, -24.5, -92]], ['beach2', 'day', [8, -23.4, -86], [0, -20, -60]],
  ['kart', 'day', [12, 1.62, -12], [19, 0.3, -24]],
  ['aerial', 'day', [-70, 40, 60], [0, 0, -10]],
  ['circuit', 'day', null, null],
];
(async () => {
  let ws;
  for (let i = 0; i < 40 && !ws; i++) { await sleep(500); try { const l = await (await fetch('http://127.0.0.1:'+(9391+K)+'/json')).json(); ws = l.find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} }
  const sock = new WebSocket(ws); await new Promise((r) => { sock.onopen = r; });
  let id = 0; const wait = new Map();
  sock.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.text, m.params.exceptionDetails.exception?.description?.slice(0, 300)); };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); sock.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result.result.value; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:'+(8851+K)+'/index.html?bgm=off&voice=off&bridge=off&walk=off&dpr=1&vrm='+process.env.VRM+'' });
  for (let i = 0; i < 120; i++) { await sleep(1000); if (await ev('Boolean(window.__vrsample && window.__vrsample.world)')) break; }
  await ev('Promise.race([window.__vrsample.world.character?.ready, new Promise(r=>setTimeout(r,30000))]).then(()=>1)'); await sleep(1500);
  const r = await ev(`(async()=>{const v=window.__vrsample,T=v.THREE,R=v.renderer,S=v.scene,W=v.world;const vrm=await W.character.ready;R.setAnimationLoop(null);
    const C=new T.PerspectiveCamera(30,1,0.05,3000);R.setPixelRatio(1);R.setSize(700,700);const b=n=>vrm.humanoid.getNormalizedBoneNode(n)??vrm.humanoid.getRawBoneNode(n);
    const root=vrm.scene;let tri=0,mats=new Set(),meshes=0;root.traverse(o=>{if(o.isMesh){meshes++;tri+=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3;for(const m of [o.material].flat())mats.add(m.type+':'+m.name);}});
    for(let k=0;k<10;k++)W.update(0.016);const shots={};const h=new T.Vector3(),q=new T.Quaternion();root.updateWorldMatrix(true,true);const hb=vrm.humanoid.getRawBoneNode('head');hb.getWorldPosition(h);const ft=new T.Vector3();vrm.humanoid.getRawBoneNode('leftFoot').getWorldPosition(ft);
    const f=new T.Vector3(0,0,1).applyQuaternion(root.getWorldQuaternion(q));if(vrm.meta?.metaVersion==='0')f.negate();const s=new T.Vector3(f.z,0,-f.x);
    const shot=(n,t,d,a)=>{const dir=f.clone().multiplyScalar(Math.cos(a)).addScaledVector(s,Math.sin(a));C.position.copy(t).addScaledVector(dir,d);C.lookAt(t);C.updateMatrixWorld(true);R.render(S,C);shots[n]=R.domElement.toDataURL('image/jpeg',0.9);};
    const mid=h.clone();mid.y=(h.y+ft.y)/2+0.08;shot('body',mid,3.4,0.35);const face=h.clone();face.y+=0.07;shot('face',face,0.85,0.25);C.near=0.02;C.fov=24;C.updateProjectionMatrix();const cl=h.clone();cl.y+=0.03;shot('close',cl,0.55,0.12);shot('side',face,1.1,1.1);const bk=h.clone();bk.y-=0.1;shot('back',bk,1.7,2.9);shot('back2',bk,1.7,2.2);shot('side2',bk,1.7,1.57);const ch=h.clone();ch.y-=0.12;shot('chest',ch,1.3,0.45);
    W.character.debugSeat({});for(let k=0;k<30;k++)W.character.update(1/60);const hp=new T.Vector3();vrm.humanoid.getRawBoneNode('hips').getWorldPosition(hp);const yy=W.character.group.rotation.y;C.fov=30;C.updateProjectionMatrix();C.position.set(hp.x+Math.sin(yy+.35)*2.4,hp.y+.75,hp.z+Math.cos(yy+.35)*2.4);C.lookAt(hp.x,hp.y+.1,hp.z);R.render(S,C);shots.sit=R.domElement.toDataURL('image/jpeg',.9);return {info:JSON.stringify({name:vrm.meta?.name,tri:Math.round(tri),meshes,mats:[...mats],headY:+h.y.toFixed(2),springs:vrm.springBoneManager?.joints?.size,exp:vrm.expressionManager?.expressions.length}),shots};})()`);
  console.log(process.env.OUTN, r.info); for (const n in r.shots) fs.writeFileSync(path.join(out, '..', process.env.OUTN+'-' + n + '.jpg'), Buffer.from(r.shots[n].split(',')[1], 'base64'));
})().catch((e) => console.log('ERR', e.stack)).finally(() => { chrome.kill(); server.close(); setTimeout(() => process.exit(0), 500); });

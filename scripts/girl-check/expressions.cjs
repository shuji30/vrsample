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
  const r = await ev(`(async()=>{const {lidFollow}=await import('/src/character.js');const v=window.__vrsample,T=v.THREE,R=v.renderer,S=v.scene,W=v.world,ch=W.character;const vrm=await ch.ready;R.setAnimationLoop(null);
   const C=new T.PerspectiveCamera(24,1,0.02,3000);R.setPixelRatio(1);R.setSize(500,500);const rb=n=>vrm.humanoid.getRawBoneNode(n);const shots={},B=ch.body,h=new T.Vector3();
   if(${!!process.env.NOHAIR})vrm.scene.traverse(o=>{if(o.isMesh&&/Hair/.test(o.material.name)&&!/Brows/.test(o.material.name))o.visible=false;if(o.isMesh&&/HairBrows/.test(o.material.name))o.visible=false;});const sb=[...(vrm.springBoneManager?.joints??[])].map(j=>[j.bone.name,j.settings]);
   const run=k=>{for(let i=0;i<k;i++)ch.update(1/60);};B.drive({state:'t'});B.stand(1);run(240);const EM=vrm.expressionManager;const info={};
const ap=vrm.lookAt?.applier;const look=(a,b)=>{if(ap){ap.applyYawPitch(a,b);vrm.humanoid.update();}};
vrm.scene.updateWorldMatrix(true,true);const q=new T.Vector3(),m=new T.Vector3(),f=new T.Vector3(),rt=new T.Vector3(),up=new T.Vector3();const L=rb('leftEye'),Rr=rb('rightEye');const hd=rb('head');hd.getWorldPosition(h);
if(L&&Rr){L.getWorldPosition(q);Rr.getWorldPosition(m);}else{const y=ch.group.rotation.y;q.set(h.x+Math.cos(y)*.03,h.y+.07,h.z-Math.sin(y)*.03);m.set(h.x-Math.cos(y)*.03,h.y+.07,h.z+Math.sin(y)*.03);}
rt.copy(q).sub(m).normalize();const mid=q.clone().add(m).multiplyScalar(.5);const y=ch.group.rotation.y;f.set(Math.sin(y),0,Math.cos(y));f.addScaledVector(rt,-f.dot(rt)).normalize();up.crossVectors(f,rt).normalize();
R.setSize(480,480);C.aspect=1;C.fov=13;C.updateProjectionMatrix();const at=mid.clone().addScaledVector(up,-.022);const d=f.clone().multiplyScalar(Math.cos(.22)).addScaledVector(rt,Math.sin(.22));C.position.copy(at).addScaledVector(d,1.15);C.up.copy(up);C.lookAt(at);C.updateMatrixWorld();
const cv=document.createElement('canvas');cv.width=cv.height=120;const g2=cv.getContext('2d',{willReadFrequently:true});let base=null;
look(0,0);EM.update();vrm.scene.updateWorldMatrix(true,true);R.render(S,C);// 止めた直後の 1 枚目は前の姿勢のまま写るので、捨てる
for(const n of ['neutral','happy','angry','sad','relaxed','surprised','blink','blinkLeft','blinkRight','aa','ih','ou','ee','oh','lookUp','lookDown','lookLeft','lookRight','angry+blink','sad+blink']){
 for(const x of EM.expressions)x.weight=0;look(n==='lookLeft'?90:n==='lookRight'?-90:0,n==='lookUp'?-90:n==='lookDown'?90:0);const e=EM.getExpression(n);if(e)EM.setValue(n,1);else if(n.includes('+'))n.split('+').forEach(q=>EM.setValue(q,1));if(n==='lookDown')EM.setValue('blink',lidFollow(90));/* ゲームと同じだけ上まぶたを下げる */EM.update();vrm.scene.updateWorldMatrix(true,true);R.render(S,C);shots[n]=R.domElement.toDataURL('image/jpeg',.93);
 g2.drawImage(R.domElement,0,0,120,120);const p=g2.getImageData(0,0,120,120).data;if(!base)base=p;let c=0;for(let i=0;i<p.length;i+=4)if(Math.abs(p[i]-base[i])+Math.abs(p[i+1]-base[i+1])+Math.abs(p[i+2]-base[i+2])>24)c++;info[n]=(e?'':'none ')+c;}
sb.length=0;sb.push(info);return {info:JSON.stringify(sb),shots};})()`);
  console.log(process.env.OUTN, r.info); for (const n in r.shots) fs.writeFileSync(path.join(out, '..', process.env.OUTN+'-' + n + '.jpg'), Buffer.from(r.shots[n].split(',')[1], 'base64'));
})().catch((e) => console.log('ERR', e.stack)).finally(() => { chrome.kill(); server.close(); setTimeout(() => { try { fs.rmSync(path.join(out, '_profile'), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} process.exit(0); }, 700); });

// 看板とガードレールのずれを、書き出した kn5 から測る。 node boards.mjs [コースのフォルダー]
import path from 'node:path';import {readKn5} from './kn5read.mjs';
const dir=process.argv[2]??path.join(import.meta.dirname,'out','content','tracks','gt_circuit');const k=readKn5(path.join(dir,'gt_circuit.kn5')),b=k.b;const seg=[],V=[];
const go=n=>{if(n.nv){const P=i=>[0,4,8].map(o=>b.readFloatLE(n.vo+i*n.stride+o));if(/^1WALL_rail/.test(n.name))for(let i=0;i+3<n.nv/2;i+=2)seg.push([P(i),P(i+2)]);if(/^boards/.test(n.name))for(let i=0;i+3<n.nv/2;i+=4)V.push([P(i),P(i+1)])}n.children.forEach(go)};go(k.root);
const D=(x,z)=>{let m=1e9;for(const[a,c]of seg){const dx=c[0]-a[0],dz=c[2]-a[2],u=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz||1)));m=Math.min(m,Math.hypot(x-a[0]-dx*u,z-a[2]-dz*u))}return m};
const R=V.map(([a,c])=>[D(a[0],a[2]),D(c[0],c[2]),D((a[0]+c[0])/2,(a[2]+c[2])/2),a]);const all=R.flatMap(r=>r.slice(0,3)).sort((x,y)=>x-y);
console.log('看板の面',V.length,'レールまでの距離 最小',all[0]?.toFixed(2),'中央',all[all.length>>1]?.toFixed(2),'最大',all.at(-1)?.toFixed(2)+'m','30cm を超えてずれる面',R.filter(r=>Math.max(r[0],r[1])>.3).length);

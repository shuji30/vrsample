import * as THREE from 'three';
import { SEA_LEVEL } from './hill.js';
import { REEF } from './reef.js';
import { mulberry } from './coral.js';

/**
 * 夜の海の光るもの（diving.js の水の中に足す。夜に潜っているあいだだけ見せる）。
 *
 *   夜光虫 …… まわりに漂う青い粒。ゆっくり瞬き、泳いだり、女の子がそばを通ったりすると明るくなる
 *   クラゲ …… 傘をすぼめて脈打ちながら漂う、光る半透明のクラゲ
 *   光の筋 …… 女の子のヘッドライトの光の筋
 *
 * 光るサンゴは coral.js の reefGlow、ヘッドライトの明かりは world.js（車のヘッドライトの明かりを借りる）
 */
export function createNightSea({ parent, floorAt }) {
  const group = new THREE.Group();
  group.name = 'nightSea';
  group.visible = false;
  parent.add(group);
  const time = { value: 0 };
  const rand = mulberry(77);

  // --- 夜光虫：目のまわり 12m の箱の中を、くり返し漂う（位置はシェーダーで決める） ---
  const COUNT = 900;
  const BOX = 12;
  const pos = new Float32Array(COUNT * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = rand() * BOX;
  const seed = new Float32Array(COUNT).map(() => rand());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const planktonMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uEye: { value: new THREE.Vector3() }, uGirl: { value: new THREE.Vector3(0, -999, 0) }, uStir: { value: 0 }, uScale: { value: 500 } },
    vertexShader: /* glsl */`
      attribute float aSeed;
      uniform float uTime;
      uniform vec3 uEye;
      uniform vec3 uGirl;
      uniform float uStir;
      uniform float uScale;
      varying vec3 vColor;
      void main() {
        vec3 p = position + vec3( sin( uTime * 0.21 + aSeed * 40.0 ), - uTime * 0.05, cos( uTime * 0.17 + aSeed * 70.0 ) ) * vec3( 0.35, 1.0, 0.35 );
        p = mod( p - uEye, ${BOX.toFixed(1)} ) - ${(BOX / 2).toFixed(1)} + uEye;
        vec4 mv = viewMatrix * vec4( p, 1.0 );
        float d = length( p - uEye );
        float twinkle = pow( 0.5 + 0.5 * sin( uTime * ( 0.5 + aSeed * 1.3 ) + aSeed * 90.0 ), 5.0 );
        float stir = uStir * smoothstep( 4.5, 1.0, d ) + 1.3 * smoothstep( 1.4, 0.3, distance( p, uGirl ) );
        float light = ( 0.3 + 1.5 * twinkle + 1.6 * stir ) * smoothstep( 6.0, 4.2, d ) * smoothstep( 0.35, 0.8, d );
        vColor = mix( vec3( 0.10, 0.55, 1.0 ), vec3( 0.25, 1.0, 0.75 ), aSeed * aSeed ) * light;
        gl_PointSize = uScale * projectionMatrix[ 1 ][ 1 ] * ( 0.024 + 0.034 * aSeed ) * ( 0.8 + 0.5 * min( 1.0, light ) ) / max( 0.1, - mv.z );
        gl_Position = p.y > ${(SEA_LEVEL - 0.1).toFixed(2)} ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor;
      void main() {
        float r = length( gl_PointCoord - 0.5 ) * 2.0;
        float core = exp( - r * r * 22.0 ) * 1.3 + 0.32 * pow( max( 0.0, 1.0 - r ), 2.0 );
        gl_FragColor = vec4( ( vColor + core * 0.25 * length( vColor ) ) * core, 1.0 );
      }`,
  });
  const plankton = new THREE.Points(geo, planktonMat);
  plankton.frustumCulled = false;
  plankton.renderOrder = 3;
  const view = new THREE.Vector4();
  plankton.onBeforeRender = (renderer) => { planktonMat.uniforms.uScale.value = renderer.getCurrentViewport(view).w * 0.5; };
  group.add(plankton);

  // --- クラゲ -------------------------------------------------------------------------------
  const jellyGeo = (() => {
    const p = [];
    const part = [];       // x：0 傘 / 1 足、y：傘のてっぺん 0 → ふち 1、足の付け根 0 → 先 1
    const index = [];
    const SEG = 36;
    const ROWS = 14;
    for (let r = 0; r <= ROWS; r++) {
      const t = r / ROWS;
      const a = t * Math.PI * 0.56;
      for (let i = 0; i <= SEG; i++) {
        const w = i / SEG * Math.PI * 2;
        const rad = Math.sin(a) * (1 + 0.035 * Math.cos(w * 12) * t ** 3);
        p.push(Math.cos(w) * rad, Math.cos(a) * 0.72, Math.sin(w) * rad);
        part.push(0, t);
        if (r && i) { const k = r * (SEG + 1) + i; index.push(k - SEG - 2, k - 1, k, k - SEG - 2, k, k - SEG - 1); }
      }
    }
    // ふちの細い足 16 本と、まん中のひらひら 4 枚（十字に組んだ帯）
    const strand = (x, z, len, width, yaw) => {
      const N = 14;
      for (const turn of [0, Math.PI / 2]) {
        const base = p.length / 3;
        for (let j = 0; j <= N; j++) for (const s of [-1, 1]) {
          const t = j / N;
          const half = width * (1 - t * 0.75) * s;
          p.push(x + Math.cos(yaw + turn) * half, -0.1 - t * len, z + Math.sin(yaw + turn) * half);
          part.push(1, t);
          if (j && s === 1) { const k = base + j * 2; index.push(k - 2, k - 1, k, k - 1, k + 1, k); }
        }
      }
    };
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; strand(Math.cos(a) * 0.9, Math.sin(a) * 0.9, 1.7 + rand() * 1.4, 0.014, a); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; strand(Math.cos(a) * 0.2, Math.sin(a) * 0.2, 1.5 + rand() * 0.5, 0.1, a); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  })();
  const jellyMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: time },
    vertexShader: /* glsl */`
      attribute vec2 aPart;
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vV;
      varying vec2 vPart;
      varying vec3 vC;
      varying float vA;
      varying float vBeat;
      void main() {
        float ph = instanceMatrix[ 3 ].x * 1.7 + instanceMatrix[ 3 ].z * 0.9;
        ph = float( gl_InstanceID ) * 2.4;
        float beat = pow( 0.5 + 0.5 * sin( uTime * 1.7 + ph ), 2.0 );      // すぼめる 1
        vec3 p = position;
        if ( aPart.x < 0.5 ) {
          float k = aPart.y * aPart.y;
          p.xz *= 1.0 - 0.3 * beat * k;
          p.y += 0.16 * beat * ( 1.0 - k ) - 0.1 * beat * k;
        } else {
          p.xz *= 1.0 - 0.3 * beat * ( 1.0 - aPart.y * 0.5 );
          float w = uTime * 1.3 + ph - aPart.y * 4.5;
          p.x += sin( w + position.z * 2.0 ) * 0.2 * aPart.y;
          p.z += cos( w * 0.9 + position.x * 2.0 ) * 0.2 * aPart.y;
          p.y -= 0.1 * beat;
        }
        vec4 mv = viewMatrix * instanceMatrix * vec4( p, 1.0 );
        vN = normalize( mat3( viewMatrix ) * mat3( instanceMatrix ) * normal );
        vV = normalize( - mv.xyz );
        vA = atan( position.z, position.x );
        vPart = aPart;
        vBeat = beat;
        vC = instanceColor * smoothstep( 15.0, 5.0, - mv.z );
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vN;
      varying vec3 vV;
      varying vec2 vPart;
      varying vec3 vC;
      varying float vA;
      varying float vBeat;
      void main() {
        float rim = 1.0 - abs( dot( normalize( vN ), normalize( vV ) ) );
        float a;
        if ( vPart.x < 0.5 ) {
          float rib = pow( 0.5 + 0.5 * cos( vA * 12.0 ), 8.0 ) * smoothstep( 0.2, 0.8, vPart.y );
          float heart = exp( - pow( ( vPart.y - 0.32 ) / 0.1, 2.0 ) ) * ( 0.5 + 0.5 * cos( vA * 4.0 ) );      // 中の四つ葉の模様
          a = 0.07 + 0.55 * pow( rim, 2.2 ) + 0.16 * rib + 0.4 * heart + 0.4 * smoothstep( 0.93, 1.0, vPart.y );
        } else a = 0.34 * ( 1.0 - vPart.y );
        gl_FragColor = vec4( ( vC + 0.12 * a * length( vC ) ) * a * ( 1.25 + 0.7 * vBeat ), 1.0 );
      }`,
  });
  const JELLY = 28;
  const jelly = new THREE.InstancedMesh(jellyGeo, jellyMat, JELLY);
  jelly.frustumCulled = false;
  jelly.renderOrder = 2;
  const tint = [0x58c8ff, 0xa98bff, 0xff8fd4, 0x5cf0d0];
  const drift = Array.from({ length: JELLY }, (_, i) => {
    jelly.setColorAt(i, new THREE.Color(tint[i % tint.length]));
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * REEF.r * 0.95;
    const x = REEF.x + Math.cos(a) * r;
    const z = REEF.z + Math.sin(a) * r;
    const size = 0.2 + rand() * 0.24;
    const low = floorAt(x, z) + size * 3.2 + 0.3;
    return { x, z, y: THREE.MathUtils.lerp(low, SEA_LEVEL - 0.9, 0.15 + rand() * 0.7), low, size, turn: rand() * 6, swing: 1 + rand() * 1.5 };
  });
  group.add(jelly);

  // --- 女の子のヘッドライトの光の筋（先が原点、+Z へ広がる） ----------------------------------------
  const beamGeo = new THREE.CylinderGeometry(1.5, 0.025, 5, 32, 1, true).rotateX(Math.PI / 2).translate(0, 0, 2.5);
  const beam = new THREE.Mesh(beamGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main() { vP = position; vN = normalMatrix * normal; vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vV = - mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main() { float t = vP.z / 5.0; float edge = pow( abs( dot( normalize( vN ), normalize( vV ) ) ), 2.0 ); gl_FragColor = vec4( vec3( 0.62, 0.9, 1.0 ) * 0.11 * edge * pow( 1.0 - t, 1.6 ) * smoothstep( 0.0, 0.03, t ), 1.0 ); }',
  }));
  beam.frustumCulled = false;
  beam.visible = false;
  beam.renderOrder = 2;
  group.add(beam);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const at = new THREE.Vector3();
  const s = new THREE.Vector3();
  return {
    /** 夜に潜っているあいだだけ */
    set on(v) { group.visible = Boolean(v); },
    get on() { return group.visible; },
    /**
     * @param {THREE.Vector3} eye 目の位置
     * @param {number} speed プレイヤーの泳ぐ速さ（m/s）
     * @param {THREE.Vector3 | null} girl 女の子の腰の位置
     * @param {{ pos: THREE.Vector3, dir: THREE.Vector3 } | null} lamp 女の子のヘッドライト
     */
    update(dt, eye, speed, girl, lamp) {
      if (!group.visible) return;
      time.value += dt;
      const u = planktonMat.uniforms;
      u.uEye.value.copy(eye);
      if (girl) u.uGirl.value.copy(girl); else u.uGirl.value.set(0, -999, 0);
      u.uStir.value += (Math.min(1, speed / 1.2) - u.uStir.value) * Math.min(1, dt * 1.5);
      drift.forEach((d, i) => {
        const t = time.value * 0.07 * d.swing + d.turn;
        at.set(d.x + Math.cos(t) * d.swing, Math.max(d.low, d.y + Math.sin(time.value * 0.16 + d.turn) * 0.45), d.z + Math.sin(t * 0.8) * d.swing);
        // 目の前へは来ない（近すぎると、視界いっぱいの光になる）
        const gap = at.distanceTo(eye);
        if (gap < 1.1) at.sub(eye).multiplyScalar(1.1 / Math.max(gap, 0.01)).add(eye);
        q.setFromEuler(e.set(Math.sin(t * 1.3) * 0.28, d.turn, Math.cos(t) * 0.28));
        jelly.setMatrixAt(i, m.compose(at, q, s.setScalar(d.size)));
      });
      jelly.instanceMatrix.needsUpdate = true;
      beam.visible = Boolean(lamp);
      if (lamp) { beam.position.copy(lamp.pos); beam.quaternion.setFromUnitVectors(s.set(0, 0, 1), lamp.dir); }
    },
  };
}

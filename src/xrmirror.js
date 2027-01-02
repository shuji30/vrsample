/**
 * VR の最中、ヘッドセットの左目の映像を PC の画面にも映す。
 *
 * three.js は VR に入るとき、PC のキャンバスをヘッドセットの描画の大きさに作り直し（ここで中身が消える）、
 * そのあとは VR を抜けるまでキャンバスに何も描かない。そのため PC の画面が真っ黒になっていた。
 *
 * 世界を描き直すと重いので、描き終わった左目の絵を写すだけにする。VR の描画先はアンチエイリアスつきの
 * ことがあり、そのままキャンバスへは写せない。いちど自前のテクスチャへ写して（ここで 1 画素にまとまる）、
 * それをキャンバスに貼る。
 *
 * 写せないブラウザでは、黒いままにせず「VR で表示しています」と出す。
 */

/** PC の画面へ写す間隔（秒）。ヘッドセットのコマ数を落とさないように、毎コマは写さない */
const INTERVAL = 1 / 30;
/** PC の画面の、いちばん大きい横幅（画素） */
const MAX_WIDTH = 1600;
/** 目の映像のうち写す割合。端はレンズの外側で、ゆがんで見えるので落とす */
const CROP = 0.8;

const VERT = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D map;
uniform vec4 rect;
in vec2 uv;
out vec4 color;
void main() { color = vec4(texture(map, rect.xy + uv * rect.zw).rgb, 1.0); }`;

/** @param {import('three').WebGLRenderer} renderer */
export function createXrMirror(renderer) {
  const gl = renderer.getContext();
  const canvas = renderer.domElement;
  let gpu = null;
  let broken = false;
  let checks = 0;
  let last = -Infinity;

  const note = document.createElement('div');
  note.textContent = 'VR で表示しています';
  note.style.cssText = 'position:fixed;inset:0;display:none;place-items:center;color:#bfe8ff;font:600 20px/1.5 sans-serif;pointer-events:none;z-index:1';
  document.body.appendChild(note);

  function build() {
    const shader = (type, source) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'link');
    return { program, rect: gl.getUniformLocation(program, 'rect'), vao: gl.createVertexArray(), framebuffer: gl.createFramebuffer(), texture: null, w: 0, h: 0 };
  }

  /** 写す先のテクスチャ。大きさが変わったときだけ作り直す */
  function resize(w, h) {
    if (gpu.w === w && gpu.h === h) return;
    gl.deleteTexture(gpu.texture);
    gpu.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, gpu.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gpu.texture, 0);
    gpu.w = w;
    gpu.h = h;
  }

  /** 左目の映像から写す四角。ウィンドウと同じ縦横比で、まっすぐ前が真ん中に来るように取る */
  function cropOf(eye, aspect) {
    const v = eye.viewport;
    const w = Math.floor(Math.min(v.z, v.w * aspect) * CROP);
    const h = Math.floor(Math.min(v.w, v.z / aspect) * CROP);
    // 視野は左右・上下で対称ではないので、まっすぐ前は画面の真ん中からずれている
    const m = eye.projectionMatrix.elements;
    const at = (center, size, full) => Math.round(Math.min(full - size, Math.max(0, (1 - center) / 2 * full - size / 2)));
    return { x: v.x + at(m[8], w, v.z), y: v.y + at(m[9], h, v.w), w, h };
  }

  function copy(source, eye) {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const crop = cropOf(eye, aspect);
    if (crop.w < 2 || crop.h < 2) return;
    // three.js が VR 用に大きくしたキャンバスを、ウィンドウの大きさへ戻す
    const width = Math.min(MAX_WIDTH, window.innerWidth);
    const height = Math.round(width / aspect);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
    }
    const check = checks < 3;
    if (check) { checks++; while (gl.getError() !== gl.NO_ERROR) { /* 前からあったエラーは数えない */ } }

    renderer.resetState();
    try {
      gpu ??= build();
      gl.activeTexture(gl.TEXTURE0);
      resize(crop.x + crop.w, crop.y + crop.h);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, gpu.framebuffer);
      // アンチエイリアスつきの描画先は、同じ位置・同じ大きさでしか写せない。切り出すのは、キャンバスに貼るとき
      gl.blitFramebuffer(crop.x, crop.y, crop.x + crop.w, crop.y + crop.h, crop.x, crop.y, crop.x + crop.w, crop.y + crop.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.useProgram(gpu.program);
      gl.uniform4f(gpu.rect, crop.x / gpu.w, crop.y / gpu.h, crop.w / gpu.w, crop.h / gpu.h);
      gl.bindVertexArray(gpu.vao);
      gl.bindTexture(gl.TEXTURE_2D, gpu.texture);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      if (check) {
        const error = gl.getError();
        if (error !== gl.NO_ERROR) throw new Error(`WebGL 0x${error.toString(16)}`);
      }
    } finally {
      renderer.resetState();   // three.js が覚えている状態と食い違わないように
    }
  }

  function giveUp(error) {
    broken = true;
    note.style.display = 'grid';
    console.info('[vrsample] VR の映像を PC の画面に映せません', error);
  }

  renderer.xr.addEventListener('sessionstart', () => {
    checks = 0;
    last = -Infinity;
    broken = false;
  });
  renderer.xr.addEventListener('sessionend', () => {
    note.style.display = 'none';
    window.dispatchEvent(new Event('resize'));   // VR の最中にウィンドウの大きさが変わっていても合うように
  });

  return {
    /** 毎コマ、世界を描いたあとに呼ぶ。VR の最中でなければ何もしない */
    update() {
      if (broken || !renderer.xr.isPresenting) return;
      const now = performance.now() / 1000;
      if (now - last < INTERVAL) return;
      last = now;
      const source = renderer.xr.getBaseLayer()?.framebuffer;
      const eye = renderer.xr.getCamera().cameras[0];
      if (!source) { giveUp('描画先がありません'); return; }
      if (!eye?.viewport) return;
      try { copy(source, eye); } catch (error) { giveUp(error); }
    },
  };
}

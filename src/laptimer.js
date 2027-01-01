import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * コースの脇に立てる、ラップタイムの電光掲示板（ポケバイのゴールの旗の横。bikegame.js が使う）。
 *
 * 7 セグメントの数字を canvas に描く。消えている線もうっすら見せて、本物の表示器のようにする。
 * 上の大きい段はいまの周（1/100 秒）、下の段は前の周とベスト。周を終えたら、そのタイムを少しのあいだ点滅して見せる。
 * 自分で光るので、夜も読める。同じ canvas を、PC の画面の隅の表示にも使う。
 */
const W = 768;
const H = 448;
const INTERVAL = 1 / 24;      // 描き直す間隔（秒）。毎コマ送ると重い
const HOLD = 3.2;             // 周を終えたタイムを見せておく秒数
const OFF = 'rgba(255,255,255,0.045)';
const COLORS = { now: '#ff9a1f', last: '#4fe08a', best: '#d46bff', label: '#8fa3b5' };

//   a
// f   b
//   g
// e   c
//   d
const DIGITS = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };

/** 1 けた分の線の形（左上が 0,0。幅 w・高さ h・太さ t） */
function segments(w, h, t) {
  const g = t * 0.12;         // 線どうしのすき間
  const k = t / 2;
  const across = (y) => [[k + g, y], [t + g, y - k], [w - t - g, y - k], [w - k - g, y], [w - t - g, y + k], [t + g, y + k]];
  const down = (x, y0, y1) => [[x, y0 + g], [x + k, y0 + k + g], [x + k, y1 - k - g], [x, y1 - g], [x - k, y1 - k - g], [x - k, y0 + k + g]];
  const m = h / 2;
  return {
    a: across(k), g: across(m), d: across(h - k),
    f: down(k, k, m), b: down(w - k, k, m), e: down(k, m, h - k), c: down(w - k, m, h - k),
  };
}

const format = (seconds) => {
  if (seconds === null) return '-:--.--';
  const c = Math.min(59999, Math.floor(seconds * 100));
  return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`;
};

export function createLapTimer() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  function shape(points, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }
  /** 数字の並びを、右端 right・上 top から描く。lit でなければ、消えている線だけ */
  function number(text, right, top, h, color, lit = true) {
    const w = h * 0.54;
    const t = h * 0.125;
    const step = w + h * 0.13;
    const dot = h * 0.24;
    const width = [...text].reduce((s, c) => s + (c === ':' || c === '.' ? dot : step), 0) - h * 0.13;
    const seg = segments(w, h, t);
    ctx.save();
    // 少し右へ傾けた数字
    ctx.transform(1, 0, -0.10, 1, right - width + h * 0.05, top);
    let x = 0;
    const draw = (path, on) => {
      ctx.shadowBlur = on ? h * 0.13 : 0;
      ctx.shadowColor = color;
      shape(path.map(([px, py]) => [px + x, py]), on ? color : OFF);
    };
    const r = t * 0.52;
    const square = (y) => [[h * 0.055 - r, y - r], [h * 0.055 + r, y - r], [h * 0.055 + r, y + r], [h * 0.055 - r, y + r]];
    for (const c of text) {
      if (c === ':') { draw(square(h * 0.32), lit); draw(square(h * 0.68), lit); x += dot; continue; }
      if (c === '.') { draw(square(h - r), lit); x += dot; continue; }
      const on = lit ? DIGITS[c] ?? '' : '';
      for (const k of 'abcdefg') if (!on.includes(k)) draw(seg[k], false);
      for (const k of on) draw(seg[k], true);
      x += step;
    }
    ctx.restore();
  }
  function label(text, x, y, size, color, align = 'left') {
    ctx.fillStyle = color;
    ctx.font = `bold ${size}px "Arial Narrow", Arial, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }

  let drawn = '';
  let wait = 0;
  let hold = 0;
  let held = null;       // { time, best }
  /**
   * @param {{ now: number|null, last: number|null, best: number|null, lap: number }} t 秒。まだ無いものは null
   */
  function draw(t) {
    const blink = held && Math.floor(hold * 5) % 2 === 1;
    const main = held ? held.time : t.now;
    const key = [format(main), blink, held?.best, format(t.last), format(t.best), t.lap].join('|');
    if (key === drawn) return;
    drawn = key;
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, W, H);
    const color = held ? (held.best ? COLORS.best : COLORS.last) : COLORS.now;
    label(held ? (held.best ? 'BEST LAP!' : 'LAP TIME') : 'LAP TIME', 34, 42, 38, held ? color : COLORS.label);
    label('LAP', W - 128, 42, 38, COLORS.label, 'right');
    number(String(Math.min(99, t.lap)).padStart(2, ' '), W - 34, 20, 46, COLORS.now);
    number(format(main), W - 30, 80, 190, color, !blink);
    ctx.fillStyle = 'rgba(143,163,181,0.35)';
    ctx.fillRect(28, 300, W - 56, 3);
    label('LAST', 34, 378, 34, COLORS.label);
    number(format(t.last), W / 2 - 20, 347, 62, COLORS.last);
    label('BEST', W / 2 + 18, 378, 34, COLORS.label);
    number(format(t.best), W - 30, 347, 62, COLORS.best);
    texture.needsUpdate = true;
  }

  // --- 掲示板の模型（表が +Z。原点は地面） ---
  const group = new THREE.Group();
  group.name = 'lapTimer';
  const dark = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.5, metalness: 0.3 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.35, metalness: 0.7 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xffc21a, roughness: 0.4 });
  const add = (geometry, material, x, y, z) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const wide = 0.95;
  const tall = (wide * H) / W;
  const y = 0.98;
  add(new RoundedBoxGeometry(wide + 0.08, tall + 0.08, 0.09, 3, 0.025), dark, 0, y, -0.055);
  add(new RoundedBoxGeometry(wide + 0.09, 0.016, 0.13, 2, 0.006), dark, 0, y + tall / 2 + 0.042, 0.01);      // ひさし
  add(new RoundedBoxGeometry(wide + 0.08, 0.02, 0.094, 2, 0.007), accent, 0, y - tall / 2 - 0.047, -0.055);
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.02, 0.02, y - tall / 2 - 0.035, 14), steel, s * 0.35, (y - tall / 2 - 0.035) / 2, -0.06);
    add(new THREE.CylinderGeometry(0.055, 0.06, 0.02, 20), steel, s * 0.35, 0.01, -0.06);
  }
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  screen.name = 'lapTimerScreen';
  screen.position.set(0, y, -0.006);
  group.add(screen);

  draw({ now: null, last: null, best: null, lap: 0 });
  return {
    group,
    canvas,
    /** 周を終えた。タイムをしばらく見せる */
    finishLap(time, best) { held = { time, best }; hold = 0; },
    /** はじめからに戻す（乗り直したとき） */
    reset() { held = null; wait = 0; },
    update(dt, t) {
      if (held) { hold += dt; if (hold > HOLD) held = null; }
      wait -= dt;
      if (wait > 0) return;
      wait = INTERVAL;
      draw(t);
    },
  };
}

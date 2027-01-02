import * as THREE from 'three';
import { girlName } from './girlname.js';
import { roundRect, UI, uiFont } from './uitheme.js';

/**
 * 女の子との会話（座って並んだとき・向かい合ったとき）。選ぶ形の会話。
 *
 * - 話題を 3 つ出す（その場所・夜かどうかに合うもの。さっき話したものは出さない）。選ぶとプレイヤーの言葉が出て、
 *   女の子が答える（声と吹き出し。台詞は voice.js の LINES の talk*）
 * - ときどき女の子のほうから聞いてくる（よく聞く子と、ひかえめな子がいる。girlpersonality.js の chat）。答えを 3 つから選ぶと、女の子が返事をする
 * - 4 つめはいつも「そろそろいこうか」（立つ。Esc と同じ）
 * - 選ばずにしばらく（子によって 18〜45 秒）たつと、女の子がひとりごとを言う（その場所の台詞）
 *
 * 選び方：PC は 1〜4 キーか、画面の下の札をクリック。パッドは十字キーの左・下・右で 1〜3。
 * VR は目の前の札をレーザーで指してトリガー（座っているあいだも、この札だけは指せる）。
 */

/** プレイヤーから聞く話題。where は出す場所（無ければどこでも）、night は夜だけ */
const TOPICS = [
  { id: 'today', q: 'きょう、なにしてた？', key: 'talkToday' },
  { id: 'food', q: '好きな食べものは？', key: 'talkFood' },
  { id: 'play', q: '好きな遊びは？', key: 'talkPlay' },
  { id: 'corgi', q: 'こむぎって、かわいいね', key: 'talkCorgi', smile: true },
  { id: 'thanks', q: 'いつもありがとう', key: 'talkThanks', smile: true },
  { id: 'sleepy', q: '眠くない？', key: 'talkSleepy' },
  { id: 'dream', q: '夢ってある？', key: 'talkDream' },
  { id: 'story', q: 'なにか話して', key: 'talkStory' },
  { id: 'hungry', q: 'おなかすいた？', key: 'talkHungry', where: ['house'] },
  { id: 'room', q: 'この部屋、好き？', key: 'talkRoom', where: ['house'] },
  { id: 'garden', q: 'いい庭だね', key: 'talkGarden', where: ['garden'] },
  { id: 'sea', q: '海、きれいだね', key: 'talkSea', where: ['beach'], smile: true },
  { id: 'swim', q: '泳ぐ？', key: 'talkSwim', where: ['beach'] },
  { id: 'stars', q: '星、きれいだね', key: 'talkStars', night: true, smile: true },
];

/** 女の子から聞いてくること。answers は [プレイヤーの答え, 女の子の返事の台詞, 笑う？] */
const ASKS = [
  { id: 'seaMountain', key: 'talkAskSeaMountain', answers: [['海', 'talkLikeSea', true], ['山', 'talkLikeMountain'], ['どっちも', 'talkLikeBoth', true]] },
  { id: 'next', key: 'talkAskNext', answers: [['テニス', 'talkNextTennis'], ['カート', 'talkNextKart'], ['観覧車', 'talkNextFerris', true]] },
  { id: 'me', key: 'talkAskMe', answers: [['かわいい', 'talkMeCute', true], ['いっしょだと楽しい', 'talkMeFun', true], ['ないしょ', 'talkMeSecret']] },
  { id: 'fun', key: 'talkAskFun', answers: [['楽しかった', 'talkFunYes', true], ['まあまあ', 'talkFunSoSo'], ['これから', 'talkFunLater']] },
  { id: 'sweet', key: 'talkAskSweet', answers: [['甘いもの', 'talkSweetYes', true], ['しょっぱいもの', 'talkSweetNo'], ['どっちも', 'talkSweetBoth']] },
];
const LEAVE = 'そろそろいこうか（立つ）';

export function createTalk({ voice = null, body = null, interactables = null, chat = { ask: 0.45, idle: 30 }, onAnswer = null }) {
  let picks = interactables;
  let active = false;
  let where = 'house';
  let night = false;
  let phase = 'off';          // off / wait（女の子が話し終えるのを待つ）/ choose（選ぶ）
  let waitFor = 0;
  let options = [];           // [{ text, key, smile }]
  let asking = null;          // 女の子が聞いていること
  let said = '';              // いまのプレイヤーの言葉
  let idleFor = 0;
  let turns = 0;
  let recent = [];
  let pending = null;         // 選んだあと、少しおいてから女の子が答える
  let onLeave = null;
  const log = [];

  // --- PC の札 ---
  let panel = null;
  function pcPanel() {
    if (panel || typeof document === 'undefined') return panel;
    panel = document.createElement('div');
    panel.id = 'talk';
    // 右下に小さく（真ん中に置くと、隣や向かいの女の子が隠れる）。見た目は style.css
    panel.style.display = 'none';
    document.body.appendChild(panel);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('click', (e) => {
      const b = e.target.closest?.('button[data-i]');
      if (b) choose(Number(b.dataset.i));
    });
    return panel;
  }

  // --- VR の札（目の前、胸の下あたり） ---
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (canvas) { canvas.width = 512; canvas.height = 288; }
  const tex = canvas ? new THREE.CanvasTexture(canvas) : null;
  if (tex) tex.colorSpace = THREE.SRGBColorSpace;
  const vrPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.225), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthTest: true }));
  vrPanel.name = 'talkPanel';
  vrPanel.visible = false;
  vrPanel.renderOrder = 5;
  vrPanel.userData.interactive = true;
  vrPanel.userData.seatedSelect = true;
  const ROW0 = 70;
  const ROW_H = 54;
  /** 札の上の uv にある行（0 から）。無ければ -1 */
  function rowAt(uv) {
    if (!uv || phase !== 'choose') return -1;
    const i = Math.floor(((1 - uv.y) * canvas.height - ROW0) / ROW_H);
    return i >= 0 && i <= options.length ? i : -1;
  }
  vrPanel.userData.onSelectHit = (hit) => {
    const i = vrPanel.visible ? rowAt(hit?.uv) : -1;
    return i >= 0 && choose(i);
  };
  // 指している行を明るくする（コントローラーごとに覚え、変わったときだけ描き直す）
  const hovers = new Map();
  vrPanel.userData.onHover = (hit, controller) => {
    const i = rowAt(hit?.uv);
    if ((hovers.get(controller) ?? -1) === i) return;
    hovers.set(controller, i);
    drawVr();
  };
  vrPanel.userData.onHoverEnd = (controller) => { if (hovers.delete(controller)) drawVr(); };
  function setVrPick(on) {
    if (!picks) return;
    const at = picks.indexOf(vrPanel);
    if (on && at < 0) picks.push(vrPanel);
    if (!on && at >= 0) picks.splice(at, 1);
  }

  function rows() { return [...options.map((o) => o.text), LEAVE]; }

  const headText = () => (said ? `あなた「${said}」` : (phase === 'choose' ? (asking ? `${girlName()}が聞いています` : 'なにを話す？') : '…'));

  function draw() {
    const list = phase === 'choose' ? rows() : [];
    const p = pcPanel();
    if (p) {
      // スマホには、キーの名前を出さない
      const touch = document.body.classList.contains('touch');
      p.hidden = !said && !list.length;   // 座ってすぐは、出すことがまだ無い
      p.innerHTML = `<div class="head">${headText()}</div>`
        + list.map((t, i) => `<button type="button" data-i="${i}"${i === list.length - 1 ? ' class="leave"' : ''}>${touch ? '' : `${i + 1}　`}${t}</button>`).join('')
        + (touch || !list.length ? '' : '<div class="keys">1〜4 キーか十字キーでも選べます</div>');
    }
    drawVr();
  }

  function drawVr() {
    if (!canvas) return;
    const list = phase === 'choose' ? rows() : [];
    const head = headText();
    const on = [...hovers.values()];
    const c = canvas.getContext('2d');
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = UI.panel;
    roundRect(c, 0, 0, canvas.width, canvas.height, 24);
    c.fill();
    c.fillStyle = UI.head;
    c.font = uiFont(26, true);
    c.textBaseline = 'middle';
    c.fillText(head.length > 18 ? `${head.slice(0, 18)}…` : head, 22, 38);
    list.forEach((t, i) => {
      const y = ROW0 + i * ROW_H;
      const last = i === list.length - 1;
      c.fillStyle = on.includes(i) ? UI.choiceHover : last ? '#3a4766' : UI.choice;
      roundRect(c, 14, y + 4, canvas.width - 28, 46, 12);
      c.fill();
      if (on.includes(i)) { c.strokeStyle = UI.text; c.lineWidth = 3; c.stroke(); }
      c.fillStyle = UI.text;
      c.font = uiFont(25, true);
      c.fillText(`${i + 1}  ${t}`, 30, y + 28);
    });
    tex.needsUpdate = true;
  }

  function fits(t) {
    if (t.where && !t.where.includes(where)) return false;
    if (t.night && !night) return false;
    return !recent.includes(t.id);
  }

  function offer() {
    said = '';
    asking = null;
    const asks = ASKS.filter((a) => !recent.includes(a.id));
    if (turns >= 1 && asks.length && Math.random() < chat.ask) {
      asking = asks[Math.floor(Math.random() * asks.length)];
      recent.push(asking.id);
      voice?.say(asking.key);
      options = asking.answers.map(([text, key, smile]) => ({ text, key, smile: Boolean(smile) }));
      log.push(`ask:${asking.id}`);
    } else {
      let pool = TOPICS.filter(fits);
      if (pool.length < 3) { recent = recent.slice(-2); pool = TOPICS.filter(fits); }
      // その場所だけの話題を先に
      pool.sort(() => Math.random() - 0.5);
      pool.sort((a, b) => (b.where || b.night ? 1 : 0) - (a.where || a.night ? 1 : 0));
      const pick = [pool[0], ...pool.slice(1).sort(() => Math.random() - 0.5)].slice(0, 3);
      options = pick.map((t) => ({ text: t.q, key: t.key, smile: Boolean(t.smile), id: t.id }));
    }
    if (recent.length > 8) recent = recent.slice(-8);
    phase = 'choose';
    idleFor = 0;
    draw();
  }

  /** i 番め（0 から）を選ぶ。最後（options の数）は「立つ」 */
  function choose(i) {
    if (!active || phase !== 'choose') return false;
    if (i === options.length) { log.push('leave'); onLeave?.(); return true; }
    const o = options[i];
    if (!o) return false;
    said = o.text;
    if (o.id) recent.push(o.id);
    log.push(`choose:${o.key}`);
    phase = 'wait';
    pending = { key: o.key, smile: o.smile, in: 0.6 };
    waitFor = 2.2;
    turns++;
    draw();
    return true;
  }

  function update(dt) {
    if (!active) return;
    if (pending) {
      pending.in -= dt;
      if (pending.in <= 0) {
        voice?.say(pending.key);
        onAnswer?.(pending.key, Boolean(pending.smile));
        if (pending.smile) body?.smile?.(2.5, 1);
        pending = null;
      }
      return;
    }
    if (phase === 'wait') {
      waitFor -= dt;
      // 声が止まらないときも、8 秒で次へ
      if (waitFor <= 0 && (!voice?.speaking || waitFor < -8)) offer();
    } else if (phase === 'choose') {
      idleFor += dt;
      if (idleFor > chat.idle) {
        idleFor = 0;
        voice?.say(where === 'beach' ? 'talkIdleBeach' : 'talkIdle');
      }
    }
  }

  /** 座って話しはじめる（女の子が座ったとき）。VR の札は、目 eye の前（向き yaw）に置く */
  function open(opts) {
    where = opts.where;
    night = Boolean(opts.night);
    active = true;
    turns = 0;
    said = '';
    pending = null;
    phase = 'wait';
    waitFor = 2.0;
    const p = pcPanel();
    if (p && !opts.xr) p.style.display = '';
    draw();
  }
  /** VR の札を置く（毎フレーム。頭の前、下のほう） */
  function placeVr(eye, yaw, xr) {
    if (xr && panel) panel.style.display = 'none';
    // 選ぶときだけ出す（女の子が話しているあいだは、吹き出しと声だけ）
    const show = active && xr && phase === 'choose';
    vrPanel.visible = show;
    setVrPick(show);
    if (!xr && panel && active) panel.style.display = '';   // VR を出たら PC の札に戻す
    if (!show) return;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    // 目から 55cm 前・34cm 下（首を 30° ほど下へ向けると見える。食卓の上面より上）
    vrPanel.position.set(eye.x + fx * 0.55, eye.y - 0.34, eye.z + fz * 0.55);
    vrPanel.lookAt(eye.x, eye.y, eye.z);
  }
  function close() {
    if (!active) return;
    active = false;
    phase = 'off';
    options = [];
    pending = null;
    vrPanel.visible = false;
    setVrPick(false);
    if (panel) panel.style.display = 'none';
  }

  // PC のキー（1〜4）。パッドの十字キーは gamepad.js が Digit1〜3 のキーにする
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (!active || e.repeat) return;
      const m = /^Digit([1-4])$/.exec(e.code);
      if (m) choose(Number(m[1]) - 1);
    });
  }

  return {
    open,
    close,
    update,
    choose,
    placeVr,
    vrPanel,
    set onLeave(fn) { onLeave = fn; },
    /** VR のレーザーで指せる物の表（world.interactables）。札を出しているあいだだけ入れる */
    set interactables(list) { picks = list; },
    get active() { return active; },
    get phase() { return phase; },
    get options() { return rows(); },
    get asking() { return asking?.id ?? null; },
    get log() { return log; },
  };
}

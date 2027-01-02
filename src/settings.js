import { comfort, saveComfort } from './comfort.js';

/**
 * 設定の画面（PC・スマホ）。開始画面の「⚙ 設定」から開く。
 *
 * 中身は VR の中のメニュー（vrmenu.js）と同じ設定値を使う。どちらで変えても、もう片方に出る。
 * 「座って遊ぶ」は、ヘッドセットをかぶった頭の高さを測って決めるので、VR のメニューだけに置く。
 */

const VOLUMES = [['music', 'BGM'], ['voice', '声'], ['sfx', '効果音'], ['ambience', '環境音']];
const THEMES = [['day', '昼'], ['sunset', '夕方'], ['night', '夜']];

/** 開いている設定の画面（無ければ null） */
let opened = null;
// 開いているあいだ、キーをゲーム（歩く・乗る・時間帯など）へ渡さない。ほかの受け手より先に受けるため、読み込んだときに登録する。
// つまみを矢印で動かすなどのブラウザの動きは止まらない。離した知らせ（keyup）は通す（押したまま開いたキーが残らないように）
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (!opened) return;
    e.stopImmediatePropagation();
    if (e.code === 'Escape') { e.preventDefault(); opened.close(); }
  }, true);
}

/**
 * @param {object} o
 * @param {{ music: number, voice: number, sfx: number, ambience: number }} o.levels いまの音量（0〜1。vrmenu.js の levels）
 * @param {(name: string, level: number) => void} o.setLevel 音量を変えて覚える
 * @param {() => boolean} o.silent 全部の音を消しているか
 * @param {(on: boolean) => void} o.setSilent 全部の音を消す・戻す（覚える）
 * @param {() => string} o.theme いまの時間帯
 * @param {(key: string) => void} o.setTheme 時間帯を変える
 * @param {() => void} [o.resetFriendship] いまの女の子との仲（思い出ボードのハート）を、はじめからにする
 */
export function createSettings({ levels, setLevel, silent, setSilent, theme, setTheme, resetFriendship = null }) {
  const el = document.createElement('dialog');
  el.id = 'settings-screen';
  el.setAttribute('aria-labelledby', 'settings-title');
  const choices = (name, list) => list.map(([value, label]) => `<label><input type="radio" name="set-${name}" value="${value}"><span>${label}</span></label>`).join('');
  const group = (name, label, list) => `<div class="row" role="radiogroup" aria-label="${label}"><span class="name">${label}</span><span class="choices">${choices(name, list)}</span></div>`;
  el.innerHTML = `
    <div class="head"><h2 id="settings-title">設定</h2><button type="button" class="close" aria-label="閉じる">×</button></div>
    <h3>音量</h3>
    ${VOLUMES.map(([name, label]) => `<label class="row"><span class="name">${label}</span><input type="range" min="0" max="100" step="10" data-level="${name}"><output></output></label>`).join('')}
    ${group('silent', 'すべての音を消す', [['on', '入'], ['off', '切']])}
    <h3>景色</h3>
    ${group('theme', '時間帯', THEMES)}
    <h3>遊びやすさ</h3>
    ${group('coaster', 'コースター', [['gentle', 'やさしい'], ['full', '宙返りあり']])}
    <p class="note" data-reload hidden>コースターは、ページを読み込み直すと変わります。<button type="button" class="reload">読み込み直す</button></p>
    ${group('turn', 'VR の旋回', [['snap', '30° ずつ'], ['smooth', 'なめらか']])}
    ${group('vignette', 'VR の視野しぼり（酔い止め）', [['on', '入'], ['off', '切']])}
    <h3>女の子</h3>
    <div class="row"><span class="name">思い出ボードのハート</span><button type="button" class="reload" data-friend>はじめからにする</button></div>
    <p class="note">「座って遊ぶ」は頭の高さを測って決めるので、VR の中のメニュー（左手の Y）で変えられます。時間帯のほかは、このブラウザに覚えます。</p>`;
  document.body.appendChild(el);

  const builtCoaster = comfort.coaster;   // いまの線路を作ったときの設定
  const check = (name, value) => { const input = el.querySelector(`input[name="set-${name}"][value="${value}"]`); if (input) input.checked = true; };
  const showLevel = (input) => { input.nextElementSibling.textContent = `${input.value}%`; };
  const showReload = () => { el.querySelector('[data-reload]').hidden = comfort.coaster === builtCoaster; };
  function refresh() {
    friend.disabled = false;
    delete friend.dataset.sure;
    friend.textContent = 'はじめからにする';
    for (const input of el.querySelectorAll('[data-level]')) { input.value = Math.round(levels[input.dataset.level] * 100); showLevel(input); }
    check('silent', silent() ? 'on' : 'off');
    check('theme', theme());
    check('coaster', comfort.coaster);
    check('turn', comfort.turn);
    check('vignette', comfort.vignette ? 'on' : 'off');
    showReload();
  }

  el.addEventListener('input', (e) => {
    const input = e.target;
    if (input.dataset.level) { setLevel(input.dataset.level, Number(input.value) / 100); showLevel(input); return; }
    if (input.name === 'set-silent') { setSilent(input.value === 'on'); return; }
    if (input.name === 'set-theme') { setTheme(input.value); return; }
    if (input.name === 'set-coaster') comfort.coaster = input.value;
    if (input.name === 'set-turn') comfort.turn = input.value;
    if (input.name === 'set-vignette') comfort.vignette = input.value === 'on';
    saveComfort();
    showReload();
  });
  el.querySelector('[data-reload] .reload').addEventListener('click', () => location.reload());
  const friend = el.querySelector('[data-friend]');
  friend.addEventListener('click', () => {
    // 取り消せないので、もう一度押して確かめる
    if (friend.dataset.sure) { resetFriendship?.(); friend.textContent = 'はじめからにしました'; friend.disabled = true; delete friend.dataset.sure; return; }
    friend.dataset.sure = '1';
    friend.textContent = '戻せません。もう一度押すと消します';
  });
  el.querySelector('.close').addEventListener('click', () => el.close());
  // 画面の外側（暗い所）を押しても閉じる
  el.addEventListener('click', (e) => { if (e.target === el) { const r = el.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) el.close(); } });
  el.addEventListener('close', () => { opened = null; });

  return {
    open() {
      if (el.open) return;
      refresh();
      el.showModal();
      opened = el;
    },
    close() { if (el.open) el.close(); },
    get isOpen() { return el.open; },
  };
}

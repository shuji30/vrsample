import { bindDialog } from './dialog.js';

/**
 * 開始画面から開く「遊べること」「操作のしかた」「おまけ・クレジット」の画面（中身は index.html）。
 *
 * 読み込みが済む前でも読める。「ここへ行く」だけは、世界ができてから押せるようにする（onGo を渡したとき）。
 */
export function createScreens({ touch = false } = {}) {
  const screens = {};
  for (const id of ['plays-screen', 'help-screen', 'credits-screen']) {
    const el = document.getElementById(id);
    if (el) screens[id] = bindDialog(el);
  }
  for (const button of document.querySelectorAll('[data-open]')) button.addEventListener('click', () => screens[button.dataset.open]?.open());

  // 操作のしかた：いまの端末のものから見せる
  const help = document.getElementById('help-screen');
  const tabs = [...(help?.querySelectorAll('[data-tab]') ?? [])];
  function showTab(name) {
    for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.tab === name));
    for (const p of help?.querySelectorAll('[data-panel]') ?? []) p.hidden = p.dataset.panel !== name;
  }
  for (const t of tabs) t.addEventListener('click', () => showTab(t.dataset.tab));
  showTab(touch ? 'touch' : 'pc');

  let onGo = null;
  const plays = document.getElementById('plays-screen');
  plays?.addEventListener('click', (e) => {
    const key = e.target.closest?.('[data-go]')?.dataset.go;
    if (key) onGo?.(key);
  });
  return {
    /** 「ここへ行く」を押したときに呼ぶ（行き先のキー） */
    set onGo(fn) {
      onGo = fn;
      for (const b of plays?.querySelectorAll('[data-go]') ?? []) b.disabled = !fn;
    },
  };
}

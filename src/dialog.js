/**
 * 画面いっぱいに重ねる画面（設定・遊べること・操作のしかた・クレジット・マップ）の共通の動き。
 *
 * - 開いているあいだ、キーをゲーム（歩く・乗る・時間帯など）へ渡さない。ほかの受け手より先に受けるため、読み込んだときに
 *   登録する。つまみを矢印で動かすなどのブラウザの動きは止まらない。離した知らせ（keyup）は通す（押したまま開いたキーが残らないように）
 * - Esc・×・外側の暗い所で閉じる
 */
const open = [];

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    const top = open.at(-1);
    if (top) {
      e.stopImmediatePropagation();
      if (e.code === 'Escape' || (top.closeKey && e.code === top.closeKey && !e.repeat)) { e.preventDefault(); top.el.close(); }
      return;
    }
    // 開始画面などのボタンを Tab で選んでいるとき、スペースや Enter をゲーム（座る・乗るなど）に取られないように
    if (['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)
      && e.target?.closest?.('#overlay, #wheel-panel')) e.stopImmediatePropagation();
  }, true);
}

/** ゲームに戻るときに、押したボタンの選択を外す（残っていると、次のスペースでそのボタンがまた押される） */
export function releaseFocus() {
  const el = document.activeElement;
  if (el && el !== document.body) el.blur();
}

/** <dialog> に共通の動きを付ける。closeKey は、開くのと同じキーで閉じたいとき */
export function bindDialog(el, { onOpen = null, onClose = null, closeKey = null } = {}) {
  const entry = { el, closeKey };
  el.classList.add('ui-dialog');
  el.addEventListener('click', (e) => {
    if (e.target.closest('.close')) { el.close(); return; }
    if (e.target !== el) return;
    const r = el.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) el.close();
  });
  el.addEventListener('close', () => {
    const at = open.indexOf(entry);
    if (at >= 0) open.splice(at, 1);
    onClose?.();
    if (document.getElementById('overlay')?.classList.contains('closed')) releaseFocus();
  });
  return {
    open() {
      if (el.open) return;
      onOpen?.();
      el.showModal();
      open.push(entry);
    },
    close() { if (el.open) el.close(); },
    get isOpen() { return el.open; },
  };
}

/** 開いている画面を全部閉じる（VR に入るとき・遊びへ移るとき） */
export function closeDialogs() {
  for (const entry of [...open]) entry.el.close();
}

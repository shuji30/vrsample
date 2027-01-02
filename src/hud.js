/**
 * 画面に重ねる札の置き場所（PC・スマホ）。
 *
 * 遊びの側は「出す中身」だけを渡す。どこに・どんな色で・どの重なりの順で出すかは、ここと style.css で決める
 * （以前は遊びごとに位置と色と z-index を書いていて、札どうしや、スマホのボタンと重なっていた）。
 *
 *   hudCard(id)      … 遊びの札（得点・周回・速さ・水深）。右上。スマホの縦では「やめる」の下
 *   toast(text)      … 短い知らせ。上の中央に出て、数秒で消える
 *   createKeyHints() … PC の操作の説明。画面の下の中央。乗った直後に全部を出し、少したつと要るものだけに縮める
 *
 * VR の最中は、どれも見えない（style.css の body.xr-presenting）。
 */
const hasDom = typeof document !== 'undefined';

/** 置き場所の入れ物。最初に使うときに作る */
const regions = {};
function region(id) {
  if (!regions[id]) {
    regions[id] = document.createElement('div');
    regions[id].id = id;
    document.body.appendChild(regions[id]);
  }
  return regions[id];
}

/** 遊びの札を 1 枚作る。はじめは隠れている。出す・隠すは style.display（'' / 'none'）で */
export function hudCard(id) {
  if (!hasDom) return null;
  const el = document.createElement('div');
  el.id = id;
  el.className = 'hud-card';
  el.style.display = 'none';
  region('hud-cards').appendChild(el);
  return el;
}

let toastEl = null;
let toastTimer = 0;
/** 短い知らせ。前の知らせが残っていれば入れ替える */
export function toast(text, { ms = 6000, error = false } = {}) {
  if (!hasDom) return;
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.id = 'toast';
    toastEl.setAttribute('role', 'status');
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = text;
  toastEl.classList.toggle('error', error);
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms);
}

/** 乗った直後に、操作を全部見せておく長さ（秒） */
const FULL_TIME = 10;

/**
 * PC の操作の説明。set に渡す items は [{ keys: ['W', 'S'], label: '進む・止まる', keep?: true }]。
 * context（いま何をしているか）が変わると全部を出し、FULL_TIME 秒たつと keep の付いたものだけにする。
 */
export function createKeyHints() {
  const el = document.createElement('div');
  el.id = 'action-hint';
  document.body.appendChild(el);
  let context = null;
  let left = 0;
  let shown = '';
  return {
    el,
    /** @param {string} name いまの状況の名前 @param {object[]} items 出す操作 @param {number} dt 前に呼んでからの秒 */
    set(name, items, dt = 0) {
      if (name !== context) { context = name; left = FULL_TIME; } else left -= dt;
      const list = left > 0 ? items : items.filter((i) => i.keep);
      const key = JSON.stringify(list);
      if (key === shown) return;
      shown = key;
      el.replaceChildren(...list.map(({ keys, label }) => {
        const item = document.createElement('span');
        item.className = 'hint';
        for (const k of keys) { const kbd = document.createElement('kbd'); kbd.textContent = k; item.append(kbd); }
        item.append(label);
        return item;
      }));
      el.style.display = list.length ? 'flex' : 'none';
    },
    /** 検証用：いま出ている文 */
    get text() { return el.style.display === 'flex' ? el.textContent : ''; },
  };
}

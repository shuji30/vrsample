/**
 * UI の色と字の決まり（VR の板など、canvas に描くもの用）。
 *
 * PC・スマホの画面（DOM）は style.css の先頭の変数を使う。canvas には CSS が効かないので、同じ色をここにも置く。
 * 片方を変えたら、もう片方も合わせる。
 */
export const UI = {
  panel: 'rgba(16, 24, 48, 0.94)',
  line: 'rgba(143, 220, 255, 0.5)',
  row: 'rgba(255, 255, 255, 0.08)',
  rowHover: 'rgba(95, 200, 255, 0.42)',
  choice: '#2f6fb0',
  choiceHover: '#4a97e0',
  text: '#e8ecf8',
  head: '#bfe8ff',
  sub: '#a9b9d9',
  accent: '#5fc8ff',
  warn: '#ffcf8a',
  danger: '#ffb0a8',
};

/** canvas の字の指定 */
export const uiFont = (px, bold = false) => `${bold ? 'bold ' : ''}${px}px system-ui, sans-serif`;

/** 角の丸い箱の道を作る（塗る・線を引くのは呼ぶ側） */
export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

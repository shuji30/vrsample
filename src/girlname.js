/** 女の子の呼び名（スコア表・案内・会話の見出しなど） */
export function girlName() { return '女の子'; }

/** innerHTML に入れるとき用 */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

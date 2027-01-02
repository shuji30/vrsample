import * as THREE from 'three';

/**
 * 空中に出す文字の板（VR でも読める。いつも手前に描き、こちらを向く）。1 行目は color、2 行目からは白
 * @param {number} w 画像の幅（px）  @param {number} h 画像の高さ（px）  @param {number} height 板の高さ（m）
 */
export function textPlane(w, h, height) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  sprite.scale.set(height * w / h, height, 1);
  sprite.renderOrder = 20;
  sprite.visible = false;
  let shown = null;
  return {
    sprite,
    /** bar（0〜1）を渡すと、下に力のゲージを描く */
    write(lines, { color = '#ffffff', box = false, bar = null } = {}) {
      const key = JSON.stringify([lines, color, bar]);
      if (key === shown) return;
      shown = key;
      const c = canvas.getContext('2d');
      c.clearRect(0, 0, w, h);
      if (box) { c.fillStyle = 'rgba(0,40,60,0.6)'; c.beginPath(); c.roundRect(4, 4, w - 8, h - 8, 24); c.fill(); }
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      const size = Math.min(h * 0.62, (h / lines.length) * 0.66);
      lines.forEach((line, i) => {
        c.font = `bold ${Math.round(i === 0 ? size : size * 0.8)}px system-ui, sans-serif`;
        const y = h * (i + 0.5) / lines.length;
        c.lineWidth = size * 0.16;
        c.strokeStyle = 'rgba(0,45,70,0.85)';
        c.strokeText(line, w / 2, y, w - 24);
        c.fillStyle = i === 0 ? color : '#ffffff';
        c.fillText(line, w / 2, y, w - 24);
      });
      if (bar !== null) {
        c.fillStyle = 'rgba(0,0,0,0.55)';
        c.fillRect(24, h - 26, w - 48, 14);
        c.fillStyle = bar > 0.8 ? '#ff5a3a' : '#ffd24a';
        c.fillRect(24, h - 26, (w - 48) * bar, 14);
      }
      texture.needsUpdate = true;
    },
  };
}

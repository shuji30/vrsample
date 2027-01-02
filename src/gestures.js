import * as THREE from 'three';

/**
 * 仲の良さ（friendship.js）で変わる、女の子のしぐさ。段階ごとのせりふ（girlpersonality.js の bond）を持つ子だけ。
 *
 *   段階 2 から … 離れていて、また会えたときに手を振る
 *   段階ごと    … 目を合わせている長さと、次に合わせるまでの間
 *   上がったとき … ひとこと言って、手を振る。遊びの最中なら、終わるまで待つ
 */

/** 段階ごとの、目を合わせる長さと、離しているあいだの長さの倍率 */
const GAZE = [null, { hold: 0.75, rest: 1.25 }, { hold: 1, rest: 1 }, { hold: 1.2, rest: 0.8 }, { hold: 1.45, rest: 0.65 }, { hold: 1.7, rest: 0.5 }];
/** 手を振る距離（m）。近すぎると、手を振るより声をかけるほうが自然 */
const WAVE = { near: 1.6, far: 9, away: 11, seconds: 2.4, gap: 60 };

/**
 * @param {object} o
 * @param {object} o.body character.body
 * @param {THREE.Camera} o.camera
 * @param {object|null} o.voice
 * @param {ReturnType<import('./friendship.js').createFriendship>} o.friendship
 * @param {boolean} o.bonded 段階ごとのせりふを持つ子か
 * @param {(a: THREE.Vector3, b: THREE.Vector3) => boolean} o.sees あいだに壁が無いか
 */
export function createGestures({ body, camera, voice, friendship, bonded, sees }) {
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  let apart = true;          // 離れていた（読み込んだ直後も、会ったばかりとして扱う）
  let wait = 2;              // 手を振れるまでの秒
  let rising = 0;            // 上がったばかりの段階（まだ知らせていない）
  const applyGaze = () => { if (bonded) body.setCloseness(GAZE[friendship.level]); };
  applyGaze();
  friendship.onLevelUp((level) => { rising = level; applyGaze(); });

  return {
    applyGaze,
    /** @param {string|null} play いまの遊び（plays.js の currentPlay） */
    update(dt, play) {
      if (!body.loaded) return;
      wait = Math.max(0, wait - dt);
      camera.getWorldPosition(eye);
      const dx = eye.x - body.position.x;
      const dz = eye.z - body.position.z;
      const distance = Math.hypot(dx, dz);
      const seen = distance < WAVE.away && Math.abs(eye.y - body.position.y) < 4 && sees(eye, body.position);
      if (distance < 4 && seen) friendship.visit();
      const resting = !play || play === 'catch' || play === 'seat';

      if (rising && resting && distance < 8 && seen && !voice?.busy) {
        const level = rising;
        rising = 0;
        body.emote('ureshii', 3.2);
        if (bonded) {
          voice?.say('bondUp', { level });
          if (body.wave(WAVE.seconds)) { apart = false; wait = WAVE.gap; }
        }
        return;
      }
      if (!seen) { apart = true; return; }
      if (!bonded || friendship.level < 2 || !apart || wait > 0 || !resting || play === 'seat') return;
      if (distance < WAVE.near) { apart = false; return; }
      if (distance > WAVE.far) return;
      // プレイヤーがこちらを見ているときだけ（背中に向かって振っても、気づかれない）
      camera.getWorldDirection(look);
      if (-(look.x * dx + look.z * dz) / distance < 0.5) return;
      if (!body.wave(WAVE.seconds)) return;
      apart = false;
      wait = WAVE.gap;
      body.emote('ureshii', 3);
      voice?.say('greet', { chance: 0.8 });
    },
  };
}

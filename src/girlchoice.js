/**
 * 女の子の見た目（モデル）の選択。説明画面（I キー）の「女の子の見た目」で選ぶ。
 *
 * - 選んだものはこのブラウザに覚えておく（localStorage）。覚えられない環境では、既定のモデルになる
 * - モデルは起動のときに 1 回だけ読むので、選び直したらページを読み込み直す（main.js）
 * - ?model=swim のように URL でも渡せる（覚えている選択より先に使う。覚え直しはしない）
 * - ?vrm=…（好きな VRM のファイル）と ?girl=original（コードで作るモデル）は、この選択より先に効く（main.js）
 *
 * swim と street は、Blender で作った自前のモデル（VRM 1.0）。元データと作り方は vrgame2 の blender/girl/。
 * onepiece も Blender で作った自前のモデル。元データと作り方は、このリポジトリの blender/girl-onepiece/。
 * onepiece2 は onepiece を写して作った 5 人目（白いレースのワンピース・昭和のアイドル風）。元データと作り方は、このリポジトリの blender/girl-onepiece2/。
 * dress は onepiece を写して作った 6 人目（深い紫のロングドレスとレースの袖）。元データと作り方は、このリポジトリの blender/girl-dress/。
 * knit は、観覧車に乗ると風で前髪がめくれて眉が見える（hairwind.js。前髪が毛束ごとに分かれているのはこの子だけ）。作り方は blender/girl-knit/。
 * blouse は dress の着せ替え（白いレース柄のブラウスとグレーのミニ、低いまとめ髪）。作り方は blender/girl-blouse/。
 */

/** 選ぶ画面に並ぶ順。サーキット（GT3）の 1 周が速い順（53.7〜58.7 秒。girlpersonality.js の gt3 を変えたら、並びも見直す） */
export const GIRL_MODELS = [
  { id: 'dress', label: 'ドレスコーデ', url: './models/girl-dress.vrm' },
  { id: 'blouse', label: 'ブラウスコーデ', url: './models/girl-blouse.vrm' },
  { id: 'street', label: 'ストリートコーデ', url: './models/girl-street.vrm' },
  { id: 'swim', label: '水着コーデ', url: './models/girl-swim.vrm' },
  { id: 'onepiece', label: '花柄ワンピース', url: './models/girl-onepiece.vrm' },
  { id: 'knit', label: 'ニットコーデ', url: './models/girl-knit.vrm' },
  { id: 'onepiece2', label: '白ワンピース', url: './models/girl-onepiece2.vrm' },
];
/**
 * 既定は花柄ワンピース（ROADMAP C1）。Blender で作った自前のモデルで、利用条件が売り物に使える設定（商用可）。
 * ニットコーデ（knit）は前の既定。一度外したが、顔と髪を作り直して選べるように戻した（2026-12-31）。既定は花柄ワンピースのまま。
 * もとの女の子（VRoid で作ったもの。id は classic）は、選べないようにした（2026-12-31）。覚えていた人には既定の子が出る
 */
export const DEFAULT_GIRL_MODEL = 'onepiece';
const KEY = 'vrsample.girlModel';

const known = (id) => GIRL_MODELS.some((m) => m.id === id);

/** いま選ばれているモデルの id */
export function girlModelId() {
  try {
    const fromUrl = new URLSearchParams(location.search).get('model');
    if (known(fromUrl)) return fromUrl;
  } catch { /* URL が読めなければ覚えている選択へ */ }
  try {
    const saved = localStorage.getItem(KEY);
    if (known(saved)) return saved;
  } catch { /* 覚えていない */ }
  return DEFAULT_GIRL_MODEL;
}

/**
 * 女の子ごとの、はじめの声。V キーで選び直した人には、選んだほうを使う。
 * 声のファイルは voices/<id>/ にあり、scripts/voicevox.mjs --girl <id>（全員なら --girl all）で、この表のとおりに作る。
 *   speaker：VOICEVOX の声の番号
 *   speed・intonation：話す速さと抑揚。声ごとに元の速さが違うので、性格に合う速さへそろえる
 */
export const GIRL_VOICES = {
  onepiece: { speaker: 4, speed: 1.15, intonation: 1.15 },    // 四国めたん（セクシー）
  onepiece2: { speaker: 10, speed: 1.0, intonation: 1.1 },    // 雨晴はう（ノーマル）
  dress: { speaker: 16, speed: 1.35, intonation: 1.25 },      // 九州そら（ノーマル）
  blouse: { speaker: 14, speed: 0.98, intonation: 1.0 },      // 冥鳴ひまり（ノーマル）
  knit: { speaker: 0, speed: 1.0, intonation: 1.0 },          // 四国めたん（あまあま）
  swim: { speaker: 46, speed: 1.3, intonation: 1.35 },        // 小夜/SAYO（ノーマル）
  street: { speaker: 9, speed: 1.08, intonation: 1.25 },      // 波音リツ（ノーマル）
};
export const girlVoice = (id = girlModelId()) => ({ clips: `voices/${id}/manifest.json`, tone: 1 });

/** いま選ばれているモデルのファイル */
export function girlModelUrl(version = '') {
  // 版を付けて読む：モデルを作り直しても名前が同じだと、ブラウザが覚えている古いファイルが出てしまう
  const url = GIRL_MODELS.find((m) => m.id === girlModelId()).url;
  return version ? `${url}?v=${encodeURIComponent(version)}` : url;
}

/** 選び直す。覚えられたら true（覚えられないと、読み込み直しても元に戻る） */
export function setGirlModel(id) {
  if (!known(id)) return false;
  try { localStorage.setItem(KEY, id); return true; } catch { return false; }
}

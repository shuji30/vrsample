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

export const GIRL_MODELS = [
  { id: 'onepiece', label: 'ワンピースコーデ', url: './models/girl-onepiece.vrm' },
  { id: 'onepiece2', label: 'ワンピースコーデ 2', url: './models/girl-onepiece2.vrm' },
  { id: 'dress', label: 'ドレスコーデ', url: './models/girl-dress.vrm' },
  { id: 'blouse', label: 'ブラウスコーデ', url: './models/girl-blouse.vrm' },
  { id: 'knit', label: 'ニットコーデ', url: './models/girl-knit.vrm' },
  { id: 'swim', label: '水着コーデ', url: './models/girl-swim.vrm' },
  { id: 'street', label: 'ストリートコーデ', url: './models/girl-street.vrm' },
  { id: 'classic', label: 'もとの女の子（試作・売り物には使えない）', url: './models/character.vrm' },
];
/**
 * 既定はワンピースコーデ（ROADMAP C1）。Blender で作った自前のモデルで、利用条件が売り物に使える設定（商用可）。
 * ニットコーデ（knit）は前の既定。一度外したが、顔と髪を作り直して選べるように戻した（2026-12-31）。既定はワンピースコーデのまま。
 * もとの女の子（VRoid で作ったもの）は「個人・非営利のみ」なので、既定にしない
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
 *   clips：その子の声のファイル（scripts/voicevox.mjs --speaker 番号 --out voices/<id> で作る）。省くと共通の声（voices/voicevox）
 *   tone ：声の高さと話す速さの倍率。共通の声を使う子を聞き分けられるようにする。自分の声のファイルを作ったら 1 に戻す
 */
const GIRL_VOICES = {
  onepiece: { tone: 1 },
  onepiece2: { tone: 1.05 },
  dress: { tone: 0.92 },
  blouse: { tone: 0.96 },
  knit: { tone: 0.97 },
  swim: { tone: 1.08 },
  street: { tone: 0.94 },
};
export const girlVoice = (id = girlModelId()) => ({ clips: 'voices/voicevox/manifest.json', tone: 1, ...GIRL_VOICES[id] });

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

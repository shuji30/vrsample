# アセットコルサ用の mod と変換ツール

このゲームの GT サーキットと GTカーを、アセットコルサの mod にしたものと、その書き出しツールです。

## できあがった mod

- `mod/futari-gt-circuit.zip`：コース
- `mod/futari-gt-car.zip`：車とドライバー（エンジン音は入っていません。下の「ゲームに入れる」で割り当てます）

ゲームの開始画面の「おまけ」からもダウンロードできます（`index.html`。zip の名前を変えるときは、そこも直します）。

アセットコルサを閉じてから zip を開き、中の `content` フォルダーを、アセットコルサのフォルダーへ重ねてコピーします。

## 変換ツール

| フォルダー | 書き出すもの | ゲーム内の名前 |
|---|---|---|
| `track/` | コース `gt_circuit` | 二人の休日 GTサーキット |
| `car/` | 車 `vr_gt3` と、ドライバー（ドレスコーデの女の子）`vr_dress_girl` | 二人の休日 GTカー |

## 必要なもの

- Node.js と Google Chrome。Chrome が標準の場所にないときは、環境変数 `CHROME` に chrome.exe の場所を入れます
- `npm install`（車のほうが `node_modules/three` を使います）
- アセットコルサ（書き出すだけなら不要）。標準では `D:\SteamLibrary\steamapps\common\assettocorsa` を見ます。
  ほかの場所にあるときは、環境変数 `AC_ROOT` に入れます

## 書き出す

```bash
npm run ac:track     # → ac/track/out/content/tracks/gt_circuit/
npm run ac:car       # → ac/car/out/content/cars/vr_gt3/ と ac/car/out/content/driver/
```

確認用の絵は、それぞれの `check/` に出ます。`out/` と `check/` は git に入れません。
車のフォルダー名 `vr_gt3` は、ゲームが車を見分ける ID です。変えると別の車として増え、割り当てた音も外れるので、そのままにしています。
書き出し直したものを配るときは、`out/` の中の `content` を zip にして、`mod/` の zip と入れ替えます。
書き出しは、ゲームのフォルダーには触りません。

## ゲームに入れる

アセットコルサを閉じてから、`out/` の中の `content` フォルダーを、アセットコルサのフォルダーへ重ねてコピーします。

エンジン音は、車を入れたあとで、ゲームに入っている車の音を割り当てます（ゲームのフォルダーの `vr_gt3/sfx` に書き込みます）。

```bash
node ac/car/add-sound.mjs                       # ks_porsche_911_gt3_r_2016 の音
node ac/car/add-sound.mjs --from <車のフォルダー名>
```

**音のファイルは元の車の権利物です。mod を人に配るときは、`sfx` フォルダーを含めないでください。**

## 検査

書き出したあとに使います。どれも読むだけです。

```bash
node ac/track/fia.mjs       # コースを国際基準（FIA 付則 O）の項目ごとに測る
node ac/track/boards.mjs    # 看板とガードレールのずれ
node ac/car/compare.mjs     # 車の数値を、ゲームに入っているほかの車と見比べる
```

## 直すときの注意

- **コース**：ゲーム本体の `src/circuit.js` を変えても、AC のコースは変わりません。
  本体のコースは、この AC 版に合わせて書き直したものです。AC 版は、その前の形（`track/base/` の 3 ファイル）を読み、
  `track/build.mjs`（大きさ・橋）、`track/smooth.js`（中心線）、`track/page.js`（路面・逃げ場・壁）で形を作ります。
  両方を変えたいときは、両方を直します。
- **コースの共通部分**：`src/karttrack.js`・`src/roaddata.js`・`src/waves.js` などは本体のものを読むので、変えると AC 版にも影響します。
- **車**：`src/cardynamics.js` の数値、`models/gt3.glb`、`models/girl-dress.vrm` を読むので、本体を変えて書き出し直せば AC 版にも入ります。

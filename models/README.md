# models/

キャラクター（VRM）を置く場所です。どのモデルを読むかは `src/girlchoice.js` が決めます
（既定は花柄ワンピース。開始画面の「女の子」で選べる）。モデルが無ければ**キャラクターだけ出ない**まま
部屋はそのまま動きます。モデルが仕様を満たすかは `node scripts/vrm-audit.mjs models/*.vrm` で調べられます。

```
models/girl-knit.vrm    Blender で作った自前のモデル・ニットコーデ（VRM 1.0。観覧車で風が吹くと前髪がめくれる。作り方は blender/girl-knit/）
models/girl-swim.vrm    Blender で作った自前のモデル・水着コーデ（VRM 1.0）
models/girl-street.vrm  Blender で作った自前のモデル・ストリートコーデ（VRM 1.0）
models/girl-onepiece.vrm Blender で作った自前のモデル・花柄ワンピース（VRM 1.0。作り方は blender/girl-onepiece/。既定）
models/girl-onepiece2.vrm Blender で作った自前のモデル・白ワンピース（VRM 1.0。白いレースのワンピース・昭和のアイドル風。作り方は blender/girl-onepiece2/）
models/girl-dress.vrm   Blender で作った自前のモデル・ドレスコーデ（VRM 1.0。深い紫のミニドレスとレースの袖。作り方は blender/girl-dress/）
models/girl-blouse.vrm  Blender で作った自前のモデル・ブラウスコーデ（VRM 1.0。白いレース柄のブラウスとグレーのミニ、おだんご。作り方は blender/girl-blouse/）
models/corgi.glb        Blender で作った自前のモデル・コーギーの「こむぎ」（GLB。骨入り。作り方は blender/corgi/make_corgi_real.py）
models/horse.glb        Blender で作った自前のモデル・馬（GLB。骨入り。鞍・頭絡つき。毛色は src/horse.js が付ける。作り方は blender/horse/make_horse.py）
models/nature.glb       Blender で作った自前のモデル・木、岩、草花（GLB。作り方は blender/nature/make_nature.py。src/nature.js が読む）
models/sarusuberi.glb   Blender で作った自前のモデル・さるすべりの木（GLB。満開のピンク。作り方は blender/sarusuberi/）
models/gt3.glb          GT3 風のレースカー（架空の車。一から作った。作り方は blender/cars/build_gt3.py）
models/kart.glb         カート（架空。一から作った。作り方は blender/craft/build_kart.py。下の 6 つも同じ blender/craft/）
models/bike.glb         ポケバイ（build_bike.py）
models/jetski.glb       ジェットスキー（build_jetski.py）
models/cessna.glb       セスナ風の小型機（build_cessna.py）
models/ferris.glb       観覧車（build_ferris.py）
models/carousel.glb     メリーゴーランド（build_carousel.py）
models/seesaw.glb       シーソー（build_seesaw.py）
models/cabriolet.glb    ガレージの赤いカブリオレ（架空の車。一から作った。作り方は blender/cars/build_cabriolet.py）
```

`gt3.glb`・`cabriolet.glb` の中は、Body（車体と室内）・Wheel_LF/RF/LR/RR（車輪。原点が中心）・Steer（ハンドル。
extras の axis が回る軸）に分けてあります（`src/carmodel.js` が読む）。

別のファイルを試したいときは URL で差し替えられます。

```
http://localhost:8080/?vrm=./models/another.vrm
```

## ライセンス

VRM にはモデルごとのライセンスがファイル自身に埋め込まれています
（`VRMC_vrm.meta`）。

他所のモデルを置く場合も同じで、再配布が許可されていないモデルをリポジトリに
入れて GitHub Pages で公開するのは再配布にあたります。その場合は `.gitignore` に
`models/*.vrm` を足して、手元に置くだけにしてください。

作者表示は、読み込みに成功すると `meta` の名前と作者を画面左上のオーバーレイに
出すようにしてあります（`src/main.js`）。

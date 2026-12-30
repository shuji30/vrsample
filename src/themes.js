/**
 * 時間帯のプリセット。
 *
 * 室内シーンでは「時間帯」がそのまま照明シナリオになる。太陽の高さと色、
 * 窓から入る空の光、室内灯の点き具合、そして露出。この 4 つを揃えて動かすと、
 * 同じ部屋でもまったく違う空気になる。
 *
 * sunDirection は太陽の向き（部屋から見た方向）。左（-X）の窓から斜めに
 * 差し込ませたいので、どのテーマも -X 寄りに置いてある。
 */
export const THEMES = {
  day: {
    label: '昼',
    swatch: 0x8fc9f0,

    skyTop: 0x1450b4,
    skyBottom: 0x86b9e6,
    // 霧は遠くまで（丘から海と沖の島が見えるように）。以前は 48m で白く溶かして、世界の端を隠していた
    fog: 0x9dc3e2,
    fogNear: 60,
    fogFar: 1500,

    sunColor: 0xfff4e2,
    sunIntensity: 4.2,
    sunDirection: [-9, 7.2, -4.2],

    // 空（park.js の天球）：高さで混ぜる指数、太陽の円盤（色・半径・ぼかし（度））と光の輪、地平線の帯、星
    sky: { pow: 0.55, disc: 0xfff6e0, discRadius: 1.4, discGain: 6, discSoft: 0.3, moon: false, glow: 0x9a8f70, glowPow: 64, band: 0x000000, stars: 0, clouds: 0.42, cloud: 0xffffff, cloudShade: 0xb4c2d6 },

    // 窓の面光源 = 窓から見える空の明るさ
    windowColor: 0xc5dcf4,
    windowIntensity: 3.4,

    // 日陰は空の青で照らす（真っ黒にしない。日向の暖かい色との差で、晴れた日に見える）
    ambientSky: 0xbcd4ea,
    ambientGround: 0x7a705e,
    ambientIntensity: 0.46,
    // 屋外：環境マップ（空の光）と環境光の強さ、葉と草に足す空の光・透ける日の光（foliage.js）
    outdoor: { environment: 1.25, ambient: 0.62, foliageAmbient: [0.62, 0.8, 0.98], foliageThrough: [0.5, 0.48, 0.36] },

    lampColor: 0xffd9a8,
    lampIntensity: 0,

    exposure: 1.0,
  },

  sunset: {
    label: '夕',
    swatch: 0xff9a56,

    skyTop: 0x2b4390,
    skyBottom: 0xe08648,
    fog: 0xdc8a50,
    fogNear: 50,
    fogFar: 1200,

    sunColor: 0xffb469,
    sunIntensity: 3.6,
    sunDirection: [-13, 2.3, -3.0],

    // 上の紫が見えるよう指数を小さく（0.55 では空全体がほぼ同じ赤橙だった）。地平線の上に明るい帯
    sky: { pow: 0.40, disc: 0xffc070, discRadius: 2.2, discGain: 5, discSoft: 0.4, moon: false, glow: 0xd8904c, glowPow: 26, band: 0x7a4e1c, stars: 0, clouds: 0.42, cloud: 0xffae78, cloudShade: 0x6a5684 },

    windowColor: 0xffb277,
    windowIntensity: 2.2,

    // 日の当たらない所は、空の青紫で照らす（日なたの金色との差で、夕方に見える）
    ambientSky: 0xb0a4c4,
    ambientGround: 0x5a4a44,
    ambientIntensity: 0.34,
    outdoor: { environment: 1.5, ambient: 0.9, foliageAmbient: [0.62, 0.58, 0.72], foliageThrough: [0.62, 0.36, 0.14] },

    lampColor: 0xffce90,
    lampIntensity: 0.55,

    exposure: 1.08,
  },

  night: {
    label: '夜',
    swatch: 0x2b3a6b,

    skyTop: 0x0b1530,
    skyBottom: 0x2a3c68,
    fog: 0x24345a,
    fogNear: 30,
    fogFar: 700,

    // 夜の「太陽」は月。青くて弱く、影はうっすら
    sunColor: 0x9fb4ff,
    sunIntensity: 0.8,
    sunDirection: [-7, 6.5, -5.0],

    // 月（光の向きと同じ所。実物の約 4 倍の 2°）と星
    sky: { pow: 0.55, disc: 0xd8e0f6, discRadius: 1.8, discGain: 1, discSoft: 0.2, moon: true, glow: 0x1c2440, glowPow: 200, band: 0x000000, stars: 1, clouds: 0.38, cloud: 0x3a4766, cloudShade: 0x18203a },

    windowColor: 0x3d4f84,
    windowIntensity: 0.40,

    ambientSky: 0x2a3560,
    ambientGround: 0x080b14,
    ambientIntensity: 0.18,
    outdoor: { environment: 1.6, ambient: 1.5, foliageAmbient: [0.10, 0.14, 0.26], foliageThrough: [0.02, 0.03, 0.05] },

    lampColor: 0xffc98a,
    lampIntensity: 1.0,

    exposure: 1.28,
  },
};

export const DEFAULT_THEME = 'day';

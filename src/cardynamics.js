/**
 * 車の動き（GT3・カブリオレ・カート）。three.js を使わない、数だけの計算。gt3.js・kart.js が 1 フレームに 1 回 step() を呼ぶ。
 *
 * 4 つの車輪を別々に、1/480 秒ずつ進める。
 *   - 荷重：加速すると後ろ、ブレーキでは前、曲がると外側の車輪へ移る。荷重の乗ったタイヤほど踏ん張るが、増えたぶんほどではない
 *   - タイヤ：前後の滑り（車輪の回る速さと、路面の速さの差）と横の滑り（向きと進む方向のずれ）を合わせた滑りから、力を出す。
 *     山を越えて滑ると力が落ちる（Magic Formula を簡単にした形）。前後と横で、1 つのタイヤの限界を分け合う
 *   - 遅れ：横の力は、タイヤが少し転がってから立ち上がる（relax の長さ）
 *   - 車輪の回転：エンジンの力で空転し、ブレーキでロックする。TC・ABS は、滑りを見て力を抜く（強さは 0〜1。0 で切る）
 *   - ハンドルを戻す力（steerTorque）：前輪の横の力 × 力の中心のずれ。限界に近づくと、ずれが縮んで軽くなる
 *
 * 向き：x が前、y が左。yaw は左回りが +（gt3.js の group.rotation.y と同じ）。
 * 車輪の順：左前・右前・左後・右後（gt3.js の model.wheels と同じ）。
 *
 * 車ごとの数値は CARS（車体・タイヤ・エンジン・変速・乗り味）。
 * 直したら `node scripts/physics.mjs --check` で、加速・制動・曲がる力・車ごとの違いを確かめる。
 */
export const CARS = {
  /** レースカー：スリックタイヤ・大きなウイング・固い足・エンジンは後ろ。限界は高いが、越えると急に滑る */
  gt3: {
    mass: 1300,
    wheelBase: 2.7,
    a: 1.6,          // 重心から前輪・後輪まで（m。足すと wheelBase）。エンジンが後ろなので、重心も後ろ寄り
    b: 1.1,
    track: 1.66,     // 左右の車輪のあいだ
    wheelRadius: 0.34,
    wheelInertia: 1.3, // 車輪 1 つの回る重さ（kg·m²）
    cgHeight: 0.44,
    inertia: 1950,   // 向きを変えるときの重さ（kg·m²）
    downforce: 3.0,  // CL·A
    drag: 0.9,       // Cd·A
    aeroFront: 0.38, // ダウンフォースのうち、前輪に乗るぶん
    rollFront: 0.5,  // 曲がるときの左右の荷重の移りのうち、前輪が受け持つぶん（多いほど外へふくらみやすい）
    jack: 0,         // 切ったときに、前の内側と後ろの外側へ乗る荷重（車の重さに対する割合。カート）
    loadRate: 22,    // 荷重の移る速さ（1/s。固い足ほど速い）
    tire: {
      mu: 1.92,        // 踏ん張り（レース用のスリック）
      front: 0.98,     // 前をわずかに弱く（限界では、回るより先に外へふくらむ）
      rear: 1.06,
      long: 0.81,      // 前後の力の、横に対する割合
      loadLoss: 0.05,  // 荷重が loadRef の 2 倍になったときに、踏ん張りの割合が落ちる量
      loadRef: 3200,   // 1 輪の荷重（N）
      shape: 1.42,     // 山の形。大きいほど、越えたあとに急に落ちる
      peakFront: 0.125, // 横の力がいちばん大きくなる滑り角（rad）
      peakRear: 0.115,
      peakLong: 0.1,   // 前後の力がいちばん大きくなる滑り（1 = 車輪の速さと路面の速さの差が 100%）
      relax: 0.18,     // 横の力が立ち上がるまでに転がる長さ（m）
    },
    solidAxle: false,  // 左右の後輪が 1 本の軸でつながっている（カート）
    diffLock: 0.45,    // LSD：左右の後輪の回る差を抑える強さ（駆動力に対する割合）
    diffPreload: 90,   // 〃 いつも効いているぶん（N·m）
    brakeForce: 27000, // ブレーキをいっぱいに踏んだときの力（N）。ロックするかは路面と荷重しだい
    brakeFront: 0.63,
    tc: 1,             // TC・ABS が許す滑りの倍率（小さいほど早く効く）
    tcCorner: 0.6,     // 曲がっているあいだ、許す空転を減らす割合（後輪の横の踏ん張りを残す。無いと、出口で踏むたびに後ろが流れてカウンターが要った）
    tcWheel: 0.8,      // ハンコンのときの TC の強さ（0〜1）
    abs: 1,
    /** ハンコンの最大の切れ角と、そこまで回す角度（中央から片側、度）、速いときの真ん中あたりの切れの割合（wheelAngle）、ハンドルを戻す力の腕（タイヤ・キャスター）、重さ、キーやスティックで限界より余分に切れるぶん（peakFront の倍率） */
    squeal: { from: 0.78, full: 1.45, pitch: 560, loud: 0.8, slow: 1 },   // 溝の無いタイヤ：限界の近くまで静かで、低くこもった音
    steer: { max: 0.42, turn: 135, fine: 0.375, trail: 0.04, caster: 0.02, weight: 1.1, over: 0.5 },
    // 6 速のレッドラインで 250km/h（1 速 84・2 速 115・3 速 146・4 速 177・5 速 212 km/h）。コースの直線で 5・6 速まで使う
    ratios: [3.9, 2.85, 2.25, 1.85, 1.55, 1.32],
    finalDrive: 3.45,
    idle: 1100,
    redline: 8800,
    torque: { peak: 470, at: 6600, width: 6000, floor: 0.5 },
    efficiency: 0.97,
    engineInertia: 0.05, // エンジンの回る重さ（kg·m²）
    engineBrake: 95, // アクセルを離したときの抵抗（N·m）
    shiftCut: 0.07,  // 変速で力が切れる時間（秒）
    /** AT が上げる・下げる回転数：[軽く踏んだとき, 踏み込んだときに足すぶん]。upMax を超えたら離していても上げる */
    auto: { up: [5400, 3000], upMax: 8500, down: [2700, 2300] },
    speedLimit: Infinity,
    /** 見た目の車体の動き：前後・左右の傾き（rad / (m/s²)）、傾きの上限、ばね・ダンパー */
    body: { pitch: 0.0026, roll: 0.0016, rollMax: 0.03, spring: 190, damper: 17 },
    /** 遅いときの扱い（m/s）：滑りを割る速さの下限、切った向きのとおりに曲がる速さと、滑りの計算へ移りきるまでの幅、止まったとみなす速さ、助けが効きはじめる速さ */
    low: { floor: 3, from: 3, span: 5, still: 2, assist: 4 },
    reverseMax: 8,
  },
  /** ガレージのカブリオレ：重い公道の車。柔らかい足・公道用のタイヤ・エンジンは前。限界は低いが、手前からゆっくり滑り出す */
  cabriolet: {
    mass: 1950,
    wheelBase: 2.87,
    a: 1.4,
    b: 1.47,
    track: 1.62,
    wheelRadius: 0.34,
    wheelInertia: 1.6,
    cgHeight: 0.53,
    inertia: 3500,
    downforce: 0.1,
    drag: 0.73,
    aeroFront: 0.45,
    rollFront: 0.58,
    jack: 0,
    loadRate: 9,
    tire: {
      mu: 1.06,
      front: 0.97,
      rear: 1.08,       // 後ろのほうが太いタイヤ
      long: 1.0,
      stop: 1.14,       // ブレーキを踏んでいるあいだだけ、前後の力を増す（加速の力は変えずに、よく止まるように）
      loadLoss: 0.12,
      loadRef: 4750,
      shape: 1.28,
      peakFront: 0.165, // 公道用のタイヤは、大きめに滑ったところで限界になる（手前から分かりやすい）
      peakRear: 0.15,
      peakLong: 0.13,
      relax: 0.4,
    },
    solidAxle: false,
    diffLock: 0.15,
    diffPreload: 20,
    brakeForce: 31000,
    brakeFront: 0.64,
    tc: 0.9,            // 市販車の電子制御は、早めに効く
    tcWheel: 0.6,
    abs: 0.95,
    squeal: { from: 0.62, full: 1.35, pitch: 820, loud: 1, slow: 1 },     // 公道用のタイヤ：限界の手前から、高くキューッと鳴く
    steer: { max: 0.34, turn: 135, fine: 0.45, trail: 0.045, caster: 0.02, weight: 0.62, over: 0.55 },   // 切れ味はゆったり、パワステで軽い
    ratios: [3.75, 2.4, 1.72, 1.32, 1.04, 0.82],
    finalDrive: 3.2,
    idle: 700,
    redline: 7300,
    torque: { peak: 540, at: 4800, width: 6000, floor: 0.5 },
    efficiency: 0.92,
    engineInertia: 0.16,
    engineBrake: 70,
    shiftCut: 0.13,
    auto: { up: [2600, 4300], upMax: 7100, down: [1300, 1700] },
    speedLimit: 69.4, // 250km/h で頭打ち
    body: { pitch: 0.0055, roll: 0.0062, rollMax: 0.065, spring: 75, damper: 11 },
    low: { floor: 3, from: 3, span: 5, still: 2, assist: 4 },
    reverseMax: 8,
  },
  /**
   * カート（運転する人こみ）。左右の後輪が 1 本の軸でつながり、サスペンションも電子制御も無い。
   *   - まっすぐ進みたがる後輪を、切ったときに内側の後輪の荷重が抜ける（jack）ことで曲げる
   *   - ブレーキは後輪が強め。曲がりながら強く踏むと、お尻が出る
   *   - 軽くて重心が低いので、荷重も向きもすぐ変わる
   * エンジンの力は kart.js（速さの上限の決まりがあるので）
   */
  kart: {
    mass: 130,
    wheelBase: 1.05,
    a: 0.6,
    b: 0.45,
    track: 0.96,
    wheelRadius: 0.14,
    wheelInertia: 0.025,
    cgHeight: 0.28,
    inertia: 24,
    downforce: 0,
    drag: 0,
    aeroFront: 0.5,
    rollFront: 0.42,
    jack: 0.13,
    loadRate: 40,
    tire: {
      mu: 1.12,
      front: 1.0,
      rear: 1.22,      // 後ろのほうが太い。前と同じにすると、少し切りすぎただけで回ってしまう
      long: 1.0,
      loadLoss: 0.08,
      loadRef: 320,
      shape: 1.45,
      peakFront: 0.14,
      peakRear: 0.13,
      peakLong: 0.12,
      relax: 0.07,
    },
    solidAxle: true,
    diffLock: 0,
    diffPreload: 0,
    brakeForce: 850,
    brakeFront: 0.45,
    tc: 1,
    abs: 1,
    /**
     * cap は切れ角の上限（[歩くくらいの速さ, 時速 18km から上]。中速で切れすぎると回る）、wheel はハンコンの切れ角（キーの上限に対する倍率）、
     * curve は切り始めの効き（1 より小さいほど、少し切っただけでよく曲がる）
     */
    steer: { trail: 0.02, caster: 0.014, weight: 1.15, over: 0, wheel: 1.05, curve: 0.75, cap: [0.48, 0.34] },
    squeal: { from: 0.7, full: 1.4, pitch: 980, loud: 0.7, slow: 0.5 },
    /** お尻が流れたときの立て直しの助け（キー・スティック・VR／ハンコン） */
    assist: 0.45,
    assistWheel: 0.4,   // 直結で重い
    engineInertia: 0,
    low: { floor: 1, from: 1, span: 1.6, still: 0.6, assist: 2 },
    reverseMax: 2,
  },
};
const STEP = 1 / 480;
const RHO = 1.2;
const G = 9.8;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };

/**
 * ハンコンの切れ具合 x（-1〜1）から、前輪の角度（rad）。いっぱいまで回せば、どの速さでも steer.max まで切れる。
 * 速いほど、真ん中あたりの切れをゆるやかにする（そのままでは実車の何倍も切れて、
 * 直線でわずかに動いただけで左右に振れた。turn 135・fine 0.375 で、時速 100km から上は実車なみのおよそ 15:1）
 */
export function wheelAngle(CAR, x, v) {
  const { max, fine } = CAR.steer;
  const g = 1 - (1 - fine) * smooth((Math.abs(v) - 4) / 24);
  return max * (g * x + (1 - g) * x * x * x);
}

/** @param {typeof CARS.gt3} CAR 車の数値（CARS のどれか） */
export function createCarDynamics(CAR) {
  const { mass, wheelBase: L, a: A, b: B, tire: T, wheelRadius: R, low: LOW } = CAR;
  const half = CAR.track / 2;
  const tip = Math.tan(Math.PI / (2 * T.shape));
  /** 滑り s（1 = 山の頂上）での、力の割合 ÷ s（s = 0 でも割れない形） */
  const curveOver = (s) => (s < 1e-4 ? T.shape * tip : Math.sin(T.shape * Math.atan(s * tip)) / s);
  const wheel = (x, y) => ({
    x, y, front: x > 0, side: Math.sign(y),
    omega: 0,      // 回る速さ（rad/s。前へ転がる向きが +）
    slide: 0,      // 横の滑り（tan。遅れてついてくる値）
    load: 0,       // 荷重（N）
    slip: 0,       // 前後の滑り（空転が +、ロックが -）
    use: 0,        // 限界をどれだけ使っているか（1 = いちばん踏ん張る所。越えると滑っている）
  });
  const wheels = [wheel(A, half), wheel(A, -half), wheel(-B, half), wheel(-B, -half)];
  const s = {
    vx: 0, vy: 0, r: 0,       // 前・左の速さ（m/s）、向きの変わる速さ（rad/s）
    ax: 0, ay: 0,             // 体に感じる前後・左右の加速度（m/s²、なめらかにしたもの）
    slipFront: 0, slipRear: 0, // 前後の軸の滑り角（rad）
    steerTorque: 0,           // タイヤがハンドルを回そうとする力（左へが +。1 = 重い）
    dx: 0, dy: 0, dyaw: 0,    // このフレームで動いた量（重心の、前・左・向き。はじめの向きから見て）
    wheels,
  };
  let known = 0;              // 前の step のあとの vx（外から変えられたかを見る）
  let lean = 0;               // 切った角度（jack に使う）

  function reset(speed = 0) {
    s.vx = known = speed;
    s.vy = s.r = s.ax = s.ay = s.slipFront = s.slipRear = s.steerTorque = lean = 0;
    for (const w of wheels) { w.omega = speed / R; w.slide = w.slip = w.use = 0; }
  }

  const gripOf = (w) => T.mu * (w.front ? T.front : T.rear) * Math.max(0.6, 1 - T.loadLoss * (w.load / T.loadRef - 1));

  /** いまの速さで出せる横の加速度の限り（m/s²） */
  const latLimit = (v, grip = 1) => {
    const total = mass * G + 0.5 * RHO * CAR.downforce * v * v;
    // 外側のタイヤに荷重が寄るぶん、平らに分けたときより少し低い
    return (grip * T.mu * T.front * Math.max(0.6, 1 - T.loadLoss * (((total / 4) * 1.35) / T.loadRef - 1)) * total) / mass;
  };

  /**
   * キー・スティック・VR の手で切れる最大の角度（rad）。いっぱいに切ると、ちょうどタイヤの限界で曲がる。
   * （ハンコンは wheelAngle）
   */
  const steerLimit = (v, grip = 1) => Math.min(0.5, (L * latLimit(v, grip)) / Math.max(1, v * v) + T.peakFront * CAR.steer.over);

  /** 滑りが allow（許す滑り）を超えたぶんだけ、力を抜く割合 */
  const ease = (slip, allow, amount) => (amount <= 0 ? 1 : 1 - clamp((slip - allow) / (T.peakLong * 0.8), 0, 1));

  /**
   * 1 フレーム進める。
   * @param {number} dt
   * @param {{ delta: number, drive: number, engineBrake: number, brake: number, handbrake: number,
   *   grip: number | number[], rolling: number | number[], slope: number, bank?: number, assist: number, reverse: boolean,
   *   gearing?: number, omegaMax?: number, tc?: number, abs?: number }} c
   *   delta 前輪の角度（左が +）、drive 駆動力（N。R では負）、brake・handbrake 0〜1、grip 路面のすべりやすさ（1 = 舗装）と
   *   rolling 転がりの抵抗（N、4 輪の合計）は、配列なら車輪ごと（rolling は 1 輪ぶんの値）、slope 坂（上りが +、rad）、bank 横の傾き（左が高いと +）、
   *   assist 立て直しの助け（0〜1）、gearing エンジンから車輪までの減速比（切れていれば 0）、omegaMax レッドラインでの車輪の速さ（rad/s）、
   *   tc・abs 電子制御の強さ（0 = 切る、1 = 山の手前で止める。あいだは、少し滑らせてから効く）
   */
  function step(dt, c) {
    // 壁・ほかの車に当たって速さが変わったら、車輪の回る速さも合わせる（合わせないと、止まった車が車輪に押される）
    if (Math.abs(s.vx - known) > 0.3) for (const w of wheels) w.omega += (s.vx - known) / R;
    const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
    const h = dt / n;
    s.dx = s.dy = s.dyaw = 0;
    for (let i = 0; i < n; i++) advance(h, c);
    known = s.vx;
  }

  function loads() {
    const lift = 0.5 * RHO * CAR.downforce * s.vx * s.vx;
    const shift = (mass * s.ax * CAR.cgHeight) / L;
    const least = mass * 0.25;
    const front = Math.max(least, (mass * G * B) / L + lift * CAR.aeroFront - shift);
    const rear = Math.max(least, (mass * G * A) / L + lift * (1 - CAR.aeroFront) + shift);
    // 左へ曲がる（ay > 0）と、右の車輪に乗る。内側が浮いたら、それ以上は移らない
    const over = (mass * s.ay * CAR.cgHeight) / CAR.track;
    const cross = CAR.jack * Math.sin(lean) * mass * G;
    const f = clamp(over * CAR.rollFront - cross, -front / 2, front / 2);
    const r = clamp(over * (1 - CAR.rollFront) + cross, -rear / 2, rear / 2);
    wheels[0].load = front / 2 - f;
    wheels[1].load = front / 2 + f;
    wheels[2].load = rear / 2 - r;
    wheels[3].load = rear / 2 + r;
  }

  function advance(h, c) {
    lean = c.delta;
    loads();
    const going = Math.hypot(s.vx, s.vy);
    const dir = Math.sign(s.vx);
    const tan = Math.tan(c.delta);
    const tc = c.tc ?? 1;
    const abs = c.abs ?? 1;
    // 弱めた電子制御は、山を少し越えるまで待ってから効く
    const allowSpin = T.peakLong * CAR.tc * (0.75 + 1.6 * (1 - tc));
    const allowLock = T.peakLong * CAR.abs * (0.75 + 1.6 * (1 - abs));
    const clutch = 1 - Math.min(1, c.handbrake * 1.5);
    const engine = c.drive ? (CAR.engineInertia * (c.gearing ?? 0) ** 2) / 2 : 0;
    const omegaMax = c.omegaMax ?? Infinity;

    let forceX = -mass * G * Math.sin(c.slope) - dir * 0.5 * RHO * CAR.drag * s.vx * s.vx;
    let forceY = 0;
    let moment = 0;
    let align = 0;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      const grip = Array.isArray(c.grip) ? c.grip[i] : c.grip;
      const rolling = Array.isArray(c.rolling) ? c.rolling[i] : c.rolling / 4;
      // 内側の前輪は、外側より大きく切れる
      const delta = w.front ? Math.atan((L * tan) / (L - w.y * 0.6 * tan)) : 0;
      const cos = Math.cos(delta);
      const sin = Math.sin(delta);
      // 接地点の速さを、車輪の向きで見る
      const px = s.vx - s.r * w.y;
      const py = s.vy + s.r * w.x;
      const roll = px * cos + py * sin;
      const side = -px * sin + py * cos;
      const den = Math.max(LOW.floor, Math.abs(roll));
      w.slide += (-side / den - w.slide) * (1 - Math.exp((-h * den) / T.relax));

      // 前後の滑りと横の滑りを合わせて、力を出す
      const most = grip * gripOf(w) * w.load;
      const sx = (w.omega * R - roll) / den / T.peakLong;
      const sy = w.slide / (w.front ? T.peakFront : T.peakRear);
      const use = Math.hypot(sx, sy);
      const k = most * curveOver(use);
      const fy = k * sy;

      // 車輪の回転。タイヤの力も同時に解く（刻みが粗くても暴れない）
      const stiff = (k * T.long * (1 + ((T.stop ?? 1) - 1) * c.brake)) / T.peakLong / den;
      const inertia = CAR.wheelInertia + (w.front ? 0 : engine);
      let push = 0;
      // ABS は、歩くくらいの速さより下では切れる（止まりきれるように）
      const locking = -((w.omega * R - roll) / den) * (Math.sign(roll) || 1);
      let hold = ((c.brake * CAR.brakeForce * (w.front ? CAR.brakeFront : 1 - CAR.brakeFront) * R) / 2)
        * (going > LOW.still ? ease(locking, allowLock, abs) : 1);
      if (!w.front) {
        const spinning = ((w.omega * R - roll) / den) * Math.sign(c.drive);
        const limiter = omegaMax === Infinity ? 1 : clamp((omegaMax - Math.abs(w.omega)) / (omegaMax * 0.018), 0, 1);
        push = (c.drive * R * clutch * ease(spinning, allowSpin * (1 - (CAR.tcCorner ?? 0) * Math.min(1, Math.abs(sy))), tc) * limiter) / 2;
        hold += (c.engineBrake * R * clutch) / 2;
        // サイドブレーキは、後輪だけを止める。横に踏ん張れなくなって、後ろが流れる
        hold += c.handbrake * T.mu * mass * G * 0.4 * R;
      }
      const weight = inertia + h * stiff * R * R;
      let omega = (inertia * w.omega + h * (push + stiff * R * roll)) / weight;
      omega -= Math.sign(omega) * Math.min(Math.abs(omega), (h * hold) / weight);
      w.omega = omega;
      const fx = stiff * (omega * R - roll) - Math.sign(roll) * rolling * Math.min(1, Math.abs(roll) * 2);
      w.slip = (omega * R - roll) / den;
      w.use = use;

      const bx = fx * cos - fy * sin;
      const by = fy * cos + fx * sin;
      forceX += bx;
      forceY += by;
      moment += w.x * by - w.y * bx;
      if (w.front) {
        // ハンドルを戻す力：横の力の中心は接地点の後ろ。滑るほど前へ寄り、山の頂上でなくなる（キャスターのぶんだけ残る）
        const trail = CAR.steer.trail * Math.max(0, 1 - Math.abs(sy)) + CAR.steer.caster;
        align -= fy * trail;
        // 片方だけ芝や縁石で引っぱられると、そちらへ取られる
        align -= w.side * fx * 0.012;
      }
    }

    // 左右の後輪：カートは 1 本の軸。車は LSD が、回る差を抑える
    const [l, r] = [wheels[2], wheels[3]];
    const torque = CAR.diffPreload + CAR.diffLock * Math.abs(c.drive) * R * clutch;
    const most = CAR.solidAxle ? Infinity : (torque * h) / CAR.wheelInertia;
    const move = clamp((l.omega - r.omega) / 2, -most, most);
    l.omega -= move;
    r.omega += move;

    // 立て直しの助け：大きく横を向いたら、進む方向へ向きを戻す
    const beta = going > LOW.assist && !c.reverse ? clamp(Math.atan2(s.vy, s.vx), -0.8, 0.8) : 0;
    const over = Math.max(0, Math.abs(beta) - 0.1) * Math.sign(beta);
    moment += c.assist * CAR.inertia * (over * 46.2 - (over ? s.r * 1.28 : 0));

    const was = s.vx;
    let vx = s.vx + (forceX / mass + s.vy * s.r) * h;
    const idle = Math.abs(c.drive) < 1;
    // ブレーキや抵抗で止まったら、そこで止まる（逆へは動き出さない）。横を向いて滑っているあいだは、後ろ向きにも流れる
    if (idle && going < LOW.still && (was === 0 || Math.sign(vx) !== Math.sign(was))) vx = 0;
    if (idle && going < 0.15 && (c.brake > 0.05 || c.handbrake > 0.05)) vx = 0;
    if (c.reverse) vx = clamp(vx, -CAR.reverseMax, 0);
    else if (was >= 0 && vx < 0 && going < LOW.still) vx = 0;
    // 横に傾いた路面では、低い側へ引かれる（体に感じる ay には入れない）
    const vyDyn = s.vy + (forceY / mass - G * (c.bank ?? 0) - s.vx * s.r) * h;
    const rDyn = s.r + (moment / CAR.inertia) * h;
    // ごくゆっくりのときはタイヤが滑らないので、切った向きのとおりに曲がる
    const w = c.reverse ? 0 : smooth((going - LOW.from) / LOW.span);
    const rKin = (vx * tan) / L;
    s.vx = vx;
    s.r = rKin + (rDyn - rKin) * w;
    s.vy = rKin * B + (vyDyn - rKin * B) * w;

    const q = Math.min(1, h * CAR.loadRate);
    s.ax += ((vx - was) / h - s.vy * s.r - s.ax) * q;
    s.ay += ((w > 0.5 ? forceY / mass : vx * s.r) - s.ay) * q;
    s.slipFront = (wheels[0].slide + wheels[1].slide) / 2;
    s.slipRear = (l.slide + r.slide) / 2;
    // 前輪に乗る重さ（ダウンフォースも入れる）で、いちばん重い所がおよそ 1 になるように。止まっているときの重さで割ると、
    // 速いほど真ん中での戻しが急になって、直線でハンドルが左右に振れた
    const press = (mass * G * B) / L + 0.5 * RHO * CAR.downforce * CAR.aeroFront * s.vx * s.vx;
    const full = T.mu * press * (CAR.steer.trail * 0.55 + CAR.steer.caster);
    const heavy = Math.tanh((align / full) * CAR.steer.weight) * smooth(going / (LOW.from * 2));
    s.steerTorque += (heavy - s.steerTorque) * Math.min(1, h * 200);   // 遅れると、ハンドルの揺れを育ててしまう

    const cosY = Math.cos(s.dyaw);
    const sinY = Math.sin(s.dyaw);
    s.dx += (s.vx * cosY - s.vy * sinY) * h;
    s.dy += (s.vx * sinY + s.vy * cosY) * h;
    s.dyaw += s.r * h;
  }

  loads();
  return { state: s, step, reset, latLimit, steerLimit };
}

/**
 * タイヤの鳴きの大きさ（0〜1。audio.js の createTireSound）。前輪と後輪を分けて返す。
 * 限界をどれだけ使っているか（use。1 = いちばん踏ん張る所）が squeal.from を超えると鳴りはじめ、full で最大。
 * 荷重の乗った車輪ほど大きく、浮いた車輪と芝の上の車輪（grass）は鳴らない。路面をこする速さが遅ければ鳴らない
 */
export function tireSqueal(CAR, state, grass = []) {
  const q = CAR.squeal;
  const axle = (a, b) => {
    let sum = 0;
    let load = 0;
    for (const i of [a, b]) {
      const w = state.wheels[i];
      load += w.load;
      if (grass[i]) continue;
      const rub = Math.hypot(w.slip, w.slide) * Math.max(Math.abs(state.vx), Math.abs(w.omega) * CAR.wheelRadius);
      sum += w.load * smooth((w.use - q.from) / (q.full - q.from)) * smooth((rub - 0.3 * q.slow) / (1.5 * q.slow));
    }
    return load > 0 ? sum / load : 0;
  };
  return { front: axle(0, 1), rear: axle(2, 3), pitch: q.pitch, loud: q.loud };
}

/**
 * 車の性能（女の子の GT3 の速さの表に使う。gt3race.js）。CARS の数値で実際に走らせて測るので、車を直せば、こちらも変わる。
 * 速さ v（m/s）ごとの、全開の加速・いっぱいのブレーキ・曲がる力の限り（どれも m/s²）と、最高速 top。平らな舗装・電子制御あり。
 * 変速は gt3.js の AT を踏み込んだときと同じ
 */
export function carPerformance(CAR) {
  const dyn = createCarDynamics(CAR);
  const { state } = dyn;
  const dt = 1 / 480;
  const MAX = 90;
  const base = { delta: 0, drive: 0, engineBrake: 0, brake: 0, handbrake: 0, grip: 1, rolling: 190, slope: 0, assist: 1, reverse: false };
  const turn = (60 / (2 * Math.PI)) * CAR.finalDrive;
  const torque = (rpm) => CAR.torque.peak * Math.max(CAR.torque.floor, 1 - ((rpm - CAR.torque.at) / CAR.torque.width) ** 2);

  // 加速：1m/s ごとに、かかった時間から出す（変速で力が切れる時間も入る）
  const accel = new Float32Array(MAX + 1);
  let gear = 0;
  let cut = 0;
  let wait = 0;
  let reached = 0;
  let since = 0;
  for (let t = 0; t < 60 && reached < MAX; t += dt) {
    const ratio = CAR.ratios[gear];
    const spin = (state.wheels[2].omega + state.wheels[3].omega) / 2;
    const launch = gear === 0 ? CAR.idle + 3800 * Math.max(0, 1 - state.vx / 12) : CAR.idle;
    const rpm = Math.min(CAR.redline + 100, Math.max(launch, spin * ratio * turn));
    if (wait <= 0 && gear < CAR.ratios.length - 1 && rpm > CAR.auto.up[0] + CAR.auto.up[1]) { gear++; cut = CAR.shiftCut; wait = 0.35; }
    cut -= dt;
    wait -= dt;
    const gearing = CAR.ratios[gear] * CAR.finalDrive;
    dyn.step(dt, { ...base,
      drive: cut > 0 ? 0 : (torque(rpm) * clamp(CAR.speedLimit - state.vx, 0, 1) * gearing * CAR.efficiency) / CAR.wheelRadius,
      gearing: cut > 0 ? 0 : gearing,
      omegaMax: ((CAR.redline + 80) * Math.PI) / 30 / gearing });
    since += dt;
    while (reached < MAX && state.vx >= reached + 1) { accel[reached++] = 1 / Math.max(since, 1e-3); since = 0; }
  }
  const top = state.vx;

  // ブレーキ：同じように、1m/s ごとの時間から
  const brake = new Float32Array(MAX + 1);
  dyn.reset(MAX);
  for (let at = MAX, t = 0, last = 0; t < 30 && at > 0; t += dt) {
    dyn.step(dt, { ...base, brake: 1 });
    while (at > 0 && state.vx <= at - 1) { brake[--at] = 1 / Math.max(t + dt - last, 1e-3); last = t + dt; }
  }

  // 曲がる力：速さを保ったまま、少しずつ切っていって、いちばん大きかった所
  const corner = new Float32Array(MAX + 1);
  const SPAN = 10;
  for (let v = SPAN; v <= MAX; v += SPAN) {
    dyn.reset(v);
    for (let i = 0; i < 960; i++) {
      dyn.step(dt, { ...base, delta: (dyn.steerLimit(v) * i) / 800, drive: clamp((v - state.vx) * CAR.mass * 4, 0, CAR.mass * 6) });
      corner[v] = Math.max(corner[v], state.ay);
    }
  }
  for (let v = 0; v <= MAX; v++) {
    const a = Math.max(SPAN, Math.floor(v / SPAN) * SPAN);
    const b = Math.min(MAX, a + SPAN);
    if (v % SPAN) corner[v] = v < SPAN ? corner[SPAN] : corner[a] + ((corner[b] - corner[a]) * (v - a)) / SPAN;
  }
  corner[0] = corner[SPAN];
  /** 1m/s ごとの表を、あいだをつないで読む（区間の真ん中の値） */
  const read = (list, v) => { const x = clamp(v, 0, MAX); const i = Math.min(MAX - 1, Math.floor(x)); return list[i] + (list[i + 1] - list[i]) * (x - i); };
  return { top, accel: (v) => (v >= top ? 0 : read(accel, v)), brake: (v) => read(brake, v), corner: (v) => read(corner, v) };
}

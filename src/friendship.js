/**
 * 女の子と仲良くなっていく流れ（docs/ゲーム性アップグレード計画書.md）。
 *
 * いっしょに過ごすと点がたまり、5 段階で上がる。下がることはない。点は画面に出さず、思い出ボードのハート（memory.js）だけで見せる。
 * 点は女の子ごとに、このブラウザに覚える。
 *
 *   会う      … その日はじめて近くへ来たとき
 *   遊ぶ      … 1 分いっしょに遊んだとき（遊びごとに 1 日 1 回）。その子の好きな遊びは多め
 *   話す      … 会話で気の合う返事をしたとき（同じ返事は 1 日 1 回。1 日の上限あり）
 *   こむぎ    … なでたとき（1 日 1 回）
 *
 * ?friend=3 で、段階を決めて開く（検証用。覚えない）
 */

const KEY = 'vrsample.friendship';
/** 段階 1〜5 に要る点 */
export const LEVELS = [0, 20, 60, 130, 240];
export const MAX_LEVEL = LEVELS.length;
export const POINTS = { visit: 2, play: 3, favorite: 2, talk: 1, talkMax: 4, corgi: 1 };
/** この秒数いっしょに遊んだら、遊んだことにする（乗ってすぐ降りたときは数えない） */
export const PLAY_SECONDS = 60;

export const levelOf = (points) => LEVELS.filter((need) => points >= need).length;

const dateKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const emptyDay = (date) => ({ date, visit: false, corgi: false, plays: {}, talks: {} });

/**
 * @param {object} o
 * @param {string} o.id 女の子の id（girlchoice.js）
 * @param {string[]} [o.likes] その子の好きな遊び（plays.js の名前）
 * @param {number|null} [o.fixed] 段階を決めて開く（?friend=）。点は数えず、覚えない
 * @param {Storage|null} [o.storage]
 * @param {() => string} [o.today] いまの日付（検証用）
 */
export function createFriendship({ id, likes = [], fixed = null, storage = null, today = dateKey }) {
  let all = { girls: {} };
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (v && typeof v.girls === 'object' && v.girls) all = v;
  } catch { /* 覚えていない */ }
  const fresh = () => ({ points: 0, day: emptyDay(today()) });
  const saved = all.girls[id];
  const her = all.girls[id] = Number.isFinite(saved?.points) ? { ...fresh(), ...saved } : fresh();
  const save = () => {
    if (fixed) return;
    try { storage?.setItem(KEY, JSON.stringify(all)); } catch { /* 覚えられなくてもよい */ }
  };
  const day = () => {
    const now = today();
    if (her.day?.date !== now) her.day = emptyDay(now);
    return her.day;
  };

  const listeners = [];
  const seconds = {};
  const level = () => fixed ?? levelOf(her.points);

  function add(points) {
    if (fixed) return;
    const before = level();
    her.points += points;
    save();
    if (level() > before) for (const fn of listeners) fn(level());
  }

  return {
    get level() { return level(); },
    /** 検証用 */
    get points() { return her.points; },
    onLevelUp(fn) { listeners.push(fn); },
    /** 近くへ来た */
    visit() {
      const d = day();
      if (d.visit) return;
      d.visit = true;
      add(POINTS.visit);
    },
    /** こむぎをなでた */
    corgi() {
      const d = day();
      if (d.corgi) return;
      d.corgi = true;
      add(POINTS.corgi);
    },
    /** いま play で遊んでいる（毎フレーム）。1 分たまったら、遊んだことにする */
    playing(play, dt) {
      if (!play || day().plays[play]) return;
      seconds[play] = (seconds[play] ?? 0) + dt;
      if (seconds[play] < PLAY_SECONDS) return;
      seconds[play] = 0;
      this.played(play);
    },
    /** play で遊んだ */
    played(play) {
      const d = day();
      if (d.plays[play]) return;
      d.plays[play] = true;
      add(POINTS.play + (likes.includes(play) ? POINTS.favorite : 0));
    },
    /** 会話で気の合う返事をした。key は女の子の答えの種類（同じものは 1 日 1 回） */
    talked(key) {
      const d = day();
      if (d.talks[key] || Object.keys(d.talks).length >= POINTS.talkMax) return;
      d.talks[key] = true;
      add(POINTS.talk);
    },
    /** この子との仲を、はじめからにする */
    reset() {
      Object.assign(her, fresh());
      save();
    },
  };
}

// 仲の良さの数え方（src/friendship.js）を、画面なしで確かめる
//
//   node scripts/friendship.mjs --check   # 決まりから外れたら、終了コード 1。依存なし
import { createFriendship, LEVELS, POINTS, PLAY_SECONDS, levelOf } from '../src/friendship.js';

let bad = 0;
const ok = (name, value) => { if (!value) bad++; console.log(`${value ? '○' : '×'} ${name}`); };
const storage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const likes = ['seat', 'catch', 'ferris'];
let date = '2027-01-01';
const open = (o) => createFriendship({ id: 'a', likes, today: () => date, ...o });

{
  const s = storage();
  const f = open({ storage: s });
  ok('はじめは段階 1', f.level === 1 && f.points === 0);
  f.visit(); f.visit();
  ok('会うのは 1 日 1 回', f.points === POINTS.visit);
  f.playing('kart', PLAY_SECONDS - 1);
  ok('1 分たつまでは数えない', f.points === POINTS.visit);
  f.playing('kart', 2); f.playing('kart', 500);
  ok('同じ遊びは 1 日 1 回', f.points === POINTS.visit + POINTS.play);
  f.playing('ferris', PLAY_SECONDS);
  ok('好きな遊びは多め', f.points === POINTS.visit + POINTS.play * 2 + POINTS.favorite);
  const before = f.points;
  f.talked('x'); f.talked('x');
  ok('同じ返事は 1 日 1 回', f.points === before + POINTS.talk);
  for (const k of 'abcdefgh') f.talked(k);
  ok('会話は 1 日の上限まで', f.points === before + POINTS.talk * POINTS.talkMax);
  f.corgi(); f.corgi();
  ok('こむぎは 1 日 1 回', f.points === before + POINTS.talk * POINTS.talkMax + POINTS.corgi);
  ok('読み直しても残る', open({ storage: s }).points === f.points);
  ok('ほかの子とは別', open({ storage: s, id: 'b' }).points === 0);
  const kept = f.points;
  date = '2027-02-20';
  const later = open({ storage: s });
  ok('休んでも減らない', later.points === kept);
  later.visit();
  ok('日が替われば、また数える', later.points === kept + POINTS.visit);
  later.reset();
  ok('はじめからにできる', open({ storage: s }).points === 0);
}
{
  // ふつうの 1 日：会う・5 種類（好きなもの 2 種類）・会話・こむぎ
  const f = open({ storage: storage() });
  const reached = {};
  f.onLevelUp((level) => { reached[level] = day; });
  let day = 1;
  for (; day <= 14; day++) {
    date = `2027-03-${String(day).padStart(2, '0')}`;
    f.visit(); f.corgi();
    for (const p of ['seat', 'ferris', 'kart', 'tennis', 'golf']) f.playing(p, PLAY_SECONDS);
    for (const k of 'abcd') f.talked(k);
  }
  console.log('段階に届く日', JSON.stringify(reached));
  ok('最初の日に段階 2 になる', reached[2] === 1);
  ok('段階 5 は 1〜2 週間', reached[5] >= 7 && reached[5] <= 14);
}
{
  const s = storage();
  const f = open({ storage: s, fixed: 4 });
  f.visit(); f.playing('kart', 999);
  ok('?friend= では段階が変わらず、覚えない', f.level === 4 && s.getItem('vrsample.friendship') === null);
  ok('壊れた記録でも動く', open({ storage: { getItem: () => '{"girls":{"a":{"points":"x"}}}', setItem() {} } }).level === 1);
  ok('段階の境目', LEVELS.every((need, i) => levelOf(need) === i + 1));
}
console.log(bad ? `外れ ${bad} 件` : 'すべて決まりどおり');
if (bad && process.argv.includes('--check')) process.exit(1);

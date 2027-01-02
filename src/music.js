import { audioContext, bus } from './mixer.js';
import { renderInstruments, SAMPLE_RATE } from './instruments.js';
import { SONGS } from './songs.js';

/**
 * BGM。外部の音源は使わず、生楽器の音を計算で作り（instruments.js）、小さな部屋の合奏のように並べて鳴らす。
 *
 * 曲は時間帯ごとに 1 つ（songs.js）：昼はピアノとギターの午後、夕方はギターが歌う静かな曲、夜はピアノの子守歌。
 * 時間帯が変わると、前の曲を数秒かけて消しながら、次の曲を頭から始める。
 * 人の演奏らしく、音ごとに強さと間合いを少しずらし、強い音ほど明るくする。
 *
 * 音を先に予約して鳴らす（先読みスケジューリング）。毎フレーム update() で
 * 0.3 秒先までの音を AudioContext の時計で予約するので、描画が少し
 * もたついても音はずれない。
 *
 * ブラウザはユーザーの操作があるまで音を出させないので、最初のクリック・
 * キー・VR 開始で AudioContext を作る（または再開する）。
 */

/**
 * 部屋の響き（インパルス応答）。はじめに壁からの反射がいくつか、そのあと細かい響きが続く。
 * 本物の部屋と同じに、高い音ほど早く消える
 */
function makeImpulse(ctx, seconds = 1.9) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let soft = 0;
    for (let i = 0; i < length; i++) {
      const k = i / length;
      soft += (0.62 * (1 - k) ** 2 + 0.05) * (Math.random() * 2 - 1 - soft);
      data[i] = soft * Math.exp(-5.2 * k) * Math.min(1, i / (ctx.sampleRate * 0.03));
    }
    for (const [ms, g] of [[11, 0.5], [17, 0.42], [23, 0.34], [31, 0.28], [41, 0.2]]) data[Math.floor(((ms + ch * 2.3) / 1000) * ctx.sampleRate)] += g;
  }
  return buffer;
}

/** 計算した波形を、鳴らせる形にする。{ piano: [{ midi, buffer }, …], … } */
export async function loadInstruments(ctx) {
  const bank = await renderInstruments();
  return Object.fromEntries(Object.entries(bank).map(([name, notes]) => [name, notes.map(({ midi, channels }) => {
    const buffer = ctx.createBuffer(channels.length, channels[0].length, SAMPLE_RATE);
    channels.forEach((data, ch) => buffer.copyToChannel(data, ch));
    return { midi, buffer };
  })]));
}

/** 曲の出口。響きは重いので、どの曲でも 1 つを使い回す */
export function createRoom(ctx, destination) {
  const reverb = ctx.createConvolver();
  reverb.buffer = makeImpulse(ctx);
  reverb.connect(destination);
  return { dry: destination, reverb };
}

/**
 * 1 曲。AudioContext（オフラインでもよい）・出口（createRoom）・楽器（loadInstruments）・曲（songs.js）を受け取り、
 * schedule(from, to) で [from, to) 秒（曲の頭からの時間）の音を予約する。
 * start は曲の頭に当たる AudioContext の時刻。
 */
export function createSong(ctx, room, instruments, song, start = ctx.currentTime) {
  const BEAT = 60 / song.bpm;
  const BAR = BEAT * song.beats;
  // 曲ごとの音量（曲の入れ替えで使う）。響きへ行く分も、いっしょに下げる
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  dry.connect(room.dry);
  wet.connect(room.reverb);
  const seats = Object.fromEntries(Object.entries(song.seats).map(([name, { level, pan, room: share }]) => {
    const input = ctx.createGain();
    input.gain.value = level;
    const place = ctx.createStereoPanner?.() ?? ctx.createGain();   // 古い Safari には無い
    if (place.pan) place.pan.value = pan;
    const send = ctx.createGain();
    send.gain.value = share;
    input.connect(place);
    place.connect(dry);
    place.connect(send).connect(wet);
    return [name, input];
  }));
  /** 人の手のずれ（秒）。中央に集まる */
  const sway = (seconds) => (Math.random() - Math.random()) * seconds;

  /**
   * 1 音。hold 秒で指（弓）を離し、release 秒で消える
   * @param {number} touch 強さ（0〜1）。弱い音は、高い成分を削って柔らかくする
   */
  function note(name, t, midi, touch, hold, release) {
    const near = instruments[name].reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
    const at = Math.max(ctx.currentTime, t);
    const source = ctx.createBufferSource();
    source.buffer = near.buffer;
    source.playbackRate.value = 2 ** ((midi - near.midi) / 12);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.Q.value = 0.4;
    tone.frequency.value = 900 + 8200 * touch ** 1.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(touch, at);
    gain.gain.setTargetAtTime(0, at + hold, release / 4);
    source.connect(tone).connect(gain).connect(seats[name]);
    source.start(at);
    source.stop(at + hold + release * 1.5);
  }

  /** 旋律の 1 つ下の、和音の音（3 度〜6 度下） */
  function under(midi, chord) {
    for (let m = midi - 3; m >= midi - 9; m--) if (chord.notes.some((c) => (m - c) % 12 === 0)) return m;
    return midi - 12;
  }

  /** パートごとの弾き方。b は小節 { i 何小節目, chord, melody, section, swell, last, add(拍, 鳴らす関数) } */
  const PARTS = {
    lead({ by, touch, under: harmony = 0 }, b) {
      for (const [beat, midi, beats] of b.melody) {
        const force = Math.min(1, (touch + (midi - song.middle) * 0.016 + (beat === 0 ? 0.06 : 0) + sway(0.05)) * b.swell);
        // ピアノはペダルを踏んでいるので、小節の終わりまで響く。ギターは次の音へ少し重ねる
        const toEnd = song.beats - beat - 0.1;
        const hold = (by === 'piano' ? Math.max(beats, toEnd) : Math.min(beats + 0.6, Math.max(beats, toEnd))) * BEAT;
        b.add(beat, (t) => {
          const late = sway(0.012);
          note(by, t + late, midi, force, hold, 0.5);
          if (harmony && beats >= 1.5) note(by, t + late + 0.012, under(midi, b.chord), force * harmony, hold, 0.5);
        });
      }
    },
    low({ touch }, b) {
      // 左手：低い根音と 5 度を、ずらして置く
      const low = b.chord.bass < 41 ? b.chord.bass + 12 : b.chord.bass;
      b.add(0, (t) => { note('piano', t, low, touch, BAR * 0.94, 0.5); note('piano', t + 0.02, low + 7, touch * 0.73, BAR * 0.94, 0.5); });
    },
    pick({ by, touch, shift = 0, ring }, b) {
      const pattern = song.picking[(b.i + shift) % song.picking.length];
      pattern.forEach((k, e) => {
        if (b.last && e > pattern.length / 2) return;            // 終わりの小節は、つまびくのをやめて響かせる
        const midi = k === 3 ? b.chord.notes[0] + 12 : b.chord.notes[k];
        const force = touch * song.accent[e] * b.swell * (1 + sway(0.12));
        b.add(e * 0.5, (t) => note(by, t + 0.006 + sway(0.011), midi, force, BEAT * (k === 0 ? Math.max(3, ring) : ring), 0.35));
      });
    },
    bass({ notes }, b) {
      for (const [beat, which, touch, beats] of notes) {
        if (b.last && beat > 0) continue;
        const { bass } = b.chord;
        const midi = which === 'root' ? bass : bass >= 41 ? bass - 5 : bass + 7;
        b.add(beat, (t) => note('bass', t + sway(0.009), midi, touch * b.swell, BEAT * beats, 0.25));
      }
    },
    pad({ touch }, b) {
      // 弦楽。B では和音を開いて、上の音を 1 オクターブ上へ
      const [low, mid, high] = b.chord.notes;
      const hold = Math.min(BAR * 0.97, 3.6);                    // 波形の長さ（4.6 秒）の中で消えるように
      for (const midi of b.section === 'B' ? [mid, high, low + 12] : [low, high]) b.add(0, (t) => note('strings', t + sway(0.03), midi, touch * b.swell, hold, 0.9));
    },
  };

  /** 曲の頭からの時刻 [from, to) にある音を予約する（ループをまたいでもよい） */
  function schedule(from, to) {
    const { bars, passes, form } = song;
    // 小節単位で見ていく。ループの何周目かも含めた通し番号
    for (let n = Math.max(0, Math.floor(from / BAR)); n <= Math.floor(to / BAR); n++) {
      const i = n % bars.length;
      const section = form[Math.floor(i / 8)];
      const [chordName, melody] = bars[i];
      const events = [];
      const b = {
        i, section, melody, chord: song.chords[chordName], last: i === bars.length - 1,
        // 4 小節のまとまりの中で、ふくらんで、おさまる
        swell: [0.9, 1, 1.06, 0.92][i % 4] * (section === 'B' ? 1.06 : 1),
        add(beat, play) { events.push([n * BAR + beat * BEAT, play]); },
      };
      for (const p of passes[Math.floor(n / bars.length) % passes.length]) if (!p.in || p.in === section) PARTS[p.part](p, b);
      for (const [t, play] of events) if (t >= from && t < to) play(start + t);
    }
  }

  return {
    schedule,
    start,
    /** seconds 秒かけて消す */
    fadeOut(seconds) {
      for (const g of [dry.gain, wet.gain]) { g.setValueAtTime(1, ctx.currentTime); g.linearRampToValueAtTime(0, ctx.currentTime + seconds); }
    },
    dispose() { dry.disconnect(); wet.disconnect(); },
  };
}

/** 曲の入れ替え：前の曲を FADE 秒かけて消し、ENTER 秒たってから次の曲を始める（調も速さも違うので、長くは重ねない） */
const FADE = 3;
const ENTER = 2;

/** 下げたときの大きさ（ふだんの何倍か。0.4 は -8dB）：女の子がしゃべっているあいだ（ducked）と、レース・海・ドライブ（behind） */
const LOW = 0.4;

/**
 * 実際に鳴らす BGM。update(dt, { ducked, paused, behind, theme }) を毎フレーム呼ぶ。
 * @param {{ volume?: number, enabled?: boolean }} options
 */
export function createMusic({ volume = 0.35, enabled = true } = {}) {
  let ctx = null;
  let master = null;
  let room = null;
  let instruments = null;
  let loading = false;
  let current = null;       // { key 時間帯, song, until どこまで予約したか（曲の頭からの秒） }
  let leaving = [];         // 消えていく曲 [{ song, until, gone 消え終わる時刻 }]
  let on = enabled;
  const LOOKAHEAD = 0.3;
  let duckHold = 0;
  /** 乗り物の音の後ろへ下がっている度合いを入れた大きさ（LOW〜1） */
  let backdrop = 1;
  let pauseHold = 0;

  /** ユーザー操作のあとで呼ぶ。AudioContext を作る / 再開する */
  function unlock() {
    if (!on) return;
    try {
      if (!ctx) {
        ctx = audioContext();
        if (!ctx) return;
        master = ctx.createGain();
        master.gain.value = 0;
        master.connect(bus('music'));
      }
      // 楽器の音を作るのに 1 秒ほどかかる。できたところから曲を始める
      if (!loading) {
        loading = true;
        loadInstruments(ctx).then((bank) => { room = createRoom(ctx, master); instruments = bank; })
          .catch((error) => console.warn('BGM の楽器を作れませんでした', error));
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch {
      // 音が出せない環境でも、ほかは止めない
    }
  }

  const events = ['pointerdown', 'keydown', 'touchstart'];
  for (const name of events) window.addEventListener(name, unlock, { passive: true });

  /** 時間帯の曲に替える。silent（止まっている）なら、待たずに替える */
  function change(key, silent) {
    const now = ctx.currentTime;
    let start = now + 0.1;
    if (current && !silent) {
      // まだ始まっていない曲は、そのまま取りやめて、始まる時刻だけ引き継ぐ（時間帯を続けて替えたとき）
      if (current.song.start > now + LOOKAHEAD) { start = current.song.start; current.song.dispose(); } else {
        current.song.fadeOut(FADE);
        leaving.push({ ...current, gone: now + FADE });
        start = now + ENTER;
      }
    } else current?.song.dispose();
    current = { key, song: createSong(ctx, room, instruments, SONGS[key], start), until: 0 };
  }

  /** 0.3 秒先まで予約する */
  function book(playing) {
    const now = ctx.currentTime - playing.song.start;
    const to = now + LOOKAHEAD;
    const from = Math.max(playing.until, now, 0);
    if (to <= from) return;
    playing.song.schedule(from, to);
    playing.until = to;
  }

  /**
   * @param {number} dt
   * @param {{ ducked?: boolean, paused?: boolean, behind?: boolean, theme?: string }} state ducked：小さくする（女の子がしゃべっている）。
   *   paused：止める（ほかの曲が鳴っている。メリーゴーランド）。
   *   behind：後ろへ下げて、エンジンや水の音を聞かせる（レース・海・ドライブ）。theme：時間帯（themes.js の名前）
   */
  function update(dt, { ducked = false, paused = false, behind = false, theme = 'day' } = {}) {
    if (!instruments || ctx.state !== 'running') return;
    // ほかの曲が終わっても、その余韻が消えるまで 1.5 秒待ってから戻す（2 つの曲が重ならないように）
    if (paused) pauseHold = 1.5; else pauseHold = Math.max(0, pauseHold - dt);
    const silent = !on || pauseHold > 0;
    const key = SONGS[theme] ? theme : 'day';
    if (current?.key !== key) change(key, silent);
    leaving = leaving.filter((l) => { if (ctx.currentTime < l.gone) return true; l.song.dispose(); return false; });
    // 止めているあいだは予約しない（再開は今の位置から）
    if (!silent) { book(current); leaving.forEach(book); }
    // しゃべっているあいだは下げる。オンオフもここでなめらかに
    // 下げるのは速く（-8dB、0.08 秒）、戻すのは 0.3 秒待ってからゆっくり（0.4 秒）。台詞の合間ごとに上下しないように
    if (ducked) duckHold = 0.3; else duckHold = Math.max(0, duckHold - dt);
    const low = ducked || duckHold > 0;
    // 乗るとゆっくり下がり、降りるともっとゆっくり戻る。しゃべっているあいだと重なっても、二重には下げない
    backdrop += ((behind ? LOW : 1) - backdrop) * (1 - Math.exp(-dt / (behind ? 0.8 : 1.5)));
    const target = silent ? 0 : volume * (low ? Math.min(LOW, backdrop) : backdrop);
    master.gain.setTargetAtTime(target, ctx.currentTime, ducked || paused ? 0.08 : 0.4);
  }

  return {
    unlock,
    update,
    /** オン / オフを切り替える。オンにしたときは操作の中から呼ばれるので、ここで鳴らし始められる */
    toggle() {
      on = !on;
      if (on) unlock();
      return on;
    },
    get on() { return on; },
    /** 検証用 */
    get context() { return ctx; },
    get level() { return master ? master.gain.value : 0; },
    get playing() { return { song: current?.key ?? null, leaving: leaving.map((l) => l.key) }; },
  };
}
import { common, type Prepared } from "../prepare";

/** 階段の 1 段の間隔（ms）と段数。STEP_MIN より速いものは、まとめて流すのでディレイとみなす */
const STEP_MIN = 45;
const STEP_MAX = 150;
const STAIRS_LEN = 4;
/** 間隔がこの割合より変わったら、別の階段とみなす */
const STEP_TOLERANCE = 0.25;
/** 二重階段の 1 段の間隔（ms）の平均の上限。これより遅いものは、ガチ押しか、ただの同時押しの並び */
const DOUBLE_STEP_MAX = 100;
/** 2 つ押しの形が、向きを変えながら 1 つずつ隣へ動き続ける回数。これ以上なら二重階段とみなす */
const SLIDE_LEN = 4;
/** 1 回きりの二重階段とみなす段数と、次の二重階段までの間隔（ms）。おかずなので、二重階段に数えない */
const LONE_LEN = 4;
const LONE_GAP = 2000;
/** 並びのうちこの割合以上がデニムなら、行き来しているだけで階段ではない */
const DENIM_SHARE = 0.8;
/** 並びのうちこの割合以上がガチ押しなら、同時押しの中に階段の形が見えるだけで階段ではない */
const GACHI_SHARE = 0.5;
/** 階段の所の鍵盤のうち、階段がこの割合に満たなければ、物量や同時押しに埋もれて階段には見えない */
const VISIBLE_SHARE = 0.6;
/** 速い階段（2 つ飛ばしまで認める）。二重階段がこれより速いと、ディレイになる */
const FAST_MAX = 60;
const FAST_WEIGHT = 2.3;
/** 1 つずつの鍵盤で続く階段の、この間隔（ms）までを速い階段とみなす */
const FAST_SINGLE_MAX = 72;
/** 速い階段がこの段数以上続く（折り返してもよい）ときの重み */
const SPIRAL_LEN = 12;
const SPIRAL_WEIGHT = 5;
/** ゴミ付き階段: 間にほかの鍵盤が入る速い階段。1 段の間隔（ms）の上限とずれの上限・段数・階段が占める割合の下限・重み */
const LITTER_MAX = 75;
const LITTER_DRIFT = 14;
const LITTER_LEN = 6;
const LITTER_SHARE = 0.5;
const LITTER_WEIGHT = 6;

/** 1 段ずつ隣へ動くひと続き。from〜to は鍵盤イベントの並びの番号、lane は to の鍵盤 */
type Span = { from: number; to: number };
type Run = { from: number; to: number; lane: number; dir: number };

const laneAt = (r: Run, x: number) => r.lane - r.dir * (r.to - x);

function findRuns({ events, keyEvents }: Prepared): Run[] {
  const ev = (x: number) => events[keyEvents[x]!]!;
  const gap = (x: number) => ev(x).ms - ev(x - 1).ms;
  let prev = new Map<number, number>();
  const runs: Run[] = [];
  const id = (lane: number, dir: number) => lane * 4 + dir;
  const flush = (x: number, next: Map<number, number>) => {
    for (const [k, len] of prev) {
      const dir = k % 4 === 1 ? 1 : -1;
      const lane = (k - dir) / 4;
      if (next.get(id(lane + dir, dir)) !== len + 1 && len >= 3) runs.push({ from: x - len + 1, to: x, lane, dir });
    }
  };
  for (let x = 1; x < keyEvents.length; x++) {
    const cur = new Map<number, number>();
    const g = gap(x);
    if (g >= STEP_MIN && g <= STEP_MAX) {
      for (const l of ev(x).keys) {
        for (const d of [1, -1]) {
          if (!ev(x - 1).keys.has(l - d)) continue;
          let len = prev.get(id(l - d, d)) ?? 1;
          if (len > 1 && Math.abs(gap(x - 1) - g) > Math.max(12, STEP_TOLERANCE * g)) len = 1;
          cur.set(id(l, d), len + 1);
        }
      }
    }
    flush(x - 1, cur);
    prev = cur;
  }
  flush(keyEvents.length - 1, new Map());
  return runs.sort((a, b) => a.from - b.from);
}

/**
 * 階段と二重階段。doubleFast は、速すぎてディレイになる二重階段
 * @param denim ノーツ → デニムの強さ
 * @param gachi ノーツ → ガチ押しの強さ
 */
export function detectStairs(p: Prepared, denim: readonly number[], gachi: readonly number[]) {
  const { notes, events, keyEvents } = p;
  const stairs = notes.map(() => 0);
  const doubleStairs = notes.map(() => 0);
  const doubleFast = notes.map(() => 0);
  const noteAt = (x: number, lane: number) => events[keyEvents[x]!]!.notes.findLast((i) => notes[i]!.lane === lane);
  const mark = (out: number[], x: number, lane: number, w: number) => {
    const i = noteAt(x, lane);
    if (i !== undefined) out[i] = w;
  };
  const keys = (x: number) => events[keyEvents[x]!]!.keys;
  const msAt = (x: number) => events[keyEvents[x]!]!.ms;
  /** 並びのうち、test に当てはまるノーツを含むイベントの割合 */
  const share = ({ from, to }: Span, test: (note: number) => boolean) => keyEvents.slice(from, to + 1).filter((e) => events[e]!.notes.some(test)).length / (to - from + 1);
  /** 階段の所にある鍵盤のうち、階段になっているものの割合 */
  const visible = ({ from, to }: Run) => (to - from + 1) / keyEvents.slice(from, to + 1).reduce((n, e) => n + events[e]!.keys.size, 0);
  /** 同時押しの形のまま、まるごと隣へ動く */
  const slides = ({ from, to, dir }: Run) =>
    keyEvents.slice(from + 1, to + 1).every((_, k) => {
      const [a, b] = [keys(from + k), keys(from + k + 1)];
      return a.size >= 2 && a.size === b.size && [...a].every((l) => b.has(l + dir));
    });
  const runs = findRuns(p).filter((r) => slides(r) || share(r, (i) => denim[i]! > 0) < DENIM_SHARE);
  for (const r of runs) {
    if (r.to - r.from + 1 < STAIRS_LEN || share(r, (i) => gachi[i]! > 0) >= GACHI_SHARE) continue;
    if (!slides(r) && visible(r) < VISIBLE_SHARE) continue;
    for (let x = r.from; x <= r.to; x++) mark(stairs, x, laneAt(r, x), 1);
  }
  // 二重階段: 2 つの階段が同時に動く。左右対称は 4 回以上、同じ向きは 3 回以上（3 回なら 2 つ押しだけのとき）
  const pairs: { from: number; to: number; step: number; runs: Run[] }[] = [];
  runs.forEach((a, i) => {
    for (const b of runs.slice(i + 1)) {
      if (b.from > a.to) break;
      const lo = b.from;
      const hi = Math.min(a.to, b.to);
      const len = hi - lo + 1;
      const sameDir = a.dir === b.dir;
      if (len < (sameDir ? 3 : 4)) continue;
      if (sameDir && laneAt(a, hi) === laneAt(b, hi)) continue;
      const xs = Array.from({ length: len }, (_, k) => lo + k);
      const step = (msAt(hi) - msAt(lo)) / (len - 1);
      if (step > DOUBLE_STEP_MAX) continue;
      // 3 つ押しどうしの交互（135・246）は、階段に見えるが動いていない
      if (xs.slice(2).some((x) => common(keys(x), keys(x - 2)).length >= (sameDir ? 2 : 3))) continue;
      if (len < 4 && !xs.every((x) => events[keyEvents[x]!]!.keys.size === 2)) continue;
      pairs.push({ from: lo, to: hi, step, runs: [a, b] });
    }
  });
  for (const a of pairs) {
    const fast = a.step < FAST_MAX;
    const near = pairs.some((b) => (b.from !== a.from || b.to !== a.to) && msAt(b.from) - msAt(a.to) < LONE_GAP && msAt(a.from) - msAt(b.to) < LONE_GAP);
    if (!fast && !near && a.to - a.from + 1 <= LONE_LEN) continue;
    for (let x = a.from; x <= a.to; x++) for (const r of a.runs) mark(fast ? doubleFast : doubleStairs, x, laneAt(r, x), 1);
  }
  // 2 つ押しの形が、向きを変えながら隣へ動き続けるもの
  for (const s of findSlides(p)) {
    if (share(s, (i) => denim[i]! > 0) >= DENIM_SHARE) continue;
    for (let x = s.from; x <= s.to; x++) for (const lane of s.lanes[x - s.from]!) mark(doubleStairs, x, lane, 1);
  }
  markFast(p, (x, lane, w) => mark(stairs, x, lane, w));
  // 二重階段やディレイとして数えたノーツは、階段に数えない
  const litter = detectLittered(p);
  return { stairs: stairs.map((v, i) => (doubleStairs[i]! > 0 || doubleFast[i]! > 0 ? 0 : v)).map((v, i) => (doubleStairs[i]! > 0 ? 0 : Math.max(v, litter[i]!))), doubleStairs, doubleFast };
}

/** 2 つ押しの形がまるごと隣へ動く所が、向きを変えながら続く並び。同じ向きに 2 回続けて動く所を含むものだけ */
function findSlides({ events, keyEvents }: Prepared): { from: number; to: number; lanes: number[][] }[] {
  const keys = (x: number) => [...events[keyEvents[x]!]!.keys].sort((a, b) => a - b);
  const gap = (x: number) => events[keyEvents[x]!]!.ms - events[keyEvents[x - 1]!]!.ms;
  /** x-1 の組 pair が x で動く先 */
  const move = (x: number, pair: number[]) => {
    if (x >= keyEvents.length || gap(x) < FAST_MAX || gap(x) > DOUBLE_STEP_MAX) return null;
    const ks = keys(x);
    const d = [1, -1].find((v) => pair.every((l) => ks.includes(l + v)));
    return d && ks.length <= 3 ? d : null;
  };
  const out: { from: number; to: number; lanes: number[][] }[] = [];
  for (let x = 0; x < keyEvents.length - 1; x++) {
    const ks = keys(x);
    if (ks.length < 2 || ks.length > 3) continue;
    let best: { to: number; lanes: number[][] } | null = null;
    for (const start of ks.flatMap((a, i) => ks.slice(i + 1).map((b) => [a, b]))) {
      const lanes = [start];
      const dirs: number[] = [];
      for (let y = x + 1, d = move(y, start); d !== null; y++, d = move(y, lanes.at(-1)!)) {
        dirs.push(d);
        lanes.push(lanes.at(-1)!.map((l) => l + d!));
      }
      // 行き来するだけのもの・一方へ動くだけのものは、ここでは数えない
      const moves = dirs.some((d, i) => d === dirs[i + 1]) && new Set(dirs).size > 1;
      if (lanes.length >= SLIDE_LEN && moves && lanes.length > (best?.lanes.length ?? 0)) best = { to: x + lanes.length - 1, lanes };
    }
    if (!best) continue;
    out.push({ from: x, ...best });
    x = best.to - 1;
  }
  return out;
}

/** ゴミ付き階段: 端から端へ速く 1 つずつ隣へ動く階段に、ほかの鍵盤が混ざる */
function detectLittered({ notes, events, keyEvents }: Prepared): number[] {
  const ev = (x: number) => events[keyEvents[x]!]!;
  const out = notes.map(() => 0);
  for (let x = 0; x < keyEvents.length; x++) {
    for (const lane of ev(x).keys) {
      for (const dir of [1, -1]) {
        const path = [x];
        for (let l = lane + dir; l >= 1 && l <= 7; l += dir) {
          const at = path.at(-1)!;
          const before = path.length > 1 ? ev(at).ms - ev(path.at(-2)!).ms : null;
          let y = at + 1;
          const fits = (g: number) => g >= STEP_MIN && (before === null || Math.abs(g - before) <= LITTER_DRIFT);
          while (y < keyEvents.length && ev(y).ms - ev(at).ms <= LITTER_MAX && !(ev(y).keys.has(l) && fits(ev(y).ms - ev(at).ms))) y++;
          if (y >= keyEvents.length || ev(y).ms - ev(at).ms > LITTER_MAX) break;
          path.push(y);
        }
        if (path.length < LITTER_LEN) continue;
        const total = keyEvents.slice(x, path.at(-1)! + 1).reduce((n, e) => n + events[e]!.keys.size, 0);
        if (total === path.length || path.length / total < LITTER_SHARE) continue;
        path.forEach((y, k) => {
          const i = ev(y).notes.find((n) => notes[n]!.lane === lane + dir * k);
          if (i !== undefined) out[i] = LITTER_WEIGHT;
        });
      }
    }
  }
  return out;
}

/** 速い階段: 1 つずつの鍵盤が、同じ向きに 1〜2 つずつ 4 回以上動く */
function markFast({ events, keyEvents }: Prepared, mark: (x: number, lane: number, weight: number) => void) {
  const single = (x: number) => (events[keyEvents[x]!]!.keys.size === 1 ? [...events[keyEvents[x]!]!.keys][0]! : null);
  const step = (x: number, dir: number) => {
    const a = single(x);
    const b = single(x + 1);
    const g = events[keyEvents[x + 1]!]!.ms - events[keyEvents[x]!]!.ms;
    return a !== null && b !== null && g >= STEP_MIN && g <= FAST_SINGLE_MAX && dir * (b - a) >= 1 && dir * (b - a) <= 2;
  };
  const spans: Span[] = [];
  for (let x = 0; x < keyEvents.length - 1; x++) {
    let best = x;
    for (const d of [1, -1]) {
      let y = x;
      while (y < keyEvents.length - 1 && step(y, d)) y++;
      best = Math.max(best, y);
    }
    if (best - x < STAIRS_LEN - 1) continue;
    if (spans.at(-1)?.to === x) spans.at(-1)!.to = best;
    else spans.push({ from: x, to: best });
    x = best - 1;
  }
  for (const { from, to } of spans) {
    for (let y = from; y <= to; y++) mark(y, single(y)!, to - from + 1 >= SPIRAL_LEN ? SPIRAL_WEIGHT : FAST_WEIGHT);
  }
}

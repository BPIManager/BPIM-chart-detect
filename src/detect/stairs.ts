import { common, type Prepared } from "../prepare";

/** 階段の 1 段の間隔（ms）と段数。STEP_MIN より速いものは、まとめて流すのでディレイとみなす */
const STEP_MIN = 45;
const STEP_MAX = 150;
const STAIRS_LEN = 4;
/** 間隔がこの割合より変わったら、別の階段とみなす */
const STEP_TOLERANCE = 0.25;
/** 二重階段の 1 段の間隔（ms）の平均の上限。これより遅いものは、ただの同時押しの並び */
const DOUBLE_STEP_MAX = 115;
/** 速い階段（2 つ飛ばしまで認める） */
const FAST_MAX = 60;
const FAST_WEIGHT = 2.3;

/** 1 段ずつ隣へ動くひと続き。from〜to は鍵盤イベントの並びの番号、lane は to の鍵盤 */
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

/** 階段と二重階段 */
export function detectStairs(p: Prepared) {
  const { notes, events, keyEvents } = p;
  const stairs = notes.map(() => 0);
  const doubleStairs = notes.map(() => 0);
  const noteAt = (x: number, lane: number) => events[keyEvents[x]!]!.notes.findLast((i) => notes[i]!.lane === lane);
  const mark = (out: number[], x: number, lane: number, w: number) => {
    const i = noteAt(x, lane);
    if (i !== undefined) out[i] = w;
  };
  const keys = (x: number) => events[keyEvents[x]!]!.keys;
  const runs = findRuns(p);
  for (const r of runs) {
    if (r.to - r.from + 1 < STAIRS_LEN) continue;
    for (let x = r.from; x <= r.to; x++) mark(stairs, x, laneAt(r, x), 1);
  }
  // 二重階段: 2 つの階段が同時に動く。左右対称は 4 回以上、同じ向きは 3 回以上（3 回なら 2 つ押しだけのとき）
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
      if ((events[keyEvents[hi]!]!.ms - events[keyEvents[lo]!]!.ms) / (len - 1) > DOUBLE_STEP_MAX) continue;
      // 3 つ押しどうしの交互（135・246）は、階段に見えるが動いていない
      if (xs.slice(2).some((x) => common(keys(x), keys(x - 2)).length >= (sameDir ? 2 : 3))) continue;
      if (len < 4 && !xs.every((x) => events[keyEvents[x]!]!.keys.size === 2)) continue;
      for (const x of xs) for (const r of [a, b]) mark(doubleStairs, x, laneAt(r, x), 1);
    }
  });
  markFast(p, (x, lane) => mark(stairs, x, lane, FAST_WEIGHT));
  return { stairs, doubleStairs };
}

/** 速い階段: 1 つずつの鍵盤が、同じ向きに 1〜2 つずつ 4 回以上動く */
function markFast({ events, keyEvents }: Prepared, mark: (x: number, lane: number) => void) {
  const single = (x: number) => (events[keyEvents[x]!]!.keys.size === 1 ? [...events[keyEvents[x]!]!.keys][0]! : null);
  const step = (x: number, dir: number) => {
    const a = single(x);
    const b = single(x + 1);
    const g = events[keyEvents[x + 1]!]!.ms - events[keyEvents[x]!]!.ms;
    return a !== null && b !== null && g >= STEP_MIN && g <= FAST_MAX && dir * (b - a) >= 1 && dir * (b - a) <= 2;
  };
  for (let x = 0; x < keyEvents.length - 1; x++) {
    let best = x;
    for (const d of [1, -1]) {
      let y = x;
      while (y < keyEvents.length - 1 && step(y, d)) y++;
      best = Math.max(best, y);
    }
    if (best - x < STAIRS_LEN - 1) continue;
    for (let y = x; y <= best; y++) mark(y, single(y)!);
    x = best - 1;
  }
}

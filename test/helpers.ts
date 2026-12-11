import type { ChartHold, ChartInput } from "../src";

type Hit = { at: number; lanes: number[] };

/** 16 分 = 8、1 小節 = 128 の位置で書いた譜面を作る */
export function chart(hits: Hit[], { bpm = 150, holds = [] as { lane: number; from: number; to: number }[] } = {}): ChartInput {
  const msPer = 60000 / bpm / 32;
  const notes = hits
    .flatMap(({ at, lanes }) => lanes.map((lane) => ({ at, lane })))
    .concat(holds.flatMap((h) => [{ at: h.from, lane: h.lane }, { at: h.to, lane: h.lane }]))
    .sort((a, b) => a.at - b.at)
    .map(({ at, lane }, i) => ({ index: i + 1, measure: Math.floor(at / 128) + 1, pos: at % 128, lane, abs: at, ms: at * msPer }));
  const last = Math.max(0, ...notes.map((n) => n.measure));
  const ms = Array.from({ length: last + 1 }, (_, i) => i + 1);
  const at = (p: number) => ({ abs: p, ms: p * msPer });
  return {
    notes,
    holds: holds.map((h): ChartHold => ({ lane: h.lane, start: at(h.from), end: at(h.to) })),
    measureLens: Object.fromEntries(ms.map((m) => [m, 128])),
    measureMs: Object.fromEntries(ms.map((m) => [m, (m - 1) * 128 * msPer])),
    tempo: { ms: [0], bpm: [bpm] },
  };
}

/** step 間隔で、並べた鍵盤を順に置く */
export const seq = (lanes: (number | number[])[], { step = 8, from = 0 } = {}): Hit[] => lanes.map((l, i) => ({ at: from + i * step, lanes: [l].flat() }));

export const repeat = <T,>(xs: T[], n: number): T[] => Array.from({ length: n }, () => xs).flat();

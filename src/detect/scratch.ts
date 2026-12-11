import type { Prepared } from "../prepare";

/** 皿の前後この時間（ms）以内の鍵盤を、皿複合とみなす */
const MIX_MS = 70;

export function detectScratch({ notes, scratchHolds }: Prepared) {
  const times = notes.filter((n) => n.lane === 0).map((n) => n.ms);
  const scratch = notes.map((n) => (n.lane === 0 ? 1 : 0));
  let j = 0;
  const scratchMix = notes.map((n) => {
    if (n.lane === 0) return 0;
    while (j < times.length && times[j]! < n.ms) j++;
    const near = Math.min(Math.abs(n.ms - (times[j - 1] ?? Infinity)), Math.abs(n.ms - (times[j] ?? Infinity)));
    return near <= MIX_MS || scratchHolds.some((h) => n.ms > h.start.ms && n.ms < h.end.ms) ? 1 : 0;
  });
  return { scratch, scratchMix };
}

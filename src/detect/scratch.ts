import type { Prepared } from "../prepare";

/** 皿の前後この時間（ms）までの鍵盤を、皿複合とみなす。皿に近いほど重く数える */
const MIX_MS = 110;
/** 同時とみなす間隔（ms） */
const SAME_MS = 2;
/** 前の皿との間隔がこれより短い皿は、往復でまとめて回せるので軽く数える（ms） */
const SCRATCH_GAP = 110;
/** 同時押しの鍵盤が 1 つ増えるごとに足す重み。同時押しは 1 回の動きとして数える */
const CHORD_EXTRA = 0.5;

export function detectScratch({ notes, scratchHolds }: Prepared) {
  const times = notes.filter((n) => n.lane === 0).map((n) => n.ms);
  let k = 0;
  const scratch = notes.map((n) => {
    if (n.lane !== 0) return 0;
    const gap = n.ms - (times[k - 1] ?? -Infinity);
    k++;
    return Math.min(1, gap / SCRATCH_GAP);
  });
  // 鍵盤の打鍵（同じ時刻の鍵盤は 1 回）と、その重み
  const keys: { ms: number; weight: number }[] = [];
  for (const n of notes) {
    if (n.lane === 0) continue;
    const last = keys[keys.length - 1];
    if (last && n.ms - last.ms < SAME_MS) last.weight += CHORD_EXTRA;
    else keys.push({ ms: n.ms, weight: 1 });
  }
  // 皿ごとに、前後の鍵盤の打鍵を近さに応じて足す。同時押しの間に挟まる皿も数える
  let from = 0;
  const scratchMix = notes.map((n) => {
    if (n.lane !== 0) return scratchHolds.some((h) => n.ms > h.start.ms && n.ms < h.end.ms) ? 1 : 0;
    while (from < keys.length && keys[from]!.ms < n.ms - MIX_MS) from++;
    let sum = 0;
    for (let i = from; i < keys.length && keys[i]!.ms <= n.ms + MIX_MS; i++) {
      const near = Math.abs(keys[i]!.ms - n.ms);
      sum += (near < SAME_MS ? 1 : Math.max(0, 1 - near / MIX_MS)) * keys[i]!.weight;
    }
    return sum;
  });
  return { scratch, scratchMix };
}

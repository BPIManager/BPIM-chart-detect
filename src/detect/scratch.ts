import type { Prepared } from "../prepare";

/** 皿の前後この時間（ms）までの鍵盤を、皿複合とみなす。皿に近いほど重く数える */
const MIX_MS = 110;
/** 同時とみなす間隔（ms） */
const SAME_MS = 2;
/** 前の皿との間隔がこれより短い皿は、往復でまとめて回せるので軽く数える（ms） */
const SCRATCH_GAP = 110;
/** 同時押しの鍵盤が 1 つ増えるごとに足す重み。同時押しは 1 回の動きとして数える */
const CHORD_EXTRA = 0.25;

export function detectScratch({ notes, scratchHolds }: Prepared) {
  const times = notes.filter((n) => n.lane === 0).map((n) => n.ms);
  let k = 0;
  const scratch = notes.map((n) => {
    if (n.lane !== 0) return 0;
    const gap = n.ms - (times[k - 1] ?? -Infinity);
    k++;
    return Math.min(1, gap / SCRATCH_GAP);
  });
  // 同じ時刻の鍵盤の数
  const chordSize = new Map<number, number>();
  for (const n of notes) if (n.lane !== 0) chordSize.set(Math.round(n.ms / SAME_MS), (chordSize.get(Math.round(n.ms / SAME_MS)) ?? 0) + 1);
  let j = 0;
  const scratchMix = notes.map((n) => {
    if (n.lane === 0) return 0;
    while (j < times.length && times[j]! < n.ms) j++;
    const near = Math.min(Math.abs(n.ms - (times[j - 1] ?? Infinity)), Math.abs(n.ms - (times[j] ?? Infinity)));
    const size = chordSize.get(Math.round(n.ms / SAME_MS)) ?? 1;
    const perKey = (1 + CHORD_EXTRA * (size - 1)) / size;
    if (near < SAME_MS || scratchHolds.some((h) => n.ms > h.start.ms && n.ms < h.end.ms)) return perKey;
    return Math.max(0, 1 - near / MIX_MS) * perKey;
  });
  return { scratch, scratchMix };
}

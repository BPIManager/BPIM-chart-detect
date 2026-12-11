import type { Prepared } from "../prepare";
import type { ChartInput } from "../types";

/** BPM の変化の直前・直後に、これだけ打鍵がなければ、速度を合わせ直せる（ms） */
const REST_MS = 1000;
/** 1 打鍵が BPM の変化に振り回される範囲（ms） */
const BEFORE_MS = 1500;
const AFTER_MS = 500;
/** 1 打鍵に数える変化の大きさの上限（BPM が何倍になるか。log2） */
const CHANGE_MAX = 1.5;
/** 同時とみなす幅（ms） */
const SAME_MS = 1;

/** ソフラン。速度を合わせ直せない BPM の変化の前後で叩くノーツに、変化の大きさを付ける */
export function detectSoflan({ tempo }: Pick<ChartInput, "tempo">, { notes }: Prepared): number[] {
  const times = [...new Set(notes.map((n) => n.ms))];
  // 合わせ直せる変化を除いた、BPM の移り変わり（log2）
  const steps: { ms: number; level: number }[] = [];
  let level = 0;
  for (let k = 1; k < tempo.ms.length; k++) {
    const ms = tempo.ms[k]!;
    if (canAdjust(times, ms)) continue;
    level += Math.log2(Math.max(tempo.bpm[k]!, 1) / Math.max(tempo.bpm[k - 1]!, 1));
    steps.push({ ms, level });
  }
  return notes.map(({ ms }) => {
    let [lo, hi] = [Infinity, -Infinity];
    let at = 0;
    for (const s of steps) {
      if (s.ms <= ms - BEFORE_MS) at = s.level;
      else if (s.ms <= ms + AFTER_MS) [lo, hi] = [Math.min(lo, s.level), Math.max(hi, s.level)];
    }
    return Math.min(Math.max(hi, at) - Math.min(lo, at), CHANGE_MAX);
  });
}

/** 変化の直前か直後に、打鍵のない時間が十分あるか */
function canAdjust(times: readonly number[], ms: number): boolean {
  const before = times.findLast((t) => t < ms - SAME_MS) ?? -Infinity;
  const after = times.find((t) => t > ms + SAME_MS) ?? Infinity;
  return ms - before >= REST_MS || after - ms >= REST_MS;
}

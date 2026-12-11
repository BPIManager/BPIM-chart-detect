import type { Prepared } from "../prepare";

const SCRATCH_WEIGHT = 1.5;

/**
 * CN。数の多さではなく、押しながら何をさせられるかで見る。
 * - mix: 押しながら叩く、ほかの鍵盤・皿
 * - multi: 2 本以上押しながら叩く
 * - stagger: ほかの CN を押している間や、入れ替わりに押す・離す
 */
export function detectCharge({ notes, eventOf, keyHolds, isHead, isTail }: Prepared) {
  const zeros = () => notes.map(() => 0);
  const chargeMix = zeros();
  const chargeMulti = zeros();
  const chargeStagger = zeros();
  const ends = zeros();
  if (keyHolds.length > 0) {
    notes.forEach((n, i) => {
      const held = keyHolds.filter((h) => h.lane !== n.lane && h.start.ms < n.ms - 1 && h.end.ms > n.ms + 1).length;
      const end = n.lane > 0 && (isHead[i]! || isTail[i]!);
      if (end) {
        ends[i] = 0.5;
        const own = keyHolds.filter((h) => h.lane === n.lane && (Math.abs(h.start.abs - n.abs) < 0.5 || Math.abs(h.end.abs - n.abs) < 0.5));
        const twin = (h: (typeof keyHolds)[number]) => own.some((o) => Math.abs(h.start.ms - o.start.ms) < 2 && Math.abs(h.end.ms - o.end.ms) < 2);
        if (keyHolds.some((h) => h.lane !== n.lane && h.start.ms <= n.ms + 1 && h.end.ms >= n.ms - 1 && !twin(h))) chargeStagger[i] = 1;
      }
      if (held >= 1 && !end) chargeMix[i] = n.lane === 0 ? SCRATCH_WEIGHT : 1;
      if (held >= 2 && !isTail[i]) chargeMulti[i] = held - 1;
    });
    // 同時に押す（離す）CN は、まとめて 1 回と数える
    for (const flag of [isHead, isTail]) {
      for (const group of Map.groupBy(notes.flatMap((_, i) => (flag[i] && chargeStagger[i]! > 0 ? [i] : [])), (i) => eventOf[i]!).values()) {
        for (const i of group) chargeStagger[i]! /= group.length;
      }
    }
  }
  const charge = notes.map((_, i) => ends[i]! + chargeMix[i]! + chargeMulti[i]! + chargeStagger[i]!);
  return { charge, chargeMix, chargeMulti, chargeStagger };
}

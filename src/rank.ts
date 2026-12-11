import { SPARSE_ELEMENTS, type ElementId } from "./elements";

/** これ以上を「強い」とみなす（0〜100。全小節の上位 15%） */
export const STRONG = 85;
/** 出る小節が限られる要素で、「強い」とみなす割合（その要素がある小節の上位 30%） */
const SPARSE_STRONG = 0.7;

/** 昇順の分位点。cuts[k] = 下から (k+1)/cuts.length の位置の値 */
export type Cuts = readonly number[];

/** 値の並びから分位点を作る */
export function buildCuts(values: readonly number[], steps: number): number[] {
  const s = [...values].sort((a, b) => a - b);
  if (s.length === 0) return [];
  return Array.from({ length: steps }, (_, k) => Number(s[Math.max(0, Math.ceil(((k + 1) * s.length) / steps) - 1)]!.toPrecision(6)));
}

/** x より小さい分位点の割合（0〜1） */
export function fractionBelow(cuts: Cuts, x: number): number {
  let lo = 0;
  let hi = cuts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cuts[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  return cuts.length > 0 ? lo / cuts.length : 0;
}

/** 小節の強さを、基準の小節の中での順位（0〜100、大きいほど強い）にする。なければ 0 */
export function rankMeasure(element: ElementId, value: number, cuts: Cuts): number {
  if (value <= 0) return 0;
  const q = fractionBelow(cuts, value);
  if (!SPARSE_ELEMENTS.has(element)) return Math.floor(q * 100);
  if (q < SPARSE_STRONG) return Math.max(1, Math.floor((q / SPARSE_STRONG) * STRONG));
  return Math.floor(STRONG + ((q - SPARSE_STRONG) / (1 - SPARSE_STRONG)) * (100 - STRONG));
}

/** 強い小節の続き（from〜to は並びの番号） */
export function strongRuns(ranks: readonly number[], threshold = STRONG): { from: number; to: number }[] {
  const on = ranks.map((r) => r >= threshold);
  // 1 小節だけのすき間は、つなげる
  const joined = on.map((v, i) => v || (on[i - 1] === true && on[i + 1] === true));
  const out: { from: number; to: number }[] = [];
  joined.forEach((v, i) => {
    if (!v) return;
    const prev = out.at(-1);
    if (prev && prev.to === i - 1) prev.to = i;
    else out.push({ from: i, to: i });
  });
  return out;
}

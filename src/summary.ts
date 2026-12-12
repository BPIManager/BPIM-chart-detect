import type { ChartAnalysis } from "./analyze";
import { CHART_ELEMENTS, ELEMENTS, MERGED_INTO, SPARSE_ELEMENTS, type ElementId } from "./elements";
import { buildCuts, fractionBelow, rankMeasure, STRONG, strongRuns, type Cuts } from "./rank";
import { BASELINE } from "./baseline";

/** 強さを比べる基準。☆12 の全譜面から作る */
export type Baseline = {
  /** 基準にした譜面の数 */
  charts: number;
  /** 要素 → 小節の値の分位点（限られた小節にだけ出る要素は、出た小節だけ） */
  measure: Record<ElementId, Cuts>;
  /** 要素 → 譜面の値の分位点。mean = 全小節の平均、top = 強い 8 小節の平均 */
  chart: Record<ElementId, { mean: Cuts; top: Cuts }>;
};

/** 曲の中の、その要素が強い区間 */
export type Section = {
  /** 小節番号 */
  from: number;
  to: number;
  /** 区間の中でいちばん強い小節の順位（0〜100） */
  strength: number;
};

/** 譜面の要素 1 つの要約 */
export type ElementSummary = {
  element: ElementId;
  /** 強い 8 小節の平均を、☆12 の譜面と比べた位置（0〜100。90 なら上位 10%） */
  strength: number;
  /** 全小節の平均を、☆12 の譜面と比べた位置（0〜100） */
  average: number;
  /** 強い 8 小節の平均が、☆12 の譜面の上位 10% の値の何倍か（COUNTED の要素は全小節の平均の倍率との高いほう）。位置が 100 で頭打ちになる上位どうしを比べるのに使う */
  scale: number;
  /** 強い小節の割合（0〜1）。WEIGHTED の要素では、密度が高くとくに強い小節を重く数える */
  share: number;
  /** この譜面の主な要素か（最大 3 つ） */
  main: boolean;
  /** 強い区間（強い順） */
  sections: Section[];
};

const TOP_MEASURES = 8;
/** 倍率の基準にする、☆12 の譜面の中での位置 */
const SCALE_CUT = 0.9;
const CHART_CUTS = 200;
const MEASURE_CUTS = 100;
const MAIN_MAX = 3;
/** 主な要素の枠に入れない要素（配置の種類ではないため） */
const NOT_MAIN: ReadonlySet<ElementId> = new Set(["peak"]);
/** 主な要素とみなす、☆12 の譜面の中での位置（average と strength の平均）と強い小節の割合 */
const MAIN_RANK = 83;
/** 二重階段は短く混ざるだけでも位置が高くなるので、強い小節が少ないほど位置の条件をきびしくする */
const mainRank = ({ element, share }: ElementSummary) => (element === "doubleStairs" ? 96 - 20 * share : MAIN_RANK);
const MAIN_SHARE = 0.11;
/** 固まって出ることが多い要素は、強い小節の割合の条件をゆるめる。重みを付けて数える要素は、きびしくする */
const MAIN_SHARE_BY_ELEMENT: Partial<Record<ElementId, number>> = { jack: 0.08, charge: 0.1, doubleStairs: 0.065, stairs: 0.065, gachi: 0.08, soflan: 0.055, denim: 0.18, trill: 0.14 };

/** 強い小節がこれだけ多ければ、位置が少し低くても主な要素とみなす */
const WIDE_SHARE = 0.22;
const WIDE_RANK = 70;
/** 主な要素を選ぶときに、強い小節の割合を位置に足す重み */
const SHARE_WEIGHT = 30;
/** 山がなくても、曲全体の数がそのまま難しさになる要素。倍率を全小節の平均でも測る */
const COUNTED: ReadonlySet<ElementId> = new Set(["scratch", "scratchMix"]);
/** 全小節の平均の倍率は強い 8 小節の倍率より幅が広いので、この乗数で幅をそろえる（短く固まった譜面を負けさせない） */
const MEAN_SCALE_POWER = 0.6;
/** 皿複合の値が皿の値のこの倍数以上なら、皿のほとんどに鍵盤が付く譜面とみなす */
const MIX_RATIO = 1.6;

/** 短く密度の高い所に固まり、そこがスコアを決める要素 */
const WEIGHTED: ReadonlySet<ElementId> = new Set(["trill", "denim", "stairs"]);
/** 小節の密度を何乗して、小節の重みとするか */
const WEIGHT_POWER = 1.5;
/** とくに強い小節は、全小節の上位 4% の値を 1 として、その平方根の倍率で重くする。倍率の上限 */
const EXTREME_CUT = 0.96;
const EXTREME_MAX = 2.5;

const mean = (xs: readonly number[]) => (xs.length > 0 ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const topMean = (xs: readonly number[]) => mean([...xs].sort((a, b) => b - a).slice(0, TOP_MEASURES));

/** 解析結果のまとまりから基準を作る */
export function buildBaseline(analyses: readonly ChartAnalysis[]): Baseline {
  const measure = {} as Record<ElementId, Cuts>;
  const chart = {} as Record<ElementId, { mean: Cuts; top: Cuts }>;
  for (const e of ELEMENTS) {
    // ノーツのない小節は数えない
    const all = analyses.flatMap((a) => a.values[e].filter((_, i) => a.values.density[i]! > 0));
    measure[e] = buildCuts(SPARSE_ELEMENTS.has(e) ? all.filter((v) => v > 0) : all, MEASURE_CUTS);
    chart[e] = { mean: buildCuts(analyses.map((a) => mean(a.values[e])), CHART_CUTS), top: buildCuts(analyses.map((a) => topMean(a.values[e])), CHART_CUTS) };
  }
  return { charts: analyses.length, measure, chart };
}

/** 要素 → 小節ごとの順位（0〜100。analysis.measures と同じ並び）。まとめた要素は、部分の順位との高いほう */
export function rankMeasures(analysis: ChartAnalysis, baseline: Baseline = BASELINE): Record<ElementId, number[]> {
  const ranks = Object.fromEntries(ELEMENTS.map((e) => [e, analysis.values[e].map((v) => rankMeasure(e, v, baseline.measure[e]))])) as Record<ElementId, number[]>;
  for (const [part, into] of partsOf) ranks[into] = ranks[into].map((r, i) => Math.max(r, ranks[part][i]!));
  return ranks;
}

const partsOf = Object.entries(MERGED_INTO) as [ElementId, ElementId][];

/** とくに強い小節を重く数える倍率（1 以上） */
function extremity(value: number, cuts: Cuts): number {
  const usual = cuts[Math.floor(EXTREME_CUT * cuts.length)] ?? 0;
  return usual > 0 ? Math.min(EXTREME_MAX, Math.max(1, Math.sqrt(value / usual))) : 1;
}

/**
 * 値が、基準の上位 10% の値の何倍か。
 * @param presentOnly その要素がある譜面だけの中で測る（出ない譜面が多いと、上位 10% の値が小さくなりすぎるため）
 */
function scaleOf(value: number, cuts: Cuts, presentOnly = false): number {
  const from = presentOnly ? cuts.findIndex((c) => c > 0) : 0;
  const cut = from < 0 ? 0 : (cuts[from + Math.floor(SCALE_CUT * (cuts.length - from)) - 1] ?? 0);
  return cut > 0 ? Number((value / cut).toFixed(3)) : 0;
}

/** 強い小節の割合 */
function strongShare(ranks: readonly number[], weights: readonly number[]): number {
  const total = weights.reduce((s, w) => s + w, 0);
  return total > 0 ? ranks.reduce((s, r, i) => s + (r >= STRONG ? weights[i]! : 0), 0) / total : 0;
}

/** 譜面を要素ごとに要約する */
export function summarizeChart(analysis: ChartAnalysis, baseline: Baseline = BASELINE): ElementSummary[] {
  const ranks = rankMeasures(analysis, baseline);
  const weights = analysis.values.density.map((v) => v ** WEIGHT_POWER);
  const rows = CHART_ELEMENTS.map((element): ElementSummary => {
    const values = analysis.values[element];
    const r = ranks[element];
    const at = (cuts: Cuts, x: number) => (x > 0 ? fractionBelow(cuts, x) * 100 : 0);
    // まとめた要素は、部分ごとの基準で測った高いほう
    const own = [element, ...partsOf.filter(([, into]) => into === element).map(([part]) => part)];
    const best = (f: (e: ElementId) => number) => Math.max(...own.map(f));
    return {
      element,
      strength: best((e) => at(baseline.chart[e].top, topMean(analysis.values[e]))),
      average: best((e) => at(baseline.chart[e].mean, mean(analysis.values[e]))),
      scale: best((e) =>
        Math.max(
          scaleOf(topMean(analysis.values[e]), baseline.chart[e].top, e !== element),
          COUNTED.has(e) ? scaleOf(mean(analysis.values[e]), baseline.chart[e].mean) ** MEAN_SCALE_POWER : 0,
        ),
      ),
      share: Math.max(strongShare(r, r.map(() => 1)), WEIGHTED.has(element) ? strongShare(r, weights.map((w, i) => w * extremity(values[i]!, baseline.measure[element]))) : 0),
      main: false,
      sections: strongRuns(r)
        .map(({ from, to }) => ({ from, to, total: r.slice(from, to + 1).reduce((s, x) => s + x, 0), strength: Math.max(...r.slice(from, to + 1)) }))
        .sort((a, b) => b.total - a.total)
        .map(({ from, to, strength }) => ({ from: analysis.measures[from]!, to: analysis.measures[to]!, strength })),
    };
  });
  const score = (s: ElementSummary) => (s.average + s.strength) / 2;
  const order = (s: ElementSummary) => score(s) + s.share * SHARE_WEIGHT;
  const isMain = (s: ElementSummary) =>
    (s.share >= (MAIN_SHARE_BY_ELEMENT[s.element] ?? MAIN_SHARE) && score(s) >= mainRank(s)) || (s.share >= WIDE_SHARE && score(s) >= WIDE_RANK);
  const picked: ElementSummary[] = [];
  for (const s of rows.filter((s) => !NOT_MAIN.has(s.element) && isMain(s)).sort((a, b) => order(b) - order(a))) {
    if (picked.length < MAIN_MAX) picked.push(s);
  }
  // 皿のほとんどに鍵盤が付く譜面は、皿ではなく皿複合とする
  const [scratch, mix] = [picked.findIndex((s) => s.element === "scratch"), rows.find((s) => s.element === "scratchMix")!];
  if (scratch >= 0 && !picked.includes(mix) && mean(analysis.values.scratchMix) >= mean(analysis.values.scratch) * MIX_RATIO) picked[scratch] = mix;
  picked.forEach((s) => (s.main = true));
  return rows;
}

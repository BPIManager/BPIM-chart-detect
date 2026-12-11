import type { ChartAnalysis } from "./analyze";
import { CHART_ELEMENTS, ELEMENTS, SPARSE_ELEMENTS, type ElementId } from "./elements";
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
  /** 強い小節の割合（0〜1） */
  share: number;
  /** この譜面の主な要素か（最大 3 つ） */
  main: boolean;
  /** 強い区間（強い順） */
  sections: Section[];
};

const TOP_MEASURES = 8;
const CHART_CUTS = 200;
const MEASURE_CUTS = 100;
const MAIN_MAX = 3;
/** 主な要素の枠に入れない要素（配置の種類ではないため） */
const NOT_MAIN: ReadonlySet<ElementId> = new Set(["peak"]);
/** 同じ配置に重なって出る要素。主な要素には強いほうだけを入れる */
const TWINS: ReadonlySet<ElementId> = new Set(["trill", "denim"]);
/** 主な要素とみなす、☆12 の譜面の中での位置（average と strength の平均）と強い小節の割合 */
const MAIN_RANK = 83;
const MAIN_SHARE = 0.11;
/** 固まって出ることが多い要素は、強い小節の割合の条件をゆるめる */
const MAIN_SHARE_BY_ELEMENT: Partial<Record<ElementId, number>> = { jack: 0.05, charge: 0.1, doubleStairs: 0.065 };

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

/** 要素 → 小節ごとの順位（0〜100。analysis.measures と同じ並び） */
export function rankMeasures(analysis: ChartAnalysis, baseline: Baseline = BASELINE): Record<ElementId, number[]> {
  return Object.fromEntries(ELEMENTS.map((e) => [e, analysis.values[e].map((v) => rankMeasure(e, v, baseline.measure[e]))])) as Record<ElementId, number[]>;
}

/** 譜面を要素ごとに要約する */
export function summarizeChart(analysis: ChartAnalysis, baseline: Baseline = BASELINE): ElementSummary[] {
  const ranks = rankMeasures(analysis, baseline);
  const rows = CHART_ELEMENTS.map((element): ElementSummary => {
    const values = analysis.values[element];
    const r = ranks[element];
    const at = (cuts: Cuts, x: number) => (x > 0 ? fractionBelow(cuts, x) * 100 : 0);
    return {
      element,
      strength: at(baseline.chart[element].top, topMean(values)),
      average: at(baseline.chart[element].mean, mean(values)),
      share: r.length > 0 ? r.filter((x) => x >= STRONG).length / r.length : 0,
      main: false,
      sections: strongRuns(r)
        .map(({ from, to }) => ({ from, to, total: r.slice(from, to + 1).reduce((s, x) => s + x, 0), strength: Math.max(...r.slice(from, to + 1)) }))
        .sort((a, b) => b.total - a.total)
        .map(({ from, to, strength }) => ({ from: analysis.measures[from]!, to: analysis.measures[to]!, strength })),
    };
  });
  const score = (s: ElementSummary) => (s.average + s.strength) / 2;
  const picked: ElementSummary[] = [];
  for (const s of rows
    .filter((s) => !NOT_MAIN.has(s.element) && s.share >= (MAIN_SHARE_BY_ELEMENT[s.element] ?? MAIN_SHARE) && score(s) >= MAIN_RANK)
    .sort((a, b) => score(b) - score(a) || b.share - a.share)) {
    const twin = TWINS.has(s.element) && picked.some((p) => TWINS.has(p.element));
    if (!twin && picked.length < MAIN_MAX) picked.push(s);
  }
  picked.forEach((s) => (s.main = true));
  return rows;
}

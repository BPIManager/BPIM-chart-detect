import { describe, expect, it } from "vitest";
import { analyzeChart, buildBaseline, rankMeasures, strongRuns, summarizeChart } from "../src";
import { buildCuts, fractionBelow, rankMeasure } from "../src/rank";
import { chart, repeat, seq } from "./helpers";

describe("順位", () => {
  const cuts = buildCuts(Array.from({ length: 1000 }, (_, i) => i), 100);
  it("基準の中での位置を 0〜100 で返す", () => {
    expect(fractionBelow(cuts, -1)).toBe(0);
    expect(fractionBelow(cuts, 500)).toBeCloseTo(0.5);
    expect(fractionBelow(cuts, 5000)).toBe(1);
    expect(rankMeasure("density", 900, cuts)).toBe(90);
  });
  it("値が 0 なら 0、限られた小節にだけ出る要素は上位 30% から強い", () => {
    expect(rankMeasure("density", 0, cuts)).toBe(0);
    expect(rankMeasure("charge", 690, cuts)).toBeLessThan(85);
    expect(rankMeasure("charge", 710, cuts)).toBeGreaterThanOrEqual(85);
    expect(rankMeasure("charge", 5000, cuts)).toBe(100);
  });
  it("強い小節をつなぎ、1 小節のすき間は埋める", () => {
    expect(strongRuns([0, 90, 0, 90, 0, 0, 90])).toEqual([{ from: 1, to: 3 }, { from: 6, to: 6 }]);
  });
});

describe("要約", () => {
  const plain = Array.from({ length: 20 }, (_, i) => analyzeChart(chart(seq(repeat([1, 4, 2, 6, 3, 7, 5].slice(i % 3), 40)))));
  const jacks = analyzeChart(chart(seq(repeat([1, 1, 1, 1, 5, 5, 5, 5], 40))));
  const few = Array.from({ length: 4 }, () => analyzeChart(chart(seq(repeat([1, 1, 4, 2, 6, 3, 7, 5], 40)))));
  const baseline = buildBaseline([...plain, ...few, jacks]);

  it("ほかの譜面より強い要素が、主な要素になる", () => {
    const s = summarizeChart(jacks, baseline).find((x) => x.element === "jack")!;
    expect(s.main).toBe(true);
    expect(s.strength).toBeGreaterThan(90);
    expect(s.sections[0]).toMatchObject({ from: 1 });
  });
  it("密度の高い小節に固まるトリルは、小節の数より大きな割合になる", () => {
    const bars = (m: number) => seq(m === 4 ? repeat([1, 7], 16) : [1, 4, 2, 6], { step: m === 4 ? 4 : 32, from: m * 128 });
    const c = analyzeChart(chart([0, 1, 2, 3, 4, 5, 6, 7].flatMap(bars)));
    expect(summarizeChart(c, baseline).find((x) => x.element === "trill")!.share).toBeGreaterThan(0.5);
  });
  it("ない要素は 0 で、主な要素にならない", () => {
    expect(summarizeChart(plain[0]!, baseline).find((x) => x.element === "jack")).toMatchObject({ strength: 0, share: 0, main: false, sections: [] });
  });
  it("主な要素は 3 つまで", () => {
    expect(summarizeChart(jacks, baseline).filter((s) => s.main).length).toBeLessThanOrEqual(3);
  });
  it("小節の順位は、小節の並びと同じ長さ", () => {
    expect(rankMeasures(jacks, baseline).jack).toHaveLength(jacks.measures.length);
  });
});

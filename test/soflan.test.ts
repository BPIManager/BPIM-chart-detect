import { describe, expect, it } from "vitest";
import { analyzeChart } from "../src";
import { chart, seq } from "./helpers";

/** 8 分が並び、小節 5 の頭で BPM が変わる譜面。rest = 変化の直前で、打鍵をなくす長さ（ms） */
function changing(rest: number) {
  const base = chart(seq(Array.from({ length: 64 }, (_, i) => (i % 7) + 1), { step: 16 }));
  const at = base.measureMs[5]!;
  return { ...base, notes: base.notes.filter((n) => n.ms >= at || n.ms <= at - rest), tempo: { ms: [0, at], bpm: [93, 191] } };
}
const soflan = (rest: number) => analyzeChart(changing(rest)).values.soflan;

describe("ソフラン", () => {
  it("BPM の変化の前後だけを数え、変わったあとの続きは数えない", () => {
    const v = soflan(0);
    expect(v[3]).toBeGreaterThan(0);
    expect(v[4]).toBeGreaterThan(0);
    expect(v[0]).toBe(0);
    expect(v[7]).toBe(0);
  });

  it("変化の直前に、速度を合わせ直す間があれば数えない", () => {
    expect(soflan(1400).every((v) => v === 0)).toBe(true);
  });
});

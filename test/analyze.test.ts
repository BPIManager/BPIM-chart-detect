import { describe, expect, it } from "vitest";
import { analyzeChart, type ElementId } from "../src";
import { detectScratch } from "../src/detect/scratch";
import { prepare } from "../src/prepare";
import { chart, repeat, seq } from "./helpers";

const hits = (c: Parameters<typeof analyzeChart>[0], e: ElementId) => analyzeChart(c).notes[e]!.length;

describe("縦連", () => {
  it("続けて来る同じ鍵盤を数える", () => {
    expect(hits(chart(seq([1, 3, 3, 3, 5])), "jack")).toBe(3);
  });
  it("間に別の鍵盤が入るものは数えない（速くても）", () => {
    expect(hits(chart(seq(repeat([1, 4], 8)), { bpm: 260 }), "jack")).toBe(0);
  });
  it("ゆっくりした 8 分の繰り返しは数えない", () => {
    expect(hits(chart(seq(repeat([3], 8), { step: 16 }), { bpm: 190 }), "jack")).toBe(0);
  });
  it("CN を押して離すだけのものは数えない", () => {
    const c = chart([], { holds: Array.from({ length: 4 }, (_, i) => ({ lane: i + 1, from: i * 8, to: i * 8 + 4 })) });
    expect(hits(c, "jack")).toBe(0);
  });
  it("間の皿は、鍵盤とみなさない", () => {
    expect(hits(chart(seq([3, 0, 3], { step: 4 })), "jack")).toBe(2);
  });
});

describe("トリル", () => {
  it("6 回以上続く交互を、トリルとする", () => {
    expect(hits(chart(seq(repeat([2, 6], 3))), "trill")).toBe(6);
    expect(hits(chart(seq([2, 6, 2, 6, 2])), "trill")).toBe(0);
  });
  it("物量の中でたまたま続いた交互は、トリルに数えない", () => {
    expect(hits(chart(seq([[1, 4, 7], [2, 4], [1, 5, 7], [2, 6], [1, 4], [2, 5], [1, 4, 6]])), "trill")).toBe(0);
    expect(hits(chart(seq([[1, 5], [3, 6], [1, 7], [2, 5], [1, 4], [3, 6]])), "trill")).toBe(0);
  });
  it("間に飾りのノーツが入っても、同じ間隔で続く交互はトリルとする", () => {
    const c = chart([...seq(repeat([2, 6], 4)), { at: 18, lanes: [4] }, { at: 42, lanes: [4] }]);
    expect(hits(c, "trill")).toBe(8);
  });
  it("二重トリルは、速いほど強い", () => {
    const v = (bpm: number) => analyzeChart(chart(seq(repeat([[1, 3], [5, 7]], 4)), { bpm })).values.denim[0]! / (bpm / 60);
    expect(v(225)).toBeGreaterThan(v(150) * 1.5);
  });
  it("2 つ押しどうしの交互は、トリルではなく二重トリルとする", () => {
    const c = chart(seq(repeat([[1, 3], [2, 5]], 4)));
    expect(hits(c, "denim")).toBe(16);
    expect(hits(chart(seq(repeat([[1, 3], [2, 5]], 4), { step: 16 }), { bpm: 180 }), "denim")).toBe(0);
    expect(hits(c, "trill")).toBe(0);
    expect(hits(c, "delay")).toBe(0);
  });
});

describe("階段・二重階段", () => {
  it("隣へ 4 回以上動く並びを、階段とする", () => {
    expect(hits(chart(seq([1, 2, 3, 4])), "stairs")).toBe(4);
    expect(hits(chart(seq([1, 2, 3, 5])), "stairs")).toBe(0);
  });
  it("ほかの鍵盤に埋もれた階段は数えない", () => {
    expect(hits(chart(seq([[1, 5, 7], 2, [3, 6], [4, 7]])), "stairs")).toBe(0);
    expect(hits(chart(seq([[1, 6], 2, 3, 4])), "stairs")).toBe(4);
  });
  it("ほかの鍵盤が混ざっても、端から端へ速く動く階段は数える", () => {
    // 24 分の階段に、32 分の裏のゴミが入る
    const step = [0, 5, 10, 16, 21, 26, 32];
    const stairs = step.map((at, i) => ({ at, lanes: [i + 1] }));
    const litter = [{ at: 0, lanes: [5] }, { at: 8, lanes: [7] }, { at: 24, lanes: [2] }];
    const a = analyzeChart(chart([...stairs, ...litter].sort((x, y) => x.at - y.at), { bpm: 160 }));
    expect(a.notes.stairs).toHaveLength(7);
    expect(a.values.stairs[0]).toBeGreaterThan(20);
  });
  it("2 つの階段が同時に動くものを、二重階段とする", () => {
    const c = chart(seq([[1, 3], [2, 4], [3, 5], [4, 6], [5, 7]]));
    expect(hits(c, "doubleStairs")).toBe(10);
    expect(hits(c, "stairs")).toBe(0);
  });
  it("短い二重階段が 1 回出るだけなら、数えない", () => {
    expect(hits(chart(seq([[1, 3], [2, 4], [3, 5], [4, 6]])), "doubleStairs")).toBe(0);
    expect(hits(chart(seq([[1, 3], [2, 4], [3, 5], [4, 6], [1, 3], [2, 4], [3, 5], [4, 6]])), "doubleStairs")).toBe(16);
  });
  it("押す鍵盤が少し変わっても、行き来しているだけのデニムは階段ではない", () => {
    const c = chart(seq([[3, 5, 7], [4, 6], [1, 5, 7], [4, 6], [3, 5, 7], [2, 4, 6], [3, 5], [1, 4, 6]]));
    expect(hits(c, "stairs")).toBe(0);
    expect(hits(c, "doubleStairs")).toBe(0);
  });
  it("速すぎる二重階段は、ディレイとする", () => {
    const c = chart(seq([[1, 4], [2, 5], [3, 6], [4, 7]], { step: 4 }), { bpm: 134 });
    expect(hits(c, "doubleStairs")).toBe(0);
    expect(hits(c, "stairs")).toBe(0);
    expect(hits(c, "delay")).toBe(8);
  });
  it("ガチ押しの中に見える階段の形は、数えない", () => {
    expect(hits(chart(seq([[1, 4], [2, 5], [3, 6], [5, 7], [1, 6], [3, 5], [4, 7], [3, 6]]), { bpm: 134 }), "stairs")).toBe(0);
  });
  it("3 つ押しどうしの交互は、二重階段ではない", () => {
    expect(hits(chart(seq(repeat([[1, 3, 5], [2, 4, 6]], 4))), "doubleStairs")).toBe(0);
  });
  it("2 つ押しが向きを変えながら隣へ動き続けるものも、二重階段とする", () => {
    expect(hits(chart(seq([[2, 5], [3, 6], [4, 7], [3, 6], [1, 2, 5]])), "doubleStairs")).toBe(10);
    expect(hits(chart(seq(repeat([[2, 5], [3, 6]], 4))), "doubleStairs")).toBe(0);
  });
  it("遅いものは、二重階段ではない", () => {
    expect(hits(chart(seq([[1, 3], [2, 4], [3, 5], [4, 6]], { step: 16 }), { bpm: 225 }), "doubleStairs")).toBe(0);
  });
});

describe("ガチ押し", () => {
  it("中くらいの速さで続く 2 つ押しを数える", () => {
    const c = chart(seq(repeat([[1, 4], [2, 5], [3, 7], [1, 6]], 4)), { bpm: 120 });
    expect(analyzeChart(c).values.gachi[0]).toBeGreaterThan(0);
  });
  it("交互に戻る 2 つ押しは、トリルやデニムなので数えない", () => {
    expect(analyzeChart(chart(seq(repeat([[1, 4], 2], 8)), { bpm: 138 })).values.gachi[0]).toBe(0);
    expect(analyzeChart(chart(seq(repeat([[4, 7], [3, 6]], 8)), { bpm: 138 })).values.gachi[0]).toBe(0);
  });
  it("8 分の 2 つ押しは、BPM 207 より遅ければ数えない", () => {
    const at = (bpm: number) => analyzeChart(chart(seq([[1, 4], [2, 5], [3, 7], [1, 6], [2, 5], [4, 7], [3, 6], [1, 5]], { step: 16 }), { bpm })).values.gachi[0]!;
    expect(at(255)).toBeGreaterThan(0);
    expect(at(200)).toBe(0);
  });
  it("少し遅い所では、1 つ押しが混ざるものを数えない", () => {
    const c = chart(seq([[1, 4, 6], 3, [2, 5, 6], 4, [3, 6, 7], [1, 3], [2, 5, 7], 3], { step: 16 }), { bpm: 216 });
    expect(analyzeChart(c).values.gachi[0]).toBe(0);
  });
  it("速すぎる 2 つ押しは数えない", () => {
    const c = chart(seq(repeat([[1, 4], [2, 5], [3, 7], [1, 6]], 4)), { bpm: 180 });
    expect(analyzeChart(c).values.gachi[0]).toBe(0);
  });
});

describe("CN", () => {
  it("押しながら叩くノーツを絡み、2 本押しながらなら多重に数える", () => {
    const c = chart(seq([3, 4, 5], { from: 16 }), { holds: [{ lane: 1, from: 0, to: 64 }, { lane: 7, from: 0, to: 64 }] });
    expect(hits(c, "chargeMix")).toBe(3);
    expect(hits(c, "chargeMulti")).toBe(3);
  });
  it("同時に押して同時に離す CN は、時間差ではない", () => {
    expect(hits(chart([], { holds: [{ lane: 1, from: 0, to: 64 }, { lane: 7, from: 0, to: 64 }] }), "chargeStagger")).toBe(0);
    expect(hits(chart([], { holds: [{ lane: 1, from: 0, to: 64 }, { lane: 7, from: 16, to: 80 }] }), "chargeStagger")).toBeGreaterThan(0);
  });
});

describe("ズレ・ディレイ", () => {
  const zure = Array.from({ length: 8 }, (_, i) => [
    { at: i * 32, lanes: [1] },
    { at: i * 32 + 3, lanes: [5] },
  ]).flat();
  it("まわりより十分に狭い 2 個を、ズレとする", () => {
    expect(hits(chart(zure), "zure")).toBe(16);
  });
  it("16 分の間隔は、まわりが空いていてもズレではない", () => {
    expect(hits(chart(Array.from({ length: 8 }, (_, i) => [{ at: i * 40, lanes: [1] }, { at: i * 40 + 8, lanes: [5] }]).flat()), "zure")).toBe(0);
  });
  it("CN の押し離しは、ズレではない", () => {
    const c = chart(
      zure.filter((z) => z.lanes[0] === 1),
      { holds: Array.from({ length: 8 }, (_, i) => ({ lane: 5, from: i * 32 + 3, to: i * 32 + 24 })) },
    );
    expect(hits(c, "zure")).toBe(0);
  });
  it("皿だけの細かい刻みは、ズレではない", () => {
    expect(hits(chart(zure.map((z) => ({ ...z, lanes: [0] }))), "zure")).toBe(0);
  });
  it("3 連はディレイではない", () => {
    const c = chart(Array.from({ length: 48 }, (_, i) => ({ at: Math.round((i * 16) / 3), lanes: [(i % 7) + 1] })), { bpm: 140 });
    expect(hits(c, "delay")).toBe(0);
  });
});

describe("24 分の刻み", () => {
  const stream = (lanes: number[], bpm = 204) => chart(lanes.map((lane, i) => ({ at: Math.floor((i * 16) / 3), lanes: [lane] })), { bpm });
  it("速く続くものは、ディレイとする", () => {
    expect(hits(stream(repeat([7, 5, 3, 6, 4, 2], 4)), "delay")).toBeGreaterThan(12);
  });
  it("32 分の均等な刻みも、ディレイとする", () => {
    expect(hits(chart(seq(repeat([1, 4, 2, 6, 3, 7], 4), { step: 4 }), { bpm: 115 }), "delay")).toBe(24);
  });
  it("階段として数えたものは、ディレイに数えない", () => {
    expect(hits(stream(repeat([1, 2, 3, 4, 5, 6], 4)), "delay")).toBe(0);
  });
  it("速すぎる階段は、階段ではなくディレイとする", () => {
    const c = stream(repeat([1, 2, 3, 4, 5, 6], 4), 240);
    expect(hits(c, "stairs")).toBe(0);
    expect(hits(c, "delay")).toBeGreaterThan(12);
  });
});

describe("中速乱打", () => {
  const stream = seq(repeat([1, 4, 2, 6, 3, 7, 5, 2], 3));
  it("BPM 150 の 16 分が途切れずに続く乱打を中速乱打とする", () => {
    expect(hits(chart(stream, { bpm: 150 }), "midSpeed")).toBe(24);
  });
  it("BPM 200 の 16 分は中速乱打ではない", () => {
    expect(hits(chart(stream, { bpm: 200 }), "midSpeed")).toBe(0);
  });
  it("8 分が混ざって途切れる刻みは中速乱打ではない", () => {
    expect(hits(chart(seq(repeat([1, 4, 2, 6, 3, 7, 5, 2], 3), { step: 12 }), { bpm: 150 }), "midSpeed")).toBe(0);
  });
});

describe("ズレ・ハネ", () => {
  /** 8 分を 2:1 に分けた刻み（シャッフル） */
  const shuffle = (long: number) => chart(Array.from({ length: 32 }, (_, i) => ({ at: Math.floor(i / 2) * 16 + (i % 2) * long, lanes: [(i % 7) + 1] })), { bpm: 150 });
  it("長短が交互に続き、16 分に乗らない刻みをズレ・ハネとする", () => {
    expect(hits(shuffle(32 / 3), "zure")).toBeGreaterThan(24);
  });
  it("付点 8 分と 16 分のように、16 分に乗る長短はズレ・ハネではない", () => {
    expect(hits(chart(Array.from({ length: 32 }, (_, i) => ({ at: Math.floor(i / 2) * 32 + (i % 2) * 24, lanes: [(i % 7) + 1] }))), "zure")).toBe(0);
  });
  it("8 分のあとに 3 連の詰めが来る並びはズレ・ハネではない", () => {
    const fill = Array.from({ length: 8 }, (_, k) => [0, 16, 32, 32 + 16 / 3, 32 + 32 / 3].map((p, j) => ({ at: Math.round(k * 64 + p), lanes: [j + 2] }))).flat();
    expect(hits(chart(fill, { bpm: 160 }), "zure")).toBe(0);
  });
  it("均等な 12 分の刻みはズレ・ハネではない", () => {
    expect(hits(chart(Array.from({ length: 24 }, (_, i) => ({ at: (i * 32) / 3, lanes: [(i % 7) + 1] }))), "zure")).toBe(0);
  });
});

describe("軸", () => {
  it("同じ鍵盤を 8 分で叩き続け、間にほかの鍵盤が入る並びを軸とする", () => {
    const notes = Array.from({ length: 12 }, (_, i) => [{ at: i * 16, lanes: [1] }, { at: i * 16 + 8, lanes: [[3, 5, 7, 4][i % 4]!] }]).flat();
    expect(hits(chart(notes, { bpm: 200 }), "axis")).toBe(12);
  });
  it("8 分の同時押しの中で同じ鍵盤を叩き続け、相手の鍵盤が変わる並びを軸とする", () => {
    const partners = [[1, 4, 6], [2, 5], [1, 5], [4], [2, 5], [1, 3, 5]];
    expect(hits(chart(seq(repeat(partners, 2).map((p) => [...p, 7]), { step: 16 }), { bpm: 160 }), "axis")).toBe(12);
  });
  it("トリルの片側は軸ではない", () => {
    expect(hits(chart(seq(repeat([1, 3], 12)), { bpm: 200 }), "axis")).toBe(0);
  });
});

describe("高速乱打", () => {
  const stream = seq(repeat([1, 4, 2, 6, 3, 7, 5], 4));
  it("BPM 200 の 16 分の乱打を高速乱打とする", () => {
    expect(hits(chart(stream, { bpm: 200 }), "speed")).toBe(28);
  });
  it("BPM 160 の 16 分の乱打は高速乱打ではない", () => {
    expect(hits(chart(stream, { bpm: 160 }), "speed")).toBe(0);
  });
  it("遅い曲の 32 分の刻みは高速乱打ではない", () => {
    expect(hits(chart(seq(repeat([1, 4, 2, 6, 3, 7, 5], 4), { step: 4 }), { bpm: 110 }), "speed")).toBe(0);
  });
  it("2 つの鍵盤の行き来は高速乱打ではない", () => {
    expect(hits(chart(seq(repeat([1, 3], 14)), { bpm: 200 }), "speed")).toBe(0);
  });
});

const total = (c: ReturnType<typeof chart>, e: "scratch" | "scratchMix") => detectScratch(prepare(c))[e].reduce((s, x) => s + x, 0);

describe("皿", () => {
  it("間隔の短い連皿は軽く数える", () => {
    expect(total(chart(seq(repeat([0], 16), { step: 16 }), { bpm: 150 }), "scratch")).toBe(16);
    expect(total(chart(seq(repeat([0], 16)), { bpm: 210 }), "scratch")).toBeLessThan(12);
  });
});

describe("皿複合", () => {
  it("皿と同時か、すぐ近くの鍵盤を数える", () => {
    expect(hits(chart(seq([[0, 3], 1, 5], { step: 16 })), "scratchMix")).toBe(1);
  });
  it("皿と同時の同時押しは、鍵盤の数だけ数えず 1 回の動きとして数える", () => {
    expect(total(chart(seq([[0, 1, 3, 4, 6]], { step: 16 })), "scratchMix")).toBeCloseTo(2.5);
  });
  it("同時押しの間に挟まる皿も、前後の鍵盤と合わせて数える", () => {
    const between = total(chart(seq([[0, 1, 3], 0, [0, 1, 3]], { step: 8 })), "scratchMix");
    const without = total(chart(seq([[0, 1, 3], [0, 1, 3]], { step: 16 })), "scratchMix");
    expect(between).toBeGreaterThan(without);
  });
});

describe("小節の値", () => {
  it("物量は 1 秒あたりのノーツ数で、空の小節は 0", () => {
    const a = analyzeChart(chart([...seq(repeat([1, 3, 5, 7], 4)), { at: 256, lanes: [1] }], { bpm: 150 }));
    expect(a.measures).toEqual([1, 2, 3]);
    expect(a.values.density[0]).toBeCloseTo(16 / 1.6);
    expect(a.values.density[1]).toBe(0);
  });
  it("ノーツのない譜面でも落ちない", () => {
    expect(analyzeChart(chart([])).measures).toEqual([]);
  });
});

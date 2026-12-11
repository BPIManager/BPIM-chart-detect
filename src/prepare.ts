import type { ChartHold, ChartInput, ChartNote } from "./types";

/** 検出に使う形に整えた譜面。ノーツは位置の順、イベント = 同じ位置のノーツのまとまり */
export type Prepared = {
  notes: ChartNote[];
  /** ノーツ → イベントの番号 */
  eventOf: number[];
  events: { abs: number; ms: number; pos: number; keys: Set<number>; notes: number[] }[];
  /** 鍵盤を含むイベントの番号 */
  keyEvents: number[];
  /** 鍵盤の CN */
  keyHolds: ChartHold[];
  scratchHolds: ChartHold[];
  isHead: boolean[];
  isTail: boolean[];
};

const same = (a: number, b: number) => Math.abs(a - b) < 0.5;

export function prepare(chart: ChartInput): Prepared {
  const notes = [...chart.notes].sort((a, b) => a.abs - b.abs);
  const events: Prepared["events"] = [];
  const eventOf = notes.map((n, i) => {
    let e = events.at(-1);
    if (!e || e.abs !== n.abs) events.push((e = { abs: n.abs, ms: n.ms, pos: n.pos, keys: new Set(), notes: [] }));
    if (n.lane > 0) e.keys.add(n.lane);
    e.notes.push(i);
    return events.length - 1;
  });
  const on = (n: ChartNote, at: "start" | "end") => chart.holds.some((h) => h.lane === n.lane && same(h[at].abs, n.abs));
  return {
    notes,
    eventOf,
    events,
    keyEvents: events.flatMap((e, i) => (e.keys.size > 0 ? [i] : [])),
    keyHolds: chart.holds.filter((h) => h.lane > 0),
    scratchHolds: chart.holds.filter((h) => h.lane === 0),
    isHead: notes.map((n) => on(n, "start")),
    isTail: notes.map((n) => on(n, "end")),
  };
}

/** a と b の両方に入っている鍵盤 */
export const common = (a: ReadonlySet<number>, b: ReadonlySet<number>): number[] => [...a].filter((x) => b.has(x));
/** 共通の鍵盤がない */
export const disjoint = (a: ReadonlySet<number>, b: ReadonlySet<number>): boolean => common(a, b).length === 0;

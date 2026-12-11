import { detectCharge } from "./detect/charge";
import { detectChord, detectDenim, detectGachi } from "./detect/chord";
import { detectJack, detectTrill } from "./detect/repeat";
import { detectDelay, detectZure } from "./detect/rhythm";
import { detectScratch } from "./detect/scratch";
import { detectStairs } from "./detect/stairs";
import { ELEMENTS, NOTE_ELEMENTS, type ElementId } from "./elements";
import { prepare, type Prepared } from "./prepare";
import type { ChartInput } from "./types";

/** 1 譜面の解析結果 */
export type ChartAnalysis = {
  /** 小節番号（1 小節目から、最後のノーツの小節まで） */
  measures: number[];
  /** 小節の頭の時刻（ms） */
  measureMs: number[];
  /** 要素 → 小節ごとの強さ（measures と同じ並び）。単位は要素ごとに違う（多くは 1 秒あたりの数） */
  values: Record<ElementId, number[]>;
  /** 要素 → その要素に数えたノーツの index */
  notes: Partial<Record<ElementId, number[]>>;
};

/** ピークを数える幅（秒） */
const PEAK_SEC = 0.35;
/** これより軽く数えたノーツには、印を付けない */
const MARK_MIN = 0.25;
/** ガチ押しと認める、小節の中のイベント数と割合 */
const GACHI_EVENTS = 5;
const GACHI_SHARE = 0.5;

/** 譜面から、小節ごとの要素の強さを出す */
export function analyzeChart(chart: ChartInput): ChartAnalysis {
  const p = prepare(chart);
  const { notes } = p;
  // CN の離しは打鍵ではないので、CN 以外の要素では、ないものとして扱う
  const pressed = [...notes.keys()].filter((i) => notes[i]!.lane === 0 || !p.isTail[i]);
  const q = prepare({ ...chart, notes: pressed.map((i) => notes[i]!) });
  const perNote: Partial<Record<ElementId, number[]>> = { ...detectCharge(p) };
  for (const [e, found] of Object.entries(detectPresses(q)) as [ElementId, number[]][]) {
    const all = (perNote[e] = notes.map(() => 0));
    pressed.forEach((i, x) => (all[i] = found[x]!));
  }

  const last = notes.at(-1)?.measure ?? 0;
  const measures = Object.keys(chart.measureLens).map(Number).filter((m) => m >= 1 && m <= last).sort((a, b) => a - b);
  const byMeasure = Map.groupBy(notes.keys(), (i) => notes[i]!.measure);
  const isPress = new Set(pressed);
  const tempo = tempoOf(chart, p);
  const values = Object.fromEntries(ELEMENTS.map((e) => [e, [] as number[]])) as Record<ElementId, number[]>;
  for (const m of measures) {
    const ids = byMeasure.get(m) ?? [];
    const presses = ids.filter((i) => isPress.has(i));
    const start = chart.measureMs[m]!;
    const end = chart.measureMs[m + 1] ?? start + ((chart.measureLens[m]! / 32) * 60000) / tempo.main;
    const sec = Math.max((end - start) / 1000, 0.2);
    for (const e of ELEMENTS) {
      if (e === "density") values[e].push(presses.length / sec);
      else if (e === "peak") values[e].push(peak(presses.map((i) => notes[i]!.ms)));
      else if (e === "soflan") values[e].push(ids.length > 0 ? tempo.change(ids, start, end) : 0);
      else if (e === "gachi") values[e].push(gachiValue(p, perNote.gachi!, ids));
      else values[e].push(ids.reduce((s, i) => s + perNote[e]![i]!, 0) / sec);
    }
  }
  return {
    measures,
    measureMs: measures.map((m) => chart.measureMs[m]!),
    values,
    notes: Object.fromEntries(NOTE_ELEMENTS.map((e) => [e, notes.flatMap((n, i) => (perNote[e]![i]! >= MARK_MIN ? [n.index] : []))])),
  };
}

/** 打鍵の並びから見つける要素（CN 以外） */
function detectPresses(p: Prepared) {
  const denim = detectDenim(p);
  const trill = detectTrill(p);
  const gachi = detectGachi(
    p,
    trill.map((v, i) => v > 0 || denim[i]! > 0),
  );
  const { stairs, doubleStairs, doubleFast } = detectStairs(p, denim, gachi);
  return {
    chord: detectChord(p),
    gachi,
    ...detectScratch(p),
    jack: detectJack(p),
    // デニム・二重階段としてすでに数えたノーツは、トリルに数えない
    trill: trill.map((v, i) => (doubleStairs[i]! > 0 || denim[i]! >= 1 ? 0 : v)),
    denim,
    stairs,
    doubleStairs,
    zure: detectZure(p),
    // 速い階段としてすでに数えたノーツは、ディレイに数えない
    delay: detectDelay(p).map((v, i) => (stairs[i]! > 1 ? 0 : Math.max(v, doubleFast[i]!))),
  };
}

function peak(times: number[]): number {
  let best = 0;
  for (let i = 0, j = 0; i < times.length; i++) {
    while (j < times.length && times[j]! < times[i]! + PEAK_SEC * 1000) j++;
    best = Math.max(best, j - i);
  }
  return best / PEAK_SEC;
}

/** ガチ押しの小節の値 = 1 打あたりの「余分に押す鍵盤」の数 */
function gachiValue({ events, eventOf }: Prepared, hit: number[], ids: number[]): number {
  const all = new Set(ids.map((i) => eventOf[i]!).filter((e) => events[e]!.keys.size > 0));
  const on = new Set(ids.filter((i) => hit[i]! > 0).map((i) => eventOf[i]!));
  if (on.size < GACHI_EVENTS || on.size / all.size < GACHI_SHARE) return 0;
  return [...on].reduce((s, e) => s + events[e]!.keys.size - 1, 0) / all.size;
}

/** 基準の BPM（いちばん多くのノーツがある BPM）と、小節ごとの BPM の変化の大きさ */
function tempoOf(chart: ChartInput, { notes }: Prepared) {
  const { ms, bpm } = chart.tempo;
  const bpmAt = notes.map((n) => {
    let k = 0;
    while (k + 1 < ms.length && ms[k + 1]! <= n.ms + 0.5) k++;
    return bpm[k] ?? 120;
  });
  const count = [...Map.groupBy(bpmAt, (b) => b)].map(([b, g]) => ({ b, n: g.length })).sort((a, b) => b.n - a.n || a.b - b.b);
  const main = count[0]?.b ?? 120;
  const log = (a: number, b: number) => Math.abs(Math.log2(Math.max(a, 1) / Math.max(b, 1)));
  const change = (ids: number[], start: number, end: number) => {
    const dev = ids.reduce((s, i) => s + log(bpmAt[i]!, main), 0) / ids.length;
    const steps = ms.map((t, k) => (k > 0 && t >= start - 500 && t < end ? log(bpm[k]!, bpm[k - 1]!) : 0));
    return dev * 0.5 + Math.max(0, ...steps);
  };
  return { main, change };
}

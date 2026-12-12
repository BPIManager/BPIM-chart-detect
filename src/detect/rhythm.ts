import type { Prepared } from "../prepare";

/** ズレ: まわりのリズムに対する間隔の割合と、上限（ms） */
const ZURE_RATIO = 4;
const ZURE_MAX = 70;
/** ディレイ: 格子に乗らないノーツの割合・間隔のばらつき・平均の間隔（ms） */
const DELAY_OFF = 0.35;
const DELAY_SPREAD = 0.2;
const DELAY_GAP = 85;
/** 平均の間隔（ms）がこれ以下なら、24 分などの均等な刻みもディレイとみなす */
const DELAY_FAST_GAP = 55;
/** 平均の間隔（ms）がこれ以下なら、32 分の均等な刻みもディレイとみなす */
const DELAY_EVEN_GAP = 67;
/** ディレイが途切れたとみなす、休みの長さ（ms） */
const DELAY_REST = 300;
const TRIPLET = 16 / 3;
/** 16 分の長さ */
const SIXTEENTH = 8;

/** ハネ: 長短の間隔の比の範囲・短い側の下限（ms）・長い側の上限（ms） */
const HANE_RATIO_MIN = 1.4;
const HANE_RATIO_MAX = 3.5;
const HANE_SHORT_MIN = 55;
const HANE_LONG_MAX = 400;
/** ハネ: 同じくらいの長さとみなす、2 つの間隔の比 */
const HANE_ALIKE = 1.3;
/** ハネ: 前後に見るイベント数・必要な長短の入れ替わりの数・16 分に乗らないノーツの割合 */
const HANE_REACH = 4;
const HANE_SWAPS = 3;
const HANE_OFF = 0.3;
/** ハネが途切れたとみなす、休みの長さ（ms） */
const HANE_REST = 500;

/** numpy の percentile（線形補間）と同じ */
function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  const p = (s.length - 1) * q;
  const lo = Math.floor(p);
  return s[lo]! + ((s[lo + 1] ?? s[lo]!) - s[lo]!) * (p - lo);
}

/** ズレ: まわりのリズムの 1/4 以下の間隔で、2〜3 個だけ並ぶ鍵盤。CN の押し離しと、皿と重なるものは除く */
export function detectZure({ notes, events, keyEvents, isHead, isTail }: Prepared): number[] {
  const out = notes.map(() => 0);
  const ev = (x: number) => events[keyEvents[x]!]!;
  const gaps = keyEvents.slice(1).map((_, x) => ev(x + 1).abs - ev(x).abs);
  const small = gaps.map((g, x) => {
    const w = gaps.slice(Math.max(0, x - 6), x + 7);
    const ms = ev(x + 1).ms - ev(x).ms;
    return w.length >= 4 && g <= quantile(w, 0.75) / ZURE_RATIO + 1e-9 && ms > 0 && ms < ZURE_MAX && g < SIXTEENTH;
  });
  for (let x = 0; x < small.length; x++) {
    if (!small[x]) continue;
    let y = x;
    while (small[y + 1]) y++;
    const group = Array.from({ length: y - x + 2 }, (_, k) => ev(x + k));
    const hold = group.some((e) => e.notes.some((i) => isHead[i] || isTail[i]));
    const scratch = group.some((e) => e.notes.some((i) => notes[i]!.lane === 0));
    if (group.length <= 3 && !hold && !scratch) for (const e of group) for (const i of e.notes) if (notes[i]!.lane > 0) out[i] = 1;
    x = y;
  }
  return out;
}

/** ハネ: 16 分に乗らない位置を含み、長い間隔と短い間隔が交互に続く鍵盤（シャッフル・12 分や 24 分の混ざる刻み） */
export function detectHane({ notes, events, keyEvents }: Prepared): number[] {
  const out = notes.map(() => 0);
  const ev = (x: number) => events[keyEvents[x]!]!;
  const off = keyEvents.map((_, x) => Math.abs(ev(x).abs / SIXTEENTH - Math.round(ev(x).abs / SIXTEENTH)) * SIXTEENTH >= 0.6);
  const gaps = keyEvents.slice(1).map((_, x) => ev(x + 1).ms - ev(x).ms);
  const alike = (a: number | undefined, b: number) => a !== undefined && Math.max(a, b) / Math.min(a, b) < HANE_ALIKE;
  /** 間隔 x と x+1 が長短の組なら、長い側が先で 1、後で -1。短い間隔が同じくらいの長さで続く所（3 連の詰め）は組にしない */
  const swing = gaps.map((a, x) => {
    const b = gaps[x + 1];
    if (b === undefined) return 0;
    const [s, l] = a < b ? [a, b] : [b, a];
    if (s < HANE_SHORT_MIN || l > HANE_LONG_MAX || l / s < HANE_RATIO_MIN || l / s > HANE_RATIO_MAX) return 0;
    if (a < b ? alike(gaps[x - 1], a) : alike(gaps[x + 2], b)) return 0;
    return a > b ? 1 : -1;
  });
  for (let x = 0; x < keyEvents.length; x++) {
    let [from, to] = [x, x];
    while (from > 0 && x - from < HANE_REACH && gaps[from - 1]! < HANE_REST) from--;
    while (to < keyEvents.length - 1 && to - x < HANE_REACH && gaps[to]! < HANE_REST) to++;
    const swaps = swing.slice(from, to - 1).filter((v) => v !== 0).length;
    const offShare = off.slice(from, to + 1).filter(Boolean).length / (to - from + 1);
    if (swaps >= HANE_SWAPS && offShare >= HANE_OFF) for (const i of ev(x).notes) if (notes[i]!.lane > 0) out[i] = 1;
  }
  return out;
}

/** ディレイ: 16 分にも 3 連にも乗らないノーツが不ぞろいな間隔で続くか、16 分より細かい刻みが速く続く */
export function detectDelay({ notes, events, eventOf }: Prepared): number[] {
  const off = events.map(({ pos }) => pos % 8 !== 0 && Math.abs(pos - Math.round(pos / TRIPLET) * TRIPLET) >= 1);
  /** 16 分より細かい位置か */
  const fine = events.map(({ pos }) => pos % 8 !== 0);
  const gaps = events.slice(1).map((e, x) => e.abs - events[x]!.abs);
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const hit = events.map((_, e) => {
    // 前後 8 打。休みをまたがない
    let [from, to] = [e, e];
    while (from > 0 && e - from < 8 && events[from]!.ms - events[from - 1]!.ms < DELAY_REST) from--;
    while (to < events.length - 1 && to - e < 7 && events[to + 1]!.ms - events[to]!.ms < DELAY_REST) to++;
    const span = events[to]!.ms - events[from]!.ms;
    if (span / Math.max(to - from, 1) > DELAY_GAP) return false;
    const g = gaps.slice(from, to);
    if (g.length < 6) return false;
    const w = off.slice(from, to + 1);
    const m = mean(g);
    if (span / Math.max(to - from, 1) <= DELAY_FAST_GAP && fine.slice(from, to + 1).filter(Boolean).length / (to - from + 1) >= DELAY_OFF) return true;
    const spread = Math.sqrt(mean(g.map((x) => (x - m) ** 2))) / m;
    return w.filter(Boolean).length / w.length >= DELAY_OFF && (spread >= DELAY_SPREAD || span / Math.max(to - from, 1) <= DELAY_EVEN_GAP);
  });
  return notes.map((_, i) => (hit[eventOf[i]!] ? 1 : 0));
}

/** 混フレ: 1 拍の長さ・見る拍数・それぞれの刻みの裏のノーツの下限・続く拍数の下限 */
const BEAT = 32;
const MIXED_SPAN = 2;
const MIXED_EACH = 2;
const MIXED_BEATS = 2;

/** 混フレ: 16 分・32 分の刻みと、12 分・24 分の刻みが、同じ 2 拍の中に混ざる鍵盤 */
export function detectMixed({ notes, events, keyEvents }: Prepared): number[] {
  const out = notes.map(() => 0);
  const on = (p: number, u: number) => Math.abs(p / u - Math.round(p / u)) * u < 0.6;
  const kind = (abs: number) => (on(abs, SIXTEENTH * 2) ? 0 : on(abs, SIXTEENTH / 2) ? 1 : on(abs, TRIPLET) ? 2 : 0);
  const beats = Map.groupBy(keyEvents, (e) => Math.floor(events[e]!.abs / BEAT));
  const mixed = new Set<number>();
  for (const b of beats.keys()) {
    const kinds = Array.from({ length: MIXED_SPAN }, (_, d) => beats.get(b + d) ?? []).flat().map((e) => kind(events[e]!.abs));
    if (kinds.filter((k) => k === 1).length >= MIXED_EACH && kinds.filter((k) => k === 2).length >= MIXED_EACH) mixed.add(b);
  }
  for (const [b, list] of beats) {
    const near = Array.from({ length: MIXED_BEATS * 2 + 1 }, (_, d) => b - MIXED_BEATS - 1 + d).filter((x) => mixed.has(x)).length;
    if (!(mixed.has(b) || mixed.has(b - 1)) || near < MIXED_BEATS) continue;
    for (const e of list) for (const i of events[e]!.notes) if (notes[i]!.lane > 0) out[i] = 1;
  }
  return out;
}

/** 高速乱打: 速いとみなす 16 分の間隔（ms）の上限・下限、鍵盤の散らばりを見る前後のイベント数と、必要な鍵盤の種類 */
const SPEED_GAP = 76;
const SPEED_GAP_MIN = 45;
const SPEED_REACH = 6;
const SPEED_LANES = 5;

/** 高速乱打: BPM の速い曲で 16 分以上の間隔の打鍵が続き、多くの鍵盤に散らばる。速いほど重く数える */
export function detectSpeed({ notes, events, keyEvents }: Prepared): number[] {
  const out = notes.map(() => 0);
  const ev = (x: number) => events[keyEvents[x]!]!;
  // 遅い曲の 32 分の刻みは数えない（速さは BPM で決まる）
  const fast = keyEvents.slice(1).map((_, x) => {
    const g = ev(x + 1).ms - ev(x).ms;
    return g <= SPEED_GAP && g >= SPEED_GAP_MIN && ev(x + 1).abs - ev(x).abs >= SIXTEENTH ? g : 0;
  });
  for (let x = 0; x < keyEvents.length; x++) {
    const g = Math.max(fast[x - 1] ?? 0, fast[x] ?? 0);
    if (g === 0) continue;
    const lanes = new Set<number>();
    for (let y = Math.max(0, x - SPEED_REACH); y <= Math.min(keyEvents.length - 1, x + SPEED_REACH); y++) for (const k of ev(y).keys) lanes.add(k);
    if (lanes.size < SPEED_LANES) continue;
    for (const i of ev(x).notes) if (notes[i]!.lane > 0) out[i] = SPEED_GAP / g;
  }
  return out;
}

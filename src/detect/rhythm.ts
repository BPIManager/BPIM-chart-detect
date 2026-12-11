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

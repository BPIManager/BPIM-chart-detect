import { common, type Prepared } from "../prepare";

/** 縦連とみなす間隔（ms）。8 分なら BPM 231 以上 */
const JACK_MAX = 130;
/** 2 打だけの縦連の重み。たまに混ざるだけでは縦連と感じないので、ごく軽く数える */
const JACK_PAIR_WEIGHT = 0.15;
/** トリルの、同じ鍵盤に戻るまでの長さ（ms）と、続く打数 */
const TRILL_MAX = 260;
const TRILL_LEN = 6;
/** 並びの中で、交互に叩くノーツが占める割合の下限 */
const TRILL_SHARE = 0.5;

const key = (event: number, lane: number) => event * 8 + lane;

/** 縦連: 続けて来る鍵盤どうしが同じ鍵盤（間に別の鍵盤が入らない） */
export function detectJack({ notes, events, eventOf, keyEvents }: Prepared): number[] {
  const at = new Map(keyEvents.map((e, x) => [e, x]));
  const len = new Map<number, number>();
  const linked = (x: number, lane: number) =>
    x >= 1 && x < keyEvents.length && events[keyEvents[x]!]!.ms - events[keyEvents[x - 1]!]!.ms <= JACK_MAX && events[keyEvents[x]!]!.keys.has(lane) && events[keyEvents[x - 1]!]!.keys.has(lane);
  for (let lane = 1; lane <= 7; lane++) {
    for (let x = 1; x < keyEvents.length; x++) {
      if (!linked(x, lane)) continue;
      let y = x;
      while (linked(y + 1, lane)) y++;
      for (let q = x - 1; q <= y; q++) len.set(key(q, lane), y - x + 2);
      x = y;
    }
  }
  return notes.map((n, i) => {
    const x = at.get(eventOf[i]!);
    const run = n.lane > 0 && x !== undefined ? len.get(key(x, n.lane)) : undefined;
    if (run === undefined) return 0;
    const gap = (y: number) => {
      const other = events[keyEvents[y] ?? -1];
      return other?.keys.has(n.lane) ? Math.abs(other.ms - events[eventOf[i]!]!.ms) : Infinity;
    };
    const g = Math.min(gap(x! - 1), gap(x! + 1));
    return Math.min(2, (JACK_MAX / Math.max(g, 50)) ** 3) * (run === 2 ? JACK_PAIR_WEIGHT : 1);
  });
}

/** トリル: 同じ 2 つの鍵盤を交互に叩く並びが続く。ほかのノーツのほうが多い所は、物量とみなして数えない */
export function detectTrill({ notes, events, eventOf, keyEvents }: Prepared): number[] {
  const ev = (x: number) => events[keyEvents[x]!]!;
  /** x にあって x+1 にはない鍵盤 */
  const only = (x: number) => [...ev(x).keys].filter((l) => !ev(x + 1).keys.has(l));
  const hit = new Set<number>();
  for (let x = 0; x + TRILL_LEN <= keyEvents.length; x++) {
    for (const a of only(x)) {
      for (const b of ev(x + 1).keys) {
        if (ev(x).keys.has(b)) continue;
        const next = (y: number) => {
          const [on, off] = (y - x) % 2 === 0 ? [a, b] : [b, a];
          return y < keyEvents.length && ev(y).keys.has(on) && !ev(y).keys.has(off) && ev(y).ms - ev(y - 2).ms <= TRILL_MAX;
        };
        let y = x + 1;
        while (next(y + 1)) y++;
        if (y - x + 1 < TRILL_LEN) continue;
        let all = 0;
        for (let q = x; q <= y; q++) all += ev(q).keys.size;
        if ((y - x + 1) / all < TRILL_SHARE) continue;
        for (let q = x; q <= y; q++) hit.add(key(keyEvents[q]!, (q - x) % 2 === 0 ? a : b));
      }
    }
  }
  return notes.map((n, i) => {
    const e = eventOf[i]!;
    if (!hit.has(key(e, n.lane))) return 0;
    const gaps = [events[e - 1], events[e + 1]].flatMap((o) => (o ? [Math.abs(o.ms - events[e]!.ms)] : []));
    return Math.min(1.5, 110 / Math.max(Math.min(...gaps), 40));
  });
}

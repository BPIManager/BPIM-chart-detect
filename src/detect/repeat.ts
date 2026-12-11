import { common, type Prepared } from "../prepare";

/** 縦連とみなす間隔（ms）。8 分なら BPM 231 以上 */
const JACK_MAX = 130;
/** 2 打だけの縦連の重み */
const JACK_PAIR_WEIGHT = 0.3;
/** トリルの、同じ鍵盤に戻るまでの長さ（ms）と、続く回数 */
const TRILL_MAX = 260;
const TRILL_LEN = 6;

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

/** トリル: 1 つおきに同じ鍵盤へ戻る並びが 6 回以上続く */
export function detectTrill({ notes, events, eventOf, keyEvents }: Prepared): number[] {
  const ev = (x: number) => events[keyEvents[x]!]!;
  const back = (x: number) => common(ev(x).keys, ev(x + 2).keys).filter((l) => !ev(x + 1).keys.has(l));
  const hit = new Set<number>();
  for (let x = 0; x < keyEvents.length - 2; x++) {
    let y = x;
    while (y + 2 < keyEvents.length && back(y).length > 0 && ev(y + 2).ms - ev(y).ms <= TRILL_MAX) y++;
    if (y === x) continue;
    if (y - x + 2 >= TRILL_LEN) {
      for (let q = x; q < y; q++) for (const l of back(q)) hit.add(key(keyEvents[q]!, l)).add(key(keyEvents[q + 2]!, l));
    }
    x = y;
  }
  return notes.map((n, i) => {
    const e = eventOf[i]!;
    if (!hit.has(key(e, n.lane))) return 0;
    const gaps = [events[e - 1], events[e + 1]].flatMap((o) => (o ? [Math.abs(o.ms - events[e]!.ms)] : []));
    return Math.min(1.5, 110 / Math.max(Math.min(...gaps), 40));
  });
}

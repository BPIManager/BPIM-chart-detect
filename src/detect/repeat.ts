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
/** 間にほかの鍵盤が入る並びの、割合の下限と、間隔のずれの上限（割合） */
const TRILL_MIXED_SHARE = 0.6;
const TRILL_UNEVEN = 0.25;
/** トリルの重みの上限。間隔 50ms（32 分で BPM 150）で届く */
const TRILL_WEIGHT_MAX = 2.2;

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
  const msAt = (x: number) => ev(x).ms;
  /** 鍵盤を叩いたノーツ → 交互に叩く相手との間隔（ms） */
  const gaps = new Map<number, number>();
  const size = [0];
  keyEvents.forEach((_, x) => size.push(size[x]! + ev(x).keys.size));
  for (let a = 1; a < 7; a++) {
    for (let b = a + 1; b <= 7; b++) {
      // 片方だけを叩く所。両方を叩く所では、交互が途切れる
      const hits = keyEvents.flatMap((_, x) => {
        const [l, r] = [ev(x).keys.has(a), ev(x).keys.has(b)];
        return l || r ? [{ x, lane: l && r ? 0 : l ? a : b }] : [];
      });
      const gap = (k: number) => msAt(hits[k]!.x) - msAt(hits[k - 1]!.x);
      const linked = (k: number) => k >= 1 && k < hits.length && hits[k]!.lane > 0 && hits[k - 1]!.lane > 0 && hits[k]!.lane !== hits[k - 1]!.lane;
      const inner = (k: number) => hits[k]!.x - hits[k - 1]!.x - 1;
      const next = (k: number) =>
        linked(k) && gap(k) + gap(k - 1) <= TRILL_MAX && (inner(k) + inner(k - 1) === 0 || Math.abs(gap(k) - gap(k - 1)) <= TRILL_UNEVEN * gap(k));
      for (let k = 1; k < hits.length; k++) {
        if (!linked(k)) continue;
        let y = k;
        while (next(y + 1)) y++;
        const run = hits.slice(k - 1, y + 1);
        for (let w = 0; w + TRILL_LEN <= run.length; w++) {
          const part = run.slice(w, w + TRILL_LEN);
          const [from, to] = [part[0]!.x, part.at(-1)!.x];
          if (TRILL_LEN / (size[to + 1]! - size[from]!) < (to - from + 1 === TRILL_LEN ? TRILL_SHARE : TRILL_MIXED_SHARE)) continue;
          const mean = (msAt(to) - msAt(from)) / (TRILL_LEN - 1);
          for (const { x, lane } of part) {
            const id = key(keyEvents[x]!, lane);
            gaps.set(id, Math.min(mean, gaps.get(id) ?? Infinity));
          }
        }
        k = y;
      }
    }
  }
  return notes.map((n, i) => {
    const g = gaps.get(key(eventOf[i]!, n.lane));
    return g === undefined ? 0 : Math.min(TRILL_WEIGHT_MAX, 110 / Math.max(g, 40));
  });
}

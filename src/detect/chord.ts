import { common, disjoint, type Prepared } from "../prepare";

/** ガチ押しとみなす、同時押しどうしの間隔（ms）。16 分で BPM 100〜140 */
const GACHI_MIN = 107;
const GACHI_MAX = 150;
/** これより速い間隔が混ざる所は、ガチ押しとみなさない（ms の余裕） */
const GACHI_MARGIN = 1;
/** 前後この数のイベントのうち、半分以上が 2 つ押し以上のとき */
const GACHI_WINDOW = 4;
/** デニムの A から次の A までの長さ（ms） */
const DENIM_MAX = 340;
const DENIM_SHORT_WEIGHT = 0.4;

/** 12 分・24 分の位置は 1/128 小節に丸められているので、元の位置に戻してから間隔（ms）を測る */
const TRIPLET = 16 / 3;
const snap = ({ abs, pos }: Prepared["events"][number]) => {
  const on = Math.round(pos / TRIPLET) * TRIPLET;
  return pos % 4 !== 0 && Math.abs(on - pos) < 0.7 ? abs + on - pos : abs;
};
const gapMs = (a: Prepared["events"][number], b: Prepared["events"][number]) => ((b.ms - a.ms) * (snap(b) - snap(a))) / (b.abs - a.abs);

/** 同時押し（3 つ以上） */
export const detectChord = ({ notes, events, eventOf }: Prepared): number[] =>
  notes.map((n, i) => (n.lane > 0 ? Math.max(events[eventOf[i]!]!.keys.size - 2, 0) : 0));

/**
 * ガチ押し: 2 つ以上の同時押しが、中くらいの速さで続く。同じ形へ交互に戻るものは数えない
 * @param alternating ノーツ → トリルかデニムの一部か
 */
export function detectGachi({ notes, events, eventOf, keyEvents }: Prepared, alternating: readonly boolean[]): number[] {
  const at = new Map(keyEvents.map((e, x) => [e, x]));
  const value = events.map((ev, e) => {
    if (ev.keys.size < 2 || ev.notes.filter((i) => alternating[i]).length * 2 >= ev.notes.length) return 0;
    const gaps = [e > 0 ? gapMs(events[e - 1]!, ev) : null, e + 1 < events.length ? gapMs(ev, events[e + 1]!) : null].filter((g) => g !== null);
    if (!gaps.some((g) => g >= GACHI_MIN && g <= GACHI_MAX) || gaps.some((g) => g < GACHI_MIN - GACHI_MARGIN)) return 0;
    const x = at.get(e)!;
    const around = keyEvents.slice(Math.max(0, x - GACHI_WINDOW), x + GACHI_WINDOW + 1);
    const wide = around.filter((y) => events[y]!.keys.size >= 2).length;
    return wide / around.length >= 0.5 ? (ev.keys.size - 1) / ev.keys.size : 0;
  });
  return notes.map((n, i) => (n.lane > 0 ? value[eventOf[i]!]! : 0));
}

/** デニム: 2 つ以上の同時押しが、A・B・A・B と重ならずに交互に来る。A・B・A で終わるものは軽く数える */
export function detectDenim({ notes, events, eventOf, keyEvents }: Prepared): number[] {
  const ev = (x: number) => events[keyEvents[x]!]!;
  const back = (x: number) =>
    common(ev(x).keys, ev(x - 2).keys).length >= 2 &&
    ev(x - 1).keys.size >= 2 &&
    disjoint(ev(x).keys, ev(x - 1).keys) &&
    disjoint(ev(x - 2).keys, ev(x - 1).keys) &&
    ev(x).ms - ev(x - 2).ms <= DENIM_MAX;
  const value = events.map(() => 0);
  for (let x = 2; x < keyEvents.length; x++) {
    if (!back(x)) continue;
    let y = x;
    while (y + 1 < keyEvents.length && back(y + 1)) y++;
    const w = y > x ? 1 : DENIM_SHORT_WEIGHT;
    for (let q = x - 2; q <= y; q++) value[keyEvents[q]!] = Math.max(value[keyEvents[q]!]!, w);
    x = y;
  }
  return notes.map((n, i) => (n.lane > 0 ? value[eventOf[i]!]! : 0));
}

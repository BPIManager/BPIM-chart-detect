import { common, disjoint, type Prepared } from "../prepare";

/** ガチ押しとみなす、同時押しどうしの間隔（ms）。16 分で BPM 104〜140、8 分で BPM 207〜280 */
const GACHI_MIN = 107;
const GACHI_MAX = 145;
/** これより速い間隔が混ざる所は、ガチ押しとみなさない（ms の余裕） */
const GACHI_MARGIN = 1;
/** 同時押しがこの数だけ途切れずに続けば、ガチ押しとみなす */
const GACHI_LEN = 4;
/** 2 つ押しばかり（平均の個数が GACHI_RUN_THICK 未満）の並びと、間隔が GACHI_FAST（ms）より速い並びは、もっと長く続くときだけ */
const GACHI_RUN_THICK = 2.4;
const GACHI_LEN_THIN = 6;
const GACHI_FAST = 110;
const GACHI_LEN_FAST = 12;
/** これより遅い所は、途切れずに続くものだけを数える。同じ鍵盤を続けて押すものは、途切れたとみなす */
const GACHI_SLOW = 135;
/** 前後この数のイベントの、半分以上が 2 つ押し以上で、平均の個数が GACHI_THICK 以上なら、1 つ押しが混ざってもよい */
const GACHI_WINDOW = 4;
const GACHI_THICK = 2;
/** 1 つ押しが混ざるときの、間隔（ms）の下限。これより速いと、交互に叩く形になる */
const GACHI_LOOSE_MIN = 113;
/** 二重トリルの A から次の A までの長さ（ms）。これより遅い、行き来するだけの並びは SWAY_MAX まで */
const DENIM_MAX = 260;
const SWAY_MAX = 340;
/** 二重トリルの重みを 1 とする、1 打の間隔（ms）。速いほど重く数える */
const DENIM_STEP = 100;
const DENIM_POWER = 1.5;
const DENIM_WEIGHT_MAX = 2.5;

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
 * ガチ押し: 2 つ以上の同時押しが、中くらいの速さで途切れずに続く。同じ形へ交互に戻るものは数えない
 * @param alternating ノーツ → トリルかデニムの一部か
 */
export function detectGachi({ notes, events, eventOf, keyEvents }: Prepared, alternating: readonly boolean[]): number[] {
  const ev = (x: number) => events[keyEvents[x]!]!;
  const linked = (x: number) => {
    if (x < 1 || x >= keyEvents.length || ev(x).keys.size < 2 || ev(x - 1).keys.size < 2) return false;
    const gap = gapMs(ev(x - 1), ev(x));
    if (gap < GACHI_MIN - GACHI_MARGIN || gap > GACHI_MAX) return false;
    return gap <= GACHI_SLOW || disjoint(ev(x).keys, ev(x - 1).keys);
  };
  const hit = new Set<number>();
  for (let x = 1; x < keyEvents.length; x++) {
    if (!linked(x)) continue;
    let y = x;
    while (linked(y + 1)) y++;
    const len = y - x + 2;
    const thick = keyEvents.slice(x - 1, y + 1).reduce((n, e) => n + events[e]!.keys.size, 0) / len >= GACHI_RUN_THICK;
    const fast = gapMs(ev(x - 1), ev(y)) / (len - 1) < GACHI_FAST;
    if (len >= (fast ? GACHI_LEN_FAST : thick ? GACHI_LEN : GACHI_LEN_THIN)) for (let q = x - 1; q <= y; q++) hit.add(keyEvents[q]!);
    x = y;
  }
  keyEvents.forEach((e, x) => {
    const gaps = [events[e - 1], events[e + 1]].flatMap((o) => (o ? [Math.abs(gapMs(events[e]!, o))] : []));
    if (gaps.some((g) => g < GACHI_MIN - GACHI_MARGIN) || !gaps.some((g) => g >= GACHI_LOOSE_MIN && g <= GACHI_SLOW)) return;
    const around = keyEvents.slice(Math.max(0, x - GACHI_WINDOW), x + GACHI_WINDOW + 1).map((y) => events[y]!.keys.size);
    if (around.filter((n) => n >= 2).length * 2 >= around.length && around.reduce((s, n) => s + n, 0) / around.length >= GACHI_THICK) hit.add(e);
  });
  const value = events.map(({ keys, notes: ids }, e) =>
    hit.has(e) && keys.size >= 2 && ids.filter((i) => alternating[i]).length * 2 < ids.length ? (keys.size - 1) / keys.size : 0,
  );
  return notes.map((n, i) => (n.lane > 0 ? value[eventOf[i]!]! : 0));
}

/** 二重トリル・デニム: 2 つ以上の同時押しが、A・B・A・B と重ならずに速く交互に来る */
export const detectDenim = (p: Prepared): number[] => alternations(p, DENIM_MAX);

/** 遅いものも含めた、2 つ以上の同時押しの行き来。ガチ押しや階段から除くために使う */
export const detectSway = (p: Prepared): number[] => alternations(p, SWAY_MAX);

function alternations({ notes, events, eventOf, keyEvents }: Prepared, max: number): number[] {
  const ev = (x: number) => events[keyEvents[x]!]!;
  const back = (x: number) =>
    common(ev(x).keys, ev(x - 2).keys).length >= 2 &&
    ev(x - 1).keys.size >= 2 &&
    disjoint(ev(x).keys, ev(x - 1).keys) &&
    disjoint(ev(x - 2).keys, ev(x - 1).keys) &&
    ev(x).ms - ev(x - 2).ms <= max;
  const value = events.map(() => 0);
  for (let x = 2; x < keyEvents.length; x++) {
    if (!back(x)) continue;
    let y = x;
    while (y + 1 < keyEvents.length && back(y + 1)) y++;
    if (y > x) {
      const step = (ev(y).ms - ev(x - 2).ms) / (y - x + 2);
      for (let q = x - 2; q <= y; q++) value[keyEvents[q]!] = Math.min(DENIM_WEIGHT_MAX, (DENIM_STEP / step) ** DENIM_POWER);
    }
    x = y;
  }
  return notes.map((n, i) => (n.lane > 0 ? value[eventOf[i]!]! : 0));
}

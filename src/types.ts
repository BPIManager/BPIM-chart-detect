/** 譜面のノーツ。@bpim/textage の Note と同じ形（使う項目だけ） */
export type ChartNote = {
  index: number;
  measure: number;
  /** 小節内の位置。4/4 の 1 小節 = 128 */
  pos: number;
  /** 0 = 皿、1〜7 = 鍵盤 */
  lane: number;
  /** 曲の頭からの位置 */
  abs: number;
  ms: number;
};

/** 押しっぱなしにするノーツ（CN・BSS・MSS） */
export type ChartHold = {
  lane: number;
  start: { abs: number; ms: number };
  end: { abs: number; ms: number };
};

/** 解析する譜面。@bpim/textage の Chart をそのまま渡せる */
export type ChartInput = {
  notes: readonly ChartNote[];
  holds: readonly ChartHold[];
  measureLens: Record<number, number>;
  measureMs: Record<number, number>;
  tempo: { ms: readonly number[]; bpm: readonly number[] };
};

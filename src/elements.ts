/** 要素の ID（表示順） */
export const ELEMENTS = [
  "density",
  "speed",
  "midSpeed",
  "peak",
  "chord",
  "gachi",
  "scratch",
  "scratchMix",
  "jack",
  "axis",
  "trill",
  "denim",
  "stairs",
  "doubleStairs",
  "charge",
  "chargeMix",
  "chargeMulti",
  "chargeStagger",
  "zure",
  "hane",
  "delay",
  "soflan",
] as const;

export type ElementId = (typeof ELEMENTS)[number];

/** 要素の日本語名 */
export const ELEMENT_LABELS: Record<ElementId, string> = {
  density: "物量",
  speed: "高速乱打",
  midSpeed: "中速乱打",
  peak: "ピーク",
  chord: "同時押し",
  gachi: "ガチ押し",
  scratch: "皿",
  scratchMix: "皿複合",
  jack: "縦連",
  axis: "軸",
  trill: "トリル",
  denim: "二重トリル・デニム",
  stairs: "階段",
  doubleStairs: "二重階段",
  charge: "CN",
  chargeMix: "CN：絡み",
  chargeMulti: "CN：多重",
  chargeStagger: "CN：時間差",
  zure: "ズレ・ハネ",
  hane: "ハネ",
  delay: "ディレイ",
  soflan: "ソフラン",
};

/**
 * 別々の基準で強さを測り、強いほうを 1 つの要素として出すもの（部分 → まとめ先）。
 * ハネはズレと値の出方が違うので、足し合わせると、ズレだけの譜面が弱く出る
 */
export const MERGED_INTO: Partial<Record<ElementId, ElementId>> = { hane: "zure" };

/** 曲どうしを比べる単位の要素（CN の内訳は CN にまとめる） */
export const CHART_ELEMENTS = ELEMENTS.filter((e) => !["chargeMix", "chargeMulti", "chargeStagger"].includes(e) && !MERGED_INTO[e]);

/** ノーツに印を付けられる要素（小節の値だけを持つ物量・ピーク・ソフランを除く） */
export const NOTE_ELEMENTS = ELEMENTS.filter((e) => !["density", "peak", "soflan"].includes(e) && !MERGED_INTO[e]);

/** 出る小節が限られる要素。強さの順位は、その要素がある小節の中で付ける */
export const SPARSE_ELEMENTS: ReadonlySet<ElementId> = new Set(["jack", "charge", "chargeMix", "chargeMulti", "chargeStagger", "speed", "midSpeed", "hane"]);

/**
 * 鍵盤の並び替え（RANDOM）で変わる要素。
 * スコアから苦手を推定するのには使えない（プレーした配置が正規とは限らない）
 */
export const LANE_ORDER_ELEMENTS: ReadonlySet<ElementId> = new Set(["stairs", "doubleStairs"]);

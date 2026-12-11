# @bpim/chart-detect

Find what makes a beatmania IIDX (SP) chart hard, and where. Given a chart's notes, it scores
every measure for jacks, trills, stairs, scratches, charge notes and more, then tells you which
elements stand out and in which measures.

Zero runtime dependencies. It works on plain note data: pass the `Chart` returned by
[`@bpim/textage`](https://www.npmjs.com/package/@bpim/textage) as is, or build the same shape yourself.
No chart data is bundled, only the percentile tables used for ranking.

> beatmania IIDX is a trademark of KONAMI. This package is not affiliated with it.

## Install

```sh
pnpm add @bpim/chart-detect
# npm i @bpim/chart-detect   /   yarn add @bpim/chart-detect
```

## Quick start

```ts
import { parseChart } from "@bpim/textage";
import { analyzeChart, rankMeasures, summarizeChart, ELEMENT_LABELS } from "@bpim/chart-detect";

const analysis = analyzeChart(parseChart(html, "ANOTHER"));

for (const s of summarizeChart(analysis).filter((s) => s.main)) {
  console.log(ELEMENT_LABELS[s.element], s.strength, s.sections[0]);
  // 縦連 97 { from: 14, to: 25, strength: 99 }
}

rankMeasures(analysis).jack; // 0–100 for each measure, for drawing a graph
analysis.notes.jack;         // indexes of the notes counted as jacks, for highlighting
```

## Elements

| ID | Japanese | What is counted |
| --- | --- | --- |
| `density` | 物量 | Notes per second, not counting charge note releases |
| `peak` | ピーク | The densest 0.35 seconds |
| `chord` | 同時押し | Chords of 3 or more keys |
| `gachi` | ガチ押し | Chords of 2 or more keys every 107–145 ms, 4 or more in a row (6 for mostly 2-key chords, 12 if faster than 110 ms). Between 113 and 135 ms, thick chords with single keys in between count too. Chords that alternate back and forth count as trills instead |
| `scratch` | 皿 | Scratches per second |
| `scratchMix` | 皿複合 | Keys within 110 ms of a scratch (closer counts more), or hit during a BSS |
| `jack` | 縦連 | The same key again as the next key event, within 130 ms. Two in a row counts only a little |
| `trill` | トリル | The same two keys alternating 6 or more times, where they are at least half of the notes |
| `denim` | 二重トリル・デニム | Chords of 2 or more keys going A, B, A, B without sharing a key. Not counted as `trill` or `delay` |
| `stairs` | 階段 | Single keys moving one way to the neighbouring key, 4 or more times. Steps under 45 ms count as `delay` instead. Swaying between two chords or chords at a medium speed (`gachi`) are not stairs, nor are stairs buried in other notes. Fast stairs (45–75 ms a step, 6 steps or more) with other keys mixed in do count, and count more |
| `doubleStairs` | 二重階段 | Two stairs at the same time, at 60 to 115 ms a step. A short one on its own is a fill and does not count |
| `charge` | CN | The three below combined. Counts what happens around charge notes, not how many there are |
| `chargeMix` | CN：絡み | Keys and scratches hit while holding a charge note |
| `chargeMulti` | CN：多重 | Notes hit while holding two or more |
| `chargeStagger` | CN：時間差 | Charge notes pressed or released while another is held |
| `zure` | ズレ | Two or three key hits far closer together than the rhythm around them |
| `delay` | ディレイ | Notes off both the 16th and the triplet grid at uneven intervals, streams finer than 16ths (55 ms or less; 67 ms for 32nds), or two stairs at the same time under 60 ms a step |
| `soflan` | ソフラン | BPM changes |

`LANE_ORDER_ELEMENTS` lists the ones that RANDOM changes (jacks and scratches survive it, stairs do not).
Do not use those to guess a player's weak points from scores: you do not know which lane order they played.

## How strength is measured

Raw values have a different unit for each element, so they are ranked against every ☆12 chart.

- **Measures** (`rankMeasures`): 0–100 among all ☆12 measures. `STRONG` (85, the top 15%) and above counts as strong.
  Elements that appear in few measures (`SPARSE_ELEMENTS`) are ranked among the measures that have them.
- **Charts** (`summarizeChart`): `strength` ranks the chart's 8 strongest measures, `average` ranks the whole chart, and
  `share` is the fraction of strong measures (for `trill`, `denim` and `stairs`, dense and especially hard measures count more). `main` marks up to three elements the chart is about (none if nothing stands out).

☆10 and ☆11 charts are ranked on the same ☆12 scale, so a ☆11 chart at `strength` 97 really is as jack-heavy as a ☆12.

## API

| Export | What it does |
| --- | --- |
| `analyzeChart(chart)` | Notes → per-measure raw values and the notes counted for each element |
| `rankMeasures(analysis)` | Raw values → 0–100 per measure |
| `summarizeChart(analysis)` | One `ElementSummary` per element, with its strong sections |
| `strongRuns(ranks, threshold?)` | Ranks → runs of strong measures |
| `buildBaseline(analyses)` | Build your own percentile tables; pass the result as the second argument above |
| `ELEMENTS`, `CHART_ELEMENTS`, `NOTE_ELEMENTS`, `ELEMENT_LABELS` | Element IDs and Japanese names |
| `DETECT_VERSION` | Goes up whenever the same chart would give a different result. Store it next to saved results |

## Rebuilding the baseline

`src/baseline.ts` is generated. Save all ☆12 charts as a JSON array of `ChartInput` and run:

```sh
pnpm build-baseline charts.json
```

## License

[AGPL-3.0-only](./LICENSE). If you use it in a network service, you must offer that service's
source to its users.

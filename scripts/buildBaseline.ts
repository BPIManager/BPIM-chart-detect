/**
 * 強さの基準（src/baseline.ts）を作り直す。
 * 譜面のファイルは ChartInput の配列の JSON（☆12 の全譜面）。textage のデータなので、リポジトリには入れない。
 *
 * Usage: pnpm build-baseline <charts.json>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { analyzeChart } from "../src/analyze";
import { buildBaseline } from "../src/summary";
import type { ChartInput } from "../src/types";

const path = process.argv[2];
if (!path) throw new Error("charts.json を指定してください");
const charts = JSON.parse(readFileSync(path, "utf8")) as ChartInput[];
const baseline = buildBaseline(charts.map(analyzeChart));
writeFileSync(
  "src/baseline.ts",
  `import type { Baseline } from "./summary";\n\n/** ☆12 の ${baseline.charts} 譜面から作った基準（scripts/buildBaseline.ts で生成） */\nexport const BASELINE: Baseline = ${JSON.stringify(baseline)};\n`,
);
console.log(`${baseline.charts} charts`);

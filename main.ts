// diff-speed's driver: reads /input/cases.json — an array of cases,
// each { input: { old, new } } — and writes /output/answers.json: an
// array holding solve.js's run(case.input) per case, in order. The
// MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR overrides exist for local
// runs. The incremental marker is turned off before solve.js loads:
// the timed region is pure CPU over one fixed heap, and the flag's
// absence is free speed.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";

setFlagsFromString("--no-incremental-marking");

const { run } = await import(new URL("./solve.js", import.meta.url).href);

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const cases = JSON.parse(readFileSync(join(INPUT_DIR, "cases.json"), "utf8"));

const answers = [];
for (const c of cases) answers.push(run(c.input));

writeFileSync(join(OUTPUT_DIR, "answers.json"), JSON.stringify(answers));

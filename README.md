[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/kazamisao/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/kazamisao/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

# diff-speed-01-run-20261126 — entry

A faster drop-in for makefun-diff 1.0.0. `solve.js` exports `run(input)`,
which returns, for `{ old, new }`, exactly the patch makefun-diff 1.0.0
returns, computed with the same rule: common prefix, common suffix of the
rest, then Myers's greedy search that keeps the furthest point per
diagonal, prefers the deletion when a deletion and an insertion reach the
same point, prunes nothing at the edges, and follows every snake to its
end; the first path to reach both ends wins. The patch format is the
reference's — header line, hunks with three kept lines of context, runs
merged when at most six kept lines apart, deletions before insertions
inside a run, and a `%` line after any line that ends its text without a
newline.

`main.ts` is the harness driver: it reads `/input/cases.json` and writes
`/output/answers.json`, one `run(case.input)` per case, in order.

## Where the speed comes from

- Lines are interned to small integers once (one `Map` over both texts),
  so every equality test in the search is an integer compare.
- The search keeps, per (edits `d`, diagonal `k`), one integer cell — the
  furthest old position reached — in a single flat `Int32Array` indexed
  by `d*d + (k + d)`, instead of a path object with a linked list of
  components per cell.
- Which move produced a cell is a pure function of the previous row's two
  candidate cells, so the winning path's runs are rebuilt by walking the
  cells back and re-asking that question; the patch depends only on the
  alignment that walk recovers.

## Verification

Byte-for-byte identical to the kit's own makefun-diff baseline:

- all 4 practice cases, also matching the published expected outputs;
- 14 hand-picked edge cases (empty texts, missing trailing newlines,
  CRLF lines, all-identical lines, context-window boundaries);
- 300 small fuzz cases drawn from an 8-line pool (heavy ties, exercising
  the deletion-on-a-tie rule) and 40 medium fuzz cases (300–1000 lines).

Local timing on the practice set (this machine, medians): whole driver
process ≈ 1.008 s vs the baseline's ≈ 1.633 s; `run()` alone ≈ 725 ms vs
≈ 1.299 ms.

## Layout

- `solve.js` — the entry module (`run(input)`).
- `main.ts` — the harness driver.
- `LICENSE` — MIT, with the SPDX identifier line.

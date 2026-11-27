// A faster drop-in for makefun-diff 1.0.0: run(input) returns, for
// { old, new }, exactly the patch makefun-diff 1.0.0 returns, computed
// with the same rule — common prefix, common suffix of the rest, then
// Myers's greedy search that keeps the furthest point per diagonal,
// prefers the deletion when a deletion and an insertion reach the same
// point, prunes nothing at the edges, and follows every snake to its
// end; the first path to reach both ends wins. The patch format is the
// reference's: header line, hunks with three kept lines of context,
// runs merged when at most six kept lines apart, deletions before
// insertions inside a run, and a "%" line after any line that ends its
// text without a newline.
//
// Where the speed comes from: lines are interned to small integers once
// (one Map over both texts), so every equality test in the search is an
// integer compare; and the search keeps, per (edits d, diagonal k),
// one integer cell — the furthest old position reached — in a single
// flat typed array indexed by d*d + (k + d), instead of a path object
// with a linked list of components per cell. Which move produced a
// cell is a pure function of the previous row's two candidate cells,
// so the winning path's runs are rebuilt by walking the cells back and
// re-asking that question; the patch depends only on the alignment
// that walk recovers.

const KEEP = 0;
const DEL = 1;
const INS = 2;
const ABSENT = -1073741824; // sentinel oldPos for an unreached diagonal

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function splitLines(text) {
  const lines = [];
  let start = 0;
  for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", start)) {
    lines.push(text.slice(start, at + 1));
    start = at + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

/**
 * The move that produced cell (d, k), re-derived from row d - 1 exactly
 * as the forward pass chose it: the candidate further into the old
 * text, the deletion on a tie, a move only where it stays in bounds.
 * Returns [choice, predecessor oldPos before the move's snake].
 */
function chosenMove(V, d, k, N, M) {
  const prevStart = (d - 1) * (d - 1);
  const j = k + d;
  const remX = j >= 2 ? V[prevStart + j - 2] : ABSENT;
  const addX = j <= 2 * d - 2 ? V[prevStart + j] : ABSENT;
  const canRemove = remX !== ABSENT && remX + 1 < N;
  const canAdd = addX !== ABSENT && addX - k < M;
  const byDeletion = canRemove ? remX + 1 : -2;
  const byInsertion = canAdd ? addX : -2;
  return byDeletion >= byInsertion ? [DEL, remX] : [INS, addX];
}

/** Rebuild the winning path's runs from the stored cells, walking back from (D, K). */
function backtrack(V, D, K, N, M) {
  const rev = [];
  let d = D;
  let k = K;
  let x = V[d * d + (k + d)];
  while (d > 0) {
    const [choice, predX] = chosenMove(V, d, k, N, M);
    const preSnake = choice === DEL ? predX + 1 : predX;
    if (x > preSnake) rev.push([KEEP, x - preSnake]);
    rev.push([choice, 1]);
    x = predX;
    k = choice === DEL ? k - 1 : k + 1;
    d--;
  }
  if (x + 1 > 0) rev.push([KEEP, x + 1]);
  rev.reverse();
  const runs = [];
  for (const [kind, count] of rev) {
    const last = runs[runs.length - 1];
    if (last && last[0] === kind) last[1] += count;
    else runs.push([kind, count]);
  }
  return runs;
}

/** The edit runs of the middle segment: A and B are interned line ids. */
function editRuns(A, B) {
  const N = A.length;
  const M = B.length;
  // Flat cells: row d starts at d*d and holds diagonals -d..d at index
  // k + d. The buffer grows geometrically; indices are absolute, so
  // growing never moves a stored cell.
  let cap = 1 << 16;
  let V = new Int32Array(cap);
  // d = 0: the starting path and its snake along diagonal 0.
  let x = -1;
  while (x + 1 < N && x + 1 < M && A[x + 1] === B[x + 1]) x++;
  V[0] = x;
  if (x + 1 >= N && x + 1 >= M) return backtrack(V, 0, 0, N, M);
  for (let d = 1; ; d++) {
    if ((d + 1) * (d + 1) > cap) {
      const bigger = new Int32Array(cap * 4);
      bigger.set(V);
      V = bigger;
      cap *= 4;
    }
    const rowStart = d * d;
    const prevStart = rowStart - 2 * d + 1;
    const rowEnd = 2 * d;
    let winK = 0;
    let won = false;
    for (let j = 0; j <= rowEnd; j += 2) {
      const k = j - d;
      const remX = j >= 2 ? V[prevStart + j - 2] : ABSENT;
      const addX = j <= rowEnd - 2 ? V[prevStart + j] : ABSENT;
      const canRemove = remX !== ABSENT && remX + 1 < N;
      const canAdd = addX !== ABSENT && addX - k < M;
      if (!canRemove && !canAdd) {
        V[rowStart + j] = ABSENT;
        continue;
      }
      // The candidate further into the old text; the deletion on a tie.
      const byDeletion = canRemove ? remX + 1 : -2;
      const byInsertion = canAdd ? addX : -2;
      let cx;
      if (byDeletion >= byInsertion) cx = remX + 1;
      else cx = addX;
      let cy = cx - k;
      while (cx + 1 < N && cy + 1 < M && A[cx + 1] === B[cy + 1]) {
        cx++;
        cy++;
      }
      V[rowStart + j] = cx;
      if (cx + 1 >= N && cy + 1 >= M) {
        winK = k;
        won = true;
        break;
      }
    }
    if (won) return backtrack(V, d, winK, N, M);
  }
}

/** A line as the patch writes it: its op, the line, and "%" on its own line when it had no newline. */
function written(op, line) {
  return line.endsWith("\n") ? op + line : op + line + "\n%\n";
}

/** makefun-diff's patch of input.old into input.new. */
export function run(input) {
  if (input === null || typeof input !== "object" ||
      typeof input.old !== "string" || typeof input.new !== "string") {
    throw new TypeError("makefun-diff: the input is { old, new }, two strings");
  }
  const a = splitLines(input.old);
  const b = splitLines(input.new);
  const n = a.length;
  const m = b.length;

  // Intern every line of both texts to a small integer id.
  const ids = new Map();
  const A = new Int32Array(n);
  const B = new Int32Array(m);
  for (let i = 0; i < n; i++) {
    const s = a[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = ids.size;
      ids.set(s, id);
    }
    A[i] = id;
  }
  for (let i = 0; i < m; i++) {
    const s = b[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = ids.size;
      ids.set(s, id);
    }
    B[i] = id;
  }

  // The common prefix, then the common suffix of what is left.
  let pre = 0;
  while (pre < n && pre < m && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < n - pre && suf < m - pre && A[n - 1 - suf] === B[m - 1 - suf]) suf++;

  const runs = [];
  const pushRun = (kind, count) => {
    if (count <= 0) return;
    const last = runs[runs.length - 1];
    if (last && last[0] === kind) last[1] += count;
    else runs.push([kind, count]);
  };
  pushRun(KEEP, pre);
  if (pre + suf < n || pre + suf < m) {
    const mid = editRuns(A.subarray(pre, n - suf), B.subarray(pre, m - suf));
    for (const [kind, count] of mid) pushRun(kind, count);
  }
  pushRun(KEEP, suf);

  // The change runs: each a stretch of deletions and insertions between
  // two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const [kind, count] of runs) {
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (!c || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DEL) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }

  // The hunks: change runs at most 6 kept lines apart share one.
  const CTX = 3;
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h ? h[h.length - 1] : undefined;
    if (prev && c.o - (prev.o + prev.dels) <= 2 * CTX) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CTX);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CTX, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written("=", a[at]));
      for (let i = 0; i < c.dels; i++) out.push(written("-", a[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written("+", b[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written("=", a[at]));
  }
  return out.join("");
}

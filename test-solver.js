// Run with node test-solver.js. This checker uses cell regions instead of
// the game's edge search. Every simple loop separates inside from outside.
const assert = require('node:assert/strict');
const { levels, solve } = require('./solver');

function enumerate({ size, clues }) {
  const rows = [];
  const loops = [];
  const bit = (row, c) => (row >> c) & 1;
  const inside = (r, c) => (c < 0 ? 0 : bit(rows[r] || 0, c));
  function checkBoundary() {
    const neighbors = new Map();
    const lines = [];
    let id = 0,
      mask = 0n;
    function edge(a, b, fenced) {
      if (fenced) {
        if (!neighbors.has(a)) neighbors.set(a, []);
        if (!neighbors.has(b)) neighbors.set(b, []);
        neighbors.get(a).push(b);
        neighbors.get(b).push(a);
        lines.push(id);
        mask |= 1n << BigInt(id);
      }
      id++;
    }
    // Match the game's edge numbering at each dot, right then down.
    for (let r = 0; r <= size; r++)
      for (let c = 0; c <= size; c++) {
        const dot = r * (size + 1) + c;
        if (c < size) edge(dot, dot + 1, inside(r, c) !== inside(r - 1, c));
        if (r < size) edge(dot, dot + size + 1, inside(r, c) !== inside(r, c - 1));
      }
    if (!lines.length || [...neighbors.values()].some((list) => list.length !== 2)) return;
    const reached = new Set([neighbors.keys().next().value]);
    for (const dot of reached) for (const other of neighbors.get(dot)) reached.add(other);
    if (reached.size === neighbors.size) loops.push({ lines, mask });
  }
  // With three neighbors known, each clue forces the cell immediately below.
  // The row below the board must be entirely outside.
  function nextRow(r) {
    let required = 0,
      fixed = 0;
    for (const clue of clues) {
      if (clue.r !== r - 1) continue;
      const { c, value } = clue;
      const center = inside(r - 1, c);
      const remaining =
        value -
        (center ^ inside(r - 2, c)) -
        (center ^ inside(r - 1, c - 1)) -
        (center ^ inside(r - 1, c + 1));
      if (remaining < 0 || remaining > 1) return;
      fixed |= 1 << c;
      required |= (remaining ^ center) << c;
    }
    if (r === size) {
      if (required === 0) checkBoundary();
      return;
    }
    for (let row = 0; row < 1 << size; row++) {
      if ((row & fixed) !== required) continue;
      rows.push(row);
      nextRow(r + 1);
      rows.pop();
    }
  }
  nextRow(0);
  return loops.sort((a, b) => a.lines.length - b.lines.length || (a.mask < b.mask ? -1 : 1));
}

assert.equal(levels.length, 12);
for (const puzzle of levels) {
  assert(puzzle.clues.every(({ value }) => Number.isInteger(value) && value >= 0 && value <= 3));
  const loops = enumerate(puzzle);
  assert(loops.length >= 4);
  for (const family of ['bt', 'bnb']) {
    for (const [variant, rank] of [2, 3, 4, 1].entries()) {
      const result = solve(puzzle, family, variant);
      assert(result.ok && !result.limited);
      assert.deepEqual(result.lines, loops[rank - 1].lines);
      assert.equal(result.cost, result.lines.length);
      assert.equal(result.optimal, result.cost === loops[0].lines.length);
      const cutoff = solve(puzzle, family, variant, { limit: 1 });
      assert(cutoff.limited && !cutoff.ok && !cutoff.optimal);
    }
  }
  console.log(
    puzzle.id,
    loops.length,
    'loops, shortest',
    loops[0].lines.length,
    'edges, 8 checks passed',
  );
}

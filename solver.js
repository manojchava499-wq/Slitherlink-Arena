/* Slitherlink constraint solver: all search states are generated from the clues,
   never from a stored answer. A bit denotes one horizontal or vertical edge. */
(function (root) {
  'use strict';
  // 1. Button entry points. DFS varies branching. B&B varies the frontier and bound.
  // The rank is one-based. Reserve rank 1 for Optimum.
  const algorithms = {
    bt: [
      // Backtracking — Solution 1
      function backtrackingEdgeScan(puzzle, options) {
        return search(puzzle, 'bt', 'edge', 2, options);
      },
      // Backtracking — Solution 2
      function backtrackingClueOrder(puzzle, options) {
        return search(puzzle, 'bt', 'clue', 3, options);
      },
      // Backtracking — Solution 3
      function backtrackingSmartEdge(puzzle, options) {
        return search(puzzle, 'bt', 'smart', 4, options);
      },
      // Backtracking — Optimum
      function backtrackingMRV(puzzle, options) {
        return search(puzzle, 'bt', 'mrv', 1, options);
      },
    ],
    bnb: [
      // Branch & Bound — Solution 1
      function branchAndBoundFIFO(puzzle, options) {
        return search(puzzle, 'bnb', 'fifo', 2, options);
      },
      // Branch & Bound — Solution 2
      function branchAndBoundLeastCost(puzzle, options) {
        return search(puzzle, 'bnb', 'leastCost', 3, options);
      },
      // Branch & Bound — Solution 3
      function branchAndBoundLIFO(puzzle, options) {
        return search(puzzle, 'bnb', 'lifo', 4, options);
      },
      // Branch & Bound — Optimum
      function branchAndBoundBestBound(puzzle, options) {
        return search(puzzle, 'bnb', 'bestBound', 1, options);
      },
    ],
  };
  function solve(puzzle, family = 'bt', variant = 3, options = {}) {
    return algorithms[family][variant](puzzle, options);
  }
  // 2. Grid and shared clue constraints. Each edge occupies one bit.

  const pop = (n) => {
    let k = 0;
    while (n) {
      n &= n - 1n;
      k++;
    }
    return k;
  };
  function graph(size) {
    const n = size + 1,
      vertices = Array.from({ length: n * n }, () => []),
      edges = [],
      around = Array.from({ length: n * n }, () => Array(4).fill(null));
    const vertex = (r, c) => r * n + c;
    function add(r, c, rr, cc, d) {
      const a = vertex(r, c),
        b = vertex(rr, cc),
        id = edges.length,
        bit = 1n << BigInt(id);
      const e = { id, a, b, bit, r, c, rr, cc, h: r === rr };
      edges.push(e);
      vertices[a].push(e);
      vertices[b].push(e);
      around[a][d] = e;
      around[b][(d + 2) % 4] = e;
    }
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        if (c < size) add(r, c, r, c + 1, 1);
        if (r < size) add(r, c, r + 1, c, 2);
      }
    return { size, n, edges, vertices, around, all: (1n << BigInt(edges.length)) - 1n, vertex };
  }
  // A clue constrains four sides of a cell. Neighboring cells share edge bits.
  function context(puzzle) {
    const g = graph(puzzle.size);
    const nearClue = new Set();
    const clues = puzzle.clues.map(({ r, c, value }) => {
      if (
        ![r, c].every((x) => Number.isInteger(x) && x >= 0 && x < g.size) ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > 3
      )
        return { r, c, value, mask: 0n, patterns: [], invalid: true };
      const topLeft = g.around[g.vertex(r, c)];
      const bottomRight = g.around[g.vertex(r + 1, c + 1)];
      const sides = [topLeft[1], bottomRight[0], bottomRight[3], topLeft[2]];
      let mask = 0n;
      for (const e of sides) {
        mask |= e.bit;
        nearClue.add(e.a);
        nearClue.add(e.b);
      }
      // Enumerate every subset with exactly the requested count, including zero.
      const patterns = [];
      for (let on = mask; ; on = (on - 1n) & mask) {
        if (pop(on) === value) patterns.push({ on, off: mask ^ on });
        if (!on) break;
      }
      return { r, c, value, mask, patterns };
    });
    return { ...g, clues, nearClue };
  }
  const compatible = (s, p) => !(s.on & p.off) && !(s.off & p.on);
  // 3. Loop validation. Require one connected cycle satisfying all cell counts.
  function connectedLoop(g, on) {
    if (!on) return false;
    const degree = g.vertices.map((es) => es.filter((e) => on & e.bit).length);
    if (degree.some((d) => d !== 0 && d !== 2)) return false;
    if (g.clues.some((c) => c.invalid || pop(on & c.mask) !== c.value)) return false;
    const start = degree.findIndex((d) => d === 2),
      seen = new Set(),
      stack = [start];
    while (stack.length) {
      let v = stack.pop();
      if (seen.has(v)) continue;
      seen.add(v);
      for (const e of g.vertices[v]) if (on & e.bit) stack.push(e.a === v ? e.b : e.a);
    }
    return degree.every((d, v) => !d || seen.has(v));
  }
  function validate(puzzle, lines) {
    const g = context(puzzle),
      on = Array.isArray(lines) ? lines.reduce((m, id) => m | g.edges[id].bit, 0n) : lines;
    if (!on) return { ok: false, message: 'Draw a loop first.' };
    const degree = g.vertices.map((es) => es.filter((e) => on & e.bit).length);
    if (degree.some((d) => d > 2))
      return {
        ok: false,
        message: 'A vertex has more than two lines. Loops cannot branch or cross.',
      };
    if (degree.some((d) => d === 1))
      return { ok: false, message: 'There are open ends. Close the loop.' };
    for (const c of g.clues) {
      const actual = pop(on & c.mask);
      if (c.invalid) return { ok: false, message: 'Cell clues must be integers from 0 to 3.' };
      if (actual !== c.value)
        return {
          ok: false,
          message: `Row ${c.r + 1}, column ${c.c + 1} needs ${c.value} fenced sides. Found ${actual}.`,
        };
    }
    if (!connectedLoop(g, on))
      return {
        ok: false,
        message: 'The board must contain one connected loop, not separate loops.',
      };
    return { ok: true, message: 'Perfect loop! Every clue is satisfied.' };
  }
  // 4. Propagate forced edges until stable. Reject contradictions and isolated cycles.
  function propagate(g, input, observe) {
    let on = input.on,
      off = input.off,
      domains = [];
    if (on & off) return null;
    while (true) {
      const oldOn = on,
        oldOff = off;
      domains = [];
      for (const clue of g.clues) {
        const list = clue.patterns.filter((p) => compatible({ on, off }, p));
        if (!list.length) return null;
        let commonOn = list[0].on,
          commonOff = list[0].off;
        for (const p of list) {
          commonOn &= p.on;
          commonOff &= p.off;
        }
        on |= commonOn;
        off |= commonOff;
        domains.push({ clue, list });
        if (on & off) return null;
      }
      for (let v = 0; v < g.vertices.length; v++) {
        const es = g.vertices[v];
        let used = 0,
          unknown = 0n,
          free = 0;
        for (const e of es) {
          if (on & e.bit) used++;
          else if (!(off & e.bit)) {
            free++;
            unknown |= e.bit;
          }
        }
        if (used > 2 || (used && used + free < 2)) return null;
        if (used === 2 || (!used && free === 1)) off |= unknown;
        else if (used && used + free === 2) on |= unknown;
      }
      if (on & off) return null;
      if (observe && (on !== oldOn || off !== oldOff)) observe({ on, off }, 'propagate');
      // A closed partial component cannot later be connected to another line.
      const seen = new Set();
      for (let v = 0; v < g.vertices.length; v++) {
        if (seen.has(v) || !g.vertices[v].some((e) => on & e.bit)) continue;
        const comp = new Set(),
          stack = [v];
        let closed = true;
        while (stack.length) {
          let t = stack.pop();
          if (comp.has(t)) continue;
          comp.add(t);
          seen.add(t);
          const es = g.vertices[t].filter((e) => on & e.bit);
          if (es.length !== 2) closed = false;
          for (const e of es) stack.push(e.a === t ? e.b : e.a);
        }
        if (closed) {
          if (g.edges.some((e) => on & e.bit && (!comp.has(e.a) || !comp.has(e.b)))) return null;
          if (!connectedLoop(g, on)) return null;
          off = g.all ^ on;
          return { on, off, domains: [] };
        }
      }
      if (on === oldOn && off === oldOff) return { on, off, domains };
    }
  }
  // 5. Lower bound. Remaining clue needs and vertex deficits can overlap.
  // Take their maximum to avoid counting the same missing edge twice.
  function bound(g, s) {
    let cost = pop(s.on);

    let need = 0;
    for (const d of s.domains || []) {
      let min = Infinity;
      for (const p of d.list) min = Math.min(min, pop(p.on & ~s.on));
      need = Math.max(need, min);
    }
    let deficit = 0;
    for (let v = 0; v < g.vertices.length; v++) {
      const d = g.vertices[v].filter((e) => s.on & e.bit).length;
      if (d) deficit += Math.max(0, 2 - d);
    }
    return Math.max(4, cost + Math.max(need, Math.ceil(deficit / 2)));
  }
  // 6. DFS chooses among four branch rules. All B&B frontiers use MRV.
  // Smart edges favor clues and endpoints with a line already attached.
  function edgeScore(g, s, e) {
    return [e.a, e.b].reduce(
      (score, v) =>
        score + Number(g.nearClue.has(v)) + Number(g.vertices[v].some((line) => s.on & line.bit)),
      0,
    );
  }
  // Once clue patterns are fixed, try both values of the first unknown edge.
  // Return mutually exclusive choices. If no clue needs a decision,
  // split on an unknown edge so blank cells are explored too.
  function children(g, s, rule) {
    const unresolved = s.domains.filter((d) => d.list.length > 1);
    if ((rule === 'clue' || rule === 'mrv') && unresolved.length) {
      const clue =
        rule === 'clue'
          ? unresolved[0]
          : unresolved.reduce((a, b) => (a.list.length <= b.list.length ? a : b));
      return clue.list.map((p) => ({ on: s.on | p.on, off: s.off | p.off }));
    }
    const unknown = g.edges.filter((e) => !((s.on | s.off) & e.bit));
    const e =
      rule === 'smart'
        ? unknown.reduce((a, b) => (edgeScore(g, s, a) >= edgeScore(g, s, b) ? a : b))
        : unknown[0];
    return [
      { on: s.on | e.bit, off: s.off },
      { on: s.on, off: s.off | e.bit },
    ];
  }
  // 7. Best-bound frontier. The root holds the smallest lower bound.
  class Heap {
    constructor() {
      this.a = [];
    }
    push(v) {
      const a = this.a;
      let i = a.push(v) - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (a[p].lb <= a[i].lb) break;
        [a[p], a[i]] = [a[i], a[p]];
        i = p;
      }
    }
    pop() {
      const a = this.a,
        first = a[0],
        last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        while (true) {
          let l = i * 2 + 1,
            r = l + 1,
            b = i;
          if (l < a.length && a[l].lb < a[b].lb) b = l;
          if (r < a.length && a[r].lb < a[b].lb) b = r;
          if (b === i) break;
          [a[b], a[i]] = [a[i], a[b]];
          i = b;
        }
      }
      return first;
    }
    get length() {
      return this.a.length;
    }
  }
  // 8. FIFO releases consumed states without shifting the rest of the queue.
  class Fifo {
    items = [];
    head = 0;
    push(state) {
      this.items.push(state);
    }
    pop() {
      const state = this.items[this.head];
      this.items[this.head++] = undefined;
      return state;
    }
    get length() {
      return this.items.length - this.head;
    }
  }
  function frontier(strategy) {
    if (strategy === 'fifo') return new Fifo();
    if (strategy === 'leastCost' || strategy === 'bestBound') return new Heap();
    return []; // LIFO stack for all DFS choices and B&B Solution 3.
  }
  // 9. Every invocation builds its own frontier, trace and top four.
  // Keep only the four shortest distinct loops. Numeric masks settle ties
  // the same way regardless of which branch the solver visited first.
  function keepCandidate(winners, state) {
    if (winners.some((loop) => loop.on === state.on)) return false;
    winners.push({ ...state, cost: pop(state.on) });
    winners.sort((a, b) => a.cost - b.cost || (a.on < b.on ? -1 : 1));
    if (winners.length > 4) winners.pop();
    return true;
  }

  // Include both endpoints so playback shows how the search began and ended.
  function playbackFrames(events) {
    const maxFrames = 24;
    if (events.length <= maxFrames) return events;
    const last = events.length - 1;
    return Array.from(
      { length: maxFrames },
      (_, i) => events[Math.floor((i * last) / (maxFrames - 1))],
    );
  }

  // Search from an undecided board. Return the requested rank, its edge IDs,
  // and measurements for this run. An unfinished search returns no loop.
  function search(puzzle, family, strategy, rank, options) {
    const start = performance.now(),
      grid = context(puzzle),
      limit = options.limit ?? 150000;
    const bnb = family === 'bnb',
      pending = frontier(strategy),
      winners = [],
      trace = [];
    let nodes = 0,
      pruned = 0,
      peak = 0;
    function record(state, event) {
      trace.push({ on: String(state.on), off: String(state.off), event, nodes, pruned });
    }
    let attempted = 0;
    function enqueue(input) {
      attempted++;
      const state = propagate(grid, input, record);
      if (!state) {
        pruned++;
        record(input, 'pruned');
        return;
      }
      // Fixed edges alone are admissible. Best-bound adds unavoidable edges.
      if (bnb) state.lb = strategy === 'bestBound' ? bound(grid, state) : pop(state.on);
      pending.push(state);
    }
    enqueue({ on: 0n, off: 0n });
    while (pending.length && nodes < limit) {
      peak = Math.max(peak, pending.length);
      const state = pending.pop();
      nodes++;
      // Keep equal-cost ties searchable so the edge mask breaks ties consistently.
      if (bnb && winners.length === 4 && state.lb > winners[3].cost) {
        pruned++;
        record(state, 'pruned');
        continue;
      }
      record(state, 'visit');
      if ((state.on | state.off) === grid.all) {
        if (!connectedLoop(grid, state.on)) {
          pruned++;
          continue;
        }
        if (keepCandidate(winners, state)) record(state, 'solution');
      } else {
        for (const branch of children(grid, state, bnb ? 'mrv' : strategy)) enqueue(branch);
      }
    }
    const limited = pending.length > 0;
    // DFS exhausts every feasible branch. B&B discards only states
    // that cannot enter the top four. A cutoff proves no rank.
    const selectedLoop = limited ? null : winners[rank - 1];
    // Sample actual search events for a bounded playback duration.
    const recorded = trace.length;
    const frames = playbackFrames(trace);
    if (selectedLoop)
      frames.push({
        on: String(selectedLoop.on),
        off: String(selectedLoop.off),
        event: 'final',
        nodes,
        pruned,
      });
    return {
      strategy,
      rank,
      ok: !!selectedLoop,
      lines: selectedLoop ? grid.edges.filter((e) => selectedLoop.on & e.bit).map((e) => e.id) : [],
      cost: selectedLoop?.cost ?? 0,
      nodes,
      pruned,
      peak,
      attempted,
      recorded,
      ms: performance.now() - start,
      trace: frames,
      limited,
      optimal: !!selectedLoop && selectedLoop.cost === winners[0].cost,
    };
  }
  // Dots denote unconstrained cells. The solver receives no stored solutions.
  const grids = [
    ['33.2.', '2.0.3', '2.122', '.2..0', '..1.0'],
    ['.0..3', '12212', '.1...', '.01..', '..210'],
    ['23.00', '..2..', '1.1..', '210..', '12..3'],
    ['..2.1', '2.01.', '..112', '22..1', '131.0'],
    ['0....', '.2113', '2.131', '...3.', '2.210'],
    ['....1', '1.021', '1..2.', '2.2..', '.3.00'],
    ['.2.2.', '.31..', '.2112', '313..', '...10'],
    ['113..', '..113', '22013', '12.0.', '0.2.2'],
    ['...10', '..22.', '....2', '210.2', '31.12'],
    ['..2..', '1.01.', '....2', '1.321', '.010.'],
    ['0.2.210', '220.1..', '30000.2', '2.000.2', '1.110..', '011.22.', '00...10'],
    ['012.210', '1.1.12.', '21.003.', '1..0..0', '.0.12.0', '.11.1.0', '..2.10.'],
  ];
  const levels = grids.map((rows, i) => ({
    id: 'SL-' + String(i + 1).padStart(2, '0'),
    size: rows.length,
    clues: rows.flatMap((row, r) =>
      [...row].flatMap((digit, c) => (digit === '.' ? [] : [{ r, c, value: Number(digit) }])),
    ),
  }));
  const api = { graph, context, validate, solve, levels, pop };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Shink = api;
})(typeof globalThis === 'object' ? globalThis : this);

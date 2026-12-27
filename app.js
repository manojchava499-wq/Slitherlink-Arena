'use strict';
const $ = (id) => document.getElementById(id);
const A = Shink;
let level = 0,
  puzzle = A.levels[0],
  g = A.graph(puzzle.size),
  board = [],
  history = [],
  moves = 0,
  tool = 'draw',
  mode = 'manual',
  family = 'bt',
  variants = { bt: 3, bnb: 3 },
  results = {},
  playbackId = 0,
  busy = false,
  paused = false,
  started = null,
  elapsed = 0;
const choices = ['Solution 1', 'Solution 2', 'Solution 3', 'Optimum'];
const names = { bt: choices, bnb: choices };
const ranks = ['2nd', '3rd', '4th', '1st'];
// Render the choice synchronously, before runSolver starts its animation.
function describeChoice(solverFamily) {
  const v = variants[solverFamily],
    el = $(solverFamily + 'Description');
  const strategy = explanations[solverFamily][v];
  $(solverFamily + 'Card').querySelector('.complexity').textContent =
    solverFamily === 'bt' ? 'DFS' : ['FIFO', 'Min-heap', 'LIFO', 'Best-bound'][v];
  const selection =
    v === 3
      ? 'Returns the shortest proven loop.'
      : 'Returns the ' + ranks[v] + ' distinct loop by length.';
  el.innerHTML = `<strong>${methods[solverFamily][variants[solverFamily]]}</strong><b>${choices[v]} · Rank ${[2, 3, 4, 1][v]}</b>${strategy} ${selection}`;
}
function svgElement(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
function clock() {
  const s = Math.floor((started ? Date.now() - started : elapsed) / 1000);
  $('timer').textContent =
    String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
setInterval(clock, 250);
function startClock() {
  if (started === null) started = Date.now() - elapsed;
}
function stopClock() {
  if (started !== null) {
    elapsed = Date.now() - started;
    started = null;
  }
  clock();
}
function resetClock() {
  started = null;
  elapsed = 0;
  clock();
}
function message(text, kind = '') {
  const el = $('boardMessage');
  el.textContent = text;
  el.className = 'board-message ' + kind;
}
function countLines() {
  return board.filter((v) => v === 1).length;
}
let shortestLength = 0;
let cellConstraints = [];
function updateStats(drawnMask) {
  $('moveCount').textContent = moves;
  $('edgesDrawn').textContent = countLines();
  const matched = cellConstraints.filter(
    ({ mask, value }) => A.pop(mask & drawnMask) === value,
  ).length;
  $('targetText').textContent =
    `Shortest: ${shortestLength} • Clues: ${matched}/${cellConstraints.length}`;
  $('progressBar').style.width = (100 * matched) / Math.max(1, cellConstraints.length) + '%';
}
// The center of each cell lies between vertex rows. A ray to the right
// crosses only vertical fences, so odd parity means the cell is enclosed.
function decoratePen(svg, point, step) {
  const lines = g.edges.filter((e) => board[e.id] === 1);
  if (
    !A.validate(
      puzzle,
      lines.map((e) => e.id),
    ).ok
  )
    return;
  const cells = [];
  for (let row = 0; row < puzzle.size; row++) {
    for (let col = 0; col < puzzle.size; col++) {
      const crossings = lines.filter((e) => !e.h && e.r === row && e.c > col);
      if (crossings.length % 2 && !puzzle.clues.some((q) => q.r === row && q.c === col))
        cells.push([row, col]);
    }
  }
  const pen = svgElement('g', { class: 'pen', 'pointer-events': 'none', 'aria-hidden': 'true' });
  // Keep the sprite inside the middle half of a cell, clear of all corners.
  const count = Math.min(cells.length, puzzle.size === 5 ? 4 : 5);
  for (let i = 0; i < count; i++) {
    const [r, c] = cells[Math.floor(((i + 0.5) * cells.length) / count)];
    const [x, y] = point(r + 0.5, c + 0.5);
    const unit = step / 30;
    const sheep = svgElement('g', {
      class: 'sheep',
      transform: `translate(${x} ${y}) scale(${i % 2 ? -unit : unit} ${unit}) translate(-7 -5.5)`,
    });
    const pixels = [
      '...#######....',
      '..#wwwwwww#...',
      '.#wwwwwwwww#..',
      '#wwwwwwww#####',
      '#swwwwww#p###p',
      '.#wwwwww##w#w#',
      '.#sswwwss####.',
      '..#sssss#ppp#.',
      '..##########..',
      '...##..##.....',
      '...##..##.....',
    ];
    const colors = { '#': '#292d29', w: '#fffdf2', s: '#dad9ca', p: '#f7b391' };
    pixels.forEach((row, y) =>
      [...row].forEach((pixel, x) => {
        if (colors[pixel])
          sheep.append(svgElement('rect', { x, y, width: 1, height: 1, fill: colors[pixel] }));
      }),
    );
    pen.append(sheep);
  }
  svg.append(pen);
  return true;
}
// Stop the player's clock on a verified board, independently of the AI timer.
let fromSolver = false;
function updateManualResult(valid) {
  const card = $('manualResult');
  card.hidden = !valid || fromSolver || moves === 0;
  if (card.hidden) return;
  stopClock();
  card.innerHTML = `<b>Manual loop verified</b>
    <div class="manual-stats">${(elapsed / 1000).toFixed(2)} s elapsed · ${moves} moves · ${countLines()} edges</div>
    <strong>Verification</strong> · Time and space O(V + E + K)
    <div>V = dots, E = possible edges, K = numbered cells.</div>
    <details><summary>How verification is counted</summary>
    The program counts fenced sides, checks dot degrees and walks the loop.
    The bound treats each grid mask as one operation and one storage unit on these fixed boards.
    For arbitrarily large grids, masks span up to E bits, so both bounds can grow by a factor of W = ⌈E / w⌉ for w-bit words.
    </details>`;
}
function drawBoard(pruned = false) {
  const svg = $('puzzleSvg');
  svg.replaceChildren();
  const pad = 400 / (2 * (puzzle.size + 1)),
    step = (400 - 2 * pad) / puzzle.size,
    point = (r, c) => [pad + c * step, pad + r * step];
  for (const edge of g.edges) {
    const { id, r, c, rr, cc } = edge,
      [x1, y1] = point(r, c),
      [x2, y2] = point(rr, cc);
    const line = svgElement('line', {
      x1,
      y1,
      x2,
      y2,
      class: 'edge-line' + (board[id] === 1 ? (pruned ? ' on pruned' : ' on') : ''),
    });
    svg.append(line);
    if (board[id] === -1) {
      const x = svgElement('text', {
        x: (x1 + x2) / 2,
        y: (y1 + y2) / 2 + 5,
        'text-anchor': 'middle',
        class: 'edge-x',
      });
      x.textContent = '×';
      svg.append(x);
    }
    const hit = svgElement('line', {
      x1,
      y1,
      x2,
      y2,
      class: 'edge-hit',
      tabindex: '0',
      role: 'button',
      'aria-label':
        (edge.h ? 'Horizontal' : 'Vertical') + ' edge row ' + (r + 1) + ' column ' + (c + 1),
      'data-edge': id,
      'aria-pressed': board[id] === 1 ? 'true' : 'false',
    });
    hit.addEventListener('click', () => editEdge(id, tool));
    hit.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      editEdge(id, 'x');
    });
    hit.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        editEdge(id, tool);
        $('puzzleSvg')
          .querySelector('[data-edge="' + id + '"]')
          ?.focus();
      }
    });
    svg.append(hit);
  }
  // Slitherlink numbers occupy cell centers. Dots remain unnumbered.
  for (let r = 0; r < g.n; r++) {
    for (let c = 0; c < g.n; c++) {
      const [cx, cy] = point(r, c);
      svg.append(svgElement('circle', { cx, cy, r: 4.1, class: 'grid-dot' }));
    }
  }
  const drawnMask = g.edges.reduce((mask, e) => (board[e.id] === 1 ? mask | e.bit : mask), 0n);
  for (const { r, c, value, mask } of cellConstraints) {
    const actual = A.pop(mask & drawnMask);
    const [x, y] = point(r + 0.5, c + 0.5);
    const label = svgElement('text', {
      x,
      y: y + 6,
      class: actual > value ? 'clue-label over' : 'clue-label',
      'text-anchor': 'middle',
      'aria-label': `Row ${r + 1}, column ${c + 1}: ${actual} of ${value} fenced sides`,
    });
    label.textContent = value;
    svg.append(label);
  }
  const valid = !busy && countLines() >= 4 && decoratePen(svg, point, step);
  updateManualResult(valid);
  updateStats(drawnMask);
}
// Invalidate the previous animation before it can draw another frame.
function stopPlayback() {
  playbackId++;
  const interrupted = busy;
  if (interrupted) stopClock();
  busy = false;
  paused = false;
  refreshRunButtons();
  if (interrupted) renderVariants();
}
function editEdge(id, selectedTool) {
  if (busy || mode === 'ai') {
    stopPlayback();
    mode = 'manual';
    setModeButtons();
    message('Manual editing resumed.');
  }
  const previous = board[id];
  const value =
    selectedTool === 'draw'
      ? previous === 1
        ? 0
        : 1
      : selectedTool === 'x'
        ? previous === -1
          ? 0
          : -1
        : 0;
  if (previous === value) return;
  if (fromSolver) {
    resetClock();
    fromSolver = false;
  }
  startClock();
  history.push({ id, previous });
  board[id] = value;
  moves++;
  drawBoard();
  if ($('manualResult').hidden) message('Manual Solve Active');
  else message('Loop verified!', 'success');
}
function undo() {
  if (busy || !history.length) return;
  startClock();
  const last = history.pop();
  board[last.id] = last.previous;
  moves = Math.max(0, moves - 1);
  drawBoard();
  message('Last move undone.');
}
function clearBoard() {
  mode = 'manual';
  fromSolver = false;
  stopPlayback();
  board = Array(g.edges.length).fill(0);
  history = [];
  moves = 0;
  resetClock();
  setModeButtons();
  drawBoard();
  message('Board cleared. Start a new loop.');
}
function setModeButtons() {
  $('manualSubmit').hidden = mode !== 'manual' || busy;
  $('navManual').classList.toggle('active', mode === 'manual');
  $('navAi').classList.toggle('active', mode === 'ai');
  $('statusText').textContent = busy
    ? paused
      ? 'Playback paused'
      : 'AI Search Running'
    : mode === 'ai'
      ? 'AI Solver Active'
      : 'Manual Solve Active';
}
function chooseMode(next) {
  mode = next;
  if (next === 'manual') {
    stopPlayback();
    message('Manual mode: draw, mark X, or erase.');
  } else message('Choose a solver variant and press Watch AI Solve.');
  setModeButtons();
}
function selectFamily(next) {
  family = next;
  for (const f of ['bt', 'bnb']) {
    const card = $(f + 'Card');
    card.classList.toggle('selected', f === next);
    const badge = card.querySelector('.badge');
    badge.classList.toggle('active', f === next);
    badge.textContent = f === next ? 'ACTIVE' : 'SELECT';
  }
}
const familyNames = { bt: 'Backtracking', bnb: 'Branch & Bound' };
const methods = {
  bt: ['Edge scan DFS', 'Clue-order DFS', 'Smart-edge DFS', 'MRV clue-pattern DFS'],
  bnb: ['FIFO queue', 'Least-cost min-heap', 'LIFO stack', 'Best-bound min-heap'],
};
const explanations = {
  bt: [
    'Try both values of the first undecided edge in grid order.',
    'Try each pattern of the first unresolved clue in puzzle order.',
    'Prioritize edges near clues and open line ends.',
    'Choose the clue with the fewest remaining patterns first.',
  ],
  bnb: [
    'Visit the oldest state first. Prune by fixed edge count.',
    'Visit the state with the fewest fixed edges first. That count bounds the final length.',
    'Visit the newest state first. Prune by fixed edge count.',
    'Visit the smallest lower bound first, including missing clue edges and vertex deficits.',
  ],
};
// Parameterized upper bounds for one search, including the unsampled trace.
function complexity(f, v) {
  const heap = f === 'bnb' && (v === 1 || v === 3);
  const stack = f === 'bt' || v === 2;
  const reason = {
    bt: [
      'Edge scan splits in two. DFS keeps at most one sibling per depth.',
      'Clue order tries up to six patterns. DFS stacks the untried siblings.',
      'Scoring scans free edges before each binary DFS split.',
      'MRV scans for the fewest patterns. Its DFS stack grows with depth.',
    ],
    bnb: [
      'FIFO keeps a whole breadth of states. Fixed edges bound loop length.',
      'The heap prioritizes fewer fixed edges. Each insertion or removal costs up to log F.',
      'LIFO stacks siblings by depth and prunes using the fixed edge count.',
      'The heap adds a minimum missing-edge estimate. A tighter bound may prune more states.',
    ],
  };
  return {
    time: heap ? 'O(T · (E²W + log(F+1)))' : 'O(T · E²W)',
    space: stack ? 'O(E² + HE)' : 'O(E · (F + H))',
    why: reason[f][v],
  };
}
function gridInfo() {
  return `Level ${level + 1} · ${puzzle.size}×${puzzle.size} · ${g.edges.length} edges · ${g.vertices.length} dots · ${puzzle.clues.length} clues`;
}
const guide = `<details class="cost-guide"><summary>Symbols and worst case</summary>
<p>R rows, C columns. E = R(C+1) + (R+1)C possible edges. V = (R+1)(C+1) dots. K counts clues. W is the number of machine words in an E-bit mask.</p>
<p>T counts attempted states, including rejected children. F is the peak number waiting. H counts frames saved before sampling. A stack holds O(E) states. Queues and heaps may hold O(T).</p>
<p>Each state may need O(E) scans of O(E) edges, dots and clues. Each mask operation costs up to O(W). A state or frame uses O(E) storage. The full trace stays in memory until sampling.</p>
<p>Each split partitions assignments. Without the cutoff T &lt; 2<sup>E+1</sup>, H = O(TE). Search stops after 150,000 removals. Only four distinct loops are kept. Optimum means shortest, not fastest.</p></details>`;
function costSummary(f) {
  const { time, space, why } = complexity(f, variants[f]);
  return `<div class="bounds">Worst-case upper bounds<strong>Time ${time}</strong><strong>Space ${space}</strong>${why}</div>`;
}
function showMetrics(f) {
  const v = variants[f],
    r = results[f + v],
    el = $(f + 'Result');
  el.hidden = !r;
  el.innerHTML = r
    ? `<b>${familyNames[f]} · ${choices[v]}</b>
    <div>${methods[f][variants[f]]}</div><div>${gridInfo()}</div>
    <b>Measured search</b>
    <dl>${[
      ['Solver time', r.ms.toFixed(2) + ' ms'],
      ['Nodes explored', r.nodes],
      ['Pruned', r.pruned],
      ['Loop edges', r.cost],
      ['Peak pending F', r.peak + ' states'],
      ['Attempted T', r.attempted],
      ['Frames H', r.recorded],
    ]
      .map(([k, value]) => `<dt>${k}</dt><dd>${value}</dd>`)
      .join(
        '',
      )}</dl><small>Solver time excludes animation. Pending states exclude the recorded trace.</small>`
    : '';
}
// Each button shows the search rule it actually uses in solver.js.
function showAlgorithm(f, v) {
  const panel = $(f + 'Algorithm');
  const rank = [2, 3, 4, 1][v];
  const take = ['oldest state', 'fewest fixed edges', 'newest state', 'lowest tight bound'];
  const branch = [
    'Try first free edge on/off.',
    'Try patterns of first open clue.',
    'Try highest-scoring edge on/off.',
    'Try clue with fewest patterns.',
  ];
  const lines = [
    f === 'bt' ? 'Push empty grid onto stack.' : 'Queue the empty grid.',
    'While states remain:',
    f === 'bt' ? '  Pop newest state.' : '  Take ' + take[v] + '.',
    '  Force edges. Skip conflicts.',
  ];
  if (f === 'bnb') {
    lines.push(
      v === 3
        ? '  Bound = fixed + required minimum (at least 4 total).'
        : '  Bound = fixed edge count.',
      '  Skip if bound > 4th best cost.',
    );
  }
  lines.push(
    '  Keep 4 shortest distinct valid loops.',
    '  ' + (f === 'bt' ? branch[v] : branch[3]),
  );
  if (f === 'bnb' || v === 1 || v === 3) lines.push('  Else try first free edge on/off.');
  lines.push('Return rank ' + rank + ' only after exhaustion.');
  panel.hidden = false;
  panel.querySelector('h3').textContent = choices[v] + ' · ' + methods[f][v];
  panel.querySelector('pre').textContent = lines.join('\n');
  const hint =
    f === 'bt' && v === 2
      ? 'Score each endpoint for touching a clue and for an attached line.'
      : f === 'bnb' && v === 3
        ? 'Required minimum = max(largest missing clue count, half the open ends rounded up).'
        : '';
  panel.querySelector('.exam-cost').innerHTML =
    `<div>${gridInfo()}</div>${costSummary(f)}${hint ? '<p>' + hint + '</p>' : ''}${guide}`;
}
function renderVariants() {
  for (const f of ['bt', 'bnb']) {
    const el = $(f + 'Variants');
    el.replaceChildren();
    names[f].forEach((name, i) => {
      const b = document.createElement('button');
      b.className = 'variant' + (variants[f] === i ? ' chosen' : '');
      b.textContent = i === 3 ? '★ Optimum' : 'Solution ' + (i + 1);
      b.title = name;
      b.setAttribute('aria-label', name);
      b.addEventListener('click', () => {
        if (busy) stopPlayback();
        variants[f] = i;
        selectFamily(f);
        renderVariants();
        runSolver(f);
      });
      if (results[f + i]) {
        const tag = document.createElement('small');
        tag.textContent = results[f + i].nodes + ' nodes';
        b.append(tag);
      }
      el.append(b);
    });
  }
  showMetrics('bt');
  showMetrics('bnb');
  describeChoice('bt');
  describeChoice('bnb');
  $('btNodes').textContent = results['bt' + variants.bt]
    ? results['bt' + variants.bt].nodes + ' nodes'
    : '— nodes';
  $('bnbNodes').textContent = results['bnb' + variants.bnb]
    ? results['bnb' + variants.bnb].nodes + ' nodes'
    : '— nodes';
}
function renderLevels() {
  $('levels').replaceChildren();
  A.levels.forEach((p, i) => {
    const b = document.createElement('button');
    b.textContent = i >= 10 ? '★ PRO ' + (i + 1) : 'L' + (i + 1);
    b.className = 'level' + (i >= 10 ? ' pro' : '') + (i === level ? ' current' : '');
    b.title = 'Level ' + (i + 1) + ' • ' + p.id;
    b.onclick = () => loadLevel(i);
    $('levels').append(b);
  });
  $('puzzleInfo').textContent =
    puzzle.size + '×' + puzzle.size + ' Slitherlink • Level ' + (level + 1) + ' • ID: ' + puzzle.id;
  $('nextLevel').textContent = level === A.levels.length - 1 ? 'Restart ↻' : 'Next →';
}
function loadLevel(i) {
  stopPlayback();
  level = i;
  puzzle = A.levels[i];
  cellConstraints = A.context(puzzle).clues;
  // Show only the certified length. Each animated run still searches independently.
  const target = A.solve(puzzle, 'bnb', 3);
  shortestLength = target.optimal ? target.cost : 0;
  g = A.graph(puzzle.size);
  results = {};
  for (const f of ['bt', 'bnb']) $(f + 'Algorithm').hidden = true;
  mode = 'manual';
  clearBoard();
  setModeButtons();
  renderLevels();
  renderVariants();
  message('Draw a fence between dots. Right-click to mark an X.');
}
function refreshRunButtons() {
  for (const f of ['bt', 'bnb']) {
    const b = $(f === 'bt' ? 'runBt' : 'runBnb');
    b.innerHTML =
      busy && f === family
        ? paused
          ? 'Resume playback <span>▶</span>'
          : 'Pause playback <span>Ⅱ</span>'
        : 'Watch AI Solve <span>→</span>';
  }
}
function showState(frame) {
  const on = BigInt(frame.on),
    off = BigInt(frame.off);
  board = g.edges.map((e) => (on & e.bit ? 1 : off & e.bit ? -1 : 0));
  drawBoard(frame.event === 'pruned');
  $(family + 'Nodes').textContent = frame.nodes + ' nodes';
  const label =
    {
      visit: 'Exploring',
      propagate: 'Propagating constraints',
      pruned: 'Pruned branch',
      solution: 'Found a valid loop',
      final: 'Final solution',
    }[frame.event] || 'Exploring';
  message(
    label + ' • ' + frame.nodes + ' visited • ' + frame.pruned + ' pruned',
    frame.event === 'pruned' ? 'error' : '',
  );
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function runSolver(solverFamily) {
  if (busy && solverFamily === family) {
    paused = !paused;
    if (paused) stopClock();
    else startClock();
    setModeButtons();
    refreshRunButtons();
    return;
  }
  stopPlayback();
  selectFamily(solverFamily);
  mode = 'ai';
  busy = true;
  fromSolver = true;
  $('manualResult').hidden = true;
  // Preserve previous runs for comparison, but never show them as live results.
  $(solverFamily + 'Result').hidden = true;
  $(solverFamily + 'Nodes').textContent = '0 nodes';
  showAlgorithm(solverFamily, variants[solverFamily]);
  $('puzzleSvg').querySelector('.pen')?.remove();
  paused = false;
  setModeButtons();
  refreshRunButtons();
  resetClock();
  startClock();
  history = [];
  moves = 0;
  board.fill(0);
  drawBoard();
  const token = playbackId,
    variant = variants[solverFamily];
  message('Calculating ' + names[solverFamily][variant] + ' solution…');
  await sleep(30);
  if (token !== playbackId) return;
  let result;
  try {
    result = A.solve(puzzle, solverFamily, variant);
  } catch (e) {
    busy = false;
    stopClock();
    refreshRunButtons();
    setModeButtons();
    message('Solver error: ' + e.message, 'error');
    return;
  }
  for (const frame of result.trace) {
    if (token !== playbackId) return;
    while (paused && token === playbackId) await sleep(80);
    if (token !== playbackId) return;
    showState(frame);
    await sleep(Math.max(30, 220 / Number($('speedSlider').value)));
  }
  // A pause during the last frame must also hold back completion.
  while (paused && token === playbackId) await sleep(80);
  if (token !== playbackId) return;
  if (result.ok) results[solverFamily + variant] = result;
  busy = false;
  stopClock();
  setModeButtons();
  refreshRunButtons();
  renderVariants();
  if (result.ok) {
    board = g.edges.map((e) => (result.lines.includes(e.id) ? 1 : 0));
    drawBoard();
    let label =
      names[solverFamily][variant] + (result.optimal ? ' • Shortest valid loop' : ' • Valid loop');
    message(
      label +
        ' • ' +
        result.cost +
        ' edges • ' +
        result.nodes +
        ' visited • ' +
        result.pruned +
        ' pruned',
      'success',
    );
  } else
    message(
      result.limited ? 'Search limit reached; try another variant.' : 'No valid loop found.',
      'error',
    );
}
function showModal(title, body, eyebrow = 'SLITHERLINK ARENA') {
  $('modalEyebrow').textContent = eyebrow;
  $('modalContent').innerHTML = '<h2>' + title + '</h2>' + body;
  if (!$('modal').open) $('modal').showModal();
}
// Manual submission checks only the drawn fence. Any valid cycle is accepted.
// Check the player’s own edges. Any loop that satisfies the rules wins.
function submitManual() {
  if (busy || mode !== 'manual') return;
  const lines = board.flatMap((value, id) => (value === 1 ? [id] : []));
  const check = A.validate(puzzle, lines);
  updateManualResult(check.ok);
  if (!check.ok) $('puzzleSvg').querySelector('.pen')?.remove();
  message(
    check.ok ? 'Correct! One valid loop. All clues match.' : 'Incorrect. ' + check.message,
    check.ok ? 'verified' : 'incorrect',
  );
  $('boardMessage').scrollIntoView({ block: 'nearest' });
}
function submit() {
  if (busy) {
    message('Finish the AI run before verifying.');
    return;
  }
  const selected = board.flatMap((v, i) => (v === 1 ? [i] : []));
  const check = A.validate(puzzle, selected);
  const rows = ['bt', 'bnb']
    .map((f) => {
      const variant = variants[f],
        r = results[f + variant] || A.solve(puzzle, f, variant);
      const values = [r.nodes, r.pruned, r.peak, r.ok ? r.cost : '—', r.ms.toFixed(2)];
      return `<tr><td><b>${familyNames[f]}</b><br>${choices[variant]}<br>${methods[f][variants[f]]}${costSummary(f)}</td>${['Nodes', 'Pruned', 'Peak frontier (states)', 'Edges', 'Solver time (ms)'].map((label, i) => `<td data-label="${label}">${values[i]}</td>`).join('')}</tr>`;
    })
    .join('');
  renderVariants();
  showModal(
    check.ok ? 'Loop verified!' : 'Check your loop',
    '<p class="' +
      (check.ok ? 'result-ok' : 'result-bad') +
      '">' +
      check.message +
      '</p><p>Current board: ' +
      selected.length +
      ' edges · ' +
      moves +
      ' manual moves. Solver runs use the original puzzle clues, not your answer.</p><table><thead><tr><th>Method</th><th>Nodes</th><th>Pruned</th><th>Peak<br>states</th><th>Edges</th><th>ms</th></tr></thead><tbody>' +
      rows +
      '</tbody></table>' +
      guide +
      '<p>Both methods rank the four shortest distinct loops. Optimum ranks first by length, regardless of runtime. Solutions 1–3 rank second through fourth. Equal lengths can have different edges. Metrics cover the full search for each method.</p>',
    'SOLVER COMPARISON',
  );
  message(check.message, check.ok ? 'success' : 'error');
}
function rules() {
  showModal(
    'How to play Slitherlink',
    '<ol><li>Connect adjacent dots to form one continuous closed loop.</li><li>Each number counts fenced sides of its cell. A 0 forbids every side. A 1, 2 or 3 needs exactly that many. A shared fence counts for both cells.</li><li>Blank cells have no count. Each dot must have zero or two fences.</li><li>No crossing, branching, or separate loops. Use X to mark unused edges.</li></ol><p>Use the drawing toolbar or right-click for an X; press Submit below the board to check your fence. Submit &amp; Compare also shows solver metrics.</p>',
    'THE RULES',
  );
}
$('designReport').onclick = () =>
  showModal(
    'Botanical Modern UI',
    '<p>Press Start 2P lettering, a textured grass board, wooden fences and a mint canvas framed in forest green. The layout follows the supplied design reference.</p><div class="swatches"><div class="swatch" style="background:#073b14;color:white">Forest #073B14</div><div class="swatch" style="background:#f3faf4">Mint #F3FAF4</div><div class="swatch" style="background:#a6e3ac">Sage #A6E3AC</div><div class="swatch" style="background:#f26b1d;color:white">Orange #F26B1D</div></div><p>Slitherlink constrains the four sides of each numbered cell. Each grid dot has zero or two fences. Both AI families search legal constraint states. The Branch &amp; Bound objective is shortest loop length; the tight bound combines forced edge requirements and vertex-degree deficits.</p>',
    'DESIGN REPORT',
  );
$('closeModal').onclick = () => $('modal').close();
$('modal').addEventListener('click', (e) => {
  if (e.target === $('modal')) $('modal').close();
});
$('navManual').onclick = () => chooseMode('manual');
$('navAi').onclick = () => chooseMode('ai');
$('runBt').onclick = () => runSolver('bt');
$('runBnb').onclick = () => runSolver('bnb');
$('nextLevel').onclick = () => loadLevel((level + 1) % A.levels.length);
$('manualSubmit').onclick = submitManual;
$('submit').onclick = submit;
$('rules').onclick = rules;
$('speedSlider').oninput = (e) => ($('speedValue').textContent = Number(e.target.value) + 'x');
document.querySelectorAll('[data-tool]').forEach((b) =>
  b.addEventListener('click', () => {
    tool = b.dataset.tool;
    document.querySelectorAll('[data-tool]').forEach((x) => x.classList.toggle('active', x === b));
  }),
);
document
  .querySelectorAll('[data-action]')
  .forEach((b) =>
    b.addEventListener('click', () => (b.dataset.action === 'undo' ? undo() : clearBoard())),
  );
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 'z' && !$('modal').open) {
    e.preventDefault();
    undo();
  }
});
loadLevel(0);
selectFamily('bt');

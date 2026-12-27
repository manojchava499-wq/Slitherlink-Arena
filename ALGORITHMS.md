# Slitherlink Arena — Classroom guide

Open `index.html` directly in a browser. No build or server is needed.

## Follow a click

In `app.js`, `renderVariants` updates the selected button and calls `describeChoice` before `runSolver` plays the search trace. In `solver.js`, `solve` dispatches to a named function in section 1. Both methods rank the same four distinct loops by edge count, breaking ties by numeric edge mask.

| Family | Button | Function in solver.js | Actual strategy | Rank |
| --- | --- | --- | --- | --- |
| Backtracking | Solution 1 | `backtrackingEdgeScan` | Edge scan DFS tries the first unknown grid edge | 2 |
| Backtracking | Solution 2 | `backtrackingClueOrder` | Clue-order DFS tries the first unresolved clue | 3 |
| Backtracking | Solution 3 | `backtrackingSmartEdge` | Smart-edge DFS scores endpoints for adjacent numbered cells and attached lines | 4 |
| Backtracking | Optimum | `backtrackingMRV` | MRV clue-pattern DFS tries the fewest remaining patterns first | 1 |
| Branch and bound | Solution 1 | `branchAndBoundFIFO` | FIFO queue visits the oldest pending state | 2 |
| Branch and bound | Solution 2 | `branchAndBoundLeastCost` | Least-cost min-heap prioritizes the fewest fixed edges | 3 |
| Branch and bound | Solution 3 | `branchAndBoundLIFO` | LIFO stack visits the newest pending state | 4 |
| Branch and bound | Optimum | `branchAndBoundBestBound` | Best-bound min-heap prioritizes the tight lower bound | 1 |

In `solver.js`, `children` builds the choices, `frontier` decides which state comes next, and `keepCandidate` ranks complete loops. `playbackFrames` samples the recorded events after the search.

Each button runs a new search from the clues. The strategy determines which states are visited first. Rank determines which loop is displayed. Different strategies can visit the same number of states, and distinct loops can have equal lengths.

## Explain the search in solver.js

1. Sections 2–4 generate legal clue patterns, validate a single connected cycle and propagate forced edges. Each numbered square requires exactly 0–3 fenced sides. Enumerate subsets of its four sides of the specified size. Each shared edge has one state. Blank cells add no constraints. Dots have degree zero or two, and all used dots must be connected.
2. Section 6 implements the four branching rules. Clue-based searches fall back to an undecided edge once all patterns are fixed. All branch-and-bound searches branch by minimum remaining values (MRV).
3. Sections 7–8 implement the frontier. DFS uses a stack and exhausts feasible branches. Branch and bound uses a queue, heap or stack, with a length bound in every case.
4. The first three branch-and-bound choices use the fixed edge count as a lower bound. Optimum adds section 5’s estimate of unavoidable extra edges. It takes the larger of the strongest clue requirement and half the vertex deficit rounded up. Each new edge can fill at most two missing endpoints.
5. Section 9 keeps the best four distinct edge masks. A lower bound strictly above fourth place cannot improve that list. Equal bounds stay eligible for tie-breaking. Once the frontier is empty, rank one is proven shortest. A cutoff with pending states returns no certified result.

## Complexity of one search

For R rows and C columns, E = R(C+1) + (R+1)C edges and V = (R+1)(C+1) dots. K is the number of clues. Both V and K are O(E). A BigInt edge mask occupies at most W = ⌈E/w⌉ machine words of w bits. Assume constant-time word operations, expected constant-time Set operations and amortized array append. Count live working storage, excluding browser rendering.

| Variant | Time upper bound | Space upper bound |
| --- | --- | --- |
| Edge scan DFS, smart-edge DFS | O(T · E²W) | O(E² + HE) |
| Clue-order DFS, MRV DFS | O(T · E²W) | O(E² + HE) |
| FIFO branch and bound | O(T · E²W) | O(E · (F + H)) |
| LIFO branch and bound | O(T · E²W) | O(E² + HE) |
| Least-cost and best-bound heaps | O(T · (E²W + log(F+1))) | O(E · (F + H)) |

T counts attempted states including the root and rejected children. F is the maximum number of pending states. H counts recorded events before sampling, excluding the final display frame. These are parameters of the upper bounds. Elapsed milliseconds are a separate observation.

- **Tree size.** An edge has two choices. A numbered cell has at most six patterns. Pattern branches partition the remaining edge assignments, as do binary splits. Every expanded node has at least two children before pruning, so the full tree has fewer than 2^(E+1) attempts and depth at most E. The default cutoff also bounds T by 1 + b × 150,000 for branching factor b ≤ 6. A cutoff with pending work proves no rank.
- **One attempt.** The grid and legal patterns are shared. Each child combines on/off masks and rebuilds compatible pattern lists, without cloning the entire graph. A pass scans K constant-size domains and checks degrees and components in O((K+V+E)W). At most E passes can fix new edges before stopping. Smart scoring, MRV, edge counting and the tight lower bound each fit within O(EW). Decimal encoding of a frame allows O(EW) work using word-wise division. There are O(E) events per attempt. This gives the conservative O(E²W) term, including setup and trace sampling. Heap insertion/removal adds O(log(F+1)) per state. Indexed FIFO and stacks have amortized constant-time operations.
- **Storage.** Shared graph and pattern masks take O(EW). Each pending state has two masks and O(K) domain references. Binary DFS retains at most one sibling per depth. Pattern DFS and LIFO retain at most five per depth. FIFO and heaps can retain O(T) states. The FIFO array clears consumed entries but retains O(T) slots. Four distinct solutions are kept, with comparisons and sorting over at most five masks. There is no visited-state catalog.
- **Playback.** The trace retains O(HE) characters before downsampling to 24 frames. H = O(TE), and each attempted state produces at least one event. This also covers FIFO slots. A refined shared upper bound is O(EW + F(K+W) + HE). Substituting F = O(E) for stacks gives the table. Without the cutoff a common, looser grid-only bound is O(2^E · E²W) time and O(2^E · E²) storage. The UI caches at most eight sampled results per level.
- **Measured run.** Nodes explored counts removals, including bound rejections. Pruned includes rejected children and discarded states, so these counts can overlap. Peak pending counts states, not bytes. Runtime excludes animation. Optimum means shortest valid loop, independent of speed.
- **Manual verification.** Each check rebuilds the graph, enumerates at most 16 subsets per clue, checks exact counts and degrees, and traverses the loop. Time and auxiliary space are O(V+E+K) for constant-width masks on the supplied boards, or O((V+E+K)W) for arbitrary widths. This measures the verifier only. The player’s clock and move count describe their play.

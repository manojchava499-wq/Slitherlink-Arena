# Slitherlink Arena

Draw one continuous fence around a flock of pixel sheep. Each numbered square needs exactly that many fenced sides. Blank squares have no count requirement. A fence cannot branch, cross itself or split into separate loops.

Open **index.html** in a modern browser. The game works offline with no build step. Pick one of 12 puzzles, draw edges and press **Submit** to check your loop. Any valid loop wins.

## Compare the searches

Choose a button on either solver card to see its pseudocode and play the search. Backtracking changes how the next decision is made. Branch and bound changes which pending board is explored next and rules out boards that cannot enter the best four.

Optimum shows the shortest loop. Solutions 1, 2 and 3 show the next three loops in order. Equal lengths are possible. The measured search time excludes playback.

## Read the code

- Start with the button table in [ALGORITHMS.md](ALGORITHMS.md) for the eight functions, ranking proof and complexity bounds.
- In **solver.js**, follow `solve` to a strategy and then `search`. Each bit represents one edge. The `on` mask holds fences and `off` holds excluded edges. An edge in neither mask is undecided.
- In **app.js**, follow `runSolver` for animation or `submitManual` for the player's answer. **index.html** and **style.css** define the layout and pixel theme.
- Run `node test-solver.js` with Node.js 18 or newer to check all 96 selections against independent enumeration of inside and outside cells.

Bundled fonts include their SIL Open Font License files in **fonts/**.

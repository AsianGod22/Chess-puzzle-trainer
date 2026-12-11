// Sample puzzles using UCI moves (e.g., "e2e4", "g7g8q")
// Replace or expand this array with Lichess puzzle JSON entries.
const PUZZLES = [
  {
    id: "puz-001",
    fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
    moves: ["h5f7"],
    rating: 850,
    themes: ["Mate in 1", "Scholar's Mate"]
  },
  {
    id: "puz-002",
    fen: "6k1/5ppp/8/8/8/1Q6/5PPP/6K1 w - - 0 1",
    moves: ["b3b8"],
    rating: 750,
    themes: ["Back Rank Mate"]
  },
  {
    id: "puz-003",
    fen: "r2qkb1r/ppp2ppp/2n5/3np3/2B5/8/PPPP1PPP/RNBQ1RK1 w kq - 0 7",
    moves: ["c4d5", "d8d5", "b1c3"],
    rating: 1150,
    themes: ["Fork", "Tactics"]
  },
  {
    id: "puz-004",
    fen: "3r2k1/p4ppp/8/2p5/4n3/1P6/P4PPP/3RR1K1 w - - 0 1",
    moves: ["d1d8", "e4d2", "e1e8"],
    rating: 1350,
    themes: ["Back Rank", "Deflection"]
  }
];

const STORAGE_KEY = "chess_puzzle_trainer_state_v1";

let state = loadState();
let currentPuzzleIndex = 0;
let game = new Chess();
let board = null;
let moveIndex = 0;
let puzzleFailed = false;
let solvedCurrent = false;

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved.rating === "number" && typeof saved.streak === "number") {
      return saved;
    }
  } catch (_) {
    // Ignore storage parse errors
  }
  return { rating: 1200, streak: 0 };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function updateStatsUI() {
  $("#player-rating").text(state.rating);
  $("#streak-count").text(state.streak);
}

function setBanner(message, type = "neutral") {
  const el = $("#status-banner");
  el.removeClass("neutral success error").addClass(type).text(message);
}

function parseUci(uci) {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : "q"
  };
}

function currentPuzzle() {
  return PUZZLES[currentPuzzleIndex];
}

function loadPuzzle(index) {
  currentPuzzleIndex = ((index % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
  const puzzle = currentPuzzle();

  game = new Chess(puzzle.fen);
  moveIndex = 0;
  puzzleFailed = false;
  solvedCurrent = false;

  const orientation = game.turn() === "w" ? "white" : "black";
  const sideLabel = orientation === "white" ? "White to move" : "Black to move";

  $("#turn-indicator").text(`${sideLabel} • Puzzle #${currentPuzzleIndex + 1} of ${PUZZLES.length}`);
  $("#puzzle-meta").text(`Puzzle Rating: ${puzzle.rating} • Themes: ${puzzle.themes.join(", ")}`);
  setBanner(`Find the best move for ${orientation}.`, "neutral");
  updateStatsUI();

  if (!board) {
    board = Chessboard("board", {
      draggable: true,
      position: puzzle.fen,
      orientation,
      pieceTheme:
        "https://unpkg.com/@chrisoakman/chessboardjs@1.0.0/img/chesspieces/wikipedia/{piece}.png",
      onDragStart,
      onDrop,
      onSnapEnd
    });
  } else {
    board.orientation(orientation);
    board.position(puzzle.fen, false);
  }
}

function onDragStart(source, piece) {
  if (solvedCurrent || game.game_over()) return false;
  const turn = game.turn();
  if ((turn === "w" && piece.startsWith("b")) || (turn === "b" && piece.startsWith("w"))) {
    return false;
  }
  return true;
}

function applySolutionMove(uciMove) {
  const parsed = parseUci(uciMove);
  const move = game.move(parsed);
  if (!move) return false;
  board.position(game.fen(), false);
  moveIndex += 1;
  return true;
}

function handlePuzzleSolved() {
  solvedCurrent = true;
  const puzzle = currentPuzzle();
  if (!puzzleFailed) {
    state.streak += 1;
    const delta = Math.max(4, Math.min(24, Math.round(12 + (puzzle.rating - state.rating) / 40)));
    state.rating += delta;
    saveState();
    updateStatsUI();
    setBanner(`Solved! +${delta} rating (Streak: ${state.streak}).`, "success");
  } else {
    state.streak = 0;
    saveState();
    updateStatsUI();
    setBanner("Puzzle completed after a retry. Streak reset to 0.", "neutral");
  }
}

function onDrop(source, target) {
  if (solvedCurrent) return "snapback";

  const expectedUci = currentPuzzle().moves[moveIndex];
  const expected = parseUci(expectedUci);

  const move = game.move({
    from: source,
    to: target,
    promotion: parsedPromotionOrDefault(source, target, expected)
  });

  if (move === null) {
    return "snapback";
  }

  const playedUci = `${move.from}${move.to}${move.promotion || ""}`;

  if (playedUci === expectedUci) {
    moveIndex += 1;

    if (moveIndex >= currentPuzzle().moves.length) {
      handlePuzzleSolved();
      return;
    }

    setBanner("Good move! Opponent responding...", "neutral");
    setTimeout(() => {
      const opponentUci = currentPuzzle().moves[moveIndex];
      if (opponentUci && applySolutionMove(opponentUci)) {
        if (moveIndex >= currentPuzzle().moves.length) {
          handlePuzzleSolved();
        } else {
          setBanner("Your turn again—keep going!", "neutral");
        }
      }
    }, 300);
  } else {
    // Undo wrong move and mark puzzle as failed for rating calculation
    game.undo();
    puzzleFailed = true;
    setBanner("Not quite—that move doesn't work. Try another move or hit Retry.", "error");
    return "snapback";
  }
}

function parsedPromotionOrDefault(source, target, expected) {
  const piece = game.get(source);
  if (piece && piece.type === "p" && (target[1] === "8" || target[1] === "1")) {
    return expected.promotion || "q";
  }
  return "q";
}

function onSnapEnd() {
  board.position(game.fen(), false);
}

$("#hint-btn").on("click", () => {
  if (solvedCurrent) return;
  const nextMove = currentPuzzle().moves[moveIndex];
  if (!nextMove) return;
  const fromSquare = nextMove.slice(0, 2).toUpperCase();
  setBanner(`Hint: Look at the piece on ${fromSquare}.`, "neutral");
});

$("#reset-btn").on("click", () => {
  loadPuzzle(currentPuzzleIndex);
});

$("#next-btn").on("click", () => {
  loadPuzzle(currentPuzzleIndex + 1);
});

$(window).on("resize", () => {
  if (board) board.resize();
});

loadPuzzle(0);
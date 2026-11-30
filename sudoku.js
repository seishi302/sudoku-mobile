/**
 * Sudoku Engine: Fast MRV Solver & Unique-Solution Generator
 */
const SudokuEngine = (() => {
  const DIFFICULTY_CLUES = {
    easy: 40,
    medium: 34,
    hard: 28,
    expert: 24,
  };

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function isValid(board, idx, num) {
    const r = Math.floor(idx / 9);
    const c = idx % 9;
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;

    for (let i = 0; i < 9; i++) {
      if (board[r * 9 + i] === num) return false;
      if (board[i * 9 + c] === num) return false;
      const boxIdx = (br + Math.floor(i / 3)) * 9 + (bc + (i % 3));
      if (board[boxIdx] === num) return false;
    }
    return true;
  }

  function getCandidates(board, idx) {
    const used = new Uint8Array(10);
    const r = Math.floor(idx / 9);
    const c = idx % 9;
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;

    for (let i = 0; i < 9; i++) {
      used[board[r * 9 + i]] = 1;
      used[board[i * 9 + c]] = 1;
      used[board[(br + Math.floor(i / 3)) * 9 + (bc + (i % 3))]] = 1;
    }

    const candidates = [];
    for (let n = 1; n <= 9; n++) {
      if (!used[n]) candidates.push(n);
    }
    return candidates;
  }

  function findBestEmptyCell(board) {
    let bestIdx = -1;
    let bestCandidates = null;
    let minLen = 10;

    for (let i = 0; i < 81; i++) {
      if (board[i] === 0) {
        const cands = getCandidates(board, i);
        if (cands.length === 0) return { idx: i, candidates: [] };
        if (cands.length < minLen) {
          minLen = cands.length;
          bestIdx = i;
          bestCandidates = cands;
          if (minLen === 1) break;
        }
      }
    }
    return bestIdx === -1 ? null : { idx: bestIdx, candidates: bestCandidates };
  }

  function fillBoard(board) {
    const next = findBestEmptyCell(board);
    if (!next) return true;
    const { idx, candidates } = next;
    if (candidates.length === 0) return false;

    shuffle(candidates);
    for (const num of candidates) {
      board[idx] = num;
      if (fillBoard(board)) return true;
      board[idx] = 0;
    }
    return false;
  }

  function countSolutions(board, limit = 2) {
    const next = findBestEmptyCell(board);
    if (!next) return 1;
    const { idx, candidates } = next;
    if (candidates.length === 0) return 0;

    let count = 0;
    for (const num of candidates) {
      board[idx] = num;
      count += countSolutions(board, limit - count);
      board[idx] = 0;
      if (count >= limit) break;
    }
    return count;
  }

  function generate(difficulty = "medium") {
    const solution = new Array(81).fill(0);
    fillBoard(solution);

    const puzzle = solution.slice();
    const targetClues = DIFFICULTY_CLUES[difficulty] ?? 34;
    let clues = 81;

    const indices = shuffle([...Array(81).keys()]);

    for (const idx of indices) {
      if (clues <= targetClues) break;
      const backup = puzzle[idx];
      puzzle[idx] = 0;

      // Check uniqueness on a copy
      if (countSolutions(puzzle.slice(), 2) !== 1) {
        puzzle[idx] = backup;
      } else {
        clues--;
      }
    }

    return { puzzle, solution };
  }

  function getPeerIndices(idx) {
    const r = Math.floor(idx / 9);
    const c = idx % 9;
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;
    const peers = new Set();

    for (let i = 0; i < 9; i++) {
      peers.add(r * 9 + i);
      peers.add(i * 9 + c);
      peers.add((br + Math.floor(i / 3)) * 9 + (bc + (i % 3)));
    }
    peers.delete(idx);
    return peers;
  }

  return {
    generate,
    getPeerIndices,
    isValid,
  };
})();

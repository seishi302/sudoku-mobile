(() => {
  const STORAGE_GAME = "sudoku_mobile_game_v2";
  const STORAGE_SETTINGS = "sudoku_mobile_settings_v1";
  const STORAGE_STATS = "sudoku_mobile_stats_v1";

  const DIFF_LABELS = {
    easy: "簡單",
    medium: "中等",
    hard: "困難",
    expert: "專家",
  };

  const DIFF_MULTIPLIER = {
    easy: 1,
    medium: 1.5,
    hard: 2,
    expert: 3,
  };

  const DEFAULT_SETTINGS = {
    theme: "light",
    mistakeLimit: true,
    autoNotes: true,
    highlightSame: true,
    showRemaining: true,
  };

  function createEmptyStats() {
    const stats = {};
    for (const d of Object.keys(DIFF_LABELS)) {
      stats[d] = { played: 0, won: 0, bestTime: null, streak: 0, bestStreak: 0 };
    }
    return stats;
  }

  let settings = loadJSON(STORAGE_SETTINGS, DEFAULT_SETTINGS);
  let stats = loadJSON(STORAGE_STATS, createEmptyStats());
  let game = null;
  let timerId = null;

  // DOM Elements
  const boardEl = document.getElementById("sudoku-board");
  const numpadEl = document.getElementById("numpad");
  const diffLabelEl = document.getElementById("current-difficulty-label");
  const mistakesEl = document.getElementById("mistakes-display");
  const scoreEl = document.getElementById("score-display");
  const timerEl = document.getElementById("timer-display");
  const pauseOverlay = document.getElementById("pause-overlay");
  const iconPause = document.getElementById("icon-pause");
  const iconPlay = document.getElementById("icon-play");
  const btnNotes = document.getElementById("btn-notes");
  const notesBadge = document.getElementById("notes-badge");
  const hintBadge = document.getElementById("hint-badge");
  const boardToast = document.getElementById("board-toast");

  let toastTimer = null;
  function showBoardToast(msg) {
    boardToast.textContent = msg;
    boardToast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      boardToast.classList.add("hidden");
    }, 1800);
  }

  const cellEls = [];
  const numBtnEls = [];

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return structuredClone(fallback);
      return { ...structuredClone(fallback), ...JSON.parse(raw) };
    } catch {
      return structuredClone(fallback);
    }
  }

  function saveState() {
    if (game) {
      localStorage.setItem(STORAGE_GAME, JSON.stringify(game));
    }
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings));
  }

  function saveStats() {
    localStorage.setItem(STORAGE_STATS, JSON.stringify(stats));
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }

  // Theme
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", settings.theme);
    const meta = document.getElementById("theme-color-meta");
    meta.content = settings.theme === "dark" ? "#0b1120" : "#f8fafc";
    document.getElementById("icon-moon").classList.toggle("hidden", settings.theme === "dark");
    document.getElementById("icon-sun").classList.toggle("hidden", settings.theme !== "dark");
  }

  // Build static DOM for 81 cells & 9 numpad buttons
  function buildBoardDOM() {
    boardEl.innerHTML = "";
    cellEls.length = 0;
    for (let i = 0; i < 81; i++) {
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.dataset.idx = i;
      cell.dataset.row = Math.floor(i / 9);
      cell.dataset.col = i % 9;
      cell.setAttribute("role", "gridcell");
      cell.addEventListener("click", () => selectCell(i));
      boardEl.appendChild(cell);
      cellEls.push(cell);
    }
  }

  function buildNumpadDOM() {
    numpadEl.innerHTML = "";
    numBtnEls.length = 0;
    for (let n = 1; n <= 9; n++) {
      const btn = document.createElement("button");
      btn.className = "num-btn";
      btn.dataset.num = n;
      btn.innerHTML = `<span class="num-digit">${n}</span><span class="num-rem">9</span>`;
      btn.addEventListener("click", () => handleNumberInput(n));
      numpadEl.appendChild(btn);
      numBtnEls.push(btn);
    }
  }

  function startNewGame(difficulty = "medium", existingPuzzle = null) {
    const { puzzle, solution } = existingPuzzle
      ? existingPuzzle
      : SudokuEngine.generate(difficulty);

    game = {
      difficulty,
      puzzle,
      solution,
      board: puzzle.slice(),
      notes: Array.from({ length: 81 }, () => []),
      history: [],
      selectedIdx: null,
      notesMode: false,
      mistakes: 0,
      hintsLeft: 3,
      score: 0,
      elapsed: 0,
      paused: false,
      status: "playing", // playing | won | lost
      countedInStats: false,
    };

    stats[difficulty].played += 1;
    saveStats();
    saveState();
    renderAll();
    startTimer();
  }

  function restartSameBoard() {
    if (!game) return;
    game.board = game.puzzle.slice();
    game.notes = Array.from({ length: 81 }, () => []);
    game.history = [];
    game.mistakes = 0;
    game.hintsLeft = 3;
    game.score = 0;
    game.elapsed = 0;
    game.paused = false;
    game.status = "playing";
    saveState();
    renderAll();
    startTimer();
  }

  function selectCell(idx) {
    if (!game || game.paused || game.status !== "playing") return;
    game.selectedIdx = idx;
    renderBoard();
  }

  function pushHistory() {
    game.history.push({
      board: game.board.slice(),
      notes: game.notes.map((arr) => arr.slice()),
      score: game.score,
    });
    if (game.history.length > 100) game.history.shift();
  }

  function handleNumberInput(num) {
    if (!game || game.paused || game.status !== "playing") return;
    const idx = game.selectedIdx;
    if (idx === null || game.puzzle[idx] !== 0) return;

    if (game.notesMode) {
      // Toggle note
      if (game.board[idx] !== 0) return;
      pushHistory();
      const cellNotes = game.notes[idx];
      const pos = cellNotes.indexOf(num);
      if (pos >= 0) {
        cellNotes.splice(pos, 1);
      } else {
        cellNotes.push(num);
        cellNotes.sort((a, b) => a - b);
      }
      saveState();
      renderBoard();
      return;
    }

    // Normal value input
    if (game.board[idx] === num) return;

    // Prevent placing a duplicate number in the same row, column, or 3x3 box
    const conflicts = [];
    for (const peer of SudokuEngine.getPeerIndices(idx)) {
      if (game.board[peer] === num) conflicts.push(peer);
    }
    if (conflicts.length > 0) {
      showBoardToast(`「${num}」已存在於同行、列或九宮格中`);
      [idx, ...conflicts].forEach((ci) => {
        const el = cellEls[ci];
        el.classList.remove("conflict-flash");
        void el.offsetWidth;
        el.classList.add("conflict-flash");
        setTimeout(() => el.classList.remove("conflict-flash"), 500);
      });
      return;
    }

    pushHistory();
    game.board[idx] = num;
    game.notes[idx] = [];

    if (num === game.solution[idx]) {
      game.score += Math.round(50 * (DIFF_MULTIPLIER[game.difficulty] || 1));
      if (settings.autoNotes) {
        for (const peer of SudokuEngine.getPeerIndices(idx)) {
          const pNotes = game.notes[peer];
          const pPos = pNotes.indexOf(num);
          if (pPos >= 0) pNotes.splice(pPos, 1);
        }
      }
      checkWin();
    } else {
      game.mistakes += 1;
      game.score = Math.max(0, game.score - 20);
      if (settings.mistakeLimit && game.mistakes >= 3) {
        triggerGameOver(false);
      }
    }

    saveState();
    renderAll();
  }

  function handleErase() {
    if (!game || game.paused || game.status !== "playing") return;
    const idx = game.selectedIdx;
    if (idx === null || game.puzzle[idx] !== 0) return;
    if (game.board[idx] === 0 && game.notes[idx].length === 0) return;

    pushHistory();
    game.board[idx] = 0;
    game.notes[idx] = [];
    saveState();
    renderAll();
  }

  function handleUndo() {
    if (!game || game.paused || game.status !== "playing") return;
    if (game.history.length === 0) return;
    const prev = game.history.pop();
    game.board = prev.board;
    game.notes = prev.notes;
    game.score = prev.score;
    saveState();
    renderAll();
  }

  function toggleNotes() {
    if (!game || game.paused || game.status !== "playing") return;
    game.notesMode = !game.notesMode;
    saveState();
    renderControls();
  }

  function handleHint() {
    if (!game || game.paused || game.status !== "playing") return;
    if (game.hintsLeft <= 0) return;

    let targetIdx = game.selectedIdx;
    if (
      targetIdx === null ||
      game.puzzle[targetIdx] !== 0 ||
      game.board[targetIdx] === game.solution[targetIdx]
    ) {
      const empties = [];
      for (let i = 0; i < 81; i++) {
        if (game.board[i] !== game.solution[i]) empties.push(i);
      }
      if (empties.length === 0) return;
      targetIdx = empties[Math.floor(Math.random() * empties.length)];
    }

    pushHistory();
    const val = game.solution[targetIdx];
    game.board[targetIdx] = val;
    game.notes[targetIdx] = [];
    game.selectedIdx = targetIdx;
    game.hintsLeft -= 1;

    if (settings.autoNotes) {
      for (const peer of SudokuEngine.getPeerIndices(targetIdx)) {
        const pNotes = game.notes[peer];
        const pPos = pNotes.indexOf(val);
        if (pPos >= 0) pNotes.splice(pPos, 1);
      }
    }

    checkWin();
    saveState();
    renderAll();

    cellEls[targetIdx].classList.remove("hint-flash");
    void cellEls[targetIdx].offsetWidth;
    cellEls[targetIdx].classList.add("hint-flash");
  }

  function checkWin() {
    for (let i = 0; i < 81; i++) {
      if (game.board[i] !== game.solution[i]) return;
    }
    triggerGameOver(true);
  }

  function triggerGameOver(won) {
    game.status = won ? "won" : "lost";
    stopTimer();

    if (!game.countedInStats) {
      game.countedInStats = true;
      const st = stats[game.difficulty];
      if (won) {
        const timeBonus = Math.max(0, 600 - game.elapsed);
        game.score += Math.round(timeBonus * (DIFF_MULTIPLIER[game.difficulty] || 1));
        st.won += 1;
        st.streak += 1;
        if (st.streak > st.bestStreak) st.bestStreak = st.streak;
        if (st.bestTime === null || game.elapsed < st.bestTime) {
          st.bestTime = game.elapsed;
        }
      } else {
        st.streak = 0;
      }
      saveStats();
    }
    saveState();
    showEndgameModal(won);
  }

  // Timer
  function startTimer() {
    stopTimer();
    if (!game || game.paused || game.status !== "playing") return;
    timerId = setInterval(() => {
      if (!game || game.paused || game.status !== "playing") return;
      game.elapsed += 1;
      timerEl.textContent = formatTime(game.elapsed);
      if (game.elapsed % 5 === 0) saveState();
    }, 1000);
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function setPaused(paused) {
    if (!game || game.status !== "playing") return;
    game.paused = paused;
    if (paused) stopTimer();
    else startTimer();
    saveState();
    renderStatus();
  }

  // Rendering
  function renderAll() {
    renderStatus();
    renderBoard();
    renderControls();
    renderNumpad();
  }

  function renderStatus() {
    if (!game) return;
    diffLabelEl.textContent = DIFF_LABELS[game.difficulty] || "中等";
    mistakesEl.textContent = settings.mistakeLimit
      ? `${game.mistakes} / 3`
      : `${game.mistakes}`;
    scoreEl.textContent = game.score.toLocaleString();
    timerEl.textContent = formatTime(game.elapsed);

    pauseOverlay.classList.toggle("hidden", !game.paused);
    iconPause.classList.toggle("hidden", game.paused);
    iconPlay.classList.toggle("hidden", !game.paused);
  }

  function renderControls() {
    if (!game) return;
    btnNotes.classList.toggle("active", game.notesMode);
    btnNotes.setAttribute("aria-pressed", String(game.notesMode));
    notesBadge.textContent = game.notesMode ? "ON" : "OFF";
    hintBadge.textContent = game.hintsLeft;
  }

  function renderBoard() {
    if (!game) return;
    const sel = game.selectedIdx;
    const selVal = sel !== null ? game.board[sel] : 0;
    const peers = sel !== null ? SudokuEngine.getPeerIndices(sel) : new Set();

    for (let i = 0; i < 81; i++) {
      const el = cellEls[i];
      const val = game.board[i];
      const isGiven = game.puzzle[i] !== 0;
      const isError = val !== 0 && val !== game.solution[i];

      el.className = "cell";
      if (isGiven) el.classList.add("given");
      else if (val !== 0) el.classList.add("user-val");

      if (i === sel) {
        el.classList.add("selected");
      } else if (peers.has(i)) {
        el.classList.add("peer");
      }

      if (
        settings.highlightSame &&
        selVal !== 0 &&
        val === selVal &&
        i !== sel
      ) {
        el.classList.add("same-num");
      }

      if (isError) {
        el.classList.add("error");
      }

      if (val !== 0) {
        el.textContent = val;
      } else if (game.notes[i].length > 0) {
        const notesSet = new Set(game.notes[i]);
        let html = '<div class="notes-grid">';
        for (let n = 1; n <= 9; n++) {
          const hl =
            settings.highlightSame && selVal === n ? " highlight-note" : "";
          html += `<span class="note-num${hl}">${notesSet.has(n) ? n : ""}</span>`;
        }
        html += "</div>";
        el.innerHTML = html;
      } else {
        el.textContent = "";
      }
    }
  }

  function renderNumpad() {
    if (!game) return;
    const counts = new Array(10).fill(0);
    for (let i = 0; i < 81; i++) {
      const v = game.board[i];
      if (v !== 0 && v === game.solution[i]) counts[v]++;
    }

    for (let n = 1; n <= 9; n++) {
      const btn = numBtnEls[n - 1];
      const rem = Math.max(0, 9 - counts[n]);
      const remEl = btn.querySelector(".num-rem");
      remEl.textContent = settings.showRemaining ? rem : "";
      remEl.classList.toggle("hidden", !settings.showRemaining);
      btn.classList.toggle("completed", rem === 0);
    }
  }

  // Modals
  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
    if (game && game.status === "playing" && !game.paused) {
      stopTimer();
    }
  }

  function closeAllModals() {
    document.querySelectorAll(".modal").forEach((m) => m.classList.add("hidden"));
    if (game && game.status === "playing" && !game.paused) {
      startTimer();
    }
  }

  function renderStatsModal(diff) {
    const st = stats[diff] || { played: 0, won: 0, bestTime: null, streak: 0, bestStreak: 0 };
    const winRate = st.played > 0 ? Math.round((st.won / st.played) * 100) : 0;
    const bestTimeStr = st.bestTime !== null ? formatTime(st.bestTime) : "--:--";

    document.getElementById("stats-content").innerHTML = `
      <div class="stat-box"><div class="stat-val">${st.played}</div><div class="stat-lbl">遊玩局數</div></div>
      <div class="stat-box"><div class="stat-val">${winRate}%</div><div class="stat-lbl">勝率</div></div>
      <div class="stat-box"><div class="stat-val">${bestTimeStr}</div><div class="stat-lbl">最佳時間</div></div>
      <div class="stat-box"><div class="stat-val">${st.bestStreak}</div><div class="stat-lbl">最高連勝</div></div>
    `;
  }

  function showEndgameModal(won) {
    const icon = document.getElementById("endgame-icon");
    const title = document.getElementById("endgame-title");
    const sub = document.getElementById("endgame-subtitle");
    const secBtn = document.getElementById("btn-endgame-secondary");

    if (won) {
      icon.textContent = "🏆";
      title.textContent = "恭喜過關！";
      sub.textContent = "太棒了，你解開了這道數獨！";
      secBtn.classList.add("hidden");
    } else {
      icon.textContent = "💥";
      title.textContent = "遊戲結束";
      sub.textContent = "你已達 3 次錯誤上限";
      secBtn.classList.remove("hidden");
    }

    document.getElementById("endgame-diff").textContent = DIFF_LABELS[game.difficulty];
    document.getElementById("endgame-time").textContent = formatTime(game.elapsed);
    document.getElementById("endgame-score").textContent = game.score.toLocaleString();
    openModal("modal-endgame");
  }

  // Event Bindings
  function bindEvents() {
    document.getElementById("difficulty-badge").addEventListener("click", () => {
      openModal("modal-difficulty");
    });

    document.querySelectorAll(".diff-option").forEach((btn) => {
      btn.addEventListener("click", () => {
        const diff = btn.dataset.diff;
        closeAllModals();
        startNewGame(diff);
      });
    });

    document.getElementById("btn-theme").addEventListener("click", () => {
      settings.theme = settings.theme === "dark" ? "light" : "dark";
      saveSettings();
      applyTheme();
    });

    document.getElementById("btn-stats").addEventListener("click", () => {
      const activeDiff = game ? game.difficulty : "medium";
      document.querySelectorAll(".stats-tab").forEach((t) => {
        t.classList.toggle("active", t.dataset.diff === activeDiff);
      });
      renderStatsModal(activeDiff);
      openModal("modal-stats");
    });

    document.querySelectorAll(".stats-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".stats-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        renderStatsModal(tab.dataset.diff);
      });
    });

    document.getElementById("btn-settings").addEventListener("click", () => {
      document.getElementById("setting-mistake-limit").checked = settings.mistakeLimit;
      document.getElementById("setting-auto-notes").checked = settings.autoNotes;
      document.getElementById("setting-highlight-same").checked = settings.highlightSame;
      document.getElementById("setting-show-remaining").checked = settings.showRemaining;
      openModal("modal-settings");
    });

    document.getElementById("setting-mistake-limit").addEventListener("change", (e) => {
      settings.mistakeLimit = e.target.checked;
      saveSettings();
      renderStatus();
    });
    document.getElementById("setting-auto-notes").addEventListener("change", (e) => {
      settings.autoNotes = e.target.checked;
      saveSettings();
    });
    document.getElementById("setting-highlight-same").addEventListener("change", (e) => {
      settings.highlightSame = e.target.checked;
      saveSettings();
      renderBoard();
    });
    document.getElementById("setting-show-remaining").addEventListener("change", (e) => {
      settings.showRemaining = e.target.checked;
      saveSettings();
      renderNumpad();
    });

    document.getElementById("btn-pause").addEventListener("click", () => {
      if (game) setPaused(!game.paused);
    });
    document.getElementById("btn-resume").addEventListener("click", () => setPaused(false));

    document.getElementById("btn-undo").addEventListener("click", handleUndo);
    document.getElementById("btn-erase").addEventListener("click", handleErase);
    btnNotes.addEventListener("click", toggleNotes);
    document.getElementById("btn-hint").addEventListener("click", handleHint);

    document.getElementById("btn-endgame-primary").addEventListener("click", () => {
      closeAllModals();
      openModal("modal-difficulty");
    });
    document.getElementById("btn-endgame-secondary").addEventListener("click", () => {
      closeAllModals();
      restartSameBoard();
    });

    document.querySelectorAll(".close-modal, .modal-backdrop").forEach((el) => {
      el.addEventListener("click", () => {
        if (game && game.status !== "playing") return;
        closeAllModals();
      });
    });

    // Pause when app goes to background on mobile
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && game && game.status === "playing" && !game.paused) {
        stopTimer();
      } else if (!document.hidden && game && game.status === "playing" && !game.paused) {
        startTimer();
      }
    });

    // Keyboard support for desktop testing
    document.addEventListener("keydown", (e) => {
      if (!game || game.paused || game.status !== "playing") return;
      if (e.key >= "1" && e.key <= "9") {
        handleNumberInput(Number(e.key));
      } else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
        handleErase();
      } else if (e.key.toLowerCase() === "n") {
        toggleNotes();
      } else if (e.key.toLowerCase() === "z" && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
        handleUndo();
      } else if (game.selectedIdx !== null) {
        let r = Math.floor(game.selectedIdx / 9);
        let c = game.selectedIdx % 9;
        if (e.key === "ArrowUp") r = (r + 8) % 9;
        else if (e.key === "ArrowDown") r = (r + 1) % 9;
        else if (e.key === "ArrowLeft") c = (c + 8) % 9;
        else if (e.key === "ArrowRight") c = (c + 1) % 9;
        else return;
        e.preventDefault();
        selectCell(r * 9 + c);
      }
    });
  }

  // Init
  function init() {
    applyTheme();
    buildBoardDOM();
    buildNumpadDOM();
    bindEvents();

    const saved = loadJSON(STORAGE_GAME, null);
    if (saved && Array.isArray(saved.board) && saved.board.length === 81 && saved.status === "playing") {
      game = saved;
      renderAll();
      if (!game.paused) startTimer();
    } else {
      startNewGame("medium");
    }
  }

  init();
})();

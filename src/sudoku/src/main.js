import './style.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';

import {
  createIcons,
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  Eraser,
  Focus,
  Lightbulb,
  LogOut,
  Monitor,
  Moon,
  Pause,
  Pencil,
  PencilLine,
  PencilOff,
  Plus,
  Redo2,
  RotateCcw,
  Settings,
  Sun,
  Trophy,
  Undo2,
  UserRound,
  WandSparkles,
  X,
} from 'lucide';

import { CELLS, SIZE, cellName, colOf, rowOf } from './engine/grid.js';
import { DIFFICULTIES, DIFFICULTY_IDS, isDifficulty, localDateKey } from './engine/generator.js';
import { requestPuzzle } from './game/puzzles.js';
import { nextHint } from './game/hints.js';
import {
  applyEliminations,
  canRedo,
  canUndo,
  clearCell,
  conflicts,
  correct,
  createGame,
  fillCellNotes,
  fillNotes,
  fillSingles,
  isCorrect,
  isFlawless,
  isGiven,
  isSolved,
  mistakes,
  recordMistake,
  redo,
  remaining,
  restart,
  setValue,
  toggleNote,
  undo,
} from './game/state.js';
import { resolveTheme } from './game/settings.js';
import { createTimer, formatDuration } from './game/timer.js';
import { STAT_DIFFICULTIES, dailyStreakOn, emptyStats, recordSolved, recordStart } from './game/stats.js';
import {
  clearSaveEverywhere,
  loadSavedGame,
  loadSettings,
  loadStats,
  pushSavedGame,
  pushStats,
  saveGame,
  saveSettings,
  saveStats,
  syncSavedGame,
  syncStats,
} from './game/persistence.js';
import * as account from './net/puter.js';
import { createBoardView } from './ui/boardView.js';
import { createKeypad } from './ui/keypad.js';
import { playSound } from './ui/sounds.js';
import { inUserMenu, mountUserMenu, setUserMenuTheme } from './ui/userMenu.js';
import { LANGUAGE_IDS, LANGUAGE_NAMES, getLocale, resolveLocale, setLocale, t } from './i18n/index.js';

// Every icon index.html and this module reference. Named imports rather than
// the whole set, so the bundle carries twenty glyphs instead of sixteen hundred.
const ICONS = {
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  Eraser,
  Focus,
  Lightbulb,
  LogOut,
  Monitor,
  Moon,
  Pause,
  Pencil,
  PencilLine,
  PencilOff,
  Plus,
  Redo2,
  RotateCcw,
  Settings,
  Sun,
  Trophy,
  Undo2,
  UserRound,
  WandSparkles,
  X,
};

const mountIcons = (root = document) => createIcons({ icons: ICONS, root });

const $ = (id) => document.getElementById(id);

const el = {
  board: $('board'),
  keypad: $('keypad'),
  veil: $('veil'),
  veilIcon: $('veil-icon'),
  veilTitle: $('veil-title'),
  veilBtn: $('veil-btn'),
  statusDifficulty: $('status-difficulty'),
  statusNote: $('status-note'),
  clock: $('clock'),
  pauseBtn: $('pause-btn'),
  progress: $('progress'),
  progressFill: $('progress-fill'),
  hintCard: $('hint-card'),
  hintBadge: $('hint-badge'),
  hintText: $('hint-text'),
  hintApply: $('hint-apply'),
  hintClose: $('hint-close'),
  undoBtn: $('undo-btn'),
  redoBtn: $('redo-btn'),
  eraseBtn: $('erase-btn'),
  notesBtn: $('notes-btn'),
  fillCellNotesBtn: $('fill-cell-notes-btn'),
  autoNotesBtn: $('auto-notes-btn'),
  fillSinglesBtn: $('fill-singles-btn'),
  hintBtn: $('hint-btn'),
  difficultySelect: $('difficulty-select'),
  newGameBtn: $('new-game-btn'),
  restartBtn: $('restart-btn'),
  dailyBtn: $('daily-btn'),
  controlsHint: $('controls-hint'),
  statsBtn: $('stats-btn'),
  settingsBtn: $('settings-btn'),
  topbarRight: document.querySelector('.topbar-right'),
  accountBtn: $('account-btn'),
  accountName: $('account-name'),
  srStatus: $('sr-status'),
  toast: $('toast'),
  solvedDialog: $('solved-dialog'),
  solvedSub: $('solved-sub'),
  resultGrid: $('result-grid'),
  solvedNew: $('solved-new'),
  solvedClose: $('solved-close'),
  statsDialog: $('stats-dialog'),
  statsSub: $('stats-sub'),
  statsBody: $('stats-body'),
  statsReset: $('stats-reset'),
  statsClose: $('stats-close'),
  settingsDialog: $('settings-dialog'),
  optionList: $('option-list'),
  settingsClose: $('settings-close'),
  confirmDialog: $('confirm-dialog'),
  confirmTitle: $('confirm-title'),
  confirmSub: $('confirm-sub'),
  confirmYes: $('confirm-yes'),
  confirmNo: $('confirm-no'),
};

/* ------------------------------------------------------------------ */
/* App state                                                           */
/* ------------------------------------------------------------------ */

const state = {
  game: null,
  timer: createTimer(),
  settings: loadSettings(),
  stats: loadStats(),
  /** Centre cell: the shortest average distance to anywhere else. */
  selected: 40,
  notesMode: false,
  /** The hint on screen, if any. Cleared by any move that changes the board. */
  hint: null,
  paused: false,
  generating: false,
  solved: false,
  /** The deduction already counted against this position. See `stepKey`. */
  chargedHint: null,
  /** Set by the first real input, so a late cloud sync never yanks the board
   *  out from under someone who has already started playing. */
  interacted: false,
  nextDifficulty: 'medium',
  accountName: null,
  signedIn: false,
  /** What startPuzzle is building, so a language switch can retitle the veil. */
  buildRequest: null,
};

let boardView;
let keypad;
/** puter.js's <puter-user-menu>, where it stands in for the account button. */
let userMenu = null;

/** True while the board is behind the veil: paused, or a puzzle is being built. */
const isVeiled = () => state.paused || state.generating;

/** Play a sound effect unless the player switched them off in settings. */
const sfx = (name) => {
  if (state.settings.sound) playSound(name);
};

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const resolved = resolveTheme(state.settings.theme, darkQuery.matches);
  document.documentElement.dataset.theme = resolved;
  // Keep the browser chrome in step with the page, and drop the media-scoped
  // pair from index.html so an explicit choice is not overridden by the OS.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.remove();
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.head.append(meta);

  for (const button of document.querySelectorAll('[data-theme-choice]')) {
    button.setAttribute(
      'aria-pressed',
      button.dataset.themeChoice === state.settings.theme ? 'true' : 'false',
    );
  }
  setUserMenuTheme(userMenu, state.settings.theme);
}

darkQuery.addEventListener('change', () => {
  if (state.settings.theme === 'system') applyTheme();
});

for (const button of document.querySelectorAll('[data-theme-choice]')) {
  button.addEventListener('click', () => {
    state.settings.theme = button.dataset.themeChoice;
    saveSettings(state.settings);
    applyTheme();
  });
}

/* ------------------------------------------------------------------ */
/* Language                                                            */
/* ------------------------------------------------------------------ */

/** Fill the static markup annotated in index.html: text, titles, aria-labels. */
function applyStaticI18n() {
  for (const node of document.querySelectorAll('[data-i18n]')) {
    node.textContent = t(node.dataset.i18n);
  }
  for (const node of document.querySelectorAll('[data-i18n-title]')) {
    node.title = t(node.dataset.i18nTitle);
  }
  for (const node of document.querySelectorAll('[data-i18n-aria]')) {
    node.setAttribute('aria-label', t(node.dataset.i18nAria));
  }
}

/**
 * Resolve the settings language and repaint every word on screen. Everything
 * dynamic reads t() at render time, so a switch is a re-render, not a reload:
 * the board, the clock and the puzzle in progress are untouched.
 */
function applyLanguage() {
  setLocale(resolveLocale(state.settings.language));
  document.documentElement.lang = getLocale();
  document.title = t('app.title');
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('app.description'));
  applyStaticI18n();
  buildDifficultySelect();
  // The hint on screen was written in the old language. nextHint is
  // deterministic for a position, so this is the same deduction re-worded,
  // and chargedHint still matches it: no second charge.
  if (state.hint && state.game && !state.solved) state.hint = nextHint(state.game);
  if (state.paused) showPauseVeil();
  if (state.generating && state.buildRequest) {
    el.veilTitle.textContent = buildTitle(state.buildRequest);
  }
  render();
  renderAccount();
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

let toastTimer;
function toast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2600);
}

/** Announce to assistive technology without moving focus or showing anything. */
let announceTimer;
function announce(message) {
  // Cleared first so an identical consecutive message is still spoken: a live
  // region only fires on a change, and "5 at r1c1" twice in a row is common.
  // A timer rather than requestAnimationFrame, which a backgrounded tab never
  // runs, so a queued announcement would simply be dropped.
  el.srStatus.textContent = '';
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    el.srStatus.textContent = message;
  }, 40);
}

/**
 * A confirm dialog that resolves to the answer. Native <dialog> so focus is
 * trapped, Escape closes, and the backdrop is handled by the platform.
 */
function confirmAction({ title, body, confirmLabel, danger = true }) {
  el.confirmTitle.textContent = title;
  el.confirmSub.textContent = body;
  el.confirmYes.textContent = confirmLabel;
  el.confirmYes.className = danger ? 'btn btn-danger-solid' : 'btn btn-primary';
  el.confirmDialog.showModal();
  return new Promise((resolve) => {
    const finish = (answer) => {
      el.confirmYes.removeEventListener('click', yes);
      el.confirmNo.removeEventListener('click', no);
      el.confirmDialog.removeEventListener('close', cancel);
      if (el.confirmDialog.open) el.confirmDialog.close();
      resolve(answer);
    };
    const yes = () => finish(true);
    const no = () => finish(false);
    const cancel = () => finish(false);
    el.confirmYes.addEventListener('click', yes);
    el.confirmNo.addEventListener('click', no);
    el.confirmDialog.addEventListener('close', cancel);
  });
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function render() {
  const game = state.game;
  if (!game) return;

  // A veiled or finished board is read-only, and every control that edits one
  // says so rather than looking live and doing nothing when pressed.
  const frozen = state.solved || isVeiled();
  const wrong = state.settings.checkAsYouGo ? mistakes(game) : new Set();
  const locked = state.settings.lockCorrect ? correct(game) : new Set();
  const hintFocus = new Set(state.hint?.focus ?? []);
  const hintTarget =
    state.hint?.kind === 'step' ? (state.hint.step.placements[0]?.cell ?? null) : null;

  boardView.render(game, {
    selected: state.selected,
    highlightPeers: state.settings.highlightPeers,
    highlightSame: state.settings.highlightSame,
    wrong,
    locked,
    conflicts: conflicts(game),
    hintFocus,
    hintTarget,
  });

  keypad.render({
    remaining: (digit) => remaining(game, digit),
    notesMode: state.notesMode,
    showRemaining: state.settings.showRemaining,
    selectedDigit: state.selected === null ? 0 : game.values[state.selected],
    // A locked cell takes no digits and no pencil marks, so the keys that would
    // put them there go dark rather than looking live and refusing.
    disabled: frozen || (state.selected !== null && locked.has(state.selected)),
  });

  el.undoBtn.disabled = frozen || !canUndo(game);
  el.redoBtn.disabled = frozen || !canRedo(game);
  el.eraseBtn.disabled =
    frozen || state.selected === null || isGiven(game, state.selected) || locked.has(state.selected);
  el.notesBtn.disabled = frozen;
  el.notesBtn.setAttribute('aria-pressed', state.notesMode ? 'true' : 'false');
  el.autoNotesBtn.disabled = frozen;
  el.fillSinglesBtn.disabled = frozen;
  el.fillCellNotesBtn.disabled =
    frozen || state.selected === null || game.values[state.selected] !== 0;
  el.hintBtn.disabled = frozen;
  // Restarting is only worth offering once there is something to lose, and the
  // board behind the veil is not the one being restarted.
  el.restartBtn.disabled = frozen || !hasProgress(game);

  const spec = DIFFICULTIES[game.difficulty] ?? DIFFICULTIES.medium;
  el.statusDifficulty.textContent = spec.label;
  el.statusNote.textContent = game.daily
    ? t('status.daily', { date: formatDate(game.daily) })
    : t('status.clues', { count: game.givens ?? countGivens(game) });

  const filled = countFilled(game);
  el.progress.setAttribute('aria-valuenow', String(filled));
  el.progress.setAttribute('aria-valuetext', t('progress.value', { filled }));
  el.progressFill.style.width = `${(100 * filled) / CELLS}%`;
  el.progress.classList.toggle('complete', state.solved);

  el.clock.hidden = !state.settings.showTimer;
  el.pauseBtn.hidden = state.solved;
  const pauseLabel = state.paused ? t('action.resume') : t('action.pause');
  el.pauseBtn.setAttribute('aria-label', pauseLabel);
  el.pauseBtn.title = pauseLabel;
  renderClock();
  renderHintCard();
}

function renderClock() {
  if (!state.settings.showTimer) return;
  el.clock.textContent = formatDuration(state.timer.elapsedMs);
}

function renderHintCard() {
  const hint = state.hint;
  // A hint names the digit and the cell, so leaving it on screen while the board
  // is blurred would hand over the very thing the veil is hiding. The hint is
  // kept in state, so it comes back on resume.
  if (!hint || isVeiled()) {
    el.hintCard.hidden = true;
    return;
  }
  el.hintCard.hidden = false;
  el.hintBadge.textContent =
    hint.kind === 'step' ? hint.step.label : hint.kind === 'mistake' ? t('hint.mistake') : t('hint.stuck');
  el.hintText.textContent = hint.message;
  // Only a real deduction can be applied; a mistake is the player's to undo,
  // and being stuck has nothing to apply.
  el.hintApply.hidden = hint.kind !== 'step';
}

const countFilled = (game) => {
  let n = 0;
  for (let i = 0; i < CELLS; i++) if (game.values[i]) n++;
  return n;
};

const countGivens = (game) => {
  let n = 0;
  for (let i = 0; i < CELLS; i++) if (game.puzzle[i]) n++;
  return n;
};

/** "21 Aug" / "8月21日" for a `YYYY-MM-DD` key, in the interface language. */
function formatDate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  return date.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short' });
}

/* ------------------------------------------------------------------ */
/* Saving                                                              */
/* ------------------------------------------------------------------ */

let localSaveTimer;
let cloudSaveTimer;

/**
 * Persist the game in progress. localStorage is written on a short debounce
 * because it is cheap and synchronous; the account is written on a much longer
 * one, since every placement does not need a network round trip.
 */
function scheduleSave() {
  if (!state.game || state.solved) return;
  cancelScheduledSaves();
  localSaveTimer = setTimeout(() => {
    // The move that scheduled this write can be the one that finished the
    // puzzle, and a finished game's save has already been cleared. Re-checking
    // here is what stops a solved board from being restored on the next visit.
    if (state.game && !state.solved) {
      state.game.elapsedMs = state.timer.elapsedMs;
      saveGame(state.game);
    }
  }, 350);

  cloudSaveTimer = setTimeout(() => {
    if (state.game && !state.solved && state.signedIn) pushSavedGame(state.game);
  }, 4000);
}

/** Drop any write that has not landed yet, for when there is nothing to save. */
function cancelScheduledSaves() {
  clearTimeout(localSaveTimer);
  clearTimeout(cloudSaveTimer);
}

/** Write through immediately, for when the page is going away. */
function flushSave() {
  clearTimeout(localSaveTimer);
  if (state.game && !state.solved) {
    state.game.elapsedMs = state.timer.elapsedMs;
    saveGame(state.game);
  }
}

/* ------------------------------------------------------------------ */
/* Game lifecycle                                                      */
/* ------------------------------------------------------------------ */

function showVeil({ icon, title, button, onButton, spinner = false }) {
  el.veilIcon.innerHTML = '';
  if (spinner) {
    const dot = document.createElement('span');
    dot.className = 'spinner';
    el.veilIcon.append(dot);
  } else {
    const glyph = document.createElement('i');
    glyph.dataset.lucide = icon;
    el.veilIcon.append(glyph);
    mountIcons(el.veilIcon);
  }
  el.veilTitle.textContent = title;
  el.veilBtn.hidden = !button;
  if (button) el.veilBtn.textContent = button;
  el.veilBtn.onclick = onButton ?? null;
  el.veil.hidden = false;
  // The veil paints over the board but does not take it out of the tab order,
  // so without this a keyboard reaches 81 cells it cannot see, and the arrow
  // keys move a selection behind the blur.
  el.board.inert = true;
}

const hideVeil = () => {
  el.veil.hidden = true;
  el.board.inert = false;
};

/** The veil's title while a puzzle is being built. */
const buildTitle = ({ difficulty, daily }) =>
  daily
    ? t('veil.buildDaily')
    : t('veil.build', { difficulty: DIFFICULTIES[difficulty].label });

/**
 * Start a puzzle. Generation is asynchronous (it runs in a worker), so the
 * board is veiled while it happens rather than the tab freezing.
 * @param {{difficulty: string, daily?: string|null}} options
 */
async function startPuzzle({ difficulty, daily = null }) {
  if (state.generating) return;
  state.generating = true;
  state.buildRequest = { difficulty, daily };
  // The buttons that would start a second build, disabled for as long as this
  // one runs, so a second press reads as unavailable rather than ignored.
  el.newGameBtn.disabled = true;
  el.dailyBtn.disabled = true;
  // Nothing about the game in play is discarded here. Generation can fail, and
  // the player would be left looking at the board they were working on, so the
  // clock is only banked; `adoptGame` replaces it once a puzzle exists.
  const wasPaused = state.paused;
  state.timer.pause();
  render();
  showVeil({
    spinner: true,
    title: buildTitle({ difficulty, daily }),
  });

  try {
    const result = await requestPuzzle({ difficulty, daily });
    const game = createGame({
      puzzle: result.puzzle,
      solution: result.solution,
      difficulty: result.difficulty,
      seed: result.seed,
      daily: result.daily,
    });
    game.givens = result.givens;
    adoptGame(game, { fresh: true });
    announce(
      t('announce.newPuzzle', {
        difficulty: DIFFICULTIES[game.difficulty].label,
        clues: result.givens,
      }),
    );
  } catch {
    toast(t('toast.buildFailed'));
    // Give the board back exactly as it was, running clock included.
    if (wasPaused) {
      showPauseVeil();
    } else {
      hideVeil();
      if (state.game && !state.solved && !document.hidden) state.timer.start();
    }
  } finally {
    state.generating = false;
    state.buildRequest = null;
    el.newGameBtn.disabled = false;
    el.dailyBtn.disabled = false;
    render();
  }
}

/** Put `game` on the board and start its clock. */
function adoptGame(game, { fresh = false } = {}) {
  state.game = game;
  state.selected = firstEmptyCell(game);
  state.notesMode = false;
  state.hint = null;
  state.chargedHint = null;
  state.solved = isSolved(game);
  state.paused = false;
  state.timer = createTimer({ elapsedMs: game.elapsedMs });
  // Not in a hidden tab. visibilitychange banks the clock when a tab goes to the
  // background, but it only fires on a change, so a board opened in a background
  // tab (a middle-click, a restored session) had nothing to stop it and clocked
  // up every minute before the player first looked at it. The same handler starts
  // the clock when they do.
  if (!state.solved && !document.hidden) state.timer.start();
  hideVeil();

  if (fresh) {
    state.stats = recordStart(state.stats, game.difficulty);
    saveStats(state.stats);
    if (state.signedIn) pushStats(state.stats);
    saveGame(game);
  }
  render();
  boardView.focusCell(state.selected);
}

/** Where to put the cursor when a board first appears. */
function firstEmptyCell(game) {
  for (let i = 0; i < CELLS; i++) if (!game.values[i]) return i;
  return 40;
}

/** True when the player has put something on the board worth protecting. */
const hasProgress = (game) =>
  !!game && !state.solved && (countFilled(game) > countGivens(game) || game.history.length > 0);

async function confirmNewPuzzle(action) {
  if (hasProgress(state.game)) {
    const ok = await confirmAction({
      title: t('confirm.newTitle'),
      body: t('confirm.newBody'),
      confirmLabel: t('confirm.newYes'),
    });
    if (!ok) return;
  }
  await action();
}

/**
 * Start the puzzle in play over: the clues stay, everything the player added
 * goes, and the clock runs from zero. The grid is the same one, so a reload
 * finds the restarted board rather than the old progress.
 */
async function restartPuzzle() {
  const game = state.game;
  // Only reachable from a live button, which render() disables while the board
  // is veiled, finished, or still nothing but clues.
  if (!game || state.generating || state.solved || isVeiled()) return;
  state.interacted = true;
  // Time stops while the question is on screen: reading a dialog is not play.
  state.timer.pause();
  const ok = await confirmAction({
    title: t('confirm.restartTitle'),
    body: t('confirm.restartBody'),
    confirmLabel: t('confirm.restartYes'),
  });
  if (!ok) {
    if (!document.hidden) state.timer.start();
    return;
  }
  restart(game);
  state.selected = firstEmptyCell(game);
  state.hint = null;
  state.chargedHint = null;
  state.timer.reset();
  // A hidden tab gets its clock from visibilitychange, as everywhere else.
  if (!document.hidden) state.timer.start();
  render();
  scheduleSave();
  announce(t('announce.restarted'));
  boardView.focusCell(state.selected);
}

/* ------------------------------------------------------------------ */
/* Moves                                                               */
/* ------------------------------------------------------------------ */

/**
 * Move focus to a cell, but only from somewhere it belongs to the board.
 *
 * The roving tabindex wants the focused cell and the selected one to agree, and
 * a screen-reader player arrowing the grid needs focus to follow. But Undo,
 * Redo and Hint are buttons someone presses several times in a row, and pulling
 * focus out of one after the first press left the second Enter going to the
 * board instead of the button.
 */
function focusBoardCell(index) {
  const active = document.activeElement;
  if (!active || active === document.body || el.board.contains(active)) {
    boardView.focusCell(index);
  }
}

function select(index) {
  if (index < 0 || index >= CELLS) return;
  state.selected = index;
  state.interacted = true;
  render();
  boardView.focusCell(index);
}

/**
 * Whether the digit standing in the selected cell is protected, which is what
 * the lock setting decides: a cell already right takes no further edits.
 */
const selectedIsLocked = (game) => state.settings.lockCorrect && isCorrect(game, state.selected);

function enterDigit(digit, { asNote = state.notesMode } = {}) {
  const game = state.game;
  if (!game || state.solved || state.paused || state.selected === null) return;
  const cell = state.selected;
  if (isGiven(game, cell)) {
    announce(t('announce.given'));
    return;
  }
  if (selectedIsLocked(game)) {
    // Reached from the keyboard, where the darkened keys and the settled cell
    // are the only other thing saying why nothing happened.
    toast(t('toast.locked'));
    return;
  }
  state.interacted = true;

  if (asNote) {
    if (game.values[cell]) return; // a filled cell has no pencil marks
    const move = toggleNote(game, cell, digit);
    if (move) {
      state.hint = null;
      sfx('note');
      announce(
        t(game.notes[cell] & (1 << (digit - 1)) ? 'announce.pencilIn' : 'announce.pencilOut', {
          digit,
          cell: cellName(cell),
        }),
      );
    }
  } else {
    // Tapping the digit already there clears it: the fastest way to fix a
    // wrong entry is the same key that made it.
    if (game.values[cell] === digit) {
      clearCell(game, cell);
      state.hint = null;
      sfx('erase');
      announce(t('announce.cleared', { cell: cellName(cell) }));
    } else {
      const move = setValue(game, cell, digit, { autoClearNotes: state.settings.autoClearNotes });
      if (!move) return;
      state.hint = null;
      const isWrong = game.solution[cell] !== digit;
      if (isWrong && state.settings.checkAsYouGo) {
        recordMistake(game);
        sfx('wrong');
        announce(t('announce.wrong', { digit, cell: cellName(cell) }));
      } else {
        sfx('place');
        announce(t('announce.placed', { digit, cell: cellName(cell) }));
      }
    }
  }

  afterMove();
}

function eraseSelected() {
  const game = state.game;
  if (!game || state.solved || state.paused || state.selected === null) return;
  if (isGiven(game, state.selected)) return;
  if (selectedIsLocked(game)) {
    toast(t('toast.locked'));
    return;
  }
  state.interacted = true;
  if (clearCell(game, state.selected)) {
    state.hint = null;
    sfx('erase');
    announce(t('announce.cleared', { cell: cellName(state.selected) }));
    afterMove();
  }
}

function stepHistory(direction) {
  const game = state.game;
  // A finished puzzle is settled: its time is recorded and its save cleared, so
  // rewinding into it would leave a solved game with a stopped clock.
  if (!game || state.paused || state.solved) return;
  const move = direction === 'undo' ? undo(game) : redo(game);
  if (!move) return;
  state.interacted = true;
  state.hint = null;
  // Land the cursor on what changed, so the effect of an undo is visible
  // without hunting for it.
  const touched = direction === 'undo' ? move.before : move.after;
  if (touched.length) state.selected = touched[0].i;
  announce(direction === 'undo' ? t('announce.undone') : t('announce.redone'));
  afterMove();
  focusBoardCell(state.selected);
}

/** Everything that has to happen after the board changes. */
function afterMove() {
  // The position has moved on, so the next hint is a new one to account for.
  state.chargedHint = null;
  render();
  scheduleSave();
  if (!state.solved && isSolved(state.game)) finishGame();
}

/* ------------------------------------------------------------------ */
/* Hints                                                               */
/* ------------------------------------------------------------------ */

/**
 * Identifies one deduction, so the same hint asked for twice is not counted
 * twice. Cleared by any move, since the position it described has changed.
 */
const stepKey = (step) => (step ? `${step.technique}:${step.target}:${step.digit}` : null);

function showHint() {
  const game = state.game;
  if (!game || state.solved || isVeiled()) return;
  state.interacted = true;
  const hint = nextHint(game);
  // Reading a hint is using one. It names the digit and the cell, so a player
  // who then types the answer themselves has still been told it, and counting
  // only the ones applied reported "no hints" for a puzzle solved from them.
  const key = hint.kind === 'step' ? stepKey(hint.step) : null;
  if (key && key !== state.chargedHint) {
    game.hintsUsed++;
    state.chargedHint = key;
  }
  state.hint = hint;
  if (hint.kind === 'mistake' && hint.cells.length) state.selected = hint.cells[0];
  if (hint.kind === 'step' && hint.step.placements[0]) {
    state.selected = hint.step.placements[0].cell;
  }
  render();
  sfx('hint');
  announce(hint.message);
  focusBoardCell(state.selected);
}

/** Carry out the deduction the hint card is describing. */
function applyHint() {
  const hint = state.hint;
  const game = state.game;
  if (!game || state.solved || isVeiled() || hint?.kind !== 'step') return;

  for (const { cell, digit } of hint.step.placements) {
    setValue(game, cell, digit, { autoClearNotes: state.settings.autoClearNotes });
    state.selected = cell;
  }
  if (hint.step.eliminations.length) {
    applyEliminations(game, hint.step.eliminations);
  }
  state.hint = null;

  if (hint.step.placements.length) {
    sfx('place');
    announce(
      t('announce.placedHint', {
        digit: hint.step.placements[0].digit,
        cell: cellName(hint.step.placements[0].cell),
      }),
    );
  } else {
    // An elimination only shows on the board where there were pencil marks to
    // rub out, so with none the card would simply vanish and look like a button
    // that did nothing. The deduction is still recorded and still moves the next
    // hint forward, so it is worth saying that out loud.
    const n = hint.step.eliminations.length;
    const message = n === 1 ? t('announce.eliminatedOne') : t('announce.eliminatedMany', { count: n });
    announce(message);
    toast(n === 1 ? t('toast.eliminatedOne') : t('toast.eliminatedMany', { count: n }));
  }
  afterMove();
  boardView.focusCell(state.selected);
}

/**
 * Put the hint card away.
 *
 * Focus goes back to the board because the control that dismissed the card is
 * inside it: leaving focus on a button that has just become display:none strands
 * a keyboard user with no visible focus ring and nothing sensible to Tab from.
 */
function dismissHint() {
  if (!state.hint) return;
  state.hint = null;
  render();
  if (el.hintCard.contains(document.activeElement)) boardView.focusCell(state.selected);
}

/* ------------------------------------------------------------------ */
/* Pause                                                               */
/* ------------------------------------------------------------------ */

function showPauseVeil() {
  showVeil({
    icon: 'pause',
    title: t('veil.paused'),
    button: t('veil.resume'),
    onButton: () => setPaused(false),
  });
  // Focus follows the only live control, so Enter resumes and a screen reader
  // lands on the reason the board has gone quiet.
  el.veilBtn.focus();
}

function setPaused(paused) {
  if (state.solved || state.generating || !state.game) return;
  if (paused === state.paused) return;
  state.paused = paused;
  if (paused) {
    state.timer.pause();
    flushSave();
    showPauseVeil();
    announce(t('announce.paused'));
  } else {
    state.timer.start();
    hideVeil();
    boardView.focusCell(state.selected);
    announce(t('announce.resumed'));
  }
  render();
}

// A backgrounded tab stops getting timer callbacks but keeps its wall clock, so
// the clock is banked on the way out rather than left running unattended.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !state.solved && state.game) {
    state.timer.pause();
    flushSave();
  } else if (!document.hidden && !state.paused && !state.solved && state.game) {
    state.timer.start();
  }
});

window.addEventListener('pagehide', flushSave);

/* ------------------------------------------------------------------ */
/* Finishing                                                           */
/* ------------------------------------------------------------------ */

function finishGame() {
  const game = state.game;
  state.solved = true;
  state.hint = null;
  state.timer.pause();
  game.elapsedMs = state.timer.elapsedMs;

  const flawless = isFlawless(game);
  const previousBest = state.stats.byDifficulty[game.difficulty]?.bestMs ?? null;
  state.stats = recordSolved(state.stats, {
    difficulty: game.difficulty,
    elapsedMs: game.elapsedMs,
    flawless,
    dailyDate: game.daily,
  });
  saveStats(state.stats);
  // Before clearing, not after: a debounced write still in flight would put the
  // finished board straight back and it would be restored as an unfinished game.
  cancelScheduledSaves();
  clearSaveEverywhere();
  if (state.signedIn) pushStats(state.stats);

  const isRecord = previousBest === null || game.elapsedMs < previousBest;
  render();
  showResult({ game, flawless, isRecord });
  sfx('win');
  announce(
    t('announce.solved', { time: formatDuration(game.elapsedMs) }) +
      (isRecord ? t('announce.record') : '') +
      (flawless ? t('announce.flawless') : ''),
  );
}

function showResult({ game, flawless, isRecord }) {
  const spec = DIFFICULTIES[game.difficulty] ?? DIFFICULTIES.medium;
  el.solvedSub.textContent = game.daily
    ? t('solved.subDaily', { difficulty: spec.label, date: formatDate(game.daily) })
    : t('solved.sub', { difficulty: spec.label });

  const streak = game.daily ? dailyStreakOn(state.stats, game.daily) : 0;
  const cells = [
    { label: t('result.time'), value: formatDuration(game.elapsedMs), record: isRecord },
    { label: t('result.hints'), value: String(game.hintsUsed), record: false },
    game.daily
      ? { label: t('result.streak'), value: `${streak}`, record: false }
      : { label: t('result.clean'), value: flawless ? t('result.yes') : t('result.no'), record: flawless },
  ];

  el.resultGrid.innerHTML = '';
  for (const cell of cells) {
    const wrap = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = cell.label;
    const dd = document.createElement('dd');
    dd.textContent = cell.value;
    if (cell.record) dd.className = 'is-record';
    wrap.append(dt, dd);
    el.resultGrid.append(wrap);
  }
  el.solvedDialog.showModal();
}

/* ------------------------------------------------------------------ */
/* Records and settings dialogs                                        */
/* ------------------------------------------------------------------ */

function openStats() {
  el.statsBody.innerHTML = '';
  for (const id of STAT_DIFFICULTIES) {
    const record = state.stats.byDifficulty[id];
    const row = document.createElement('tr');

    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = DIFFICULTIES[id].label;

    const played = document.createElement('td');
    played.textContent = String(record.played);

    const solved = document.createElement('td');
    solved.textContent = String(record.solved);

    const best = document.createElement('td');
    if (record.bestMs) {
      best.textContent = formatDuration(record.bestMs);
    } else {
      best.textContent = '-';
      best.className = 'empty';
    }

    const clean = document.createElement('td');
    clean.textContent = String(record.flawless);

    row.append(name, played, solved, best, clean);
    el.statsBody.append(row);
  }

  const today = localDateKey();
  const streak = dailyStreakOn(state.stats, today);
  const best = state.stats.daily.best;
  el.statsSub.textContent = streak
    ? t('stats.streak', { streak, best })
    : best
      ? t('stats.noStreak', { best })
      : t('stats.startStreak');
  el.statsDialog.showModal();
}

const OPTION_KEYS = [
  'checkAsYouGo',
  'lockCorrect',
  'highlightPeers',
  'highlightSame',
  'autoClearNotes',
  'showRemaining',
  'showTimer',
  'sound',
];

/**
 * The settings dialog's contents. Rebuilt on open and again after a language
 * change, so every row reads in the language just chosen.
 */
function buildSettingsOptions() {
  el.optionList.innerHTML = '';

  // Language first: it changes every other word in this dialog.
  const langRow = document.createElement('div');
  langRow.className = 'option';
  const langText = document.createElement('div');
  langText.className = 'option-text';
  const langName = document.createElement('p');
  langName.className = 'option-name';
  langName.textContent = t('settings.language');
  const langNote = document.createElement('p');
  langNote.className = 'option-note';
  langNote.textContent = t('settings.languageNote');
  langText.append(langName, langNote);

  const langSelect = document.createElement('select');
  langSelect.className = 'option-select';
  langSelect.id = 'language-select';
  langSelect.setAttribute('aria-label', t('settings.language'));
  for (const id of LANGUAGE_IDS) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = id === 'system' ? t('language.system') : LANGUAGE_NAMES[id];
    langSelect.append(option);
  }
  langSelect.value = state.settings.language;
  langSelect.addEventListener('change', () => {
    state.settings.language = langSelect.value;
    saveSettings(state.settings);
    applyLanguage();
    // applyLanguage does not rebuild this open dialog; do it here and hand
    // focus back to the replacement select, which the rebuild discarded.
    buildSettingsOptions();
    document.getElementById('language-select')?.focus();
  });
  langRow.append(langText, langSelect);
  el.optionList.append(langRow);

  for (const key of OPTION_KEYS) {
    const row = document.createElement('div');
    row.className = 'option';

    const name = t(`option.${key}.name`);
    const text = document.createElement('div');
    text.className = 'option-text';
    const nameEl = document.createElement('p');
    nameEl.className = 'option-name';
    nameEl.textContent = name;
    const note = document.createElement('p');
    note.className = 'option-note';
    note.textContent = t(`option.${key}.note`);
    text.append(nameEl, note);

    const label = document.createElement('label');
    label.className = 'switch';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!state.settings[key];
    input.setAttribute('aria-label', name);
    const track = document.createElement('span');
    track.className = 'switch-track';
    label.append(input, track);

    input.addEventListener('change', () => {
      state.settings[key] = input.checked;
      saveSettings(state.settings);
      render();
      // Switching sounds back on answers with a note, so the effect is heard
      // right there rather than only on the next move.
      if (key === 'sound' && input.checked) sfx('note');
    });

    row.append(text, label);
    el.optionList.append(row);
  }
}

function openSettings() {
  buildSettingsOptions();
  el.settingsDialog.showModal();
}

/* ------------------------------------------------------------------ */
/* Account                                                             */
/* ------------------------------------------------------------------ */

function renderAccount() {
  // With puter.js's <puter-user-menu> in the top bar, that is the account
  // button, and this one stands down.
  if (!account.isAvailable() || userMenu) {
    el.accountBtn.hidden = true;
    return;
  }
  el.accountBtn.hidden = false;
  const hosted = account.isHostedSession();

  if (!state.signedIn) {
    el.accountName.textContent = t('account.signIn');
    el.accountBtn.disabled = false;
    el.accountBtn.title = t('account.signInTitle');
    el.accountBtn.setAttribute('aria-label', t('account.signInAria'));
    return;
  }

  el.accountName.textContent = state.accountName ?? t('account.signedIn');
  // Inside a Puter app the session belongs to the shell around us, so there is
  // no sign-out to offer: the button becomes a label saying who is signed in.
  // https://docs.puter.com/Utils/env/
  el.accountBtn.disabled = hosted;
  const signedInAs = t('account.signedInAs', {
    name: state.accountName ?? t('account.puterAccount'),
  });
  el.accountBtn.title = hosted ? signedInAs : t('account.signOut');
  el.accountBtn.setAttribute('aria-label', hosted ? signedInAs : t('account.signOut'));
}

async function onAccountClick() {
  if (!account.isAvailable() || account.isHostedSession()) return;

  if (!state.signedIn) {
    const ok = await account.signIn();
    if (!ok) return;
    await followSignIn();
    return;
  }

  await requestSignOut();
}

/**
 * A session has just begun, from this app's button or from <puter-user-menu>:
 * reconcile with the account and say what happened.
 */
async function followSignIn() {
  await refreshAccount();
  if (!state.signedIn) return;
  const adopted = await syncEverything({ adoptCloudGame: !state.interacted });
  toast(adopted ? t('toast.signedInAdopted') : t('toast.signedIn'));
}

/**
 * Sign out, once the player has confirmed it. Also what a click on Sign out in
 * <puter-user-menu> runs, in place of the element's own immediate sign-out.
 */
async function requestSignOut() {
  const ok = await confirmAction({
    title: t('confirm.signOutTitle'),
    body: t('confirm.signOutBody'),
    confirmLabel: t('confirm.signOutYes'),
  });
  if (!ok) return;
  // The account's copy of the puzzle trails the board by a few seconds (see
  // scheduleSave), and after this there is no writing to it. Bring it up to
  // date first, so the puzzle picked up on another device is this one.
  if (state.signedIn && state.game && !state.solved) {
    state.game.elapsedMs = state.timer.elapsedMs;
    await pushSavedGame(state.game);
  }
  await account.signOut();
  followSignOut();
}

/** The session has ended, here or in <puter-user-menu>. */
function followSignOut() {
  state.signedIn = false;
  state.accountName = null;
  renderAccount();
  toast(t('toast.signedOut'));
}

/**
 * Where the loaded puter.js has <puter-user-menu>, it takes the account
 * button's place at the end of the top bar (see ui/userMenu.js).
 */
function mountAccountMenu() {
  userMenu = mountUserMenu(el.topbarRight, {
    theme: state.settings.theme,
    signOutGuard: () => requestSignOut,
    onSignIn: followSignIn,
    onSignOut: followSignOut,
  });
}

async function refreshAccount() {
  state.signedIn = await account.isSignedIn();
  const user = state.signedIn ? await account.getUser() : null;
  state.accountName = user?.username ?? null;
  renderAccount();
}

/**
 * Reconcile records and the game in progress with the account.
 * @param {{adoptCloudGame?: boolean}} options When false, a newer cloud game is
 *   left alone, because the player is mid-move and must not have the board
 *   swapped under them.
 * @returns {Promise<boolean>} Whether a board from another device was adopted.
 *   The caller says so, rather than this doing it: the sign-in path has its own
 *   message to show and only one of the two can be the one that is read.
 */
async function syncEverything({ adoptCloudGame = false } = {}) {
  if (!state.signedIn) return false;

  const { stats, synced } = await syncStats(state.stats);
  if (synced) {
    state.stats = stats;
  }

  // Mid-move, the board in front of the player is the newest one there is, so it
  // is pushed rather than reconciled. Without this, signing in while playing
  // mirrored the records but not the puzzle, and the promise that an account
  // carries your unfinished puzzle between devices waited on the next move.
  if (!adoptCloudGame) {
    if (state.game && !state.solved) await pushSavedGame(state.game);
    return false;
  }
  if (state.solved) return false;
  // An untouched board is not a game to protect. A freshly dealt puzzle is saved
  // the moment it appears, so its timestamp always beat the unfinished game left
  // on another device, which was then never picked up and was overwritten in the
  // account instead. Offered as "no local game", the account's game wins.
  const { game, source } = await syncSavedGame(hasProgress(state.game) ? state.game : null);
  if (source === 'cloud' && game && !state.interacted) {
    adoptGame(game);
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Keyboard                                                            */
/* ------------------------------------------------------------------ */

const ARROWS = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

/**
 * The digit a key press asks for, or 0.
 *
 * `event.key` is what the layout produced and comes first, so a keyboard that
 * puts digits somewhere unusual is still obeyed. But it is not enough on its
 * own, because a shifted number row does not produce a digit at all: on a US or
 * UK layout Shift+3 arrives as "#", which left the documented Shift+digit
 * pencil mark doing nothing, and on AZERTY the number row needs Shift for the
 * digits, so its unshifted "&" meant those players could not type a digit at
 * all. The physical key fills both gaps. Only the number row, though: a Numpad
 * code arrives as End or ArrowDown with NumLock off, and those keys have their
 * own jobs on the board.
 */
function digitPressed(event) {
  if (event.key >= '1' && event.key <= '9' && event.key.length === 1) return Number(event.key);
  return /^Digit[1-9]$/.test(event.code ?? '') ? Number(event.code.slice(5)) : 0;
}

function moveSelection(dRow, dCol) {
  const current = state.selected ?? 40;
  const row = Math.min(SIZE - 1, Math.max(0, rowOf(current) + dRow));
  const col = Math.min(SIZE - 1, Math.max(0, colOf(current) + dCol));
  select(row * SIZE + col);
}

document.addEventListener('keydown', (event) => {
  // Leave the platform's own handling alone inside dialogs and form controls.
  if (document.querySelector('dialog[open]')) return;
  // Keys in the account menu are its own; they arrive here as the element's.
  if (inUserMenu(event.target)) return;
  const tag = event.target?.tagName;
  if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;

  // A veiled board is not there to be read or written, so the only key that does
  // anything is the one that brings a paused one back.
  if (isVeiled()) {
    if (state.paused && (event.key === 'p' || event.key === 'P')) {
      event.preventDefault();
      setPaused(false);
    }
    return;
  }

  const mod = event.ctrlKey || event.metaKey;

  if (mod && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    stepHistory(event.shiftKey ? 'redo' : 'undo');
    return;
  }
  if (mod && event.key.toLowerCase() === 'y') {
    event.preventDefault();
    stepHistory('redo');
    return;
  }
  if (mod) return; // leave every other shortcut to the browser

  if (ARROWS[event.key]) {
    event.preventDefault();
    moveSelection(...ARROWS[event.key]);
    return;
  }

  const digit = digitPressed(event);
  if (digit) {
    event.preventDefault();
    // Shift writes to the other mode, so a pencil mark never needs a round
    // trip through the Notes toggle.
    enterDigit(digit, { asNote: event.shiftKey ? !state.notesMode : state.notesMode });
    return;
  }

  // The same layout problem as the digits: the unshifted "0" key does not report
  // "0" on every keyboard, so the physical key is accepted as well.
  if (event.key === '0' || event.code === 'Digit0') {
    event.preventDefault();
    eraseSelected();
    return;
  }

  switch (event.key) {
    case 'Backspace':
    case 'Delete':
      event.preventDefault();
      eraseSelected();
      break;
    case 'n':
    case 'N':
      event.preventDefault();
      toggleNotesMode();
      break;
    case 'a':
    case 'A':
      event.preventDefault();
      fillAllNotes();
      break;
    case 's':
    case 'S':
      event.preventDefault();
      fillAllSingles();
      break;
    case 'f':
    case 'F':
      event.preventDefault();
      fillSelectedNotes();
      break;
    case 'h':
    case 'H':
      event.preventDefault();
      showHint();
      break;
    case 'p':
    case 'P':
      event.preventDefault();
      setPaused(!state.paused);
      break;
    case 'Escape':
      dismissHint();
      break;
    case 'Home':
      event.preventDefault();
      select(rowOf(state.selected ?? 0) * SIZE);
      break;
    case 'End':
      event.preventDefault();
      select(rowOf(state.selected ?? 0) * SIZE + SIZE - 1);
      break;
    default:
      break;
  }
});

function toggleNotesMode() {
  state.notesMode = !state.notesMode;
  render();
  announce(state.notesMode ? t('announce.notesOn') : t('announce.notesOff'));
}

/** One-touch pencil marks: rewrite every empty cell's candidates at once. */
function fillAllNotes() {
  const game = state.game;
  if (!game || state.solved || isVeiled()) return;
  state.interacted = true;
  const move = fillNotes(game);
  if (!move) {
    // Every cell already held exactly these marks; the button saying so beats
    // looking like it did nothing.
    toast(t('toast.notesCurrent'));
    return;
  }
  state.hint = null;
  sfx('note');
  announce(t('announce.notesFilled', { count: move.before.length }));
  afterMove();
}

/**
 * Fill in every empty cell whose pencil marks hold exactly one digit.
 *
 * The digits go down as the marks say them, without consulting the board or
 * the solution: a lone mark can be wrong, and a wrong one is then accounted
 * exactly like a typed wrong digit — counted, announced and drawn in red only
 * when "check as I go" is on.
 */
function fillAllSingles() {
  const game = state.game;
  if (!game || state.solved || isVeiled()) return;
  state.interacted = true;
  const move = fillSingles(game, { autoClearNotes: state.settings.autoClearNotes });
  if (!move) {
    toast(t('toast.noSingles'));
    return;
  }
  state.hint = null;
  const filled = move.after.filter((c) => game.values[c.i] !== 0);
  let wrong = 0;
  if (state.settings.checkAsYouGo) {
    for (const c of filled) {
      if (!isCorrect(game, c.i)) {
        recordMistake(game);
        wrong++;
      }
    }
  }
  sfx(wrong ? 'wrong' : 'place');
  announce(
    wrong
      ? t('announce.singlesFilledWrong', { count: filled.length, wrong })
      : t('announce.singlesFilled', { count: filled.length }),
  );
  afterMove();
}

/** One-touch pencil marks for the selected cell only. */
function fillSelectedNotes() {
  const game = state.game;
  if (!game || state.solved || isVeiled()) return;
  if (state.selected === null) return;
  const cell = state.selected;
  if (isGiven(game, cell) || game.values[cell]) return;
  state.interacted = true;
  const move = fillCellNotes(game, cell);
  if (!move) {
    toast(t('toast.cellNotesCurrent'));
    return;
  }
  state.hint = null;
  sfx('note');
  announce(t('announce.cellNotesFilled', { cell: cellName(cell) }));
  afterMove();
}

/* ------------------------------------------------------------------ */
/* Wiring                                                              */
/* ------------------------------------------------------------------ */

function wire() {
  el.undoBtn.addEventListener('click', () => stepHistory('undo'));
  el.redoBtn.addEventListener('click', () => stepHistory('redo'));
  el.eraseBtn.addEventListener('click', eraseSelected);
  el.notesBtn.addEventListener('click', toggleNotesMode);
  el.fillCellNotesBtn.addEventListener('click', fillSelectedNotes);
  el.autoNotesBtn.addEventListener('click', fillAllNotes);
  el.fillSinglesBtn.addEventListener('click', fillAllSingles);
  el.hintBtn.addEventListener('click', showHint);
  el.hintApply.addEventListener('click', applyHint);
  el.hintClose.addEventListener('click', dismissHint);
  el.pauseBtn.addEventListener('click', () => setPaused(!state.paused));

  el.newGameBtn.addEventListener('click', () =>
    confirmNewPuzzle(() => startPuzzle({ difficulty: state.nextDifficulty })),
  );
  el.restartBtn.addEventListener('click', restartPuzzle);
  el.dailyBtn.addEventListener('click', () => {
    const today = localDateKey();
    // The daily is the same board every time it is built, by design. Rebuilding
    // the one already in play would discard the player's progress on it and hand
    // back the identical grid, so the button says so instead.
    if (state.game?.daily === today && !state.solved) {
      toast(t('toast.alreadyDaily'));
      return;
    }
    confirmNewPuzzle(() => startPuzzle({ difficulty: 'medium', daily: today }));
  });

  el.difficultySelect.addEventListener('change', () => {
    const value = el.difficultySelect.value;
    if (!isDifficulty(value)) return;
    state.nextDifficulty = value;
    el.controlsHint.textContent = DIFFICULTIES[value].blurb;
  });

  el.statsBtn.addEventListener('click', openStats);
  el.statsClose.addEventListener('click', () => el.statsDialog.close());
  el.statsReset.addEventListener('click', async () => {
    // One modal at a time, so the records go away while the question is asked.
    el.statsDialog.close();
    const ok = await confirmAction({
      title: t('confirm.resetTitle'),
      body: t('confirm.resetBody'),
      confirmLabel: t('confirm.resetYes'),
    });
    if (ok) {
      state.stats = emptyStats();
      saveStats(state.stats);
      if (state.signedIn) await pushStats(state.stats);
      announce(t('announce.recordsReset'));
    }
    // Either way, back to the records: cancelling should not cost the player the
    // dialog they were reading, and after a reset the emptied table is the
    // clearest confirmation there is. A toast would sit behind the backdrop.
    openStats();
  });

  el.settingsBtn.addEventListener('click', openSettings);
  el.settingsClose.addEventListener('click', () => el.settingsDialog.close());

  el.solvedNew.addEventListener('click', () => {
    el.solvedDialog.close();
    startPuzzle({ difficulty: state.nextDifficulty });
  });
  el.solvedClose.addEventListener('click', () => el.solvedDialog.close());

  el.accountBtn.addEventListener('click', onAccountClick);
}

function buildDifficultySelect() {
  // Rebuilt on a language change too, so the options are re-read rather than
  // appended a second time.
  el.difficultySelect.innerHTML = '';
  for (const id of DIFFICULTY_IDS) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = DIFFICULTIES[id].label;
    el.difficultySelect.append(option);
  }
  el.difficultySelect.value = state.nextDifficulty;
  el.controlsHint.textContent = DIFFICULTIES[state.nextDifficulty].blurb;
}

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */

async function main() {
  mountIcons();
  applyTheme();
  // Words before the first board: static markup, title and the difficulty
  // select all read in the resolved language from the first paint.
  setLocale(resolveLocale(state.settings.language));
  document.documentElement.lang = getLocale();
  document.title = t('app.title');
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('app.description'));
  applyStaticI18n();

  boardView = createBoardView(el.board, { onSelect: select });
  keypad = createKeypad(el.keypad, { onDigit: (digit) => enterDigit(digit) });

  buildDifficultySelect();
  wire();
  mountAccountMenu();
  renderAccount();

  const saved = loadSavedGame();
  if (saved) {
    state.nextDifficulty = isDifficulty(saved.difficulty) ? saved.difficulty : 'medium';
    el.difficultySelect.value = state.nextDifficulty;
    el.controlsHint.textContent = DIFFICULTIES[state.nextDifficulty].blurb;
    saved.givens = countGivens(saved);
    adoptGame(saved);
    toast(t('toast.restored'));
  } else {
    await startPuzzle({ difficulty: state.nextDifficulty });
  }

  // One interval for the clock; the board redraws only when it changes. Started
  // before the account work below, which is two network round trips: behind
  // them, a slow connection left the clock frozen on a board already in play.
  setInterval(() => {
    if (state.game && !state.paused && !state.solved && !document.hidden) renderClock();
  }, 500);

  // The account is a bonus, so it is resolved after the board is playable and
  // never blocks it.
  await refreshAccount();
  if (await syncEverything({ adoptCloudGame: !state.interacted })) {
    toast(t('toast.cloudRestored'));
  }
  render();
}

main();

// Pure backgammon rules shared between the API engine
// (api/src/games/backgammon.ts) and the app (app/src/lib/backgammon.ts). No
// server or UI dependencies — the same code rolls the dice, validates a move
// and computes the next state on both sides, so the server never trusts a move
// the client sends.
//
// The board is the absolute, server-side orientation: 24 points numbered
// 1..24 stored at indices 0..23. Player 0 ("Light") occupies the bottom of the
// board and moves from point 24 down toward point 1, bearing off past point 1.
// Player 1 ("Dark") occupies the top and moves from point 1 up toward point 24,
// bearing off past point 24. A point holds the owner and how many of that
// player's checkers sit on it. The bar and the off tray are tracked per player.
//
// Dice live in the state: rolling always happens here (client and server use
// the same function), doubles produce four moves, and a turn passes to the
// opponent automatically once no legal move remains. Because the server owns
// the state, the client never rolls its own online dice — it reads them back
// from the broadcast state.

export type BackgammonOwner = 0 | 1;

export interface BackgammonPoint {
  owner: BackgammonOwner;
  count: number;
}

export type BackgammonCell = BackgammonPoint | null;
export type BackgammonBoard = BackgammonCell[];

export type BackgammonBar = [number, number];
export type BackgammonOff = [number, number];

export const POINT_COUNT = 24;
export const CHECKERS_PER_PLAYER = 15;

// Sentinel "positions" used by moves. `from` may be the bar; `to` may be off.
export const BAR = -1;
export const OFF = -2;

export interface BackgammonMove {
  from: number;
  to: number;
  die: number;
  // The player who made the move, stamped by `applyMove` (and by moves built in
  // `singleMoves`) so clients can tell whose checker travelled.
  owner: BackgammonOwner;
}

export interface BackgammonState {
  board: BackgammonBoard;
  bar: BackgammonBar;
  off: BackgammonOff;
  currentPlayerIndex: BackgammonOwner;
  dice: number[];
  lastMove: BackgammonMove | null;
}

export interface GameOverResult {
  winnerIndex: BackgammonOwner | null;
  isDraw: boolean;
}

export function otherOwner(owner: BackgammonOwner): BackgammonOwner {
  return owner === 0 ? 1 : 0;
}

export function rowOf(index: number): number {
  return Math.floor(index / 12);
}

export function colOf(index: number): number {
  return index % 12;
}

// The home board is the quadrant a player bears off from.
export function isHome(index: number, owner: BackgammonOwner): boolean {
  if (index < 0 || index >= POINT_COUNT) return false;
  return owner === 0 ? index <= 5 : index >= 18;
}

// A player's checkers all sit in the home board with none on the bar.
export function allInHome(
  board: BackgammonBoard,
  bar: BackgammonBar,
  owner: BackgammonOwner
): boolean {
  if (bar[owner] > 0) return false;
  for (let i = 0; i < POINT_COUNT; i++) {
    const point = board[i];
    if (point && point.owner === owner && !isHome(i, owner)) return false;
  }
  return true;
}

// A point can be entered/landed on when it is empty, holds the mover's own
// checkers, or holds a single enemy blot (which is hit).
export function canLand(
  board: BackgammonBoard,
  index: number,
  owner: BackgammonOwner
): boolean {
  if (index < 0 || index >= POINT_COUNT) return false;
  const point = board[index];
  return !point || point.owner === owner || point.count === 1;
}

function removeOne(board: BackgammonBoard, index: number): void {
  const point = board[index];
  if (!point) return;
  if (point.count <= 1) board[index] = null;
  else board[index] = { owner: point.owner, count: point.count - 1 };
}

function addOne(board: BackgammonBoard, index: number, owner: BackgammonOwner): void {
  const point = board[index];
  if (!point) board[index] = { owner, count: 1 };
  else board[index] = { owner: point.owner, count: point.count + 1 };
}

// Where a checker enters from the bar. Light enters in its opponent's home
// quadrant (points 19..24) counting back from the edge; Dark enters at 1..6.
export function entryIndex(owner: BackgammonOwner, die: number): number {
  return owner === 0 ? POINT_COUNT - die : die - 1;
}

// Whether a die can bear a checker off from `index`. Exact rolls always work;
// a larger roll only works when no checker sits on a point further from the
// edge (the "higher" point for Light, the "lower" point for Dark).
export function canBearOffFrom(
  board: BackgammonBoard,
  owner: BackgammonOwner,
  index: number,
  die: number
): boolean {
  if (!isHome(index, owner)) return false;
  if (owner === 0) {
    const needed = index + 1;
    if (die < needed) return false;
    if (die === needed) return true;
    for (let j = index + 1; j <= 5; j++) {
      const point = board[j];
      if (point && point.owner === owner) return false;
    }
    return true;
  }
  const needed = POINT_COUNT - index;
  if (die < needed) return false;
  if (die === needed) return true;
  for (let j = 18; j < index; j++) {
    const point = board[j];
    if (point && point.owner === owner) return false;
  }
  return true;
}

// Every legal single-die move for `die` in this position. Only bar-entry moves
// are returned while checkers sit on the bar; otherwise normal moves and, when
// all checkers are home, bear-offs.
export function singleMoves(
  board: BackgammonBoard,
  bar: BackgammonBar,
  owner: BackgammonOwner,
  die: number
): BackgammonMove[] {
  const moves: BackgammonMove[] = [];

  if (bar[owner] > 0) {
    const entry = entryIndex(owner, die);
    if (canLand(board, entry, owner)) moves.push({ from: BAR, to: entry, die, owner });
    return moves;
  }

  const canBear = allInHome(board, bar, owner);
  for (let i = 0; i < POINT_COUNT; i++) {
    const point = board[i];
    if (!point || point.owner !== owner) continue;

    const dest = owner === 0 ? i - die : i + die;
    if (dest >= 0 && dest < POINT_COUNT) {
      if (canLand(board, dest, owner)) moves.push({ from: i, to: dest, die, owner });
    } else if (canBear && canBearOffFrom(board, owner, i, die)) {
      moves.push({ from: i, to: OFF, die, owner });
    }
  }
  return moves;
}

function removeOneValue(dice: number[], die: number): number[] {
  const at = dice.indexOf(die);
  if (at < 0) return dice.slice();
  return [...dice.slice(0, at), ...dice.slice(at + 1)];
}

interface ApplyToBoardResult {
  board: BackgammonBoard;
  bar: BackgammonBar;
}

// Applies one move to a board copy, handling bar entry, hitting a blot and
// bearing off. Bearing off simply removes the checker from the board.
export function applyToBoard(
  board: BackgammonBoard,
  bar: BackgammonBar,
  owner: BackgammonOwner,
  move: BackgammonMove
): ApplyToBoardResult {
  const nextBoard = board.slice();
  const nextBar: BackgammonBar = [bar[0], bar[1]];

  if (move.from === BAR) nextBar[owner] -= 1;
  else removeOne(nextBoard, move.from);

  if (move.to !== OFF) {
    const dest = nextBoard[move.to];
    if (dest && dest.owner !== owner) {
      // Hit a blot: it goes to the opponent's bar.
      nextBar[dest.owner] += 1;
      nextBoard[move.to] = { owner, count: 1 };
    } else {
      addOne(nextBoard, move.to, owner);
    }
  }

  return { board: nextBoard, bar: nextBar };
}

function boardKey(board: BackgammonBoard, bar: BackgammonBar, dice: number[]): string {
  let key = "";
  for (let i = 0; i < POINT_COUNT; i++) {
    const point = board[i];
    key += point ? `${point.owner}${point.count.toString(36)}` : "_";
  }
  return `${key}|${bar[0]},${bar[1]}|${[...dice].sort((a, b) => a - b).join("")}`;
}

// The maximum number of the remaining dice that can still be played, found by
// exploring every order. Bounded by four dice, with memoization keyed on the
// board, bar and remaining dice so the search stays cheap.
function maxUsable(
  board: BackgammonBoard,
  bar: BackgammonBar,
  owner: BackgammonOwner,
  dice: number[],
  memo: Map<string, number>
): number {
  if (dice.length === 0) return 0;
  const key = boardKey(board, bar, dice);
  const cached = memo.get(key);
  if (cached !== undefined) return cached;

  let best = 0;
  const tried = new Set<number>();
  for (let i = 0; i < dice.length; i++) {
    const die = dice[i];
    if (tried.has(die)) continue;
    tried.add(die);
    for (const move of singleMoves(board, bar, owner, die)) {
      const applied = applyToBoard(board, bar, owner, move);
      const rest = removeOneValue(dice, die);
      const used = 1 + maxUsable(applied.board, applied.bar, owner, rest, memo);
      if (used > best) best = used;
      if (best === dice.length) break;
    }
    if (best === dice.length) break;
  }

  memo.set(key, best);
  return best;
}

// Every legal first move for the side to move. Honours the standard rules: a
// player must use as many dice as possible, and when only one of two different
// dice can be played the higher one must be used.
export function legalMoves(state: BackgammonState): BackgammonMove[] {
  const { board, bar, currentPlayerIndex: owner, dice } = state;
  if (dice.length === 0) return [];

  const memo = new Map<string, number>();
  const total = maxUsable(board, bar, owner, dice, memo);
  if (total === 0) return [];

  const values = [...new Set(dice)];
  const result: BackgammonMove[] = [];
  const seen = new Set<string>();

  for (const die of values) {
    for (const move of singleMoves(board, bar, owner, die)) {
      const applied = applyToBoard(board, bar, owner, move);
      const rest = removeOneValue(dice, die);
      const used = 1 + maxUsable(applied.board, applied.bar, owner, rest, memo);
      if (used !== total) continue;
      const key = `${move.from}:${move.to}:${move.die}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(move);
    }
  }

  // If exactly one die can be played and both numbers are individually
  // playable, the higher number is compulsory.
  if (total === 1 && values.length > 1) {
    const highest = result.reduce((max, move) => Math.max(max, move.die), 0);
    return result.filter((move) => move.die === highest);
  }

  return result;
}

export function hasLegalMove(state: BackgammonState): boolean {
  return legalMoves(state).length > 0;
}

// Legal moves whose origin is `from` (a point index or BAR).
export function movesFrom(state: BackgammonState, from: number): BackgammonMove[] {
  return legalMoves(state).filter((move) => move.from === from);
}

// Origins (points or BAR) that currently have at least one legal move.
export function playableSources(state: BackgammonState): number[] {
  const sources = new Set<number>();
  for (const move of legalMoves(state)) sources.add(move.from);
  return [...sources];
}

export function rollDice(): number[] {
  const first = 1 + Math.floor(Math.random() * 6);
  const second = 1 + Math.floor(Math.random() * 6);
  // Doubles are played as four moves of the same value.
  return first === second ? [first, first, first, first] : [first, second];
}

// Rolls for `player` and, if they cannot move, passes to the opponent with a
// fresh roll until someone can play. Guarantees the returned state is one that
// the side to move can actually act on.
function beginTurn(state: BackgammonState, player: BackgammonOwner): BackgammonState {
  let current = player;
  for (let guard = 0; guard < 64; guard++) {
    const candidate: BackgammonState = {
      ...state,
      currentPlayerIndex: current,
      dice: rollDice(),
    };
    if (legalMoves(candidate).length > 0) return candidate;
    current = otherOwner(current);
  }
  return { ...state, currentPlayerIndex: current, dice: [] };
}

// The standard starting position. Light bears off at the bottom-right, Dark at
// the top-right; each side starts with 15 checkers.
export function createInitialBoard(): BackgammonBoard {
  const board: BackgammonBoard = Array.from({ length: POINT_COUNT }, () => null);
  board[23] = { owner: 0, count: 2 }; // point 24
  board[12] = { owner: 0, count: 5 }; // point 13
  board[7] = { owner: 0, count: 3 }; // point 8
  board[5] = { owner: 0, count: 5 }; // point 6
  board[0] = { owner: 1, count: 2 }; // point 1
  board[11] = { owner: 1, count: 5 }; // point 12
  board[16] = { owner: 1, count: 3 }; // point 17
  board[18] = { owner: 1, count: 5 }; // point 19
  return board;
}

export function createInitialState(): BackgammonState {
  const base: BackgammonState = {
    board: createInitialBoard(),
    bar: [0, 0],
    off: [0, 0],
    currentPlayerIndex: 0,
    dice: [],
    lastMove: null,
  };
  return beginTurn(base, 0);
}

function moveCaptures(
  board: BackgammonBoard,
  owner: BackgammonOwner,
  move: BackgammonMove
): boolean {
  if (move.to === OFF) return false;
  const dest = board[move.to];
  return Boolean(dest && dest.owner !== owner);
}

// Applies a validated move to a state copy. Ends the turn (and rolls for the
// opponent) automatically once the dice run out or no move remains.
export function applyMove(
  state: BackgammonState,
  move: BackgammonMove
): BackgammonState {
  const owner = state.currentPlayerIndex;
  const applied = applyToBoard(state.board, state.bar, owner, move);
  const off: BackgammonOff = [state.off[0], state.off[1]];
  if (move.to === OFF) off[owner] += 1;

  const afterMove: BackgammonState = {
    board: applied.board,
    bar: applied.bar,
    off,
    currentPlayerIndex: owner,
    dice: removeOneValue(state.dice, move.die),
    lastMove: { ...move, owner },
  };

  // Bearing off the last checker wins immediately, even mid-turn.
  if (off[owner] >= CHECKERS_PER_PLAYER) {
    return { ...afterMove, dice: [] };
  }

  if (afterMove.dice.length === 0 || legalMoves(afterMove).length === 0) {
    return beginTurn({ ...afterMove, dice: [] }, otherOwner(owner));
  }

  return afterMove;
}

// Validates an inbound move against the pure board rules and the current dice.
export function validateMove(
  state: BackgammonState,
  move: BackgammonMove,
  playerIndex: number
): boolean {
  if (state.currentPlayerIndex !== playerIndex) return false;
  if (!move) return false;
  const { from, to, die } = move;
  if (!Number.isInteger(from) || !Number.isInteger(to) || !Number.isInteger(die)) {
    return false;
  }
  if (die < 1 || die > 6) return false;
  return legalMoves(state).some(
    (legal) => legal.from === from && legal.to === to && legal.die === die
  );
}

// How many dice a move actually consumes. Used by the UI to explain a hit.
export function isCapture(state: BackgammonState, move: BackgammonMove): boolean {
  return moveCaptures(state.board, state.currentPlayerIndex, move);
}

export function checkOutcome(state: BackgammonState): GameOverResult | null {
  if (state.off[0] >= CHECKERS_PER_PLAYER) {
    return { winnerIndex: 0, isDraw: false };
  }
  if (state.off[1] >= CHECKERS_PER_PLAYER) {
    return { winnerIndex: 1, isDraw: false };
  }
  return null;
}

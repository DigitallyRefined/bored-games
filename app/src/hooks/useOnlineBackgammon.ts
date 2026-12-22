import { useCallback, useSyncExternalStore } from "react";

import { gameSocket } from "@/lib/websocket";
import * as core from "@/lib/backgammon";
import type {
  BackgammonBar,
  BackgammonBoard,
  BackgammonMove,
  BackgammonOff,
  BackgammonOwner,
} from "@/lib/backgammon";
import type { ClientMessage, ServerMessage } from "@/lib/protocol";

export type OnlinePhase =
  | "idle"
  | "waiting"
  | "playing"
  | "gameOver"
  | "error";

export interface OnlinePlayer {
  userId: string;
  username: string;
  playerIndex: number;
  symbol: string;
}

export interface OnlineBackgammon {
  phase: OnlinePhase;
  roomId: string | null;
  code: string | null;
  playerIndex: number | null;
  symbol: string | null;
  board: BackgammonBoard;
  bar: BackgammonBar;
  off: BackgammonOff;
  currentPlayerIndex: number | null;
  dice: number[];
  lastMove: BackgammonMove | null;
  isMyTurn: boolean;
  winner: BackgammonOwner | null;
  players: OnlinePlayer[];
  error: string | null;
  statusMessage: string | null;
  waitingCounts: { current: number; required: number } | null;
}

const EMPTY_BOARD: BackgammonBoard = Array.from({ length: core.POINT_COUNT }, () => null);

const initialState: OnlineBackgammon = {
  phase: "idle",
  roomId: null,
  code: null,
  playerIndex: null,
  symbol: null,
  board: EMPTY_BOARD,
  bar: [0, 0],
  off: [0, 0],
  currentPlayerIndex: null,
  dice: [],
  lastMove: null,
  isMyTurn: false,
  winner: null,
  players: [],
  error: null,
  statusMessage: null,
  waitingCounts: null,
};

let state: OnlineBackgammon = initialState;
const listeners = new Set<() => void>();
let pendingAction: ClientMessage | null = null;
let errorTimer: ReturnType<typeof setTimeout> | null = null;

function publish(next: OnlineBackgammon): void {
  state = next;
  listeners.forEach((listener) => listener());
}

function setError(message: string | null): void {
  const hadTimer = errorTimer !== null;
  if (errorTimer) clearTimeout(errorTimer);
  errorTimer = message ? setTimeout(() => closeError(), 5000) : null;
  if (message || hadTimer) {
    publish({ ...state, error: message });
  }
}

function closeError(): void {
  if (errorTimer) {
    clearTimeout(errorTimer);
    errorTimer = null;
  }
  publish({ ...state, error: null });
}

function boardFromServer(gameState: unknown): BackgammonBoard {
  const gs = gameState as { board?: BackgammonBoard } | null;
  return Array.isArray(gs?.board) ? gs.board : EMPTY_BOARD;
}

function pairFromServer<T extends [number, number]>(
  value: unknown,
  fallback: T
): T {
  if (Array.isArray(value) && typeof value[0] === "number" && typeof value[1] === "number") {
    return [value[0], value[1]] as T;
  }
  return fallback;
}

function diceFromServer(gameState: unknown): number[] {
  const gs = gameState as { dice?: number[] } | null;
  if (!Array.isArray(gs?.dice)) return [];
  return gs.dice.filter((value) => typeof value === "number");
}

function indexFromServer(gameState: unknown): number {
  const gs = gameState as { currentPlayerIndex?: number } | null;
  return typeof gs?.currentPlayerIndex === "number" ? gs.currentPlayerIndex : 0;
}

function lastMoveFromServer(gameState: unknown): BackgammonMove | null {
  const gs = gameState as { lastMove?: BackgammonMove | null } | null;
  const move = gs?.lastMove;
  if (
    !move ||
    typeof move.from !== "number" ||
    typeof move.to !== "number" ||
    typeof move.die !== "number"
  ) {
    return null;
  }
  const owner = (typeof move.owner === "number" && (move.owner === 0 || move.owner === 1)
    ? move.owner
    : 0) as BackgammonOwner;
  return { from: move.from, to: move.to, die: move.die, owner };
}

function handleServerMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case "auth_ok": {
      if (gameSocket.getStatus() !== "connected") break;
      if (pendingAction) {
        gameSocket.send(pendingAction);
        pendingAction = null;
      }
      break;
    }
    case "room_created":
    case "room_joined":
      closeError();
      publish({
        ...state,
        phase: "waiting",
        roomId: msg.roomId,
        code: msg.code,
        playerIndex: msg.playerIndex,
        symbol: msg.symbol,
        statusMessage: "Waiting for opponent to join…",
      });
      break;
    case "waiting":
      publish({
        ...state,
        roomId: msg.roomId,
        code: msg.code,
        phase: "waiting",
        statusMessage: "Waiting for opponent to join…",
        waitingCounts: {
          current: msg.currentPlayerCount,
          required: msg.requiredPlayerCount,
        },
      });
      break;
    case "player_joined":
      publish({
        ...state,
        waitingCounts: {
          current: msg.currentPlayerCount,
          required: msg.requiredPlayerCount,
        },
      });
      break;
    case "game_start": {
      const index = indexFromServer(msg.gameState);
      publish({
        ...state,
        phase: "playing",
        roomId: msg.roomId,
        players: msg.players,
        board: boardFromServer(msg.gameState),
        bar: pairFromServer((msg.gameState as any)?.bar, [0, 0]),
        off: pairFromServer((msg.gameState as any)?.off, [0, 0]),
        currentPlayerIndex: index,
        dice: diceFromServer(msg.gameState),
        lastMove: lastMoveFromServer(msg.gameState),
        isMyTurn: index === state.playerIndex,
        statusMessage: null,
        waitingCounts: null,
      });
      break;
    }
    case "opponent_move": {
      if (state.roomId && msg.roomId !== state.roomId) break;
      const index = indexFromServer(msg.gameState);
      publish({
        ...state,
        board: boardFromServer(msg.gameState),
        bar: pairFromServer((msg.gameState as any)?.bar, state.bar),
        off: pairFromServer((msg.gameState as any)?.off, state.off),
        currentPlayerIndex: index,
        dice: diceFromServer(msg.gameState),
        lastMove: lastMoveFromServer(msg.gameState),
        isMyTurn: index === state.playerIndex,
        statusMessage: null,
      });
      break;
    }
    case "game_over": {
      if (state.roomId && msg.roomId !== state.roomId) break;
      const winner =
        !msg.isDraw && msg.winnerIndex !== null
          ? (msg.winnerIndex as BackgammonOwner)
          : null;
      publish({
        ...state,
        phase: "gameOver",
        board: boardFromServer(msg.gameState),
        bar: pairFromServer((msg.gameState as any)?.bar, state.bar),
        off: pairFromServer((msg.gameState as any)?.off, state.off),
        dice: diceFromServer(msg.gameState),
        lastMove: lastMoveFromServer(msg.gameState),
        winner,
        statusMessage: null,
      });
      break;
    }
    case "opponent_disconnected":
      if (state.roomId !== msg.roomId) break;
      publish({
        ...state,
        phase: "error",
        error: "The opponent disconnected. The game is over.",
      });
      break;
    case "error":
      setError(msg.message);
      break;
    case "auth_fail":
      setError(msg.reason);
      break;
    default:
      break;
  }
}

gameSocket.subscribe(handleServerMessage);

function sendWhenAuthed(msg: ClientMessage): void {
  if (!gameSocket.getUserId()) {
    pendingAction = msg;
    gameSocket.connect();
    return;
  }
  gameSocket.send(msg);
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getSnapshot(): OnlineBackgammon {
  return state;
}

export function useOnlineBackgammon() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);

  const createRoom = useCallback((): void => {
    closeError();
    publish({ ...initialState });
    sendWhenAuthed({ type: "create_room", gameType: "backgammon" });
  }, []);

  const joinRoom = useCallback((code: string): void => {
    const normalized = code.trim().toLowerCase();
    if (!normalized) return;
    closeError();
    publish({ ...initialState });
    sendWhenAuthed({ type: "join_room", code: normalized, gameType: "backgammon" });
  }, []);

  const makeMove = useCallback((from: number, to: number, die: number): void => {
    if (!state.roomId) return;
    if (state.phase !== "playing") return;
    if (!state.isMyTurn) return;
    gameSocket.send({
      type: "move",
      roomId: state.roomId,
      moveData: { from, to, die },
    });
  }, []);

  const leaveRoom = useCallback((): void => {
    gameSocket.send({ type: "leave_room" });
    closeError();
    publish({ ...initialState });
  }, []);

  // Both players use the same vertical board orientation; the board is never
  // rotated for the second player.
  return {
    game: snapshot,
    createRoom,
    joinRoom,
    makeMove,
    leaveRoom,
  };
}

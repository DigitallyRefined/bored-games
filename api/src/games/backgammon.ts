import type { GameEngine } from "./types";
import {
  applyMove,
  checkOutcome,
  createInitialState,
  validateMove,
  type BackgammonMove,
  type BackgammonState,
} from "@shared/games/backgammon";

export interface BackgammonMoveData {
  from: number;
  to: number;
  die: number;
}

// Backgammon is driven entirely by the shared rules. The dice are part of the
// server-owned state, so the server rolls them (via the shared state
// transitions) and every client reads the roll back from the broadcast state.
export const backgammonEngine: GameEngine = {
  playerCount: { min: 2, max: 2 },

  createInitialState(_playerCount: number): BackgammonState {
    return createInitialState();
  },

  getPlayerSymbol(playerIndex: number): string {
    return playerIndex === 0 ? "Light" : "Dark";
  },

  validateMove(
    state: BackgammonState,
    moveData: any,
    playerIndex: number
  ): boolean {
    if (state.currentPlayerIndex !== playerIndex) return false;
    const { from, to, die } = (moveData ?? {}) as BackgammonMoveData;
    if (
      typeof from !== "number" ||
      typeof to !== "number" ||
      typeof die !== "number"
    ) {
      return false;
    }
    return validateMove(state, { from, to, die, owner: state.currentPlayerIndex }, playerIndex);
  },

  applyMove(
    state: BackgammonState,
    moveData: BackgammonMoveData,
    _playerIndex: number,
    _playerCount: number
  ): BackgammonState {
    const move: BackgammonMove = {
      from: moveData.from,
      to: moveData.to,
      die: moveData.die,
      owner: state.currentPlayerIndex,
    };
    return applyMove(state, move);
  },

  checkGameOver(state: BackgammonState) {
    return checkOutcome(state);
  },

  getPublicState(state: BackgammonState): BackgammonState {
    return state;
  },
};

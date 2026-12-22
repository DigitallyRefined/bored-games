import { useCallback, useMemo, useState } from "react";

import * as core from "@/lib/backgammon";
import type {
  BackgammonMove,
  BackgammonOwner,
  BackgammonState,
} from "@/lib/backgammon";

// Local two-player backgammon. Both players share the device; the same shared
// rules used online drive the dice, move validation and turn passing here.
export function useBackgammon() {
  const [state, setState] = useState<BackgammonState>(core.createInitialState);
  const [selected, setSelected] = useState<number | null>(null);
  const [winner, setWinner] = useState<BackgammonOwner | null>(null);

  const isGameOver = winner !== null;

  const legal = useMemo(
    () => (isGameOver ? [] : core.legalMoves(state)),
    [state, isGameOver]
  );

  const sources = useMemo(() => {
    const set = new Set<number>();
    for (const move of legal) set.add(move.from);
    return [...set];
  }, [legal]);

  const destinations = useMemo(
    () =>
      selected === null
        ? []
        : legal.filter((move) => move.from === selected).map((move) => move.to),
    [legal, selected]
  );

  const commit = useCallback(
    (move: BackgammonMove) => {
      const next = core.applyMove(state, move);
      setState(next);
      setSelected(null);
      const outcome = core.checkOutcome(next);
      if (outcome) setWinner(outcome.winnerIndex);
    },
    [state]
  );

  const pressTarget = useCallback(
    (target: number) => {
      if (isGameOver) return;

      if (selected === null) {
        if (sources.includes(target)) setSelected(target);
        return;
      }

      if (target === selected) {
        setSelected(null);
        return;
      }

      const move = legal.find(
        (candidate) => candidate.from === selected && candidate.to === target
      );
      if (move) {
        commit(move);
        return;
      }

      if (sources.includes(target)) {
        setSelected(target);
        return;
      }

      setSelected(null);
    },
    [isGameOver, selected, sources, legal, commit]
  );

  const reset = useCallback(() => {
    setState(core.createInitialState());
    setSelected(null);
    setWinner(null);
  }, []);

  return {
    state,
    currentPlayer: state.currentPlayerIndex,
    dice: state.dice,
    board: state.board,
    bar: state.bar,
    off: state.off,
    lastMove: state.lastMove,
    selected,
    sources,
    destinations,
    winner,
    isGameOver,
    pressTarget,
    reset,
  };
}

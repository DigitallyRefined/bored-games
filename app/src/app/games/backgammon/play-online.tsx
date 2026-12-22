import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Text,
  View,
  StyleSheet,
  ScrollView,
  useColorScheme,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { useNavigation } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Fonts, FontSize, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { ScreenHeader } from "@/components/ScreenHeader";
import { BackgammonBoard } from "@/components/BackgammonBoard";
import { BackgammonDice } from "@/components/BackgammonDice";
import { useOnlineBackgammon } from "@/hooks/useOnlineBackgammon";
import { useSocketStatus } from "@/lib/websocket";
import * as core from "@/lib/backgammon";
import type { BackgammonOwner, BackgammonState } from "@/lib/backgammon";

function pal(owner: number) {
  return owner === 0 ? core.BOARD_COLORS.lightPiece : core.BOARD_COLORS.darkPiece;
}

export default function BackgammonPlayOnlineScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const navigation = useNavigation();
  const socketStatus = useSocketStatus();
  const { game, makeMove, leaveRoom } = useOnlineBackgammon();
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    const unsubscribe = navigation.addListener("beforeRemove", () => {
      leaveRoom();
    });
    return unsubscribe;
  }, [navigation, leaveRoom]);

  const isMyTurn = game.phase === "playing" && game.isMyTurn;
  const currentOwner = (game.currentPlayerIndex ?? 0) as BackgammonOwner;

  const state: BackgammonState = useMemo(
    () => ({
      board: game.board,
      bar: game.bar,
      off: game.off,
      currentPlayerIndex: currentOwner,
      dice: game.dice,
      lastMove: game.lastMove,
    }),
    [game.board, game.bar, game.off, game.dice, game.lastMove, currentOwner]
  );

  const sources = useMemo(() => {
    if (!isMyTurn || game.dice.length === 0) return [];
    return core.playableSources(state);
  }, [isMyTurn, state, game.dice]);

  const destinations = useMemo(() => {
    if (!isMyTurn || selected === null) return [];
    return core.movesFrom(state, selected).map((move) => move.to);
  }, [isMyTurn, selected, state]);

  // A stale selection is cleared lazily: it is only honoured while it is still
  // one of my current sources.
  const activeSelected =
    selected !== null && isMyTurn && sources.includes(selected) ? selected : null;

  const onPress = useCallback(
    (target: number) => {
      if (!isMyTurn) return;
      if (game.dice.length === 0) return;

      if (activeSelected === null) {
        if (sources.includes(target)) setSelected(target);
        return;
      }

      if (target === activeSelected) {
        setSelected(null);
        return;
      }

      const move = core
        .movesFrom(state, activeSelected)
        .find((candidate) => candidate.to === target);
      if (move) {
        makeMove(move.from, move.to, move.die);
        setSelected(null);
        return;
      }

      if (sources.includes(target)) {
        setSelected(target);
        return;
      }

      setSelected(null);
    },
    [isMyTurn, game.dice, activeSelected, sources, state, makeMove]
  );

  const getStatusText = (): { text: string; color: string } => {
    if (game.winner !== null) {
      const win = game.winner === game.playerIndex;
      return { text: win ? "You win!" : "You lose", color: win ? theme.success : theme.danger };
    }
    if (game.phase === "error") {
      return { text: game.error ?? "Game ended", color: theme.danger };
    }
    if (game.isMyTurn) {
      return { text: "Your turn", color: theme.accent };
    }
    if (game.phase === "gameOver") {
      return { text: "Game over", color: theme.textSecondary };
    }
    return { text: "Opponent's turn", color: theme.textSecondary };
  };

  const status = getStatusText();
  const showDice = game.phase === "playing" || game.phase === "gameOver";
  const hint = game.phase !== "playing" ? "" : isMyTurn
    ? game.dice.length === 0
      ? "Waiting for the dice…"
      : "Tap a highlighted checker, then tap where it should go."
    : "Waiting for the opponent's move…";

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={["top", "bottom"]}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <ScreenHeader title="Backgammon" />

          <View style={styles.roomRow}>
            <View style={styles.connectionRow}>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor:
                      socketStatus === "connected"
                        ? theme.success
                        : socketStatus === "reconnecting"
                          ? theme.warning
                          : theme.danger,
                  },
                ]}
              />
              <Text style={[styles.connectionText, { color: theme.textSecondary }]}>
                {socketStatus === "connected"
                  ? "Connected"
                  : socketStatus === "connecting"
                    ? "Connecting…"
                    : socketStatus === "reconnecting"
                      ? "Reconnecting…"
                      : "Not connected"}
              </Text>
              {game.code && (
                <Text style={[styles.roomText, { color: theme.textSecondary }]}>
                  • Room {game.code}
                </Text>
              )}
            </View>
          </View>

          <View style={styles.playersRow}>
            {game.players.length > 0
              ? game.players.map((player) => {
                  const isMe = player.playerIndex === game.playerIndex;
                  const isActive = game.currentPlayerIndex === player.playerIndex;
                  const owner = (player.playerIndex === 0 ? 0 : 1) as BackgammonOwner;
                  const p = pal(owner);
                  return (
                    <View
                      key={player.userId}
                      style={[
                        styles.playerCard,
                        {
                          backgroundColor: isMe ? theme.accent + "1a" : "transparent",
                          borderColor: isActive ? theme.accent : "transparent",
                        },
                      ]}
                    >
                      <View style={[styles.playerDisc, { backgroundColor: p.base, borderColor: p.rim }]} />
                      <Text style={[styles.playerName, { color: isMe ? theme.accent : theme.textSecondary }]}>
                        {isMe ? "You" : "Opponent"}
                      </Text>
                      <Text style={[styles.playerSymbol, { color: theme.textSecondary }]}>{player.symbol}</Text>
                      {isActive && (
                        <Text style={[styles.playerTurn, { color: theme.accent }]}>Turn</Text>
                      )}
                    </View>
                  );
                })
              : null}
          </View>

          <View style={styles.statusRow}>
            <View style={[styles.playerChip, { backgroundColor: status.color + "1a" }]}>
              <Text style={[styles.playerChipText, { color: status.color }]}>{status.text}</Text>
            </View>
          </View>

          <View style={styles.diceRow}>
            <Text style={[styles.diceLabel, { color: theme.textSecondary }]}>Dice</Text>
            {showDice ? (
              <BackgammonDice dice={game.dice} color={theme.accent} size={30} />
            ) : (
              <Text style={[styles.diceEmpty, { color: theme.textSecondary }]}>—</Text>
            )}
          </View>

          <View style={styles.boardWrapper}>
            <BackgammonBoard
              board={game.board}
              bar={game.bar}
              off={game.off}
              currentPlayer={currentOwner}
              selected={activeSelected}
              sources={sources}
              destinations={destinations}
              lastMove={game.lastMove}
              disabled={!isMyTurn}
              onPress={onPress}
            />
          </View>

          {hint ? <Text style={[styles.hint, { color: theme.textSecondary }]}>{hint}</Text> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingVertical: Spacing.six,
  },
  content: {
    flex: 1,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: Spacing.five,
  },
  roomRow: {
    alignItems: "center",
    marginBottom: Spacing.four,
  },
  connectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  connectionText: {
    fontFamily: Fonts.hand,
    fontSize: FontSize.md,
  },
  roomText: {
    fontFamily: Fonts.hand,
    fontSize: FontSize.md,
  },
  playersRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: Spacing.five,
    marginBottom: Spacing.five,
  },
  playerCard: {
    alignItems: "center",
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: 6,
    borderWidth: 2,
    minWidth: 110,
  },
  playerDisc: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    marginBottom: Spacing.one,
  },
  playerName: {
    fontFamily: Fonts.hand,
    fontSize: FontSize.md,
  },
  playerSymbol: {
    fontFamily: Fonts.hand,
    fontSize: FontSize.xs,
  },
  playerTurn: {
    fontFamily: Fonts.hand,
    fontSize: FontSize.xs,
    marginTop: Spacing.one,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  statusRow: {
    alignItems: "center",
    marginBottom: Spacing.four,
  },
  playerChip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.five,
    borderRadius: 20,
  },
  playerChipText: {
    fontFamily: Fonts.hand,
    fontSize: FontSize.lg,
    lineHeight: FontSize.lg * 1.3,
  },
  diceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    marginBottom: Spacing.four,
    minHeight: 34,
  },
  diceLabel: {
    fontFamily: Fonts.hand,
    fontSize: FontSize.md,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  diceEmpty: {
    fontFamily: Fonts.hand,
    fontSize: FontSize.xl,
  },
  boardWrapper: {
    width: "100%",
    alignItems: "center",
    maxWidth: 420,
    alignSelf: "center",
  },
  hint: {
    fontFamily: Fonts.hand,
    fontSize: FontSize.md,
    lineHeight: FontSize.md * 1.4,
    textAlign: "center",
    marginTop: Spacing.four,
  },
});
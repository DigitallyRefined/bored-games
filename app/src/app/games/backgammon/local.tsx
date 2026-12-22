import React, { useCallback } from "react";
import {
  Text,
  View,
  StyleSheet,
  ScrollView,
  useColorScheme,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { Fonts, FontSize, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/useTheme";
import { useBackgammon } from "@/hooks/useBackgammon";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SketchyButton } from "@/components/SketchyButton";
import { BackgammonBoard } from "@/components/BackgammonBoard";
import { BackgammonDice } from "@/components/BackgammonDice";
import { BOARD_COLORS, CHECKERS_PER_PLAYER } from "@/lib/backgammon";

function CheckerDot({ owner }: { owner: 0 | 1 }) {
  const palette = owner === 0 ? BOARD_COLORS.lightPiece : BOARD_COLORS.darkPiece;
  return (
    <View
      style={[
        styles.checkerDot,
        { backgroundColor: palette.base, borderColor: palette.rim },
      ]}
    />
  );
}

export default function BackgammonLocalScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const game = useBackgammon();
  const { reset, pressTarget, winner, currentPlayer } = game;

  const statusText = useCallback(() => {
    if (winner === 0) return "Light wins!";
    if (winner === 1) return "Dark wins!";
    return currentPlayer === 0 ? "Light to move" : "Dark to move";
  }, [winner, currentPlayer]);

  const statusColor = winner === null ? theme.accent : theme.success;
  const activeOwner = winner === null ? currentPlayer : winner;

  const hint =
    game.dice.length > 0
      ? "Tap a highlighted checker, then tap where it should go."
      : "Waiting for the dice…";

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={["top", "bottom"]}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <ScreenHeader title="Backgammon" backTo="/games/backgammon" />

          <View style={styles.statusRow}>
            <View style={[styles.playerChip, { backgroundColor: statusColor + "1a" }]}>
              <CheckerDot owner={activeOwner} />
              <Text style={[styles.playerChipText, { color: statusColor }]}>{statusText()}</Text>
            </View>
          </View>

          <View style={styles.diceRow}>
            <Text style={[styles.diceLabel, { color: theme.textSecondary }]}>Dice</Text>
            <BackgammonDice dice={game.dice} color={theme.accent} size={30} />
          </View>

          <View style={styles.countsRow}>
            <View style={[styles.countChip, { backgroundColor: theme.backgroundElement }]}>
              <CheckerDot owner={0} />
              <Text style={[styles.countText, { color: theme.text }]}>
                {game.off[0]}/{CHECKERS_PER_PLAYER}
              </Text>
            </View>
            <View style={[styles.countDivider, { backgroundColor: theme.borderLight }]} />
            <View style={[styles.countChip, { backgroundColor: theme.backgroundElement }]}>
              <CheckerDot owner={1} />
              <Text style={[styles.countText, { color: theme.text }]}>
                {game.off[1]}/{CHECKERS_PER_PLAYER}
              </Text>
            </View>
          </View>

          <View style={styles.boardWrapper}>
            <BackgammonBoard
              board={game.board}
              bar={game.bar}
              off={game.off}
              currentPlayer={currentPlayer}
              selected={game.selected}
              sources={game.sources}
              destinations={game.destinations}
              lastMove={game.lastMove}
              disabled={game.isGameOver}
              onPress={pressTarget}
            />
          </View>

          <Text style={[styles.hint, { color: theme.textSecondary }]}>{hint}</Text>

          <View style={styles.controls}>
            <SketchyButton
              title="New game"
              variant="primary"
              onPress={reset}
              style={styles.resetButton}
            />
          </View>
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
  statusRow: {
    alignItems: "center",
    marginBottom: Spacing.four,
  },
  playerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.five,
    borderRadius: 20,
  },
  playerChipText: {
    fontFamily: Fonts.hand,
    fontSize: FontSize.lg,
    lineHeight: FontSize.lg * 1.3,
  },
  checkerDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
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
  countsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    marginBottom: Spacing.five,
  },
  countChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: 14,
  },
  countText: {
    fontFamily: Fonts.title,
    fontSize: FontSize.xl,
    lineHeight: FontSize.xl * 1.1,
  },
  countDivider: {
    width: 1,
    height: 18,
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
  controls: {
    flexDirection: "row",
    gap: Spacing.four,
    marginTop: Spacing.five,
    justifyContent: "center",
  },
  resetButton: {
    minWidth: 120,
  },
});

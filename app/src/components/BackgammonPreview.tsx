import { View, StyleSheet } from "react-native";

import { BOARD_COLORS, createInitialBoard } from "@/lib/backgammon";
import type { BackgammonOwner } from "@/lib/backgammon";

const WIDTH = 80;
const PAD = 4;
const CONTENT = WIDTH - PAD * 2;
const GUTTER = CONTENT * 0.07;
const PLAY = CONTENT - GUTTER;
const CELL = PLAY / 6;
const POINT_H = CELL * 1.9;
const BAR_H = CELL * 0.66;
const INNER_H = POINT_H * 4 + BAR_H;

function rowTop(row: number): number {
  return row * POINT_H + (row >= 2 ? BAR_H : 0);
}

function position(index: number): { row: number; col: number } {
  if (index >= 18) return { row: 3, col: index - 18 };
  if (index >= 12) return { row: 2, col: 17 - index };
  if (index >= 6) return { row: 1, col: index - 6 };
  return { row: 0, col: 5 - index };
}

function MiniChecker({ owner, size, left, top }: { owner: BackgammonOwner; size: number; left: number; top: number }) {
  const palette = owner === 0 ? BOARD_COLORS.lightPiece : BOARD_COLORS.darkPiece;
  return (
    <View
      style={{
        position: "absolute",
        left,
        top,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: palette.base,
        borderWidth: 0.5,
        borderColor: palette.innerBorder,
      }}
    />
  );
}

export function BackgammonPreview() {
  const board = createInitialBoard();
  const size = CELL * 0.8;
  const step = size * 0.34;
  const barTop = 2 * POINT_H;

  return (
    <View style={styles.frame}>
      <View style={{ width: CONTENT, height: INNER_H }}>
        <View style={[styles.surface, { width: CONTENT, height: INNER_H }]} />
        <View style={[styles.bar, { left: 0, top: barTop, width: PLAY, height: BAR_H }]} />
        <View style={[styles.gutter, { left: PLAY, width: GUTTER, height: INNER_H }]} />

        {Array.from({ length: 24 }, (_, index) => {
          const { row, col } = position(index);
          const x = col * CELL;
          const top = rowTop(row);
          const color = index % 2 === 0 ? BOARD_COLORS.pointLight : BOARD_COLORS.pointDark;
          const border = {
            position: "absolute" as const,
            left: x,
            top,
            borderLeftWidth: CELL / 2,
            borderRightWidth: CELL / 2,
            borderLeftColor: "transparent",
            borderRightColor: "transparent",
          };
          return row % 2 === 0 ? (
            <View key={`t-${index}`} style={[border, { borderTopWidth: POINT_H, borderTopColor: color }]} />
          ) : (
            <View key={`t-${index}`} style={[border, { borderBottomWidth: POINT_H, borderBottomColor: color }]} />
          );
        })}

        {Array.from({ length: 24 }, (_, index) => {
          const point = board[index];
          if (!point) return null;
          const { row, col } = position(index);
          const baseEdgeY = row % 2 === 0 ? rowTop(row) : rowTop(row) + POINT_H;
          const dir = row % 2 === 0 ? 1 : -1;
          const visible = Math.min(point.count, 4);
          const left = col * CELL + (CELL - size) / 2;
          return Array.from({ length: visible }, (_, k) => {
            const top = dir === 1 ? baseEdgeY + k * step : baseEdgeY - size - k * step;
            return (
              <MiniChecker
                key={`c-${index}-${k}`}
                owner={point.owner}
                size={size}
                left={left}
                top={top}
              />
            );
          });
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: WIDTH,
    height: WIDTH,
    padding: PAD,
    borderRadius: 6,
    backgroundColor: BOARD_COLORS.frame,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  surface: {
    position: "absolute",
    left: 0,
    top: 0,
    backgroundColor: BOARD_COLORS.surface,
  },
  bar: {
    position: "absolute",
    backgroundColor: BOARD_COLORS.bar,
  },
  gutter: {
    position: "absolute",
    top: 0,
    backgroundColor: BOARD_COLORS.offTray,
  },
});
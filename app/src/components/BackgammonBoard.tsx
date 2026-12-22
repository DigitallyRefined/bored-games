import React, { Fragment, useEffect, useState } from "react";
import { Animated, Easing, Pressable, Text, View, StyleSheet } from "react-native";

import { BOARD_COLORS, BAR, OFF } from "@/lib/backgammon";
import type {
  BackgammonBar,
  BackgammonBoard as Board,
  BackgammonMove,
  BackgammonOff,
  BackgammonOwner,
} from "@/lib/backgammon";

const FRAME_PAD = 6;
const FRAME_BORDER = 3;
const DEFAULT_WIDTH = 340;
const ANIM_DURATION = 300;

// The two halves of the board are stacked one under the other (six columns
// each, four point rows in total) with the bar between them. Within the game
// logic the board is still the absolute server orientation (point indices
// 0..23); this module only decides where each point is drawn.
//
// The mobile layout is:
//   row 0 (top edge)    points  1-6,   right to left (6..1 left-to-right)
//   row 1 (above bar)   points  7-12,  left to right
//   row 2 (below bar)   points 13-18,  right to left (18..13 left-to-right)
//   row 3 (bottom edge) points 19-24,  left to right
//
// Light (owner 0, bottom player) starts on point 24 at the bottom-right and
// moves upward through points 23..1: bottom row right-to-left, next row
// left-to-right, and so on. Dark (owner 1, top player) starts on point 1 at
// the top-right and moves downward through points 2..24 in the opposite
// direction. Row transitions happen at the side columns, so the 24-point path
// is continuous for both players.
interface Layout {
  cellW: number;
  pointH: number;
  barH: number;
  innerH: number;
  contentW: number;
  playW: number;
  gutterW: number;
  gutterX: number;
}

function computeLayout(width: number): Layout {
  const contentW = Math.max(0, width);
  const gutterW = contentW * 0.08;
  const playW = contentW - gutterW;
  const cellW = playW / 6;
  const barH = cellW * 0.66;
  const pointH = cellW * 1.9;
  const innerH = pointH * 4 + barH;
  return { cellW, pointH, barH, innerH, contentW, playW, gutterW, gutterX: contentW - gutterW };
}

function rowTop(layout: Layout, row: number): number {
  return row * layout.pointH + (row >= 2 ? layout.barH : 0);
}

// The visual location of an absolute point as (row, col) on the 4-row board.
// Reading each player's continuous path:
//   row 0 (top edge)    points  1-6,   right-to-left (Light: left-to-right)
//   row 1 (above bar)   points  7-12,  left-to-right (Light: right-to-left)
//   row 2 (below bar)   points 13-18,  right-to-left
//   row 3 (bottom edge) points 19-24,  left-to-right
// Light starts bottom-right (point 24) and snakes upward to its home (points
// 1-6) at the top-right; Dark starts top-right (point 1) and snakes downward
// to its home (points 19-24) at the bottom-right. Row transitions happen at
// the side columns, so the path is continuous rather than vertical through
// matching columns.
function pointPosition(index: number): { row: number; col: number } {
  let row: number;
  let col: number;
  if (index >= 18) {
    row = 3;
    col = index - 18; // points 19-24, bottom edge: left-to-right
  } else if (index >= 12) {
    row = 2;
    col = 17 - index; // points 13-18, below the bar: 18..13 left-to-right
  } else if (index >= 6) {
    row = 1;
    col = index - 6; // points 7-12, above the bar: 7..12 left-to-right
  } else {
    row = 0;
    col = 5 - index; // points 1-6, top edge: 6..1 left-to-right
  }
  return { row, col };
}

// Where a target sits and how its checkers line up. Each row's triangle has
// its flat base at the outer edge of that row (even rows: top edge, apex
// down; odd rows: bottom edge, apex up), so the two rows of each half face
// each other like a portable board. `dir` is +1 when checkers stack downward
// from `baseEdgeY` and -1 when they stack upward.
interface SlotGeom {
  centerX: number;
  baseEdgeY: number;
  dir: 1 | -1;
  size: number;
  step: number;
}

function pointGeom(
  layout: Layout,
  index: number,
  size: number,
  step: number
): SlotGeom {
  const { row, col } = pointPosition(index);
  const top = rowTop(layout, row);
  const x = col * layout.cellW;
  return {
    centerX: x + layout.cellW / 2,
    baseEdgeY: row % 2 === 0 ? top : top + layout.pointH,
    dir: row % 2 === 0 ? 1 : -1,
    size,
    step,
  };
}

function barGeom(layout: Layout, owner: BackgammonOwner, size: number, step: number): SlotGeom {
  const barTop = 2 * layout.pointH;
  return owner === 1
    ? { centerX: layout.playW / 2, baseEdgeY: barTop, dir: 1, size, step }
    : { centerX: layout.playW / 2, baseEdgeY: barTop + layout.barH, dir: -1, size, step };
}

function offGeom(layout: Layout, owner: BackgammonOwner, size: number, step: number): SlotGeom {
  // Light bears off from the top home board into the upper half of the tray;
  // Dark bears off from the bottom home board into the lower half.
  return owner === 0
    ? { centerX: layout.gutterX + layout.gutterW / 2, baseEdgeY: 0, dir: 1, size, step }
    : { centerX: layout.gutterX + layout.gutterW / 2, baseEdgeY: layout.innerH, dir: -1, size, step };
}

// The vertical top of the checker box sitting at `slot` of `geom`. Slot 0 is
// the outermost checker (against the board edge); higher slots move inward.
function slotTop(geom: SlotGeom, slot: number): number {
  return geom.dir === 1
    ? geom.baseEdgeY + slot * geom.step
    : geom.baseEdgeY - geom.size - slot * geom.step;
}

type TravelDir = "n" | "s" | "e" | "w";
const TRAVEL_GLYPHS: Record<TravelDir, string> = { n: "\u2191", s: "\u2193", e: "\u2192", w: "\u2190" };

interface DirectionComponents {
  h: "e" | "w" | null;
  v: "n" | "s" | null;
}

// Number of pips between `from` and `to`, used to pick the nearest legal jump.
function pipDistance(from: number, to: number, owner: BackgammonOwner): number {
  if (from === BAR) return owner === 0 ? 24 - to : to + 1;
  if (to === OFF) return owner === 0 ? from + 1 : 24 - from;
  if (owner === 0) return (from - to + 24) % 24;
  return (to - from + 24) % 24;
}

// The on-screen left/right and up/down components of a checker's travel to
// `to`, in the viewer's orientation. Bearing off is purely horizontal (no
// up/down), since the piece leaves the board into the side tray.
function directionComponents(
  from: number,
  to: number,
  owner: BackgammonOwner
): DirectionComponents {
  if (to === OFF) return { h: "e", v: null };
  if (to === BAR) return { h: null, v: null };
  const b = pointPosition(to);
  if (from === BAR) {
    return {
      h: b.col < 2.5 ? "w" : b.col > 2.5 ? "e" : null,
      v: owner === 0 ? "s" : "n",
    };
  }
  const a = pointPosition(from);
  const dc = b.col - a.col;
  const dr = b.row - a.row;
  return {
    h: dc < 0 ? "w" : dc > 0 ? "e" : null,
    v: dr < 0 ? "n" : dr > 0 ? "s" : null,
  };
}

// Arrows drawn on top of the selected checker showing where its nearest legal
// jump goes: a horizontal arrow (left/right) and a vertical arrow (up/down)
// stacked on the piece's face, so a diagonal run shows both at once.
function DirectionArrows({
  geom,
  count,
  arrows,
}: {
  geom: SlotGeom;
  count: number;
  arrows: TravelDir[];
}) {
  if (count <= 0 || arrows.length === 0) return null;
  const badge = geom.size * 0.56;
  const gap = 2;
  const cx = geom.centerX;
  const cy = slotTop(geom, count - 1) + geom.size / 2;
  const totalH = arrows.length * badge + (arrows.length - 1) * gap;
  return (
    <>
      {arrows.map((dir, i) => (
        <View
          key={dir}
          style={[
            styles.dirArrowBadge,
            {
              left: cx - badge / 2,
              top: cy - totalH / 2 + i * (badge + gap),
              width: badge,
              height: badge,
              borderRadius: badge / 2,
            },
          ]}
        >
          <Text
            style={[styles.dirArrowGlyph, { fontSize: badge * 0.62, lineHeight: badge }]}
          >
            {TRAVEL_GLYPHS[dir]}
          </Text>
        </View>
      ))}
    </>
  );
}

function paletteFor(owner: BackgammonOwner) {
  return owner === 0 ? BOARD_COLORS.lightPiece : BOARD_COLORS.darkPiece;
}

function CheckerView({ size, owner }: { size: number; owner: BackgammonOwner }) {
  const palette = paletteFor(owner);
  return (
    <View
      style={[
        styles.pieceOuter,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: palette.rim },
      ]}
    >
      <View
        style={{
          width: size * 0.74,
          height: size * 0.74,
          borderRadius: (size * 0.74) / 2,
          backgroundColor: palette.base,
          borderWidth: Math.max(1, size * 0.05),
          borderColor: palette.innerBorder,
        }}
      />
    </View>
  );
}

// A checker column at a target. `visible` is how many slots to actually draw:
// while the checker that just moved is being animated, the destination slot
// (the innermost one) is hidden and drawn by the animation overlay instead.
function CheckerStack({
  geom,
  count,
  visible,
  owner,
}: {
  geom: SlotGeom;
  count: number;
  visible: number;
  owner: BackgammonOwner;
}) {
  if (count <= 0) return null;
  const draw = Math.max(0, Math.min(visible, count));
  const left = geom.centerX - geom.size / 2;
  const items = [];
  for (let k = 0; k < draw; k++) {
    items.push(
      <View key={k} style={{ position: "absolute", left, top: slotTop(geom, k) }}>
        <CheckerView size={geom.size} owner={owner} />
      </View>
    );
  }
  return <>{items}</>;
}

// A ring drawn around the topmost checker of the selected stack so the piece
// being moved is unmistakable regardless of colour.
function CheckerRing({ geom, count }: { geom: SlotGeom; count: number }) {
  if (count <= 0) return null;
  const ringSize = geom.size + geom.size * 0.5;
  const top = slotTop(geom, count - 1) - (ringSize - geom.size) / 2;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.selRing,
        {
          left: geom.centerX - ringSize / 2,
          top,
          width: ringSize,
          height: ringSize,
          borderRadius: ringSize / 2,
        },
      ]}
    />
  );
}

// A triangular point whose flat base sits at the outer edge of its row and
// whose apex faces the other row of the same half, like a portable board.
function Triangle({ layout, col, row, color }: {
  layout: Layout;
  col: number;
  row: number;
  color: string;
}) {
  const x = col * layout.cellW;
  const top = rowTop(layout, row);
  const border = {
    position: "absolute" as const,
    left: x,
    top,
    borderLeftWidth: layout.cellW / 2,
    borderRightWidth: layout.cellW / 2,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  };
  if (row % 2 === 0) {
    return <View style={[border, { borderTopWidth: layout.pointH, borderTopColor: color }]} />;
  }
  return <View style={[border, { borderBottomWidth: layout.pointH, borderBottomColor: color }]} />;
}

// A checker sliding from its old spot to its new one, keyed by the move so a
// fresh instance animates each time. The destination checker is hidden in the
// static layer while it runs and reappears in its stack afterwards.
function AnimatedChecker({
  from,
  to,
  owner,
  startSlot,
  endSlot,
  fromGeom,
  toGeom,
  pieceSize,
}: {
  from: number;
  to: number;
  owner: BackgammonOwner;
  startSlot: number;
  endSlot: number;
  fromGeom: SlotGeom;
  toGeom: SlotGeom;
  pieceSize: number;
}) {
  const [progress] = useState(() => new Animated.Value(0));

  const startX = fromGeom.centerX - pieceSize / 2;
  const startY = slotTop(fromGeom, startSlot);
  const endX = toGeom.centerX - pieceSize / 2;
  const endY = slotTop(toGeom, endSlot);

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: ANIM_DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [progress]);

  return (
    <Animated.View
      style={[
        styles.animPiece,
        {
          width: pieceSize,
          height: pieceSize,
          left: startX,
          top: startY,
          transform: [
            {
              translateX: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, endX - startX],
              }),
            },
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, endY - startY],
              }),
            },
          ],
        },
      ]}
    >
      <CheckerView size={pieceSize} owner={owner} />
    </Animated.View>
  );
}

export interface BackgammonBoardProps {
  board: Board;
  bar: BackgammonBar;
  off: BackgammonOff;
  currentPlayer: BackgammonOwner;
  selected?: number | null;
  sources?: number[];
  destinations?: number[];
  lastMove?: BackgammonMove | null;
  disabled?: boolean;
  onPress: (target: number) => void;
}

export function BackgammonBoard({
  board,
  bar,
  off,
  currentPlayer,
  selected = null,
  sources = [],
  destinations = [],
  lastMove = null,
  disabled = false,
  onPress,
}: BackgammonBoardProps) {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const layout = computeLayout(width);
  const { cellW, pointH, barH, innerH, playW, gutterW, gutterX } = layout;

  const sourceSet = new Set(sources);
  const destSet = new Set(destinations);
  const pieceSize = cellW * 0.8;
  const pieceStep = pieceSize * 0.34;
  const barSize = pieceSize * 0.82;
  const barStep = barSize * 0.6;
  const offSize = pieceSize * 0.62;
  const offStep = offSize * 0.52;
  const barTop = 2 * pointH;
  const frameHeight = innerH + FRAME_PAD * 2 + FRAME_BORDER * 2;

  // The overlay animates on mount, so it is keyed by the move. The endpoint
  // counts are part of the key so a repeated move (e.g. bearing off with
  // doubles) still remounts and re-animates, and the destination slot stays
  // hidden in the static layer while the overlay holds the moved checker.
  const animMove = lastMove;
  const animOwner = animMove?.owner ?? 0;
  const animCountAt = (target: number) =>
    target === BAR ? bar[animOwner] : target === OFF ? off[animOwner] : (board[target]?.count ?? 0);
  const animKey = animMove
    ? `${animMove.owner}:${animMove.from}:${animMove.to}:${animMove.die}:${animCountAt(animMove.from)}:${animCountAt(animMove.to)}`
    : null;

  const pointRefOrNull = (index: number) => {
    if (index >= 0 && index < 24) return index;
    if (index === BAR) return BAR;
    if (index === OFF) return OFF;
    return null;
  };

  const pointLayout = (index: number) => {
    const { row, col } = pointPosition(index);
    return { row, col, x: col * cellW, top: rowTop(layout, row) };
  };

  // Points the current move is animating between, as exposed to the static layer.
  const animFrom = animMove ? pointRefOrNull(animMove.from) : null;
  const animTo = animMove ? pointRefOrNull(animMove.to) : null;

  const animStartSlot = () => {
    if (!animMove) return 0;
    if (animMove.from === BAR) return bar[animOwner];
    return board[animMove.from]?.count ?? 0;
  };
  const animEndSlot = () => {
    if (!animMove) return 0;
    if (animMove.to === OFF) return off[animOwner] - 1;
    return (board[animMove.to]?.count ?? 1) - 1;
  };

  const geomFor = (target: number, owner: BackgammonOwner): SlotGeom => {
    if (target === BAR) return barGeom(layout, owner, barSize, barStep);
    if (target === OFF) return offGeom(layout, owner, offSize, offStep);
    return pointGeom(layout, target, pieceSize, pieceStep);
  };

  return (
    <View style={[styles.frame, { height: frameHeight }]}>
      <View
        style={styles.content}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        <View style={styles.surface} pointerEvents="none" />

        {/* Hit targets */}
        {Array.from({ length: 24 }, (_, index) => {
          const { top, x } = pointLayout(index);
          return (
            <Pressable
              key={`hit-${index}`}
              disabled={disabled}
              onPress={() => onPress(index)}
              style={[styles.hit, { left: x, top, width: cellW, height: pointH }]}
            />
          );
        })}
        <Pressable
          disabled={disabled}
          onPress={() => onPress(BAR)}
          style={[styles.hit, { left: 0, top: barTop, width: playW, height: barH }]}
        />
        <Pressable
          disabled={disabled}
          onPress={() => onPress(OFF)}
          style={[styles.hit, { left: gutterX, top: 0, width: gutterW, height: innerH }]}
        />

        {/* Board art */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={[styles.barRail, { left: 0, top: barTop, width: playW, height: barH }]} />
          <View style={[styles.offRail, { left: gutterX, top: 0, width: gutterW, height: innerH }]} />

          {Array.from({ length: 24 }, (_, index) => {
            const { row, col } = pointLayout(index);
            const color = index % 2 === 0 ? BOARD_COLORS.pointLight : BOARD_COLORS.pointDark;
            return <Triangle key={`tri-${index}`} layout={layout} col={col} row={row} color={color} />;
          })}

          {/* Highlights sit under the checkers. */}
          {Array.from({ length: 24 }, (_, index) => {
            const isSource = sourceSet.has(index) && selected !== index;
            const isDest = destSet.has(index);
            const isSel = selected === index;
            if (!isSource && !isDest && !isSel) return null;
            const { top, x } = pointLayout(index);
            const hlStyle =
              isSel ? styles.hlSelected : isDest ? styles.hlDest : styles.hlSource;
            return (
              <View
                key={`hl-${index}`}
                style={[hlStyle, { left: x, top, width: cellW, height: pointH }]}
              />
            );
          })}

          {Array.from({ length: 24 }, (_, index) => {
            const point = board[index];
            if (!point) return null;
            const geom = pointGeom(layout, index, pieceSize, pieceStep);
            const hideDest = index === animTo && animTo >= 0 && animTo < 24;
            return (
              <Fragment key={`grp-${index}`}>
                <CheckerStack
                  geom={geom}
                  count={point.count}
                  visible={point.count - (hideDest ? 1 : 0)}
                  owner={point.owner}
                />
                {index === selected && point.count > 0 && (
                  <CheckerRing geom={geom} count={point.count} />
                )}
              </Fragment>
            );
          })}

          {(sourceSet.has(BAR) || selected === BAR || destSet.has(BAR)) && (() => {
            const hl =
              selected === BAR ? styles.hlSelected : destSet.has(BAR) ? styles.hlDest : styles.hlSource;
            return <View style={[hl, { left: 0, top: barTop, width: playW, height: barH }]} />;
          })()}
          {bar[1] > 0 && (
            <CheckerStack
              geom={barGeom(layout, 1, barSize, barStep)}
              count={bar[1]}
              visible={bar[1]}
              owner={1}
            />
          )}
          {bar[0] > 0 && (
            <CheckerStack
              geom={barGeom(layout, 0, barSize, barStep)}
              count={bar[0]}
              visible={bar[0]}
              owner={0}
            />
          )}
          {selected === BAR && (
            <CheckerRing
              geom={barGeom(layout, currentPlayer, barSize, barStep)}
              count={bar[currentPlayer]}
            />
          )}

          {(sourceSet.has(OFF) || selected === OFF || destSet.has(OFF)) && (() => {
            const hl =
              selected === OFF ? styles.hlSelected : destSet.has(OFF) ? styles.hlDest : styles.hlSource;
            return <View style={[hl, { left: gutterX, top: 0, width: gutterW, height: innerH }]} />;
          })()}
          {off[1] > 0 && (
            <CheckerStack
              geom={offGeom(layout, 1, offSize, offStep)}
              count={off[1]}
              visible={off[1] - (animTo === OFF && animOwner === 1 ? 1 : 0)}
              owner={1}
            />
          )}
          {off[0] > 0 && (
            <CheckerStack
              geom={offGeom(layout, 0, offSize, offStep)}
              count={off[0]}
              visible={off[0] - (animTo === OFF && animOwner === 0 ? 1 : 0)}
              owner={0}
            />
          )}
          {selected === OFF && (
            <CheckerRing
              geom={offGeom(layout, currentPlayer, offSize, offStep)}
              count={off[currentPlayer]}
            />
          )}

          <View style={[styles.trayDivide, { left: gutterX, top: innerH / 2, width: gutterW }]} />

          {selected !== null &&
            selected !== OFF &&
            (() => {
              const geom =
                selected === BAR
                  ? barGeom(layout, currentPlayer, barSize, barStep)
                  : pointGeom(layout, selected, pieceSize, pieceStep);
              const count =
                selected === BAR ? bar[currentPlayer] : board[selected]?.count ?? 0;
              if (count <= 0) return null;
              let nearestDistance = Infinity;
              let nearest: number[] = [];
              for (const target of destinations) {
                const distance = pipDistance(selected, target, currentPlayer);
                if (distance < nearestDistance) {
                  nearestDistance = distance;
                  nearest = [target];
                } else if (distance === nearestDistance) {
                  nearest.push(target);
                }
              }
              const comps: DirectionComponents[] = nearest.map((target) =>
                directionComponents(selected, target, currentPlayer)
              );
              const arrows: TravelDir[] = [];
              for (const c of comps) {
                if (c.v && !arrows.includes(c.v)) arrows.push(c.v);
              }
              for (const c of comps) {
                if (c.h && !arrows.includes(c.h)) arrows.push(c.h);
              }
              return <DirectionArrows geom={geom} count={count} arrows={arrows} />;
            })()}
        </View>

        {/* Sliding checker for the most recent move. */}
        {animMove && animFrom !== null && animTo !== null && (
          <View style={styles.animOverlay} pointerEvents="none" key={animKey}>
            <AnimatedChecker
              from={animMove.from}
              to={animMove.to}
              owner={animOwner}
              startSlot={animStartSlot()}
              endSlot={animEndSlot()}
              fromGeom={geomFor(animMove.from, animOwner)}
              toGeom={geomFor(animMove.to, animOwner)}
              pieceSize={pieceSize}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: "100%",
    backgroundColor: BOARD_COLORS.frame,
    borderWidth: FRAME_BORDER,
    borderColor: BOARD_COLORS.frameShadow,
    borderRadius: 14,
    padding: FRAME_PAD,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  content: {
    flex: 1,
    borderRadius: 8,
    overflow: "hidden",
  },
  surface: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    backgroundColor: BOARD_COLORS.surface,
  },
  hit: {
    position: "absolute",
  },
  hlSource: {
    position: "absolute",
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "rgba(46,26,6,0.75)",
    borderRadius: 6,
    backgroundColor: "rgba(244,182,62,0.2)",
  },
  hlDest: {
    position: "absolute",
    borderWidth: 2.5,
    borderColor: "rgba(46,26,6,0.9)",
    borderRadius: 6,
    backgroundColor: "rgba(244,182,62,0.45)",
  },
  hlSelected: {
    position: "absolute",
    borderWidth: 3,
    borderColor: "#FFF8E8",
    borderRadius: 6,
    backgroundColor: "rgba(244,182,62,0.65)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.4,
    shadowRadius: 3,
    elevation: 4,
  },
  selRing: {
    position: "absolute",
    borderWidth: 3,
    borderColor: "#FFF8E8",
    backgroundColor: "transparent",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.45,
    shadowRadius: 3,
    elevation: 5,
    zIndex: 10,
  },
  barRail: {
    position: "absolute",
    backgroundColor: BOARD_COLORS.bar,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: BOARD_COLORS.barShadow,
  },
  offRail: {
    position: "absolute",
    backgroundColor: BOARD_COLORS.offTray,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: BOARD_COLORS.barShadow,
  },
  trayDivide: {
    position: "absolute",
    height: 1,
    backgroundColor: BOARD_COLORS.barShadow,
  },
  dirArrowBadge: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
    borderWidth: 2,
    borderColor: BOARD_COLORS.accent,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.4,
    shadowRadius: 2,
    elevation: 30,
    zIndex: 30,
  },
  dirArrowGlyph: {
    color: BOARD_COLORS.accent,
    fontWeight: "700",
  },
  animOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    elevation: 20,
  },
  animPiece: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  pieceOuter: {
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.35,
    shadowRadius: 1.5,
    elevation: 3,
  },
});
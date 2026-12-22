import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Text, View, StyleSheet, useAnimatedValue } from "react-native";

import { DIE_GLYPHS } from "@/lib/backgammon";

interface BackgammonDiceProps {
  dice: number[];
  color: string;
  size?: number;
}

const ROLL_TICKS = 9;
const TICK_MS = 55;
const SETTLE_MS = 140;
const FACE_MS = 60;

// The dice shown as pip faces. Whenever a fresh roll arrives the dice tumble
// (shake + spin) while cycling through random faces before settling on the
// real roll. Dice shrinking during a turn (a die was played) just re-sync.
export function BackgammonDice({ dice, color, size = 30 }: BackgammonDiceProps) {
  const shake = useAnimatedValue(0);
  const [display, setDisplay] = useState<number[]>(dice);
  const prevKey = useRef<string | null>(null);

  const key = useMemo(() => [...dice].sort((a, b) => a - b).join(","), [dice]);

  useEffect(() => {
    const previous = prevKey.current;
    prevKey.current = key;
    const previousCount = previous ? previous.split(",").filter(Boolean).length : 0;
    const freshRoll = previous !== null && key !== previous && dice.length >= previousCount;
    let disposed = false;

    if (!freshRoll) {
      if (key !== previous) {
        const handle = requestAnimationFrame(() => {
          if (disposed) return;
          setDisplay(dice);
        });
        return () => {
          disposed = true;
          cancelAnimationFrame(handle);
        };
      }
      return;
    }

    const real = [...dice];
    const faceTimer = setInterval(
      () => setDisplay(real.map(() => 1 + Math.floor(Math.random() * 6))),
      FACE_MS
    );

    shake.stopAnimation();
    const shakeAnimation = Animated.sequence([
      ...Array.from({ length: ROLL_TICKS }, (_, i) =>
        Animated.timing(shake, {
          toValue: i % 2 === 0 ? -1 : 1,
          duration: TICK_MS,
          useNativeDriver: true,
        })
      ),
      Animated.timing(shake, {
        toValue: 0,
        duration: SETTLE_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);
    shakeAnimation.start(() => {
      if (disposed) return;
      clearInterval(faceTimer);
      setDisplay(real);
    });

    return () => {
      disposed = true;
      clearInterval(faceTimer);
      shakeAnimation.stop();
    };
  }, [key, dice, shake]);

  if (display.length === 0) return null;

  const translateX = shake.interpolate({ inputRange: [-1, 1], outputRange: [3, -3] });
  const translateY = shake.interpolate({ inputRange: [-1, 1], outputRange: [-5, 5] });
  const rotate = shake.interpolate({ inputRange: [-1, 1], outputRange: ["-0.22rad", "0.22rad"] });

  return (
    <View style={styles.row} accessibilityLabel={display.join(", ")}>
      {display.map((die, index) => (
        <Animated.View
          key={index}
          style={[{ transform: [{ translateX }, { translateY }, { rotate }] }]}
        >
          <Text style={{ fontSize: size, lineHeight: size * 1.05, color }}>
            {DIE_GLYPHS[die] ?? ""}
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
});
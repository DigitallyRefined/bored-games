// Backgammon helpers for the app. The pure game rules live in
// `shared/games/backgammon.ts` (also used by the API engine); this module
// re-exports them and adds app-specific UI constants (wooden colours).

export * from "@shared/games/backgammon";
export { checkOutcome as gameResult } from "@shared/games/backgammon";

export const DIE_GLYPHS: Record<number, string> = {
  0: "",
  1: "\u2680",
  2: "\u2681",
  3: "\u2682",
  4: "\u2683",
  5: "\u2684",
  6: "\u2685",
};

export const BOARD_COLORS = {
  frame: "#8A5A2B",
  frameLight: "#A9743B",
  frameShadow: "#5D3A1A",
  surface: "#D8B27C",
  surfaceShade: "#C79A5E",
  bar: "#7A4E24",
  barShadow: "#5D3A1A",
  // Alternating triangle colours.
  pointLight: "#EAD6B0",
  pointDark: "#9C6B3F",
  pointLightDark: "#E0C89C",
  pointDarkDark: "#8A5A32",
  offTray: "#6E4420",
  accent: "#F4B63E",
  // Checkers share the wooden palette used by the other games.
  lightPiece: {
    rim: "#C9AE7E",
    base: "#F2E7CF",
    innerBorder: "#9C7E52",
  },
  darkPiece: {
    rim: "#5B4230",
    base: "#3E2E22",
    innerBorder: "#241A12",
  },
} as const;

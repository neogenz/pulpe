import { useColorScheme } from "react-native";
import { useTheme } from "react-native-paper";

import {
  FINANCIAL_COLORS,
  HERO_COLORS,
  SHEET_COLORS,
  V2_COLORS,
} from "@/core/ui/theme";

/**
 * Which half of a two-scheme palette to read.
 *
 * `useColorScheme` can return `null` — the system has no preference yet — and
 * twenty screens each decided for themselves that this means light. That is the
 * right answer, but it was twenty chances to index a palette with `null` and
 * only be caught by someone switching their phone at the right moment.
 */
export function useSchemeName(): "light" | "dark" {
  return useColorScheme() === "dark" ? "dark" : "light";
}

/** The financial accents — income, expense, savings — for the scheme in force. */
export function useFinancialColors() {
  return FINANCIAL_COLORS[useSchemeName()];
}

/** The forest every hero sits on, and the inks that read on it. */
export function useHeroColors() {
  return HERO_COLORS[useSchemeName()];
}

/** The surface a form sheet rises on, for the scheme in force. */
export function useSheetColors() {
  return SHEET_COLORS[useSchemeName()];
}

/** The V2 board tokens MD3 has no role for, for the scheme in force. */
export function useV2Colors() {
  return V2_COLORS[useSchemeName()];
}

/** Half a dp, as the boards draw the light edge of a dark card. */
const CARD_RIM_WIDTH = 0.5;

/** What every card is filled with: white on paper, and on the dark page a light edge that keeps it apart. */
export function useCardSurface() {
  const { colors } = useTheme();
  const { cardRim } = useV2Colors();
  return {
    backgroundColor: colors.surface,
    borderColor: cardRim ?? undefined,
    // Zero, never absent: when a mounted view loses its border width, Android
    // clips away everything inside a rounded card until it mounts again.
    borderWidth: cardRim === null ? 0 : CARD_RIM_WIDTH,
  };
}

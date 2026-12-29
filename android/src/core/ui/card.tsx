import type { ComponentProps } from "react";
import { Card as PaperCard } from "react-native-paper";

import { useCardSurface } from "@/core/ui/scheme-colors";
import { RADIUS } from "@/core/ui/theme";

type CardProps = Omit<ComponentProps<typeof PaperCard>, "mode" | "elevation">;

/**
 * Every card in the app, at one radius and one fill.
 *
 * Paper derives a card's corner from `3 × roundness`, and the app's roundness
 * is 8 — so a Paper card came out at 24 while every card written by hand used
 * `RADIUS.card`, 22. Two points, on ten screens, next to each other: that gap
 * is the whole of the "two apps stuck together" feeling, and it is invisible
 * in any single screenshot.
 *
 * It is Paper's contained card on `surface`, not on Paper's own
 * `surfaceVariant`: every card reads as the same sheet of paper the ledger
 * cards are.
 *
 * `borderRadius` in `style` wins over Paper's own, and Paper hands it down to
 * the content and the outline overlay too, so one value settles all three.
 */
export function Card({ style, ...rest }: CardProps) {
  const cardSurface = useCardSurface();

  return (
    <PaperCard
      {...rest}
      mode="contained"
      style={[{ borderRadius: RADIUS.card }, cardSurface, style]}
    />
  );
}

Card.Content = PaperCard.Content;

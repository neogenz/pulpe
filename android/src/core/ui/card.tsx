import type { ComponentProps } from "react";
import { Card as PaperCard } from "react-native-paper";

import { useCardSurface } from "@/core/ui/scheme-colors";
import { RADIUS } from "@/core/ui/theme";

type PaperCardProps = ComponentProps<typeof PaperCard>;

/**
 * Every card in the app, at one radius and one fill.
 *
 * Paper derives a card's corner from `3 × roundness`, and the app's roundness
 * is 8 — so a Paper card came out at 24 while every card written by hand used
 * `RADIUS.card`, 22. Two points, on ten screens, next to each other: that gap
 * is the whole of the "two apps stuck together" feeling, and it is invisible
 * in any single screenshot.
 *
 * A contained card is Paper's `surfaceVariant`, a grey that disappears into
 * the sage canvas. It takes `surface` instead — iOS's `surfaceContainerLowest`
 * — so every card reads as the same sheet of paper the ledger cards are.
 *
 * `borderRadius` in `style` wins over Paper's own, and Paper hands it down to
 * the content and the outline overlay too, so one value settles all three.
 */
export function Card({ style, ...rest }: PaperCardProps) {
  const cardSurface = useCardSurface();
  const fill = rest.mode === "contained" && cardSurface;

  return (
    <PaperCard {...rest} style={[{ borderRadius: RADIUS.card }, fill, style]} />
  );
}

Card.Content = PaperCard.Content;
Card.Actions = PaperCard.Actions;
Card.Cover = PaperCard.Cover;
Card.Title = PaperCard.Title;

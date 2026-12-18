import { Text } from "react-native-paper";

import { useHeroColors } from "@/core/ui/scheme-colors";
import { BRAND_TYPE, TABULAR_DIGITS } from "@/core/ui/theme";

const BOLD = /<b>(.*?)<\/b>/;

interface FigureSentenceProps {
  /** A translated sentence whose figures sit in `<b>…</b>`. */
  children: string;
  /** `caption` is the 13 of a bar's legend, `body` the 15 of a card. */
  size?: "caption" | "body";
}

/** A sentence whose figures are set in the brand face: `<b>500</b> par mois`. */
export function FigureSentence({
  children,
  size = "caption",
}: FigureSentenceProps) {
  const hero = useHeroColors();
  const parts = children.split(BOLD);
  const text = size === "caption" ? CAPTION : BODY;

  return (
    <Text
      accessibilityLabel={children.replace(/<\/?b>/g, "")}
      style={[text, TABULAR_DIGITS, { color: hero.support }]}
    >
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <Text
            key={index}
            style={[
              size === "caption"
                ? BRAND_TYPE.legendFigure
                : BRAND_TYPE.bodyFigure,
              { color: hero.ink },
            ]}
          >
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}

const CAPTION = { fontSize: 13, lineHeight: 18 } as const;
const BODY = { fontSize: 15, lineHeight: 22 } as const;

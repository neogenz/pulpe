import { Text, useTheme } from "react-native-paper";

import { splitTagged, stripTags } from "@/core/ui/tagged-text";
import { BRAND_TYPE, TABULAR_DIGITS } from "@/core/ui/theme";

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
  const theme = useTheme();
  const base = size === "caption" ? CAPTION : BODY;

  return (
    <Text
      accessibilityLabel={stripTags(children)}
      style={[base, TABULAR_DIGITS, { color: theme.colors.onSurfaceVariant }]}
    >
      {splitTagged(children).map(({ tag, text }, index) =>
        tag === null ? (
          text
        ) : (
          <Text
            key={index}
            style={[
              size === "caption"
                ? BRAND_TYPE.legendFigure
                : BRAND_TYPE.bodyFigure,
              { color: theme.colors.onSurface },
            ]}
          >
            {text}
          </Text>
        ),
      )}
    </Text>
  );
}

const CAPTION = { fontSize: 13, lineHeight: 18 } as const;
const BODY = { fontSize: 15, lineHeight: 22 } as const;

import type { ReactNode } from "react";
import { PixelRatio, StyleSheet, View } from "react-native";

import { useV2Colors } from "@/core/ui/scheme-colors";

/** Height of the band, as a share of the font size: the board's `0.92em`. */
const BAND_EM = 0.92;
/** Where the band sits in the line box, as the board's `background-position: 56%`. */
const BAND_OFFSET = 0.56;
/** The felt-tip pass leans a little instead of running level. */
const BAND_LEAN = "2deg";
/** Beyond the text on each side, as a share of the font size. */
const BAND_BLEED_EM = 0.08;
const CORNERS_EM = {
  topLeft: 0.12,
  topRight: 0.08,
  bottomRight: 0.1,
  bottomLeft: 0.06,
} as const;

interface TextHighlightProps {
  children: ReactNode;
  /** Of the text inside: the band is sized from them. */
  fontSize: number;
  lineHeight: number;
}

/**
 * A felt-tip band behind one line of text, once per screen: the figure the
 * screen exists to show. Drawn behind the text rather than as a background on
 * a nested `Text`, which has square corners and the whole line height. Hidden
 * from TalkBack — it carries no information the text does not.
 */
export function TextHighlight({
  children,
  fontSize,
  lineHeight,
}: TextHighlightProps) {
  const v2 = useV2Colors();
  // The text grows with the system font size and the band must follow it.
  const scale = PixelRatio.getFontScale();
  const scaledFontSize = fontSize * scale;
  const scaledLineHeight = lineHeight * scale;
  const bandHeight = scaledFontSize * BAND_EM;
  const bleed = scaledFontSize * BAND_BLEED_EM;

  return (
    <View style={styles.host}>
      <View
        testID="text-highlight"
        pointerEvents="none"
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={{
          position: "absolute",
          left: -bleed,
          right: -bleed,
          top: (scaledLineHeight - bandHeight) * BAND_OFFSET,
          height: bandHeight,
          backgroundColor: v2.highlight,
          borderTopLeftRadius: scaledFontSize * CORNERS_EM.topLeft,
          borderTopRightRadius: scaledFontSize * CORNERS_EM.topRight,
          borderBottomRightRadius: scaledFontSize * CORNERS_EM.bottomRight,
          borderBottomLeftRadius: scaledFontSize * CORNERS_EM.bottomLeft,
          transform: [{ rotate: BAND_LEAN }],
        }}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { alignSelf: "flex-start", flexShrink: 1 },
});

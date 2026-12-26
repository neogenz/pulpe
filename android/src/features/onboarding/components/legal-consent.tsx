import { Linking, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { APP_URLS } from "@/core/ui/app-urls";
import { splitTagged, stripTags } from "@/core/ui/tagged-text";
import { ENTRY_COLORS, LEGEND_LABEL, SPACING } from "@/core/ui/theme";

const LINKS = {
  terms: APP_URLS.terms,
  privacy: APP_URLS.privacy,
} as const;

/**
 * Consent is implicit and stated where the commitment is made, rather than
 * behind a checkbox nobody reads. The sentence is one translated string with
 * its two links tagged `<terms>` and `<privacy>`, underlined as the boards draw
 * them; `forest` is the same paragraph on the welcome's green.
 */
export function LegalConsent({
  text,
  tone = "paper",
}: {
  text: string;
  tone?: "paper" | "forest";
}) {
  const theme = useTheme();
  const isForest = tone === "forest";
  const muted = {
    ...LEGEND_LABEL,
    color: isForest ? ENTRY_COLORS.soft : theme.colors.onSurfaceVariant,
  };
  const link = {
    ...styles.link,
    color: isForest ? ENTRY_COLORS.ink : theme.colors.primary,
  };

  return (
    <View style={styles.paragraph}>
      <Text
        style={[muted, isForest && styles.centred]}
        accessibilityLabel={stripTags(text)}
      >
        {splitTagged(text).map((part, index) =>
          part.tag === "terms" || part.tag === "privacy" ? (
            <Text
              key={index}
              style={link}
              accessibilityRole="link"
              onPress={() =>
                void Linking.openURL(LINKS[part.tag as keyof typeof LINKS])
              }
            >
              {part.text}
            </Text>
          ) : (
            part.text
          ),
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  paragraph: { paddingHorizontal: SPACING.sm },
  centred: { textAlign: "center" },
  link: { textDecorationLine: "underline" },
});

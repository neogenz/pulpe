import { useState } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { heroFigureSize } from "@/core/ui/amount-field";
import { HandArrow, HandNote } from "@/core/ui/hand-marks";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { BRAND_TYPE, SPACING } from "@/core/ui/theme";

import { StepScaffold } from "../components/step-scaffold";
import { canProceed } from "../onboarding-selectors";
import {
  goToNextStep,
  updateAnswers,
  useOnboardingStore,
} from "../onboarding-store";

const NAME_MAX_LENGTH = 50;
/** Room the hand note takes beside the name, which the name must leave free. */
const NOTE_RESERVE = 96;
/** From the name to the arrow, then from there to the words, as on the board. */
const NOTE_GAP = 10;
const WORDS_INSET = 25;

export function FirstNameStep({ onExit }: { onExit: () => void }) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const state = useOnboardingStore();
  const fontScale = useWindowDimensions().fontScale;
  // The room is read off the layout, not the window, as the amount field does.
  const [room, setRoom] = useState(0);
  const [nameWidth, setNameWidth] = useState(0);
  // The note is longer in English than in French: the name leaves the width it measures.
  const [noteWidth, setNoteWidth] = useState(0);
  // Not in enlarged text: the note takes half the row there, and the name would
  // shrink nearly to the size of its words.
  const reserve =
    fontScale > 1 ? 0 : Math.max(NOTE_RESERVE, noteWidth + NOTE_GAP);
  // A name too long to leave the note its room keeps the row, as on iOS. Until the
  // name is measured, the note would show on top of its first letter.
  const showsNote = nameWidth > 0 && nameWidth + NOTE_GAP + noteWidth <= room;

  const figure = BRAND_TYPE.monthFigure;
  const placeholder = t("onboarding.firstName.placeholder");
  // A long name steps down in size rather than running under the note, and so does the placeholder, which would be cut at the field's edge.
  const size = Math.min(
    figure.fontSize,
    heroFigureSize(
      state.firstName === "" ? placeholder.length : state.firstName.length,
      Math.max(room - reserve, 0),
      fontScale,
      figure.fontSize,
    ),
  );

  // No line height, which cuts an accent in a field. Never the role's own undone
  // with `undefined`: Android reads that as 0, and what is typed disappears.
  const nameStyle = {
    fontFamily: figure.fontFamily,
    fontSize: size,
    letterSpacing: (figure.letterSpacing * size) / figure.fontSize,
    color: theme.colors.onSurface,
  };

  return (
    <StepScaffold
      isCtaEnabled={canProceed(state)}
      title={t("onboarding.firstName.title")}
      subtitle={t("onboarding.firstName.subtitle")}
      onContinue={goToNextStep}
      onExit={onExit}
    >
      {/* The step answers what is typed: the name itself, large, with a note
          written beside it once there is one. */}
      <View
        style={styles.name}
        onLayout={(event: LayoutChangeEvent) =>
          setRoom(event.nativeEvent.layout.width)
        }
      >
        <TextInput
          value={state.firstName}
          onChangeText={(firstName) => updateAnswers({ firstName })}
          placeholder={placeholder}
          placeholderTextColor={v2.ink3}
          cursorColor={theme.colors.primary}
          selectionColor={theme.colors.primary}
          autoFocus
          autoCapitalize="words"
          autoComplete="given-name"
          returnKeyType="done"
          maxLength={NAME_MAX_LENGTH}
          accessibilityLabel={t("onboarding.firstName.accessibility")}
          style={[nameStyle, styles.input]}
        />
        {/* Android sizes a field from the text it held one key earlier: the name
            lost its first letter as it grew back, and the note stood too far from
            it. So the field fills the row, and this copy says where the name ends. */}
        <Text
          testID="first-name-probe"
          numberOfLines={1}
          importantForAccessibility="no-hide-descendants"
          onLayout={(event: LayoutChangeEvent) =>
            setNameWidth(event.nativeEvent.layout.width)
          }
          style={[nameStyle, styles.probe]}
        >
          {state.firstName}
        </Text>
        {state.firstName.trim() !== "" && (
          <View
            pointerEvents="none"
            style={[
              styles.note,
              // Off screen, not unmounted: its width decides whether it fits.
              { left: showsNote ? nameWidth + NOTE_GAP : -10000 },
            ]}
            onLayout={(event: LayoutChangeEvent) =>
              setNoteWidth(event.nativeEvent.layout.width)
            }
          >
            <View style={styles.words}>
              <HandNote>{t("onboarding.firstName.note")}</HandNote>
            </View>
            <HandArrow />
          </View>
        )}
      </View>
    </StepScaffold>
  );
}

const styles = StyleSheet.create({
  // Four more than the fields' gutter: the name lines up with the question.
  name: { marginLeft: SPACING.xs },
  // As tall as the largest name: one that steps down keeps the same middle,
  // where the arrow ends.
  input: {
    minHeight: 90,
    textAlignVertical: "center",
    includeFontPadding: false,
    padding: 0,
    margin: 0,
  },
  probe: { position: "absolute", left: -10000 },
  // The arrow opens the note, so that it ends on the name's last letter however
  // long the words are. Held by the bottom: larger words grow away from the name.
  note: { position: "absolute", bottom: 30 },
  words: { marginLeft: WORDS_INSET, marginBottom: 3 },
});

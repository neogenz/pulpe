import { useState } from "react";
import {
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { heroFigureSize } from "@/core/ui/amount-field";
import { HandNote } from "@/core/ui/hand-marks";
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
const NOTE_GAP = SPACING.sm;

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
  const reserve = Math.max(NOTE_RESERVE, noteWidth + NOTE_GAP);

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
          onLayout={(event: LayoutChangeEvent) =>
            setNameWidth(event.nativeEvent.layout.width)
          }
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
          style={[
            figure,
            {
              fontSize: size,
              // Any line shorter than the font's own cuts an accent in a field.
              lineHeight: undefined,
              color: theme.colors.onSurface,
            },
            styles.input,
            { maxWidth: Math.max(room - reserve, 0) || undefined },
          ]}
        />
        {state.firstName.trim() !== "" && (
          <View
            style={[styles.note, { left: nameWidth + NOTE_GAP }]}
            onLayout={(event: LayoutChangeEvent) =>
              setNoteWidth(event.nativeEvent.layout.width)
            }
          >
            <HandNote hasArrow>{t("onboarding.firstName.note")}</HandNote>
          </View>
        )}
      </View>
    </StepScaffold>
  );
}

const styles = StyleSheet.create({
  // Four more than the fields' gutter: the name lines up with the question.
  name: { marginLeft: SPACING.xs, minHeight: 90 },
  input: { alignSelf: "flex-start", minWidth: 40, padding: 0, margin: 0 },
  // The arrow leans in from the right and ends on the name's last letter.
  note: { position: "absolute", top: -SPACING.sm },
});

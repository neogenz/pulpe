import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
  Children,
  type ComponentProps,
  Fragment,
  isValidElement,
  type ReactNode,
  type Ref,
  useImperativeHandle,
} from "react";
import {
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
  type AccessibilityState,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput as NativeTextInput,
  type TextInputProps,
  type TextStyle,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";

import { useFieldAutoFocus } from "./keyboard-scroll";
import { useRipple } from "./ripple";
import {
  useCardSurface,
  useFinancialColors,
  useV2Colors,
} from "./scheme-colors";
import { ICON_SIZE, LEGEND_LABEL, RADIUS, SHEET, SPACING } from "./theme";

/**
 * The small parts the sheets of the boards are made of: a framed text field, a
 * card of rows, the words that name a block and the line that explains it.
 * Amounts never sit in a frame (`AmountField`); a text field always does.
 */

/** The name of a block, above it: « Quand ? », « D'où vient l'argent ? ». */
export function SheetLabel({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={[
        LEGEND_LABEL,
        styles.label,
        { color: theme.colors.onSurfaceVariant },
      ]}
    >
      {children}
    </Text>
  );
}

/** The line under a block that says what it does. */
export function SheetCaption({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  const theme = useTheme();
  return (
    <Text
      style={[
        LEGEND_LABEL,
        styles.caption,
        { color: theme.colors.onSurfaceVariant },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

interface SheetTextFieldProps extends Pick<
  TextInputProps,
  | "value"
  | "onChangeText"
  | "placeholder"
  | "maxLength"
  | "multiline"
  | "autoFocus"
  | "onFocus"
  | "onBlur"
  | "keyboardType"
  | "autoCapitalize"
  | "autoComplete"
  | "autoCorrect"
  | "secureTextEntry"
  | "editable"
  | "onSubmitEditing"
  | "returnKeyType"
> {
  /** Spoken by TalkBack: the frame carries no floating label. */
  label: string;
  testID?: string;
  /** An icon before the text, as the onboarding's e-mail and password fields draw one. */
  leadingIcon?: ComponentProps<typeof MaterialCommunityIcons>["name"];
  /** What sits at the end of the line: a tick, an eye. */
  trailing?: ReactNode;
  /** The frame turns the destructive red, as the onboarding's refused e-mail. */
  isInvalid?: boolean;
  /** A key typed in groups, on several lines in a fixed-width face: the recovery key. */
  isMonospace?: boolean;
  /** Room for a few sentences from the start, where one line would ask for a word. */
  isMessage?: boolean;
  ref?: Ref<NativeTextInput>;
}

/** A line of text, framed: the one field of a sheet that keeps its border. */
export function SheetTextField({
  label,
  testID,
  leadingIcon,
  trailing,
  isInvalid = false,
  isMonospace = false,
  isMessage = false,
  autoFocus = false,
  ref,
  ...rest
}: SheetTextFieldProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  const focus = useFieldAutoFocus<NativeTextInput>(autoFocus);
  useImperativeHandle(ref, () => focus.ref.current as NativeTextInput);
  return (
    <View
      style={[
        styles.field,
        leadingIcon !== undefined || trailing !== undefined
          ? styles.fieldWithParts
          : null,
        {
          backgroundColor: theme.colors.surface,
          borderColor: isInvalid ? financial.destructive : v2.line2,
          borderWidth: isInvalid ? 1.5 : 1,
        },
      ]}
    >
      {leadingIcon !== undefined && (
        <MaterialCommunityIcons
          name={leadingIcon}
          size={ICON_SIZE.md - 2}
          color={theme.colors.onSurfaceVariant}
          importantForAccessibility="no"
        />
      )}
      <NativeTextInput
        {...rest}
        {...focus}
        testID={testID}
        accessibilityLabel={label}
        placeholderTextColor={v2.ink3}
        cursorColor={theme.colors.primary}
        selectionColor={theme.colors.primary}
        style={[
          styles.fieldText,
          isMonospace && styles.fieldMono,
          isMessage && styles.fieldMessage,
          leadingIcon !== undefined || trailing !== undefined
            ? styles.fieldTextWithParts
            : null,
          { color: theme.colors.onSurface },
        ]}
      />
      {trailing}
    </View>
  );
}

/** The card of a sheet's rows: white, a hairline ring, rows split by hairlines. */
export function FormCard({
  children,
  testID,
}: {
  children: ReactNode;
  testID?: string;
}) {
  const cardSurface = useCardSurface();
  const v2 = useV2Colors();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View
      testID={testID}
      style={[
        cardSurface,
        styles.card,
        { borderColor: cardSurface.borderColor ?? v2.line },
      ]}
    >
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 && (
            <View style={[styles.divider, { backgroundColor: v2.line }]} />
          )}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

interface FormRowProps {
  label: string;
  /** One quiet line under the label. */
  caption?: string;
  /** What the row holds, at the right, in the quiet ink. */
  value?: string;
  valueColor?: string;
  /** The value reads as the answer the row holds, in the ink. */
  isValueBold?: boolean;
  /** Anything at the right instead of a value: a switch, an amount. */
  trailing?: ReactNode;
  /** A row that opens something shows the board's chevron and ripples. */
  onPress?: () => void;
  hasChevron?: boolean;
  isBold?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  /** What a control nested in the row does, reachable from the row itself: TalkBack never focuses a child of a pressable. */
  accessibilityActions?: AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
  testID?: string;
}

/** A row of a form card: its name at the left, its value at the right. */
export function FormRow({
  label,
  caption,
  value,
  valueColor,
  isValueBold = false,
  trailing,
  onPress,
  hasChevron = false,
  isBold = false,
  accessibilityLabel,
  accessibilityState,
  accessibilityActions,
  onAccessibilityAction,
  testID,
}: FormRowProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();

  const body = (
    <>
      <View
        style={[
          styles.rowText,
          value !== undefined && styles.rowTextBesideValue,
        ]}
      >
        <Text
          style={[
            styles.rowLabel,
            isBold && styles.bold,
            { color: theme.colors.onSurface },
          ]}
        >
          {label}
        </Text>
        {caption !== undefined && (
          <Text
            style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
          >
            {caption}
          </Text>
        )}
      </View>
      {value !== undefined && (
        <Text
          style={[
            styles.rowValue,
            isValueBold && styles.valueBold,
            {
              color:
                valueColor ??
                (isValueBold
                  ? theme.colors.onSurface
                  : theme.colors.onSurfaceVariant),
            },
          ]}
        >
          {value}
        </Text>
      )}
      {trailing}
      {hasChevron && (
        <MaterialCommunityIcons
          name="chevron-right"
          size={ICON_SIZE.md}
          color={v2.ink3}
          importantForAccessibility="no"
        />
      )}
    </>
  );

  if (onPress === undefined) {
    return (
      <View
        testID={testID}
        style={styles.row}
        accessible={accessibilityLabel !== undefined}
        // A control that cannot open now is still read as the button it is.
        accessibilityRole={
          accessibilityState?.disabled === true ? "button" : undefined
        }
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
      >
        {body}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      android_ripple={ripple}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      style={styles.row}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: { fontWeight: "600", paddingLeft: SPACING.xs },
  // Starts where the label above the block does.
  caption: { paddingHorizontal: SPACING.xs },
  field: {
    minHeight: SHEET.fieldHeight,
    borderRadius: RADIUS.field,
    borderWidth: 1,
    paddingHorizontal: SPACING.md - 2,
    justifyContent: "center",
  },
  fieldWithParts: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + 2,
  },
  fieldText: { fontSize: 17, paddingVertical: SPACING.sm, minHeight: 48 },
  fieldTextWithParts: { flex: 1 },
  fieldMono: {
    fontFamily: "monospace",
    fontSize: 16,
    lineHeight: 25,
    letterSpacing: 0.5,
    minHeight: 96,
    paddingVertical: SPACING.md - 2,
    textAlignVertical: "top",
  },
  fieldMessage: {
    minHeight: 128,
    paddingVertical: SPACING.md - 2,
    textAlignVertical: "top",
  },
  card: {
    borderRadius: RADIUS.formCard,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.md - 2,
    overflow: "hidden",
  },
  divider: { height: StyleSheet.hairlineWidth },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    minHeight: SHEET.rowHeight,
    paddingVertical: SPACING.sm,
  },
  // Beside a control or an amount, the words wrap rather than push it out of the card.
  rowText: { flexGrow: 1, flexShrink: 1, gap: SPACING.xxs },
  // Beside a value, the label keeps its words whole up to two thirds of the row; the value takes what is left and wraps at large text sizes.
  rowTextBesideValue: { flexShrink: 0, maxWidth: "65%" },
  rowLabel: { fontSize: 16, lineHeight: 22 },
  bold: { fontWeight: "700" },
  valueBold: { fontWeight: "600" },
  // Grows past the label's cap, or a short value would leave its chevron short of the edge.
  rowValue: {
    flexGrow: 1,
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 22,
    textAlign: "right",
  },
});

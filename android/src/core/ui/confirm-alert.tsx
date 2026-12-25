import type { ReactNode } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";

import { ActionButton } from "./action-button";
import { FieldError } from "./field-error";
import { useV2Colors } from "./scheme-colors";
import { useKeyboardHeight } from "./keyboard-inset";
import { ACTION_HEIGHT, ALERT, LEGEND_LABEL, RADIUS } from "./theme";

interface ConfirmAlertProps {
  isVisible: boolean;
  onDismiss: () => void;
  title: string;
  /** One line break = one paragraph. */
  message?: string;
  /** One quieter line under the message. */
  note?: string;
  /** A block under the text: what the act does to a figure. */
  children?: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  /** Red, for what cannot be taken back; green otherwise. */
  isDestructive?: boolean;
  confirmDisabled?: boolean;
  /** Shows the wait on the button and closes nothing, by tap or by back. */
  isBusy?: boolean;
  /** The failure of the last attempt, above the buttons. */
  error?: string | null;
  /**
   * The refusal's words when « Annuler » is not the right one: « Garder CHF ».
   * `null` draws no refusal, for a notice that asks nothing.
   */
  cancelLabel?: string | null;
  /** A milder pill between the two, e.g. « Archiver plutôt ». */
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** Whether a tap outside or the system back closes it. Off while a call is in flight. */
  dismissable?: boolean;
}

/**
 * A confirmation as the boards draw it, in its own window so it opens over a
 * sheet as well as over a screen: a small centred card on a dimmed
 * screen, a question, what it touches, then the buttons stacked, the action
 * first and the refusal in text under it, never beside it. The text scrolls
 * when the screen is short or the font large; the buttons never leave.
 */
export function ConfirmAlert({
  isVisible,
  onDismiss,
  title,
  message,
  note,
  children,
  confirmLabel,
  onConfirm,
  isDestructive = false,
  confirmDisabled = false,
  isBusy = false,
  error = null,
  cancelLabel,
  secondaryLabel,
  onSecondary,
  dismissable = !isBusy,
}: ConfirmAlertProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const canDismiss = dismissable && !isBusy;

  return (
    <Modal
      testID="confirm-alert-modal"
      visible={isVisible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={canDismiss ? onDismiss : () => undefined}
    >
      <View
        style={[styles.backdrop, { backgroundColor: theme.colors.backdrop }]}
      >
        <Pressable
          testID="confirm-alert-backdrop"
          style={StyleSheet.absoluteFill}
          // A scrim that rippled would light up the whole screen behind the card.
          android_ripple={null}
          onPress={canDismiss ? onDismiss : undefined}
          accessible={false}
          importantForAccessibility="no"
        />
        <View
          accessibilityViewIsModal
          style={[styles.card, { backgroundColor: v2.alert }]}
        >
          <View
            testID="confirm-alert"
            accessibilityRole="alert"
            style={styles.content}
          >
            <ScrollView
              testID="confirm-alert-body"
              style={{
                maxHeight: (height - keyboardHeight) * ALERT.bodyMaxHeight,
              }}
              contentContainerStyle={styles.body}
            >
              <Text
                accessibilityRole="header"
                style={[styles.title, { color: theme.colors.onSurface }]}
              >
                {title}
              </Text>
              {message?.split("\n").map((paragraph, index) => (
                <Text
                  key={index}
                  style={[
                    styles.message,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {paragraph}
                </Text>
              ))}
              {note !== undefined && (
                <Text
                  style={[
                    LEGEND_LABEL,
                    styles.note,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {note}
                </Text>
              )}
              {children !== undefined && (
                <View style={styles.slot}>{children}</View>
              )}
            </ScrollView>
            {error !== null && <FieldError visible>{error}</FieldError>}
            <View style={styles.actions}>
              <ActionButton
                variant={isDestructive ? "destructive" : "primary"}
                onPress={onConfirm}
                disabled={confirmDisabled || isBusy}
                loading={isBusy}
                contentStyle={styles.buttonContent}
              >
                {confirmLabel}
              </ActionButton>
              {secondaryLabel !== undefined && (
                <ActionButton
                  variant="secondary"
                  onPress={onSecondary}
                  disabled={isBusy}
                  contentStyle={styles.buttonContent}
                >
                  {secondaryLabel}
                </ActionButton>
              )}
              {cancelLabel !== null && (
                <ActionButton
                  variant="text"
                  onPress={onDismiss}
                  disabled={isBusy}
                  contentStyle={styles.buttonContent}
                >
                  {cancelLabel ?? t("common.cancel")}
                </ActionButton>
              )}
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "center", alignItems: "center" },
  card: {
    borderRadius: RADIUS.zone,
    marginHorizontal: ALERT.inset,
    width: "100%",
    maxWidth: ALERT.maxWidth,
    overflow: "hidden",
  },
  content: {
    paddingTop: ALERT.paddingTop,
    paddingHorizontal: ALERT.paddingHorizontal,
    paddingBottom: ALERT.paddingBottom,
  },
  body: { gap: ALERT.gap },
  slot: { marginTop: ALERT.gap / 3 },
  title: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: "700",
    textAlign: "center",
  },
  message: { fontSize: 15, lineHeight: 20, textAlign: "center" },
  note: { textAlign: "center" },
  actions: { gap: ALERT.actionsGap, marginTop: ALERT.actionsTop },
  buttonContent: { minHeight: ACTION_HEIGHT.text },
});

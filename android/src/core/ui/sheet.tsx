import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import {
  Divider,
  IconButton,
  Text,
  ThemeProvider,
  useTheme,
} from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTranslation } from "@/core/i18n/locale-store";

import { sheetBox, useKeyboardHeight } from "./keyboard-inset";
import {
  RevealContext,
  SheetShownContext,
  useRevealScroll,
} from "./keyboard-scroll";
import { useRipple } from "./ripple";
import { useSheetColors, useV2Colors } from "./scheme-colors";
import { BRAND_TYPE, RADIUS, SHEET, SPACING, TOUCH_TARGET } from "./theme";

/**
 * Keeps a whole block of the sheet on screen while it holds the focus, not just
 * its text field: the tags that match what is being typed, say. Pass the block
 * on focus and `null` on blur; the sheet scrolls it back into view each time
 * the keyboard or the content resizes the body. A plain field takes `FieldBlock`.
 */
export function useRevealInSheet() {
  return useContext(RevealContext);
}

interface FormModalProps {
  isVisible: boolean;
  onDismiss: () => void;
  isBusy?: boolean;
  /** Left out by a page that carries its own heading, such as a guide. */
  title?: string;
  /** Sits under the title, for the one line of context a form sometimes needs. */
  subtitle?: string;
  /**
   * Pinned below the body rather than scrolled with it. A form long enough to
   * scroll — a dozen tags is enough — otherwise pushes its own submit button
   * off the bottom of the screen, which is exactly where it must never be.
   */
  footer?: ReactNode;
  /**
   * Where the Android back action goes in a form of several steps: one step
   * back, not out. The scrim still dismisses — a tap outside must never quietly
   * change the step under the user's eyes.
   */
  onBack?: () => void;
  showsBackButton?: boolean;
  /**
   * Never shrinks while open: a sheet of several steps of different lengths
   * keeps its tallest height, so its footer does not jump at each step.
   */
  holdsHeight?: boolean;
  /**
   * Takes all the height the screen leaves it from the start: for pages whose
   * tallest only comes later (a guide, then a long form), so none of them jumps.
   */
  fillsHeight?: boolean;
  /** A 48dp button, such as « ? », at the right of the title. */
  headerAction?: ReactNode;
  /** Off for a page whose header action is already its way out (« Passer »). */
  showsCloseButton?: boolean;
  /** A guide's step: each new one opens at its top, not where the last one was scrolled. */
  page?: number;
  children?: ReactNode;
}

/**
 * The one shape every form modal in the app takes: a card anchored to the
 * bottom edge, a scrolling body, and actions that stay put. It slides up and
 * rounds its top corners like a Material bottom sheet, and stops there: no
 * drag handle, no swipe, no sheet library — `android/DESIGN.md` says why.
 *
 * Getting out of the keyboard's way is this component's job alone, which is why
 * no call site owns a `KeyboardAvoidingView`: eleven of the seventeen sheets
 * hold both a text field and a pinned footer, and a submit button under the
 * keys is the one place it must never be. `sheetBox` says how, and why the
 * window's own height cannot be asked.
 */
export function FormModal({
  isVisible,
  onDismiss,
  isBusy = false,
  title,
  subtitle,
  footer,
  onBack,
  showsBackButton = false,
  holdsHeight = false,
  fillsHeight = false,
  headerAction,
  showsCloseButton = true,
  page,
  children,
}: FormModalProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const ripple = useRipple();
  const sheet = useSheetColors();
  const { bottom } = useSafeAreaInsets();
  const hasBackButton = showsBackButton && onBack !== undefined;
  const v2 = useV2Colors();
  const box = sheetBox({
    windowHeight: height,
    keyboardHeight,
    safeBottom: bottom,
  });
  const [heldHeight, setHeldHeight] = useState(0);
  const { scrollRef, viewport, setRevealed, scrollProps } = useRevealScroll(
    keyboardHeight,
    isVisible,
  );
  const [isShown, setShown] = useState(false);
  // A sheet that closed starts the next opening as not on screen yet.
  if (!isVisible && isShown) setShown(false);
  const contentHeight = useRef(0);
  // Lines show only where content is hidden; state flips on a boundary, not each scroll frame.
  const [hiddenAbove, setHiddenAbove] = useState(false);
  const [hiddenBelow, setHiddenBelow] = useState(false);

  function updateEdges() {
    const { visible, offset } = viewport.current;
    setHiddenAbove(offset > 0);
    setHiddenBelow(offset + visible < contentHeight.current - 1);
  }

  // A step pushed over the form opens at its top, like a pushed screen, and
  // the form comes back where it was left: they share one scroll view.
  // `null` when the form's place is not held: 0 is a place, its top.
  const formOffset = useRef<number | null>(null);
  useEffect(() => {
    const scroll = scrollRef.current;
    if (showsBackButton) {
      formOffset.current = viewport.current.offset;
      scroll?.scrollTo({ y: 0, animated: false });
    } else if (formOffset.current !== null) {
      // The form lays out again first: scrolling now would clamp to the step's height.
      const y = formOffset.current;
      formOffset.current = null;
      requestAnimationFrame(() => scroll?.scrollTo({ y, animated: false }));
    }
  }, [showsBackButton, scrollRef, viewport]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [page, scrollRef]);
  // A sheet closed from a step must not hand its offset to the next opening.
  useEffect(() => {
    if (isVisible) return;
    formOffset.current = null;
  }, [isVisible]);

  const isBare =
    title === undefined &&
    subtitle === undefined &&
    headerAction === undefined &&
    !showsCloseButton &&
    !hasBackButton;

  return (
    <Modal
      testID="form-modal"
      visible={isVisible}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={isBusy ? () => undefined : (onBack ?? onDismiss)}
      onShow={() => setShown(true)}
    >
      <View
        style={[styles.backdrop, { backgroundColor: theme.colors.backdrop }]}
      >
        <Pressable
          testID="form-modal-backdrop"
          style={StyleSheet.absoluteFill}
          onPress={isBusy ? undefined : onDismiss}
          android_ripple={ripple}
          accessible={false}
          importantForAccessibility="no"
        />
        <View
          testID="form-modal-sheet"
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: sheet.background,
              // Never past what the keyboard leaves.
              minHeight: fillsHeight
                ? box.maxHeight
                : holdsHeight
                  ? Math.min(heldHeight, box.maxHeight)
                  : 0,
            },
            box,
          ]}
          onLayout={
            holdsHeight
              ? (event) => {
                  const { height: sheetHeight } = event.nativeEvent.layout;
                  setHeldHeight((held) => Math.max(held, sheetHeight));
                }
              : undefined
          }
        >
          {isBare ? (
            <View testID="form-modal-bare-top" style={styles.bareTop} />
          ) : (
            <View style={styles.header}>
              {/* The way out is at the left, as the boards draw it; a step pushed
                over the form shows the chevron in its place, and only the scrim
                still leaves the whole sheet. */}
              {hasBackButton ? (
                <IconButton
                  icon="chevron-left"
                  mode="contained"
                  containerColor={theme.colors.surface}
                  iconColor={theme.colors.onSurface}
                  disabled={isBusy}
                  onPress={onBack}
                  accessibilityLabel={t("common.back")}
                  testID="form-modal-back"
                  style={[styles.headerButton, { borderColor: v2.line }]}
                />
              ) : showsCloseButton ? (
                <IconButton
                  icon="close"
                  mode="contained"
                  containerColor={theme.colors.surface}
                  iconColor={theme.colors.onSurface}
                  disabled={isBusy}
                  onPress={onDismiss}
                  accessibilityLabel={t("common.close")}
                  testID="form-modal-close"
                  style={[styles.headerButton, { borderColor: v2.line }]}
                />
              ) : (
                <View style={styles.headerSlot} />
              )}
              <View style={styles.heading}>
                {title !== undefined && (
                  <Text
                    accessibilityRole="header"
                    textBreakStrategy="balanced"
                    style={[
                      BRAND_TYPE.barTitle,
                      styles.title,
                      { color: theme.colors.onSurface },
                    ]}
                  >
                    {title}
                  </Text>
                )}
                {subtitle !== undefined && (
                  <Text
                    variant="labelMedium"
                    style={[
                      styles.subtitle,
                      { color: theme.colors.onSurfaceVariant },
                    ]}
                  >
                    {subtitle}
                  </Text>
                )}
              </View>
              {headerAction ?? <View style={styles.headerSlot} />}
            </View>
          )}
          {/* Always laid out, only made transparent: a line that came and went would shift the form by its height. */}
          <Divider
            testID="form-modal-header-divider"
            style={hiddenAbove ? undefined : styles.edgeHidden}
          />

          {/* Paper paints an outlined field's notch in `background`; inside the
              sheet that has to be the sheet's own surface, or every label cuts a
              sage slot out of the warm one. */}
          <ThemeProvider
            theme={{
              ...theme,
              colors: { ...theme.colors, background: sheet.background },
            }}
          >
            <ScrollView
              testID="form-modal-body"
              {...scrollProps}
              contentContainerStyle={styles.body}
              onScroll={(event) => {
                scrollProps.onScroll(event);
                updateEdges();
              }}
              onLayout={(event) => {
                scrollProps.onLayout(event);
                updateEdges();
              }}
              onContentSizeChange={(_width, contentSize) => {
                contentHeight.current = contentSize;
                updateEdges();
                scrollProps.onContentSizeChange();
              }}
            >
              <SheetShownContext.Provider value={isShown}>
                <RevealContext.Provider value={setRevealed}>
                  {children}
                </RevealContext.Provider>
              </SheetShownContext.Provider>
            </ScrollView>
          </ThemeProvider>

          {footer !== undefined && (
            <>
              <Divider
                testID="form-modal-footer-divider"
                style={hiddenBelow ? undefined : styles.edgeHidden}
              />
              <View style={styles.footer}>{footer}</View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  edgeHidden: { backgroundColor: "transparent" },
  backdrop: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: RADIUS.zone,
    borderTopRightRadius: RADIUS.zone,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: SPACING.sm + SPACING.xs,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xs,
    gap: SPACING.sm,
  },
  /** A sheet that opens on its own disc and title: no empty bar above them. */
  bareTop: { height: SPACING.md },
  heading: { flex: 1, alignItems: "center", gap: SPACING.xxs },
  title: { textAlign: "center" },
  subtitle: { textAlign: "center" },
  headerSlot: { width: TOUCH_TARGET, height: TOUCH_TARGET },
  headerButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    margin: 0,
    borderRadius: RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  body: {
    paddingHorizontal: SHEET.gutter,
    paddingTop: SPACING.sm + SPACING.xs,
    paddingBottom: SPACING.lg,
    gap: SHEET.gap,
  },
  footer: {
    paddingHorizontal: SHEET.gutter,
    paddingTop: SPACING.sm + SPACING.xs,
    paddingBottom: SPACING.md,
    gap: SPACING.xs,
  },
});

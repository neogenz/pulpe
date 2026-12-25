import {
  createContext,
  type ComponentProps,
  type RefObject,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AppState,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  View,
  type ViewProps,
} from "react-native";

import { revealOffset, useKeyboardHeight } from "./keyboard-inset";
import { SPACING } from "./theme";

const SHEET_FOCUS_DELAY_MS = 400;

export const RevealContext = createContext<(target: View | null) => void>(
  () => undefined,
);

/** Whether the sheet around a field is on screen yet; `null` outside a sheet. */
export const SheetShownContext = createContext<boolean | null>(null);

/**
 * A scroll view that keeps a block of its content in sight while the keyboard
 * is up. Android's ScrollView only scrolls the focused input itself into view,
 * so whatever a field shows right under it, its error first, stays under the
 * keys or the pinned button.
 */
export function useRevealScroll(keyboardHeight: number, isVisible = true) {
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const viewport = useRef({ visible: 0, offset: 0 });
  const revealed = useRef<View | null>(null);

  function reveal() {
    const scroll = scrollRef.current;
    const content = contentRef.current;
    // The block is held while the keyboard is down: tapped again, a field that
    // kept the focus announces nothing, and still has to come back into sight.
    if (keyboardHeight === 0) return;
    if (revealed.current === null || scroll == null || content == null) return;
    revealed.current.measureLayout(content, (_x, top, _width, height) => {
      const y = revealOffset({ top, height, ...viewport.current });
      if (y !== undefined) scroll.scrollTo({ y });
    });
  }

  function setRevealed(target: View | null) {
    revealed.current = target;
    reveal();
  }

  // A sheet that closed opens again at its top, and no scroll event says so.
  useEffect(() => {
    if (isVisible) return;
    viewport.current.offset = 0;
    revealed.current = null;
  }, [isVisible]);

  return {
    scrollRef,
    viewport,
    setRevealed,
    scrollProps: {
      ref: scrollRef,
      // The typings want a ref that is never null; the runtime sets null on unmount.
      innerViewRef: contentRef as RefObject<View>,
      keyboardShouldPersistTaps: "handled" as const,
      scrollEventThrottle: 16,
      // Reached only by a field outside any `FieldBlock`: nothing is held for it.
      onFocus: () => setRevealed(null),
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        viewport.current.offset = event.nativeEvent.contentOffset.y;
      },
      onLayout: (event: LayoutChangeEvent) => {
        viewport.current.visible = event.nativeEvent.layout.height;
        reveal();
      },
      onContentSizeChange: reveal,
    },
  };
}

/**
 * The scroll of a page that holds text fields. The window does not shrink for
 * the keyboard (`keyboard-inset.ts`): `lift` is how much of it the keys cover,
 * left out when a button pinned under the scroll already stands above them.
 */
export function KeyboardScrollView({
  children,
  lift = 0,
  ...rest
}: Pick<
  ComponentProps<typeof ScrollView>,
  "children" | "contentContainerStyle"
> & { lift?: number }) {
  const keyboardHeight = useKeyboardHeight();
  const { scrollProps, setRevealed } = useRevealScroll(keyboardHeight);
  return (
    <ScrollView
      {...rest}
      {...scrollProps}
      testID="keyboard-scroll"
      style={{ marginBottom: lift }}
    >
      <RevealContext.Provider value={setRevealed}>
        {children}
      </RevealContext.Provider>
    </ScrollView>
  );
}

/**
 * A field with its label above and its error or caption below: the three stay
 * on screen together while the field is typed in. Nested, the innermost wins,
 * so a block may hold a field and the button that sends it.
 */
export function FieldBlock({ children, style, ...rest }: ViewProps) {
  const reveal = useContext(RevealContext);
  const block = useRef<View>(null);
  return (
    <View
      {...rest}
      ref={block}
      // Android drops a view that only groups others, and it could not be measured.
      collapsable={false}
      style={[styles.block, style]}
      onFocus={(event) => {
        event.stopPropagation();
        reveal(block.current);
      }}
    >
      {children}
    </View>
  );
}

/**
 * `autoFocus` for a field that may open inside a sheet. The native one runs
 * before the sheet's window can take the keyboard: the caret blinks and no key
 * shows. In a sheet the field waits for that window to have the focus.
 */
export function useFieldAutoFocus<Field extends { focus: () => void }>(
  wantsFocus: boolean,
) {
  const isShown = useContext(SheetShownContext);
  const field = useRef<Field>(null);
  // Like the native `autoFocus`, only what is asked at mount counts.
  const [wantedFocus] = useState(wantsFocus);
  useEffect(() => {
    if (!wantedFocus || isShown !== true) return;
    const focus = () => field.current?.focus();
    // The page behind loses the focus at the instant the sheet's window gets it:
    // asked any earlier, Android drops the keyboard and keeps the caret.
    const subscription = AppState.addEventListener("blur", focus);
    // Over another sheet the page lost it long ago, and nothing is announced.
    const fallback = setTimeout(focus, SHEET_FOCUS_DELAY_MS);
    return () => {
      subscription.remove();
      clearTimeout(fallback);
    };
  }, [isShown, wantedFocus]);
  return { ref: field, autoFocus: wantsFocus && isShown === null };
}

const styles = StyleSheet.create({
  block: { gap: SPACING.xs + SPACING.xxs },
});

import { Canvas, Group, Path, Skia } from "@shopify/react-native-skia";
import { useEffect, useMemo, useState } from "react";
import {
  AccessibilityInfo,
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";

import { useV2Colors } from "@/core/ui/scheme-colors";
import { BRAND_TYPE, HAND_MARKS } from "@/core/ui/theme";

/** The tick of the `Coche` board, in its 24-unit box. */
const TICK_PATH =
  "M5.6 12.7 C7 14 8.6 16 9.9 18.4 C12.2 13.4 15.3 9.2 19.4 5.6";
const BOX = 24;
/** The ring is already fading when the pen starts, as on iOS. */
const TRACE_DELAY_MS = 80;
const TRACE_MS = 220;

/**
 * How much of the stroke the pen has drawn, 0 to 1. Driven from JS, one frame
 * at a time for a fifth of a second, rather than by Reanimated: its worklets
 * runtime cannot load in a test, and with it every spec that lists a row. With
 * the system's animations off (the setting Reduce Motion reads on Android) the
 * tick appears at once.
 */
function useTraceProgress(isTraced: boolean) {
  const [progress, setProgress] = useState(isTraced ? 0 : 1);

  useEffect(() => {
    if (!isTraced) return;
    let isCancelled = false;
    let frame = 0;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => true)
      .then((isReduced) => {
        if (isCancelled) return;
        if (isReduced) {
          setProgress(1);
          return;
        }
        let startedAt: number | undefined;
        const step = (now: number) => {
          startedAt ??= now + TRACE_DELAY_MS;
          const elapsed = Math.min((now - startedAt) / TRACE_MS, 1);
          setProgress(Math.max(elapsed, 0));
          if (elapsed < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      });
    return () => {
      isCancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [isTraced]);

  return progress;
}

interface HandTickProps {
  size?: number;
  /** Trace the stroke as it appears; a tick that was already there just shows. */
  isTraced?: boolean;
}

/**
 * The mark of a pointed row: one stroke drawn by hand, alone, with no ring or
 * disc behind it. A fixed path rather than a wobble, so iOS draws the same
 * line. Hidden from TalkBack: the checkbox around it says « Pointé ».
 */
export function HandTick({
  size = HAND_MARKS.tickSize,
  isTraced = false,
}: HandTickProps) {
  const v2 = useV2Colors();
  const path = useMemo(() => Skia.Path.MakeFromSVGString(TICK_PATH), []);
  const end = useTraceProgress(isTraced);

  if (path === null) return null;
  const scale = size / BOX;

  return (
    <View
      testID="hand-tick"
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ width: size, height: size }}
    >
      <Canvas style={StyleSheet.absoluteFill}>
        <Group transform={[{ scale }]}>
          <Path
            path={path}
            style="stroke"
            strokeWidth={HAND_MARKS.lineWidth / scale}
            strokeCap="round"
            strokeJoin="round"
            color={v2.handMark}
            start={0}
            end={end}
          />
        </Group>
      </Canvas>
    </View>
  );
}

/** The arrow under a hand note, as drawn on the boards, in its 40 x 44 box. */
const ARROW_SHAFT = "M30 2 C33 14 26 28 8 36";
const ARROW_HEAD = "M13.5 28.9 L8 36 L17 36.6";
const ARROW_BOX = { width: 40, height: 44 } as const;
/** Where the arrow ends, from the left of its box. */
export const ARROW_TIP_INSET = 8;
const ARROW_STROKE = 2;
/** The note leans like a pen note, not a label. */
const NOTE_LEAN = "-3deg";

interface HandNoteProps {
  children: string;
  /** Draws the arrow that points from the note to what it speaks of. */
  hasArrow?: boolean;
}

/**
 * A remark written in the margin of a figure: plain Poppins leaning three
 * degrees, optionally with a drawn arrow. The text is information and is read;
 * the arrow is only a gesture, hidden from TalkBack. The screen places it.
 */
export function HandNote({ children, hasArrow = false }: HandNoteProps) {
  const theme = useTheme();

  return (
    <View style={styles.note}>
      <Text
        style={[
          BRAND_TYPE.handNote,
          { color: theme.colors.onSurface, transform: [{ rotate: NOTE_LEAN }] },
        ]}
      >
        {children}
      </Text>
      {hasArrow && (
        <View style={styles.arrow}>
          <HandArrow />
        </View>
      )}
    </View>
  );
}

/** The drawn arrow alone, for a figure that places it itself. */
export function HandArrow() {
  const theme = useTheme();
  const shaft = useMemo(() => Skia.Path.MakeFromSVGString(ARROW_SHAFT), []);
  const head = useMemo(() => Skia.Path.MakeFromSVGString(ARROW_HEAD), []);
  if (shaft === null || head === null) return null;

  return (
    <View
      testID="hand-note-arrow"
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={ARROW_BOX}
    >
      <Canvas style={StyleSheet.absoluteFill}>
        {[shaft, head].map((path, index) => (
          <Path
            key={index}
            path={path}
            style="stroke"
            strokeWidth={ARROW_STROKE}
            strokeCap="round"
            strokeJoin="round"
            color={theme.colors.onSurface}
          />
        ))}
      </Canvas>
    </View>
  );
}

/** The ring of the `Budgets` board, in the 100 x 70 box its SVG stretches. */
const RING_PATH =
  "M14 12 C32 1 76 0 91 13 C103 26 99 55 78 63 C52 72 12 68 4 47 C-2 28 12 9 38 5";
const RING_BOX = { width: 100, height: 70 } as const;
/** How far the ring goes beyond the cell it circles, on each side. */
const RING_BLEED = 9;
const RING_STROKE = 2.2;

/** The ring's path with every point stretched to the size it is drawn at. */
function stretchedRing(width: number, height: number): string {
  let index = 0;
  return RING_PATH.replace(/-?\d+(\.\d+)?/g, (value) => {
    const isX = index % 2 === 0;
    index += 1;
    return String(
      (
        Number(value) *
        (isX ? width / RING_BOX.width : height / RING_BOX.height)
      ).toFixed(2),
    );
  });
}

/**
 * A ring drawn round the box it is placed in, as if with a pen: it spills a
 * few points beyond the box on every side. Only a gesture, hidden from
 * TalkBack; the cell it circles says « en cours » itself.
 */
export function HandRing() {
  const v2 = useV2Colors();
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const path = useMemo(
    () =>
      size === null
        ? null
        : Skia.Path.MakeFromSVGString(stretchedRing(size.width, size.height)),
    [size],
  );

  return (
    <View
      testID="hand-ring"
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      onLayout={(event: LayoutChangeEvent) =>
        setSize({
          width: event.nativeEvent.layout.width,
          height: event.nativeEvent.layout.height,
        })
      }
      style={styles.ring}
    >
      {path !== null && (
        <Canvas style={StyleSheet.absoluteFill}>
          <Path
            path={path}
            style="stroke"
            strokeWidth={RING_STROKE}
            strokeCap="round"
            strokeJoin="round"
            color={v2.handMark}
          />
        </Canvas>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    position: "absolute",
    left: -RING_BLEED,
    right: -RING_BLEED,
    top: -RING_BLEED,
    bottom: -RING_BLEED,
  },
  note: { alignItems: "flex-end" },
  // Air above the arrow, or its tail reads as the leg of a « p » in the note.
  arrow: { marginRight: 36, marginTop: 3 },
});

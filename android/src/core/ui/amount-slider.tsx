import { useEffect, useState } from "react";
import {
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";

import { useV2Colors } from "./scheme-colors";
import { RADIUS, SLIDER, TOUCH_TARGET } from "./theme";

/** The amount a touch at `x` points along a rail `width` wide stands for. */
export function sliderValueAt(
  x: number,
  width: number,
  max: number,
  step: number,
): number {
  if (width <= 0) return 0;
  const travel = width - SLIDER.thumb;
  if (travel <= 0) return 0;
  // The thumb's centre travels from half a thumb in to half a thumb short of the end.
  const ratio = Math.min(1, Math.max(0, (x - SLIDER.thumb / 2) / travel));
  return Math.min(max, Math.round((ratio * max) / step) * step);
}

interface AmountSliderProps {
  value: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  accessibilityLabel: string;
  /** What a screen reader says for the current value: « 500 CHF ». */
  valueText: string;
}

/**
 * A rail from 0 to `max` and a thumb to drag along it, as the boards'
 * `.slider`. The whole row takes the touch, so the finger never has to find a
 * 28-point thumb; for a screen reader it is an adjustable control that moves one
 * step at a time.
 */
export function AmountSlider({
  value,
  max,
  step,
  onChange,
  accessibilityLabel,
  valueText,
}: AmountSliderProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const [width, setWidth] = useState(0);
  // What the gesture reads: the pan responder is made once, so it cannot close over props.
  const [latest] = useState({ width, max, step, onChange });
  useEffect(() => {
    Object.assign(latest, { width, max, step, onChange });
  });
  const [pan] = useState(() => {
    let origin = 0;
    const move = (dx: number) => {
      const { width: rail, max: top, step: unit, onChange: change } = latest;
      change(sliderValueAt(origin + dx, rail, top, unit));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // A drag along the rail is not a scroll of the sheet under it.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        origin = event.nativeEvent.locationX;
        move(0);
      },
      onPanResponderMove: (_event, gesture) => move(gesture.dx),
    });
  });

  function nudge(event: AccessibilityActionEvent) {
    const direction = event.nativeEvent.actionName === "increment" ? 1 : -1;
    onChange(Math.min(max, Math.max(0, value + direction * step)));
  }

  const ratio = max <= 0 ? 0 : Math.min(1, Math.max(0, value / max));
  const travel = Math.max(0, width - SLIDER.thumb);

  return (
    <View
      {...pan.panHandlers}
      onLayout={(event: LayoutChangeEvent) =>
        setWidth(event.nativeEvent.layout.width)
      }
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: valueText }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={nudge}
      style={styles.touch}
    >
      <View pointerEvents="none" style={styles.stage}>
        <View style={[styles.rail, { backgroundColor: v2.line2 }]} />
        <View
          style={[
            styles.rail,
            styles.filled,
            {
              backgroundColor: theme.colors.primary,
              width: SLIDER.thumb / 2 + ratio * travel,
            },
          ]}
        />
        <View
          style={[
            styles.thumb,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.primary,
              left: ratio * travel,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { height: TOUCH_TARGET, justifyContent: "center" },
  stage: { height: SLIDER.thumb, justifyContent: "center" },
  rail: { height: SLIDER.rail, borderRadius: RADIUS.full },
  filled: { position: "absolute", left: 0 },
  thumb: {
    position: "absolute",
    width: SLIDER.thumb,
    height: SLIDER.thumb,
    borderRadius: RADIUS.full,
    borderWidth: SLIDER.thumbRing,
  },
});

import { StyleSheet, View } from "react-native";

import { useV2Colors } from "@/core/ui/scheme-colors";
import { RADIUS } from "@/core/ui/theme";

interface GoalProgressTrackProps {
  /** 0…1, clamped. */
  fraction: number;
  /** A paused goal draws its bar in grey. */
  isMuted?: boolean;
  /** The detail page draws it 10dp tall, the introduction and the list 8. */
  height?: number;
}

const DEFAULT_HEIGHT = 8;

/** The goal bar of the V2 board: a pale track under a light green fill. Decorative. */
export function GoalProgressTrack({
  fraction,
  isMuted = false,
  height = DEFAULT_HEIGHT,
}: GoalProgressTrackProps) {
  const v2 = useV2Colors();
  const clamped = Math.min(Math.max(fraction, 0), 1);

  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={[styles.track, { height, backgroundColor: v2.goalTrack }]}
    >
      <View
        style={[
          styles.fill,
          {
            backgroundColor: isMuted ? v2.ink3 : v2.gaugeRemaining,
            width: `${clamped * 100}%`,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  fill: { height: "100%", borderRadius: RADIUS.full },
});

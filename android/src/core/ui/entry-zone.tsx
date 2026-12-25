import {
  Canvas,
  Group,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Skia,
  vec,
} from "@shopify/react-native-skia";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useMemo, useState } from "react";
import {
  type LayoutChangeEvent,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useSystemStore } from "@/core/system/system-store";

import { ENTRY_COLORS } from "./theme";

/** The board's `.oz` glow: an ellipse 110% wide and 60% tall, fading out at 62%. */
const GLOW = { centreY: 0.58, halfWidth: 1.1, halfHeight: 0.6, reach: 0.62 };
const LEAF = "M4 20V12a8 8 0 0 1 8-8h8v8a8 8 0 0 1-8 8z";
const VEIN = "M19 5l-7 7";
const LEAF_GRID = 24;
const VEIN_WIDTH = 1.8;

/**
 * The forest the entry screens stand on: the boards' `.oz`, a vertical fall
 * from one green to a darker one with a pale glow behind the middle. Drawn
 * once with Skia, as the welcome ring is, behind whatever it holds.
 */
export function EntryForest({
  children,
  style,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const gate = useSystemStore((state) => state.gate);

  function measure(event: LayoutChangeEvent) {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    setSize({ width: nextWidth, height: nextHeight });
  }

  const centre = vec(width / 2, height * GLOW.centreY);
  const radius = width * GLOW.halfWidth * GLOW.reach;
  // A circular gradient squashed to the board's ellipse.
  const squash = (height * GLOW.halfHeight) / (width * GLOW.halfWidth);

  return (
    <View
      onLayout={measure}
      style={[{ backgroundColor: ENTRY_COLORS.bottom }, style]}
    >
      {/* The bar's icons are light on the green, in both schemes. The last bar
          mounted wins, so the forest gives way to a system screen over it. */}
      {gate === "ok" && <StatusBar style="light" />}
      {width > 0 && (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Rect x={0} y={0} width={width} height={height}>
            <LinearGradient
              start={vec(0, 0)}
              end={vec(0, height)}
              colors={[ENTRY_COLORS.top, ENTRY_COLORS.bottom]}
            />
          </Rect>
          <Group origin={centre} transform={[{ scaleY: squash }]}>
            <Rect
              x={0}
              y={centre.y - centre.y / squash}
              width={width}
              height={height / squash}
            >
              <RadialGradient
                c={centre}
                r={radius}
                colors={[
                  `${ENTRY_COLORS.glow}${Math.round(ENTRY_COLORS.glowAlpha * 255).toString(16)}`,
                  `${ENTRY_COLORS.glow}00`,
                ]}
              />
            </Rect>
          </Group>
        </Canvas>
      )}
      {children}
    </View>
  );
}

/** The leaf of the brand, in the forest's green, with its diagonal vein. */
export function EntryLeaf({ size }: { size: number }) {
  const paths = useMemo(
    () => ({
      leaf: Skia.Path.MakeFromSVGString(LEAF),
      vein: Skia.Path.MakeFromSVGString(VEIN),
    }),
    [],
  );
  const scale = size / LEAF_GRID;

  return (
    <Canvas
      style={{ width: size, height: size }}
      importantForAccessibility="no-hide-descendants"
    >
      <Group transform={[{ scale }]}>
        {paths.leaf !== null && (
          <Path path={paths.leaf} color={ENTRY_COLORS.leaf} />
        )}
        {paths.vein !== null && (
          <Path
            path={paths.vein}
            style="stroke"
            strokeWidth={VEIN_WIDTH}
            strokeCap="round"
            color={ENTRY_COLORS.vein}
          />
        )}
      </Group>
    </Canvas>
  );
}

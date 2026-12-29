import { View } from "react-native";

const passThrough = (value: unknown) => value;

/**
 * Stands in for `react-native-reanimated`: the official mock pulls
 * react-native-worklets' native module, which Jest 29 cannot load. Require it
 * inside the `jest.mock` factory, which runs before the imports.
 */
export const reanimatedMock = (isMotionReduced: () => boolean) => ({
  __esModule: true,
  default: { View, createAnimatedComponent: passThrough },
  Easing: { out: passThrough, cubic: passThrough },
  useReducedMotion: isMotionReduced,
  useSharedValue: (value: number) => ({ value }),
  useEvent: () => undefined,
  useAnimatedStyle: (style: () => object) => style(),
  withDelay: (_delay: number, value: unknown) => value,
  withSequence: (...values: unknown[]) => values.at(-1),
  withSpring: passThrough,
  withTiming: passThrough,
});

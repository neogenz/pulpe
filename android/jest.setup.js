/**
 * MMKV binds to a Nitro native module, which no JS test environment can load.
 * The store it backs is a plain key-value map, so an in-memory one is a
 * faithful stand-in — and without it every spec that transitively imports a
 * persisted preference fails on the require, not on anything it tests.
 */
jest.mock("react-native-mmkv", () => ({
  createMMKV: () => {
    const values = new Map();
    return {
      set: (key, value) => values.set(key, value),
      getBoolean: (key) => values.get(key),
      getString: (key) => values.get(key),
      getNumber: (key) => values.get(key),
      delete: (key) => values.delete(key),
      remove: (key) => values.delete(key),
    };
  },
}));

/**
 * The swipeable runs on Reanimated's worklets, whose native module no JS test
 * environment can load. No spec can drag a finger anyway, so every row renders
 * its content as is; `swipe-to-point.spec.tsx` replaces this to drive the
 * swipeable's callbacks directly.
 */
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual("react");
  const Swipeable = forwardRef(({ children }, ref) => {
    useImperativeHandle(ref, () => ({
      close: () => undefined,
      openLeft: () => undefined,
      openRight: () => undefined,
      reset: () => undefined,
    }));
    return children;
  });
  return { __esModule: true, default: Swipeable };
});

/**
 * The safe area is measured by a native view: `SafeAreaView` renders as a plain
 * one, and the insets are those a spec gives `SafeAreaProvider`, else zero.
 */
jest.mock("react-native-safe-area-context", () => {
  const { useContext } = jest.requireActual("react");
  const actual = jest.requireActual("react-native-safe-area-context");
  const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    ...actual,
    SafeAreaView: jest.requireActual("react-native").View,
    useSafeAreaInsets: () =>
      useContext(actual.SafeAreaInsetsContext) ?? noInsets,
  };
});

/**
 * Skia draws on a native canvas no JS test environment has. A pointed row
 * draws its tick with it, so every spec that lists rows would need its own
 * stand-in: the canvas renders as an empty view and the path as a plain object.
 * A spec that mocks Skia itself keeps its own, which takes precedence.
 */
jest.mock("@shopify/react-native-skia", () => {
  const { createElement } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  const Nothing = () => null;
  return {
    __esModule: true,
    Canvas: (props) => createElement(View, { style: props.style }),
    Group: Nothing,
    Path: Nothing,
    Rect: Nothing,
    LinearGradient: Nothing,
    RadialGradient: Nothing,
    vec: (x, y) => ({ x, y }),
    Skia: {
      Path: {
        MakeFromSVGString: (svg) => ({ svg }),
        Make: () => ({ addArc: () => undefined }),
      },
    },
  };
});

/**
 * `GestureHandlerRootView` installs the native module on render; the official
 * jest setup swaps it for a stand-in so a guide's swipe can be driven in a spec.
 */
require("react-native-gesture-handler/jestSetup");

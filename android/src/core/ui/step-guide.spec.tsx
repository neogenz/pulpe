import { act, fireEvent, render } from "@testing-library/react-native";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { State } from "react-native-gesture-handler";
import {
  fireGestureHandler,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils";

import {
  SWIPE_THRESHOLD,
  sceneDuration,
  showsReplay,
  swipeTarget,
  useStepGuide,
} from "./step-guide";

let mockReduced = false;
// The official mock pulls react-native-worklets' native module, which Jest 29 cannot load.
jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual("react-native");
  const passThrough = (value: unknown) => value;
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: passThrough },
    Easing: { out: passThrough, cubic: passThrough },
    useReducedMotion: () => mockReduced,
    useSharedValue: (value: number) => ({ value }),
    useEvent: () => undefined,
    useAnimatedStyle: (style: () => object) => style(),
    withDelay: (_delay: number, value: unknown) => value,
    withSpring: passThrough,
    withTiming: passThrough,
  };
});
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("swipeTarget", () => {
  it("turns to the next step on a pull to the left", () => {
    expect(swipeTarget(0, 3, -SWIPE_THRESHOLD)).toBe(1);
  });

  it("turns to the previous step on a pull to the right", () => {
    expect(swipeTarget(2, 3, SWIPE_THRESHOLD)).toBe(1);
  });

  it("does nothing on a pull to the right on the first step", () => {
    expect(swipeTarget(0, 3, 200)).toBeNull();
  });

  it("does nothing on a pull to the left on the last step", () => {
    expect(swipeTarget(2, 3, -200)).toBeNull();
  });

  it("takes a short pull for a wobble", () => {
    expect(swipeTarget(1, 3, SWIPE_THRESHOLD - 1)).toBeNull();
    expect(swipeTarget(1, 3, -(SWIPE_THRESHOLD - 1))).toBeNull();
  });
});

describe("showsReplay", () => {
  it("waits for the end of the scene and never shows under reduced motion", () => {
    expect(showsReplay(false, false)).toBe(false);
    expect(showsReplay(true, false)).toBe(true);
    expect(showsReplay(true, true)).toBe(false);
  });
});

it("lasts its last beat plus the time the spring settles", () => {
  expect(sceneDuration(10)).toBe(2300);
});

const sceneMounted = jest.fn();

function Scene({ index }: { index: number }) {
  useEffect(() => sceneMounted(index), [index]);
  return <Text testID="scene-content">{`scene ${index}`}</Text>;
}

function Harness({
  onComplete = jest.fn(),
  isOpen = true,
}: {
  onComplete?: () => void;
  isOpen?: boolean;
}) {
  const [step, setStep] = useState(0);
  const guide = useStepGuide({
    step,
    onStepChange: setStep,
    count: 3,
    sceneDurationMs: () => 1000,
    title: (index) => `title ${index}`,
    message: (index) => `message ${index}`,
    caption: (index) => `caption ${index}`,
    stepLabel: (index) => `step ${index + 1}`,
    primaryLabel: () => "go",
    primaryTestID: "primary",
    onComplete,
    exit: <Text>exit</Text>,
    scene: (index) => <Scene index={index} />,
    sceneBackground: "#eee",
    isOpen,
  });
  return (
    <View>
      {guide.headerAction}
      {guide.body}
      {guide.footer}
    </View>
  );
}

const swipe = (translationX: number) =>
  fireGestureHandler(getByGestureTestId("step-guide-swipe"), [
    { state: State.BEGAN, translationX: 0 },
    { state: State.ACTIVE, translationX: translationX / 2 },
    { state: State.END, translationX },
  ]);

describe("step guide frame", () => {
  beforeEach(() => {
    mockReduced = false;
    sceneMounted.mockClear();
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it("shows « Retour » only from the second step, and goes back with it", async () => {
    const view = await render(<Harness />);
    expect(view.queryByTestId("step-guide-back")).toBeNull();

    await fireEvent.press(view.getByTestId("primary"));
    expect(view.getByText("title 1")).toBeTruthy();
    await fireEvent.press(view.getByTestId("step-guide-back"));

    expect(view.getByText("title 0")).toBeTruthy();
  });

  it("completes from the primary button of the last step", async () => {
    const onComplete = jest.fn();
    const view = await render(<Harness onComplete={onComplete} />);
    await fireEvent.press(view.getByTestId("primary"));
    expect(onComplete).not.toHaveBeenCalled();
    await fireEvent.press(view.getByTestId("primary"));
    await fireEvent.press(view.getByTestId("primary"));

    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("turns the page on a swipe to the left, and back on a swipe to the right", async () => {
    const view = await render(<Harness />);

    await act(async () => swipe(-120));
    expect(view.getByText("title 1")).toBeTruthy();
    await act(async () => swipe(120));

    expect(view.getByText("title 0")).toBeTruthy();
  });

  it("does nothing on a swipe to the right on the first step", async () => {
    const view = await render(<Harness />);

    await act(async () => swipe(200));

    expect(view.getByText("title 0")).toBeTruthy();
  });

  it("offers « Rejouer » once the scene has played, and rebuilds the scene with it", async () => {
    const view = await render(<Harness />);
    expect(view.queryByTestId("step-guide-replay")).toBeNull();

    await act(async () => jest.advanceTimersByTime(1000));
    expect(sceneMounted).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByTestId("step-guide-replay"));

    expect(sceneMounted).toHaveBeenCalledTimes(2);
    expect(view.queryByTestId("step-guide-replay")).toBeNull();
  });

  it("keeps « Rejouer » away until the first scene has played once the hidden guide opens", async () => {
    const view = await render(<Harness isOpen={false} />);
    await act(async () => jest.advanceTimersByTime(5000));

    await view.rerender(<Harness isOpen />);
    expect(view.queryByTestId("step-guide-replay")).toBeNull();
    await act(async () => jest.advanceTimersByTime(1000));
    expect(view.getByTestId("step-guide-replay")).toBeTruthy();
  });

  it("hides « Rejouer » while a finished step plays again after Suivant then Retour", async () => {
    const view = await render(<Harness />);
    await act(async () => jest.advanceTimersByTime(1000));
    expect(view.getByTestId("step-guide-replay")).toBeTruthy();

    await fireEvent.press(view.getByTestId("primary"));
    await act(async () => jest.advanceTimersByTime(300));
    await fireEvent.press(view.getByTestId("step-guide-back"));

    expect(view.getByText("title 0")).toBeTruthy();
    expect(view.queryByTestId("step-guide-replay")).toBeNull();
    await act(async () => jest.advanceTimersByTime(1000));
    expect(view.getByTestId("step-guide-replay")).toBeTruthy();
  });

  it("never offers « Rejouer » under reduced motion", async () => {
    mockReduced = true;
    const view = await render(<Harness />);

    await act(async () => jest.advanceTimersByTime(5000));

    expect(view.queryByTestId("step-guide-replay")).toBeNull();
  });

  it("names the step for TalkBack through the dots", async () => {
    const view = await render(<Harness />);

    expect(view.getByLabelText("step 1")).toBeTruthy();
  });
});

import { act, fireEvent, render } from "@testing-library/react-native";
import { ANALYTICS_EVENTS, type SupportedCurrency } from "pulpe-shared";
import { View } from "react-native";

import { captureEvent } from "@/core/observability/analytics";
import { BEAT_MS } from "@/core/ui/step-guide";

import type { GuideSource } from "../reconcile-guide";
import { plain } from "../reconciliation";
import { useReconcileGuidePage } from "./reconcile-guide-page";

// The official mock pulls react-native-worklets' native module, which Jest 29
// cannot load. Reduce Motion is on unless a test turns it off: every scene shows its end state at once.
let mockReducedMotion = true;
jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual("react-native");
  const passThrough = (value: unknown) => value;
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: passThrough },
    Easing: { out: passThrough, cubic: passThrough },
    useReducedMotion: () => mockReducedMotion,
    useSharedValue: (value: number) => ({ value }),
    useEvent: () => undefined,
    useAnimatedStyle: (style: () => object) => style(),
    withDelay: (_delay: number, value: unknown) => value,
    withSequence: (...values: unknown[]) => values.at(-1),
    withSpring: passThrough,
    withTiming: passThrough,
  };
});
jest.mock("@/core/observability/analytics", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));
let mockAmountsHidden = false;
jest.mock("@/core/ui/amount-visibility", () => ({
  areAmountsHidden: () => mockAmountsHidden,
}));

const mockMarkSeen = jest.fn();
jest.mock("../reconcile-guide-gate", () => ({
  markReconcileGuideSeen: () => mockMarkSeen(),
}));

const capture = jest.mocked(captureEvent);
const endEvents = () =>
  capture.mock.calls.filter(
    ([event]) => event !== ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_VIEWED,
  );

async function open(
  source: GuideSource = "auto",
  currency: SupportedCurrency = "CHF",
) {
  const onFinish = jest.fn();
  function Harness() {
    const guide = useReconcileGuidePage({ source, currency, onFinish });
    return (
      <View>
        {guide?.body}
        {guide?.footer}
        {guide?.skipAction}
      </View>
    );
  }
  return { view: await render(<Harness />), onFinish };
}

beforeEach(() => {
  capture.mockClear();
  mockMarkSeen.mockClear();
  mockAmountsHidden = false;
  mockReducedMotion = true;
});

const hidden = { includeHiddenElements: true };

it("walks the three scenes, title and sentence each, the drawing hidden from TalkBack", async () => {
  const { view } = await open();
  expect(capture).toHaveBeenCalledWith(
    ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_VIEWED,
    { source: "auto" },
  );
  for (const scene of ["same", "gap", "card"]) {
    expect(
      view.getByText(`home.reconcile.guide.scenes.${scene}.title`),
    ).toBeTruthy();
    expect(
      view.getByText(`home.reconcile.guide.scenes.${scene}.body`),
    ).toBeTruthy();
    // One stop for TalkBack: the sentence of the example, not its cards.
    expect(view.getByTestId("step-guide-scene").props.accessibilityLabel).toBe(
      `home.reconcile.guide.scenes.${scene}.example`,
    );
    if (scene !== "card") {
      await fireEvent.press(view.getByTestId("reconcile-guide-primary"));
    }
  }
  expect(view.getByText("home.reconcile.guide.start")).toBeTruthy();
});

it.each([
  ["same", 0, [1000, 1000]],
  ["gap", 1, [900, 900]],
  ["card", 2, [800, 800]],
] as const)(
  "reduced motion draws the %s scene at its end, the two totals equal",
  async (_scene, presses, totals) => {
    const { view } = await open();
    for (let press = 0; press < presses; press += 1) {
      await fireEvent.press(view.getByTestId("reconcile-guide-primary"));
    }
    // The sample row of the scene (100) sits beside the two totals.
    expect(view.getAllByText(plain(totals[0], "CHF"), hidden)).toHaveLength(2);
    expect(view.getByText("=", hidden)).toBeTruthy();
    expect(view.queryByText("≠", hidden)).toBeNull();
  },
);

it.each([
  ["gap", 1, 8],
  ["card", 2, 7],
] as const)(
  "plays the %s scene's « = » on its own beat, after the totals meet",
  async (_scene, presses, equalBeat) => {
    mockReducedMotion = false;
    jest.useFakeTimers();
    try {
      const { view } = await open();
      for (let press = 0; press < presses; press += 1) {
        await fireEvent.press(view.getByTestId("reconcile-guide-primary"));
      }
      await act(async () =>
        jest.advanceTimersByTime((equalBeat - 1) * BEAT_MS),
      );
      expect(view.getByText("≠", hidden)).toBeTruthy();

      await act(async () => jest.advanceTimersByTime(BEAT_MS));
      expect(view.getByText("=", hidden)).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  },
);

it("ends once as completed on « Comparer maintenant »", async () => {
  const { view, onFinish } = await open();
  for (let press = 0; press < 3; press += 1) {
    await fireEvent.press(view.getByTestId("reconcile-guide-primary"));
  }
  // A press after the end counts for nothing.
  await fireEvent.press(view.getByTestId("reconcile-guide-primary"));

  expect(onFinish).toHaveBeenCalledTimes(1);
  expect(onFinish).toHaveBeenCalledWith("completed");
  expect(endEvents()).toEqual([
    [
      ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_COMPLETED,
      { source: "auto" },
    ],
  ]);
});

it("ends once as skipped, with the source it was opened from", async () => {
  const { view, onFinish } = await open("help");
  await fireEvent.press(view.getByTestId("reconcile-guide-skip"));
  await fireEvent.press(view.getByTestId("reconcile-guide-skip"));

  expect(onFinish).toHaveBeenCalledTimes(1);
  expect(onFinish).toHaveBeenCalledWith("skipped");
  expect(endEvents()).toEqual([
    [ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_SKIPPED, { source: "help" }],
  ]);
});

it("leaves the sample figures readable when amounts are hidden", async () => {
  mockAmountsHidden = true;
  const { view } = await open();
  expect(view.getByText("home.reconcile.guide.scenes.same.title")).toBeTruthy();
  expect(view.getAllByText(plain(1000, "CHF"), hidden).length).toBeGreaterThan(
    0,
  );
  expect(view.queryByText("•••", hidden)).toBeNull();
});

it("shows the sample figures in the budget currency, amounts hidden or not", async () => {
  mockAmountsHidden = true;
  const eur = await open("auto", "EUR");
  expect(
    eur.view.getAllByText(plain(1000, "EUR"), hidden).length,
  ).toBeGreaterThan(0);
  expect(eur.view.queryByText("•••", hidden)).toBeNull();
});

it("counts a guide unmounted with no exit as skipped once, and remembers it", async () => {
  const { view, onFinish } = await open("auto");

  await view.unmount();

  expect(endEvents()).toEqual([
    [ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_SKIPPED, { source: "auto" }],
  ]);
  expect(mockMarkSeen).toHaveBeenCalledTimes(1);
  expect(onFinish).not.toHaveBeenCalled();
});

it("does not count a second end when a finished guide unmounts", async () => {
  const { view } = await open("help");
  await fireEvent.press(view.getByTestId("reconcile-guide-skip"));

  await view.unmount();

  expect(endEvents()).toHaveLength(1);
  expect(mockMarkSeen).not.toHaveBeenCalled();
});

it("draws the card scene with the debt line tied to the pointed restaurant", async () => {
  const { view } = await open();
  for (let press = 0; press < 2; press += 1) {
    await fireEvent.press(view.getByTestId("reconcile-guide-primary"));
  }

  for (const key of ["restaurant", "card", "notYetOut", "matched"]) {
    expect(
      view.getByText(`home.reconcile.guide.sample.${key}`, hidden),
    ).toBeTruthy();
  }
  // The same hand-drawn tick as a pointed row, not a redrawn green disc.
  expect(view.getByTestId("hand-tick", hidden)).toBeTruthy();
});

it("goes back from the second scene, and shows no « Retour » on the first", async () => {
  const { view } = await open();
  expect(view.queryByTestId("step-guide-back")).toBeNull();

  await fireEvent.press(view.getByTestId("reconcile-guide-primary"));
  expect(view.getByText("home.reconcile.guide.scenes.gap.title")).toBeTruthy();
  await fireEvent.press(view.getByTestId("step-guide-back"));

  expect(view.getByText("home.reconcile.guide.scenes.same.title")).toBeTruthy();
});

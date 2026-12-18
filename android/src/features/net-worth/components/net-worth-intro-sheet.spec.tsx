import { act, fireEvent, render } from "@testing-library/react-native";
import { ANALYTICS_EVENTS } from "pulpe-shared";
import type { ReactNode } from "react";

import { captureEvent } from "@/core/observability/analytics";
import { BEAT_MS } from "@/core/ui/step-guide";

import { NetWorthIntroSheet } from "./net-worth-intro-sheet";

// The official mock pulls react-native-worklets' native module, which Jest 29
// cannot load. Reduce Motion is on unless a test turns it off: every amount shows its end value at once.
let mockReduced = true;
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
    withSequence: (...values: unknown[]) => values.at(-1),
    withSpring: passThrough,
    withTiming: passThrough,
  };
});
jest.mock("@/core/observability/analytics", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  // The savings line is the one amount a body text takes: shown, it proves the text gets it.
  useTranslation: () => ({
    t: (key: string, params?: { line?: string }) =>
      params?.line && key.endsWith(".body") ? `${key} ${params.line}` : key,
  }),
}));
let mockAmountsHidden = false;
jest.mock("@/core/ui/amount-visibility", () => ({
  areAmountsHidden: () => mockAmountsHidden,
}));
// The frame is FormModal's business; here it only has to show what it is given.
jest.mock("@/core/ui/sheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      title,
      onDismiss,
      footer,
      children,
    }: {
      title: string;
      onDismiss: () => void;
      footer: ReactNode;
      children: ReactNode;
    }) => (
      <View>
        <Text>{title}</Text>
        <Pressable testID="close" onPress={onDismiss} />
        {children}
        {footer}
      </View>
    ),
  };
});

const capture = jest.mocked(captureEvent);
const endEvents = () =>
  capture.mock.calls.filter(
    ([event]) => event !== ANALYTICS_EVENTS.NET_WORTH_INTRO_VIEWED,
  );

async function open(isEmpty: boolean) {
  const onFinish = jest.fn();
  const view = await render(
    <NetWorthIntroSheet
      source="auto"
      isEmpty={isEmpty}
      currency="CHF"
      onFinish={onFinish}
    />,
  );
  return { view, onFinish };
}

beforeEach(() => {
  capture.mockClear();
  mockReduced = true;
  mockAmountsHidden = false;
});

it("walks the three steps, « Retour » from the second", async () => {
  const { view } = await open(false);
  expect(view.getByText("netWorth.intro.steps.overview.title")).toBeTruthy();
  expect(capture).toHaveBeenCalledWith(
    ANALYTICS_EVENTS.NET_WORTH_INTRO_VIEWED,
    {
      source: "auto",
    },
  );

  await fireEvent.press(view.getByTestId("net-worth-intro-primary"));
  expect(view.getByText("netWorth.intro.steps.netWorth.title")).toBeTruthy();
  expect(
    view.getByText("7’000 CHF", { includeHiddenElements: true }),
  ).toBeTruthy();
  expect(view.getByTestId("step-guide-back")).toBeTruthy();

  await fireEvent.press(view.getByTestId("net-worth-intro-primary"));
  expect(view.getByText("netWorth.intro.steps.update.title")).toBeTruthy();
  expect(
    view.getByText("netWorth.intro.steps.update.body 1’000 CHF"),
  ).toBeTruthy();
  expect(view.getByText("netWorth.intro.actions.done")).toBeTruthy();
});

it("offers to add a first account on an empty net worth, with one end event", async () => {
  const { view, onFinish } = await open(true);
  await fireEvent.press(view.getByTestId("net-worth-intro-primary"));
  await fireEvent.press(view.getByTestId("net-worth-intro-primary"));
  expect(view.getByText("netWorth.intro.actions.add")).toBeTruthy();

  await fireEvent.press(view.getByTestId("net-worth-intro-primary"));
  await fireEvent.press(view.getByTestId("close"));

  expect(onFinish).toHaveBeenCalledTimes(1);
  expect(onFinish).toHaveBeenCalledWith({ kind: "completed", action: "add" });
  expect(endEvents()).toEqual([
    [
      ANALYTICS_EVENTS.NET_WORTH_INTRO_COMPLETED,
      { source: "auto", action: "add_asset" },
    ],
  ]);
});

it("counts closing before the end as skipped at the current step", async () => {
  const { view, onFinish } = await open(false);
  await fireEvent.press(view.getByTestId("net-worth-intro-primary"));

  await fireEvent.press(view.getByTestId("close"));

  expect(onFinish).toHaveBeenCalledWith({ kind: "skipped", step: 1 });
  expect(endEvents()).toEqual([
    [ANALYTICS_EVENTS.NET_WORTH_INTRO_SKIPPED, { source: "auto", step: 1 }],
  ]);
});

it("keeps the sample amounts readable when amounts are hidden", async () => {
  mockAmountsHidden = true;
  const { view } = await open(false);
  await fireEvent.press(view.getByTestId("net-worth-intro-primary"));
  expect(
    view.getByText("7’000 CHF", { includeHiddenElements: true }),
  ).toBeTruthy();
  expect(view.queryByText("•••", { includeHiddenElements: true })).toBeNull();
});

it("switches the balances' subtitle when the balances change, not when the line is pointed", async () => {
  mockReduced = false;
  jest.useFakeTimers();
  try {
    const { view } = await open(false);
    await fireEvent.press(view.getByTestId("net-worth-intro-primary"));
    await fireEvent.press(view.getByTestId("net-worth-intro-primary"));
    const hidden = { includeHiddenElements: true };

    await act(async () => jest.advanceTimersByTime(BEAT_MS * 5));
    expect(
      view.getByText("netWorth.intro.sample.balancesBefore", hidden),
    ).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(BEAT_MS * 6));
    expect(
      view.getByText("netWorth.intro.sample.balancesAfter", hidden),
    ).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

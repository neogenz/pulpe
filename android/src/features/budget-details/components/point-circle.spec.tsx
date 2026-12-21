import { act, fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { PointCircle } from "./point-circle";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/core/ui/haptics", () => ({ hapticSelection: jest.fn() }));

const mockPathEnds: number[] = [];
jest.mock("@shopify/react-native-skia", () => {
  const { createElement } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    Canvas: ({ children }: { children: unknown }) =>
      createElement(View, null, children),
    Group: ({ children }: { children: unknown }) =>
      createElement(View, null, children),
    Path: ({ end }: { end: number }) => {
      mockPathEnds.push(end);
      return null;
    },
    Skia: { Path: { MakeFromSVGString: (svg: string) => ({ svg }) } },
  };
});

async function renderCircle(isSyncing: boolean, isChecked = true) {
  const onToggle = jest.fn();
  const view = await render(
    <PaperProvider>
      <PointCircle
        isChecked={isChecked}
        isSyncing={isSyncing}
        label="Loyer"
        onToggle={onToggle}
      />
    </PaperProvider>,
  );
  return { view, onToggle, circle: view.getByRole("checkbox") };
}

afterEach(() => jest.useRealTimers());

/**
 * The server flips whatever state it holds, so the tap that takes a pointing
 * back has to reach it even while the first one is still on its way — it used
 * to be swallowed for the whole round trip, and the row stayed pointed.
 */
it("takes a second, deliberate tap while the first is still in flight", async () => {
  jest.useFakeTimers({ now: 1_000_000 });
  const { onToggle, circle } = await renderCircle(true);

  expect(circle).not.toBeDisabled();
  expect(circle.props.accessibilityState).toMatchObject({ busy: true });

  await fireEvent.press(circle);
  jest.setSystemTime(1_000_000 + 800);
  await fireEvent.press(circle);

  expect(onToggle).toHaveBeenCalledTimes(2);
});

it("drops the bounce of one finger, which is not a second decision", async () => {
  jest.useFakeTimers({ now: 2_000_000 });
  const { onToggle, circle } = await renderCircle(false);

  await fireEvent.press(circle);
  jest.setSystemTime(2_000_000 + 120);
  await fireEvent.press(circle);

  expect(onToggle).toHaveBeenCalledTimes(1);
});

const hidden = { includeHiddenElements: true };

it("draws a pointed row's tick alone, the ring gone", async () => {
  const { view, circle } = await renderCircle(false, true);

  expect(view.getByTestId("hand-tick", hidden)).toBeTruthy();
  expect(view.queryByTestId("point-ring")).toBeNull();
  expect(circle.props.accessibilityState).toMatchObject({ checked: true });
  expect(circle.props.accessibilityLabel).toBe(
    "budgets.detail.filters.checked · Loyer",
  );
});

it("gives the ring back when the row is not pointed", async () => {
  const { view, circle } = await renderCircle(false, false);

  expect(view.getByTestId("point-ring")).toBeTruthy();
  expect(view.queryByTestId("hand-tick", hidden)).toBeNull();
  expect(circle.props.accessibilityLabel).toBe(
    "budgets.detail.filters.unchecked · Loyer",
  );
});

describe("the pen", () => {
  beforeEach(() => {
    mockPathEnds.length = 0;
    jest.useFakeTimers({ now: 3_000_000 });
  });

  const circle = (isChecked: boolean, onToggle = jest.fn()) => (
    <PaperProvider>
      <PointCircle
        isChecked={isChecked}
        isSyncing={false}
        label="Loyer"
        onToggle={onToggle}
      />
    </PaperProvider>
  );

  it("does not trace a row that scrolls in already pointed", async () => {
    await render(circle(true));

    expect(mockPathEnds).toEqual([1]);
  });

  it("traces the tick of a row pointed under the finger", async () => {
    const view = await render(circle(false));
    await fireEvent.press(view.getByRole("checkbox"));
    await view.rerender(circle(true));

    expect(mockPathEnds[0]).toBe(0);
  });

  it("does not retrace the tick when the tap takes the pointing back", async () => {
    const view = await render(circle(true));
    await fireEvent.press(view.getByRole("checkbox"));
    await act(() => jest.advanceTimersByTime(100));

    expect(mockPathEnds.every((end) => end === 1)).toBe(true);
  });
});

import { fireEvent, render } from "@testing-library/react-native";
import * as ReactNative from "react-native";
import { PaperProvider } from "react-native-paper";

import { hapticSelection } from "@/core/ui/haptics";
import {
  FINANCIAL_COLORS,
  pulpeDarkTheme,
  pulpeLightTheme,
  V2_COLORS,
} from "@/core/ui/theme";

import { PinPad, padMetrics } from "./pin-pad";

jest.mock("@/core/ui/haptics", () => ({ hapticSelection: jest.fn() }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values === undefined ? key : `${key} ${JSON.stringify(values)}`,
  }),
}));

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

it("appends a digit and tells the finger it landed", async () => {
  const onChange = jest.fn();
  const view = await render(<PinPad value="12" onChange={onChange} />);

  await fireEvent.press(view.getByLabelText("3"));

  expect(onChange).toHaveBeenCalledWith("123");
  expect(hapticSelection).toHaveBeenCalledTimes(1);
  expect(
    view.getByRole("progressbar", {
      name: 'vault.pinProgress {"filled":2,"total":4}',
    }),
  ).toBeOnTheScreen();
});

it("deletes the last digit and takes nothing past four", async () => {
  const onChange = jest.fn();
  const view = await render(<PinPad value="1234" onChange={onChange} />);

  await fireEvent.press(view.getByLabelText("5"));
  expect(onChange).not.toHaveBeenCalled();

  await fireEvent.press(view.getByLabelText("common.delete"));
  expect(onChange).toHaveBeenCalledWith("123");
});

it.each([
  ["light", pulpeLightTheme],
  ["dark", pulpeDarkTheme],
] as const)(
  "keeps PIN progress and errors readable (%s)",
  async (scheme, theme) => {
    jest.spyOn(ReactNative, "useColorScheme").mockReturnValue(scheme);
    const onChange = jest.fn();
    const view = await render(
      <PaperProvider theme={theme}>
        <PinPad value="1" onChange={onChange} />
      </PaperProvider>,
    );
    const [filled, ...empty] =
      view.getByLabelText(/vault\.pinProgress/).children;

    expect(filled).toHaveStyle({
      backgroundColor: theme.colors.onSurface,
      borderColor: theme.colors.onSurface,
    });
    expect(empty).toHaveLength(3);
    for (const dot of empty) {
      expect(dot).toHaveStyle({ borderColor: V2_COLORS[scheme].pointRing });
    }

    await view.rerender(
      <PaperProvider theme={theme}>
        <PinPad value="" onChange={onChange} errorMessage="Code incorrect" />
      </PaperProvider>,
    );

    const reset = view.getByLabelText(
      'vault.pinProgress {"filled":0,"total":4}',
    );
    expect(reset.children).toHaveLength(4);
    for (const dot of reset.children) {
      expect(dot).toHaveStyle({
        borderColor: FINANCIAL_COLORS[scheme].destructive,
      });
    }
    expect(view.getByText("Code incorrect")).toHaveStyle({
      color: FINANCIAL_COLORS[scheme].destructive,
    });
  },
);

describe("padMetrics", () => {
  it("keeps the boards' 78 key on a tall screen at the system text size", () => {
    expect(padMetrics(900, 1)).toEqual({ key: 78, rowGap: 16, columnGap: 26 });
  });

  it("shrinks the key, and its gaps with it, when the screen is short", () => {
    const short = padMetrics(700, 1);

    expect(short.key).toBeLessThan(78);
    expect(short.key).toBeGreaterThanOrEqual(52);
    expect(short.rowGap).toBeLessThan(16);
  });

  it("shrinks it again at a large text size, never below 52", () => {
    expect(padMetrics(800, 1.3).key).toBeLessThan(padMetrics(800, 1).key);
    expect(padMetrics(300, 2).key).toBe(52);
  });
});

it("ignores every key while disabled, and says so", async () => {
  const onChange = jest.fn();
  const view = await render(
    <PinPad value="1" onChange={onChange} isDisabled />,
  );

  await fireEvent.press(view.getByLabelText("3"));
  await fireEvent.press(view.getByLabelText("common.delete"));

  expect(onChange).not.toHaveBeenCalled();
  expect(hapticSelection).not.toHaveBeenCalled();
  expect(view.getByLabelText("3").props.accessibilityState).toEqual(
    expect.objectContaining({ disabled: true }),
  );
});

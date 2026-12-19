import { type RenderResult, within } from "@testing-library/react-native";

type Matcher = string | RegExp;

/** Asserts one account row of the impact block: the figures on its right, and the variation under its name. */
export function expectAccountLine(
  view: RenderResult,
  accountId: string,
  before: Matcher,
  after: Matcher,
  variation?: Matcher,
) {
  const row = within(view.getByTestId(`impact-account-${accountId}`));
  expect(row.getByText(before)).toBeTruthy();
  expect(row.getByText(after)).toBeTruthy();
  if (variation !== undefined) expect(row.getByText(variation)).toBeTruthy();
}

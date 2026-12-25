import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { InlineQueryError } from "./inline-query-error";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

it("offers a retry that asks again", async () => {
  const onRetry = jest.fn();
  const view = await render(
    <PaperProvider>
      <InlineQueryError onRetry={onRetry} />
    </PaperProvider>,
  );

  expect(view.getByText("system.queryError")).toBeTruthy();
  await fireEvent.press(view.getByText("common.retry"));

  expect(onRetry).toHaveBeenCalledTimes(1);
});

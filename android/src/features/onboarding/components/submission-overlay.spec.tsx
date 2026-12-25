import { act, fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import {
  type SubmissionStatus,
  useSubmissionStore,
} from "../onboarding-submission";
import { SubmissionOverlay } from "./submission-overlay";

const mockSubmit = jest.fn(async () => undefined);

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("../onboarding-submission", () => {
  const { create } = jest.requireActual("zustand");
  const store = create(() => ({ status: "idle" }));
  return {
    useSubmissionStore: store,
    submitOnboarding: () => mockSubmit(),
    dismissSubmissionError: () => store.setState({ status: "idle" }),
  };
});

async function show(status: SubmissionStatus) {
  useSubmissionStore.setState({ status });
  return render(
    <PaperProvider>
      <SubmissionOverlay />
    </PaperProvider>,
  );
}

beforeEach(() => jest.clearAllMocks());

it("stays out of the way while nothing is being created", async () => {
  const view = await show("idle");

  expect(view.queryByText("onboarding.submission.progress")).toBeNull();
  expect(view.queryByText("onboarding.submission.failedTitle")).toBeNull();
});

it("says the budget is being created, with no button to interrupt it", async () => {
  const view = await show("submitting");

  expect(view.getByText("onboarding.submission.progress")).toBeTruthy();
  expect(view.queryByRole("button")).toBeNull();
});

it("says the creation failed and lets the user retry", async () => {
  const view = await show("failed");

  expect(view.getByText("onboarding.submission.failedBody")).toBeTruthy();
  await fireEvent.press(view.getByText("common.retry"));
  expect(mockSubmit).toHaveBeenCalledTimes(1);
});

it("returns to the flow after a failure without retrying", async () => {
  const view = await show("failed");

  await act(async () => {
    await fireEvent.press(view.getByText("onboarding.submission.back"));
  });

  expect(view.queryByText("onboarding.submission.failedTitle")).toBeNull();
  expect(mockSubmit).not.toHaveBeenCalled();
});

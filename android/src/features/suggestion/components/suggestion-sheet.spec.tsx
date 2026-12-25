import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { API_ERROR_CODES } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { ApiError } from "@/core/api/api-error";
import fr from "@/core/i18n/catalogs/fr.json";
import { captureEvent } from "@/core/observability/analytics-client";
import { hapticSuccess } from "@/core/ui/haptics";

import { sendSuggestion } from "../suggestion-api";
import { SuggestionSheet } from "./suggestion-sheet";

jest.mock("@/core/observability/analytics-client", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("../suggestion-api", () => ({ sendSuggestion: jest.fn() }));
jest.mock("@/core/ui/haptics", () => ({ hapticSuccess: jest.fn() }));
// The real French catalog, so the exact strings of the ticket are asserted.
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string) =>
      key
        .split(".")
        .reduce(
          (node: unknown, part) => (node as Record<string, unknown>)[part],
          jest.requireActual("@/core/i18n/catalogs/fr.json"),
        ),
  }),
}));
jest.mock("@/core/ui/sheet", () => ({
  FormModal: ({
    title,
    subtitle,
    footer,
    children,
  }: {
    title: string;
    subtitle?: string;
    footer: React.ReactNode;
    children: React.ReactNode;
  }) => {
    const { View, Text } = jest.requireActual("react-native");
    return (
      <View>
        <Text>{title}</Text>
        <Text>{subtitle}</Text>
        {children}
        {footer}
      </View>
    );
  },
}));

const sendButton = fr.settings.suggestion.send;
const messageLabel = fr.settings.suggestion.messageLabel;
const { idea, problem } = fr.settings.suggestion.categories;

async function open(onSent = jest.fn()) {
  const client = new QueryClient({
    defaultOptions: { mutations: { gcTime: 0 } },
  });
  const view = await render(
    <QueryClientProvider client={client}>
      <PaperProvider>
        <SuggestionSheet onDismiss={jest.fn()} onSent={onSent} />
      </PaperProvider>
    </QueryClientProvider>,
  );
  return { view, onSent };
}

function selected(view: Awaited<ReturnType<typeof render>>, label: string) {
  return view.getByRole("button", { name: new RegExp(label) }).props
    .accessibilityState?.selected;
}

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.useRealTimers());

it("shows the exact French copy of the ticket", async () => {
  const { view } = await open();

  expect(view.getByText("Une idée ? Un souci ?")).toBeTruthy();
  expect(
    view.getByText(
      "Maxime, créateur de Pulpe. Je lis chaque message et je te réponds par e-mail.",
    ),
  ).toBeTruthy();
  expect(view.getByText("Une idée")).toBeTruthy();
  expect(view.getByText("Un problème")).toBeTruthy();
  expect(view.getByText("Une question")).toBeTruthy();
  expect(view.getByLabelText("Ton message")).toBeTruthy();
  expect(view.getByPlaceholderText("Écris-moi, je lis tout")).toBeTruthy();
  expect(view.getByText("Envoyer")).toBeTruthy();
  expect(fr.settings.suggestion.error).toBe(
    "Ton message n'est pas parti. Réessaie.",
  );
  expect(fr.settings.suggestion.limitReached).toBe(
    "Tu as déjà envoyé 5 messages aujourd'hui. Réessaie demain.",
  );
  expect(fr.settings.suggestion.sent).toBe(
    "Merci ! Ton message est bien arrivé. Je te réponds par e-mail.",
  );
});

it("starts with no category and toggles, switches and deselects", async () => {
  const { view } = await open();
  expect(selected(view, idea)).toBeFalsy();

  await fireEvent.press(view.getByText(idea));
  expect(selected(view, idea)).toBe(true);

  await fireEvent.press(view.getByText(problem));
  expect(selected(view, idea)).toBeFalsy();
  expect(selected(view, problem)).toBe(true);

  await fireEvent.press(view.getByText(problem));
  expect(selected(view, problem)).toBeFalsy();
});

it("cannot be sent while the trimmed message is empty", async () => {
  const { view } = await open();
  expect(view.getByText(sendButton)).toBeDisabled();

  await fireEvent.changeText(view.getByLabelText(messageLabel), "   ");
  expect(view.getByText(sendButton)).toBeDisabled();

  await fireEvent.changeText(view.getByLabelText(messageLabel), "a");
  expect(view.getByText(sendButton)).toBeEnabled();
});

it("keeps at most 2000 code points", async () => {
  const { view } = await open();
  await fireEvent.changeText(
    view.getByLabelText(messageLabel),
    "😀".repeat(2001),
  );

  expect(
    Array.from(view.getByLabelText(messageLabel).props.value),
  ).toHaveLength(2000);
});

it("posts the message, then thanks, and reports the category without the text", async () => {
  jest.mocked(sendSuggestion).mockResolvedValue(undefined);
  const { view, onSent } = await open();

  await fireEvent.press(view.getByText(idea));
  await fireEvent.changeText(
    view.getByLabelText(messageLabel),
    "  secret idea  ",
  );
  await fireEvent.press(view.getByText(sendButton));

  await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
  expect(jest.mocked(sendSuggestion).mock.calls[0][0]).toEqual({
    category: "idea",
    message: "secret idea",
    platform: "android",
    appVersion: expect.any(String),
    screen: "settings",
  });
  expect(hapticSuccess).toHaveBeenCalled();
  expect(captureEvent).toHaveBeenCalledWith("suggestion_sent", {
    category: "idea",
  });
});

it("sends once on a double tap, and again after a failure", async () => {
  // Holds back the render that disables the button until after the second tap.
  jest.useFakeTimers();
  let failSend = () => {};
  jest.mocked(sendSuggestion).mockReturnValueOnce(
    new Promise((_resolve, reject) => {
      failSend = () => reject(new Error("offline"));
    }),
  );
  const { view, onSent } = await open();

  await fireEvent.changeText(view.getByLabelText(messageLabel), "hello");
  await fireEvent.press(view.getByText(sendButton));
  await fireEvent.press(view.getByText(sendButton));
  failSend();

  await waitFor(() =>
    expect(view.getByText(fr.settings.suggestion.error)).toBeTruthy(),
  );
  expect(sendSuggestion).toHaveBeenCalledTimes(1);

  await fireEvent.press(view.getByText(sendButton));
  await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
  expect(sendSuggestion).toHaveBeenCalledTimes(2);
});

it("omits the category from the event when none was chosen", async () => {
  jest.mocked(sendSuggestion).mockResolvedValue(undefined);
  const { view, onSent } = await open();

  await fireEvent.changeText(view.getByLabelText(messageLabel), "hello");
  await fireEvent.press(view.getByText(sendButton));

  await waitFor(() => expect(onSent).toHaveBeenCalled());
  expect(jest.mocked(captureEvent).mock.calls[0]).toStrictEqual([
    "suggestion_sent",
    {},
  ]);
});

it("stays open with the text and the chip kept when the send fails", async () => {
  jest.mocked(sendSuggestion).mockRejectedValue(new Error("offline"));
  const { view, onSent } = await open();

  await fireEvent.press(view.getByText(problem));
  await fireEvent.changeText(view.getByLabelText(messageLabel), "kept");
  await fireEvent.press(view.getByText(sendButton));

  await waitFor(() =>
    expect(
      view.getByText("Ton message n'est pas parti. Réessaie."),
    ).toBeTruthy(),
  );
  expect(onSent).not.toHaveBeenCalled();
  expect(captureEvent).not.toHaveBeenCalled();
  expect(view.getByLabelText(messageLabel).props.value).toBe("kept");
  expect(selected(view, problem)).toBe(true);
});

it.each([
  [
    "the daily limit",
    API_ERROR_CODES.SUGGESTION_DAILY_LIMIT,
    "Tu as déjà envoyé 5 messages aujourd'hui. Réessaie demain.",
  ],
  ["the hourly throttle", "HTTP_429", "Trop de tentatives, patiente un moment"],
])("tells %s apart on a 429", async (_limit, code, text) => {
  jest
    .mocked(sendSuggestion)
    .mockRejectedValue(new ApiError("limit", code, 429, undefined));
  const { view } = await open();

  await fireEvent.changeText(view.getByLabelText(messageLabel), "again");
  await fireEvent.press(view.getByText(sendButton));

  await waitFor(() => expect(view.getByText(text)).toBeTruthy());
});

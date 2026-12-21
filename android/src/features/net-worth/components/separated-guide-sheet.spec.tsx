import { fireEvent, render } from "@testing-library/react-native";
import { ANALYTICS_EVENTS } from "pulpe-shared";
import type { ReactNode } from "react";

import { captureEvent } from "@/core/observability/analytics";

import { SeparatedGuideSheet } from "./separated-guide-sheet";

// The official mock pulls react-native-worklets' native module, which Jest 29
// cannot load. `mockReduced` is Reduce Motion: on, every figure shows its end
// value at once.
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
// The real French catalog: the sentences the ticket promises are under test.
jest.mock("@/core/i18n/locale-store", () => {
  const fr = jest.requireActual("@/core/i18n/catalogs/fr.json");
  return {
    useTranslation: () => ({
      locale: "fr-CH",
      t: (key: string, params: Record<string, string> = {}) => {
        const text = key
          .split(".")
          .reduce<unknown>(
            (node, part) => (node as Record<string, unknown>)?.[part],
            fr,
          );
        if (typeof text !== "string") throw new Error(`missing ${key}`);
        return text.replace(/%\{(\w+)\}/g, (_, name) => String(params[name]));
      },
    }),
  };
});
// The frame is FormModal's business; here it only has to show what it is given.
jest.mock("@/core/ui/sheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      title,
      onDismiss,
      headerAction,
      footer,
      children,
    }: {
      title: string;
      onDismiss: () => void;
      headerAction: ReactNode;
      footer: ReactNode;
      children: ReactNode;
    }) => (
      <View>
        <Text>{title}</Text>
        <Pressable testID="close" onPress={onDismiss} />
        {headerAction}
        {children}
        {footer}
      </View>
    ),
  };
});

// The thousands separator is the platform's ICU, not the spec's business.
const SEPARATOR = new Intl.NumberFormat("de-CH").format(1000)[1];
const n = (text: string) => text.replaceAll("’", SEPARATOR);

// The drawing is hidden from TalkBack on purpose: its sentence is the label.
const hidden = { includeHiddenElements: true };

const capture = jest.mocked(captureEvent);
const endEvents = () =>
  capture.mock.calls.filter(
    ([event]) => event !== ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_VIEWED,
  );

async function open(source: "auto" | "help" = "auto") {
  const onFinish = jest.fn();
  const view = await render(
    <SeparatedGuideSheet source={source} currency="CHF" onFinish={onFinish} />,
  );
  return { view, onFinish };
}

const next = (view: Awaited<ReturnType<typeof open>>["view"]) =>
  fireEvent.press(view.getByTestId("separated-guide-primary"));

beforeEach(() => {
  capture.mockClear();
  mockReduced = true;
});

it("tells the story in three scenes, « Passer » on each, « Compris » on the last, « Retour » from the second", async () => {
  const { view } = await open();
  expect(view.getByText("De l'argent à suivre, pas à dépenser")).toBeTruthy();
  expect(
    view.getByText(
      "Un compte commun, l'argent d'un chantier : je le suis ici, mais il ne compte pas dans ton disponible.",
    ),
  ).toBeTruthy();
  expect(view.getByText("Disponible à dépenser", hidden)).toBeTruthy();
  expect(view.getByText(n("4’000"), hidden)).toBeTruthy();
  expect(view.getByText(n("3’000"), hidden)).toBeTruthy();
  expect(view.getByText("Séparé du budget", hidden)).toBeTruthy();
  expect(view.getByLabelText("Étape 1 sur 3")).toBeTruthy();
  expect(view.getByText("Passer")).toBeTruthy();
  expect(view.getByText("Suivant")).toBeTruthy();
  expect(view.queryByText("Retour")).toBeNull();

  await next(view);
  expect(view.getByText("Le loyer ne touche pas ton disponible")).toBeTruthy();
  expect(
    view.getByText(
      n(
        "Choisis le compte commun pour ton loyer de 2’000 : il baisse, ton disponible ne bouge pas.",
      ),
    ),
  ).toBeTruthy();
  expect(view.getByText("Ton disponible ne bouge pas", hidden)).toBeTruthy();
  expect(view.getByText(n("1’000"), hidden)).toBeTruthy();
  expect(view.getByLabelText("Étape 2 sur 3")).toBeTruthy();
  expect(view.getByText("Retour")).toBeTruthy();

  await next(view);
  expect(view.getByText("Ta part sort de ton budget")).toBeTruthy();
  expect(
    view.getByText(
      n(
        "Ta part de 1’000 est une dépense de ton budget, versée sur le compte commun : ton disponible baisse une fois, le compte commun monte.",
      ),
    ),
  ).toBeTruthy();
  expect(view.getByText(n("2’000"), hidden)).toBeTruthy();
  expect(view.getByLabelText("Étape 3 sur 3")).toBeTruthy();
  expect(view.getByText("Passer")).toBeTruthy();
  expect(view.getByText("Compris")).toBeTruthy();
});

it("reads each example as one sentence for a screen reader", async () => {
  const { view } = await open();
  expect(
    view.getByLabelText(
      n(
        "Exemple : disponible à dépenser 4’000, compte commun 3’000, séparé du budget.",
      ),
    ),
  ).toBeTruthy();

  await next(view);
  expect(
    view.getByLabelText(
      n(
        "Exemple : le loyer de 2’000 fait passer le compte commun de 3’000 à 1’000, ton disponible ne bouge pas.",
      ),
    ),
  ).toBeTruthy();

  await next(view);
  expect(
    view.getByLabelText(
      n(
        "Exemple : ta part de 1’000 fait passer ton disponible de 4’000 à 3’000 et le compte commun de 1’000 à 2’000.",
      ),
    ),
  ).toBeTruthy();
});

it("shows the arrival figures at once under Reduce Motion, and rolls to them otherwise", async () => {
  const reduced = await open();
  await next(reduced.view);
  expect(reduced.view.getByText(n("1’000"), hidden)).toBeTruthy();
  await reduced.view.unmount();

  mockReduced = false;
  const moving = await open();
  await next(moving.view);
  expect(moving.view.queryByText(n("1’000"), hidden)).toBeNull();
});

it("sends viewed with its source, then one completed on « Compris »", async () => {
  const { view, onFinish } = await open("help");
  expect(capture).toHaveBeenCalledWith(
    ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_VIEWED,
    { source: "help" },
  );
  await next(view);
  await next(view);

  await next(view);
  await fireEvent.press(view.getByTestId("close"));

  expect(onFinish).toHaveBeenCalledTimes(1);
  expect(endEvents()).toEqual([
    [ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_COMPLETED, { source: "help" }],
  ]);
});

it("counts « Passer » then a dismissal as one skipped", async () => {
  const { view, onFinish } = await open();

  await fireEvent.press(view.getByTestId("separated-guide-skip"));
  await fireEvent.press(view.getByTestId("separated-guide-skip"));
  await fireEvent.press(view.getByTestId("close"));

  expect(onFinish).toHaveBeenCalledTimes(1);
  expect(endEvents()).toEqual([
    [ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_SKIPPED, { source: "auto" }],
  ]);
});

it("counts the scrim or back as skipped from any scene", async () => {
  const { view, onFinish } = await open();
  await next(view);

  await fireEvent.press(view.getByTestId("close"));

  expect(onFinish).toHaveBeenCalledTimes(1);
  expect(endEvents()).toEqual([
    [ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_SKIPPED, { source: "auto" }],
  ]);
});

it("counts an unmount with no exit as one skipped", async () => {
  const { view } = await open();

  await view.unmount();

  expect(endEvents()).toEqual([
    [ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_SKIPPED, { source: "auto" }],
  ]);
});

it("sends no end event again on unmount after an exit", async () => {
  const { view } = await open();
  await fireEvent.press(view.getByTestId("separated-guide-skip"));

  await view.unmount();

  expect(endEvents()).toHaveLength(1);
});

import { router, Slot } from "expo-router";
import { act, renderRouter, screen } from "expo-router/testing-library";
import { View } from "react-native";

import AuthLayout from "@/app/(auth)/_layout";

const stub = (testID: string) =>
  function Screen() {
    return <View testID={testID} />;
  };

it("opens the reset request over sign-in, coming from an expired link", async () => {
  const view = renderRouter(
    {
      _layout: () => <Slot />,
      "reset-password": stub("reset-password"),
      "(auth)/_layout": AuthLayout,
      "(auth)/sign-in": stub("sign-in"),
      "(auth)/forgot-password": stub("forgot-password"),
    },
    { initialUrl: "/reset-password" },
  );
  await view;

  // What « Demander un nouveau lien » does (`reset-password.tsx`).
  await act(() => router.replace("/forgot-password", { withAnchor: true }));
  expect(screen.getByTestId("forgot-password")).toBeTruthy();

  await act(() => router.back());
  expect(view.getPathname()).toBe("/sign-in");
});

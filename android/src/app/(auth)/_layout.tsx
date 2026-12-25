import { Stack } from "expo-router";

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* First, so it is what `withAnchor` puts under the sheet: declared
          screens come before the others, and the first one is the anchor. */}
      <Stack.Screen name="sign-in" />
      {/* A sheet over the sign-in screen, as the boards draw it: the route is
          transparent and its `FormModal` brings its own scrim and slide. */}
      <Stack.Screen
        name="forgot-password"
        options={{
          presentation: "transparentModal",
          animation: "none",
          contentStyle: { backgroundColor: "transparent" },
        }}
      />
    </Stack>
  );
}

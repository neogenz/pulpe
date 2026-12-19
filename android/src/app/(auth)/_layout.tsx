import { Stack } from "expo-router";

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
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

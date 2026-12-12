// A release build refuses plain HTTP, and a local build talks to the backend
// and Supabase on http://localhost (the Play Store captures run one).
const allowLocalHttp = (plugins) =>
  plugins.map((plugin) =>
    Array.isArray(plugin) && plugin[0] === "expo-build-properties"
      ? [
          plugin[0],
          {
            ...plugin[1],
            android: { ...plugin[1].android, usesCleartextTraffic: true },
          },
        ]
      : plugin,
  );

// Only builds that report to PostHog upload their symbols. The upload runs
// inside the release Gradle build and fails it without `POSTHOG_CLI_*`
// credentials, so preview APKs and the CI smoke build stay out of it.
module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_APP_ENV === "local")
    return { ...config, plugins: allowLocalHttp(config.plugins) };
  return process.env.EXPO_PUBLIC_POSTHOG_ENABLED === "true"
    ? {
        ...config,
        plugins: [
          ...config.plugins,
          [
            "posthog-react-native/expo",
            { uploadNativeSymbols: true, skipOnConflict: true },
          ],
        ],
      }
    : config;
};

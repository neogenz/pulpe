import type { AppEnvironment } from "@/core/config/env";

jest.mock("expo-screen-capture", () => ({
  preventScreenCaptureAsync: jest.fn(() => Promise.resolve()),
}));

/**
 * `ENV` is read once at import, so each case loads the module fresh with the
 * environment it wants, as a release build (`__DEV__` false) would see it.
 */
function armIn(environment: AppEnvironment): jest.Mock {
  process.env.EXPO_PUBLIC_APP_ENV = environment;
  process.env.EXPO_PUBLIC_API_BASE_URL = "https://api.example.test";
  process.env.EXPO_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  let prevent!: jest.Mock;
  jest.isolateModules(() => {
    prevent = require("expo-screen-capture").preventScreenCaptureAsync;
    require("./privacy-shield").armPrivacyShield();
  });
  return prevent;
}

describe("armPrivacyShield on a release build", () => {
  const dev = __DEV__;
  beforeAll(() => {
    (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
  });
  afterAll(() => {
    (globalThis as unknown as { __DEV__: boolean }).__DEV__ = dev;
    delete process.env.EXPO_PUBLIC_APP_ENV;
  });

  it("blocks screenshots in production", () => {
    expect(armIn("production")).toHaveBeenCalledTimes(1);
  });

  it("leaves screenshots open on the local seed build the store captures come from", () => {
    expect(armIn("local")).not.toHaveBeenCalled();
  });
});

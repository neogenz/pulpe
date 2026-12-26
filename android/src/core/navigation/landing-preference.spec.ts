import {
  forgetLandingPreference,
  preferPitch,
  preferSignIn,
  useLandingPreference,
} from "./landing-preference";

const preference = () => useLandingPreference.getState();

beforeEach(() => forgetLandingPreference());

it("opens sign-in with the address a sign-up found already taken", () => {
  preferSignIn("max@example.com");

  expect(preference()).toEqual({
    prefersSignIn: true,
    signInEmail: "max@example.com",
  });
});

it("drops the address when the user asks to create an account instead", () => {
  preferSignIn("max@example.com");
  preferPitch();

  expect(preference()).toEqual({ prefersSignIn: false, signInEmail: "" });
});

it("forgets the choice and the address on sign-out", () => {
  preferSignIn("max@example.com");
  forgetLandingPreference();

  expect(preference()).toEqual({ prefersSignIn: null, signInEmail: "" });
});

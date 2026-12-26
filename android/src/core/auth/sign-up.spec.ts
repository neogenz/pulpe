import { AuthApiError } from "@supabase/supabase-js";

import { AUTH_ISSUE_CODES, AuthIssueError } from "./auth-error";
import { signUpWithEmail } from "./sign-up";
import { supabase } from "./supabase";

jest.mock("./supabase", () => ({
  supabase: { auth: { signUp: jest.fn() } },
}));

const signUp = supabase.auth.signUp as jest.Mock;

describe("signUpWithEmail", () => {
  it("reads an existing address off the error code of a project without e-mail confirmation", async () => {
    signUp.mockResolvedValue({
      data: { user: null },
      error: new AuthApiError(
        "User already registered",
        422,
        "user_already_exists",
      ),
    });

    await expect(signUpWithEmail("a@b.ch", "pw", "Léa")).rejects.toEqual(
      new AuthIssueError(AUTH_ISSUE_CODES.ACCOUNT_EXISTS),
    );
  });

  it("reads an existing address off the empty identity list of a hosted project", async () => {
    signUp.mockResolvedValue({
      data: { user: { identities: [] } },
      error: null,
    });

    await expect(signUpWithEmail("a@b.ch", "pw", "Léa")).rejects.toEqual(
      new AuthIssueError(AUTH_ISSUE_CODES.ACCOUNT_EXISTS),
    );
  });

  it("lets any other error through untouched", async () => {
    const failure = new AuthApiError("Weak", 422, "weak_password");
    signUp.mockResolvedValue({ data: { user: null }, error: failure });

    await expect(signUpWithEmail("a@b.ch", "pw", "Léa")).rejects.toBe(failure);
  });
});

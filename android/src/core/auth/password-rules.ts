import { PASSWORD_MIN_LENGTH } from "pulpe-shared";

export { PASSWORD_MIN_LENGTH };

/** The three rules, in the order the screens list them. */
export const PASSWORD_CRITERIA: readonly {
  key: "minimum" | "letter" | "number";
  isMet: (password: string) => boolean;
}[] = [
  {
    key: "minimum",
    isMet: (password) => password.length >= PASSWORD_MIN_LENGTH,
  },
  {
    key: "letter",
    isMet: (password) => /[a-zA-Z]/.test(password),
  },
  { key: "number", isMet: (password) => /\d/.test(password) },
];

/**
 * Mirrors `PasswordValidator` on iOS. One rule set for every screen that asks
 * the user to choose a password — signup and reset — so the two can never drift
 * into accepting different things.
 */
export function isAcceptablePassword(password: string): boolean {
  return PASSWORD_CRITERIA.every(({ isMet }) => isMet(password));
}

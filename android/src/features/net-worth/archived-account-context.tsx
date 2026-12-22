import type { Asset } from "pulpe-shared";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useState,
} from "react";

interface ArchivedAccount {
  archived: { asset: Asset; wasDefault: boolean } | null;
  // Paper fades the notice out after `archived` turns null: the last name stays on it until it is gone.
  noticeName: string;
}

const NOTHING_ARCHIVED: ArchivedAccount = { archived: null, noticeName: "" };

export const ArchivedAccountContext = createContext<
  [ArchivedAccount, Dispatch<SetStateAction<ArchivedAccount>>]
>([NOTHING_ARCHIVED, () => undefined]);

/**
 * The account just archived, shared by the tab's screens: archived from its
 * detail, it is announced on the list the user lands on.
 */
export function ArchivedAccountProvider({ children }: { children: ReactNode }) {
  const state = useState(NOTHING_ARCHIVED);

  return (
    <ArchivedAccountContext value={state}>{children}</ArchivedAccountContext>
  );
}

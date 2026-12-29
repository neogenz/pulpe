import { createMMKV } from "react-native-mmkv";
import { create } from "zustand";

const HIDDEN_KEY = "pulpe-amounts-hidden";

const storage = createMMKV({ id: "pulpe-ui-preferences" });

interface AmountVisibilityState {
  areAmountsHidden: boolean;
}

export const useAmountVisibility = create<AmountVisibilityState>(() => ({
  areAmountsHidden: storage.getBoolean(HIDDEN_KEY) === true,
}));

export function toggleAmountVisibility(): void {
  const areAmountsHidden = !useAmountVisibility.getState().areAmountsHidden;
  storage.set(HIDDEN_KEY, areAmountsHidden);
  useAmountVisibility.setState({ areAmountsHidden });
}

/**
 * Read by the formatters, which are plain functions called mid-render and so
 * cannot subscribe to anything: `AmountMaskBoundary` remounts the screens.
 */
export function areAmountsHidden(): boolean {
  return useAmountVisibility.getState().areAmountsHidden;
}

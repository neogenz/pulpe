import { Linking, Modal } from "react-native";

import { useTranslation } from "@/core/i18n/locale-store";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";

import {
  checkSystemGate,
  type SystemGate,
  useSystemStore,
} from "./system-store";

const COPY_KEYS: Record<Exclude<SystemGate, "ok">, string> = {
  maintenance: "maintenance",
  forceUpdate: "forceUpdate",
};

/**
 * Rendered above the navigator rather than as a route of its own, which is
 * what makes it blocking: there is no back gesture, no deep link and no guard
 * ordering that can land the user behind it.
 *
 * Departure from the plan's three `app/*.tsx` routes — a route the router owns
 * is a route the router can leave.
 */
export function SystemGateScreen() {
  const { t } = useTranslation();
  const gate = useSystemStore((state) => state.gate);
  const storeUrl = useSystemStore((state) => state.storeUrl);
  const isChecking = useSystemStore((state) => state.isChecking);

  if (gate === "ok") return null;

  const copyKey = `system.gate.${COPY_KEYS[gate]}`;
  const isUpdate = gate === "forceUpdate";
  // Without a published store URL there is nothing to send the user to, so the
  // button falls back to re-asking — the backend may have moved the floor.
  const canOpenStore = isUpdate && storeUrl !== null;

  return (
    <Modal
      visible
      animationType="none"
      presentationStyle="fullScreen"
      onRequestClose={() => undefined}
    >
      <PlaceholderScreen
        icon={isUpdate ? "arrow-up-circle-outline" : "wrench-outline"}
        title={t(`${copyKey}.title`)}
        hint={t(`${copyKey}.hint`)}
        action={{
          label: canOpenStore ? t(`${copyKey}.action`) : t("common.retry"),
          icon: canOpenStore ? undefined : "refresh",
          loading: isChecking,
          onPress: () => {
            if (canOpenStore && storeUrl !== null) {
              void Linking.openURL(storeUrl);
              return;
            }
            void checkSystemGate();
          },
        }}
      />
    </Modal>
  );
}

import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { captureRecoveryKeyAcknowledged } from "@/core/observability/product-events";
import { ActionButton } from "@/core/ui/action-button";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
import { EntryDisc } from "@/core/ui/entry-disc";
import { hapticSuccess } from "@/core/ui/haptics";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import { BRAND_TYPE, ICON_SIZE, RADIUS, SPACING } from "@/core/ui/theme";
import { formatRecoveryKey } from "@/core/vault/recovery-key";
import {
  acknowledgeRecoveryNotice,
  useVaultStore,
} from "@/core/vault/vault-store";

const COPIED_RESET_MS = 2000;
/** As long as iOS leaves it on the pasteboard. */
const CLIPBOARD_LIFETIME_MS = 120_000;

/**
 * Takes the key back off the clipboard, unless something else was copied
 * since. Android has no expiry to set; left there, the key stayed in plain
 * text for any later paste, into any app.
 */
async function withdrawFromClipboard(recoveryKey: string): Promise<void> {
  try {
    if ((await Clipboard.getStringAsync()) === recoveryKey) {
      await Clipboard.setStringAsync("");
    }
  } catch {
    // No clipboard to read: nothing of ours to take back.
  }
}

/**
 * Module-level, not the dialog's: the promise on screen is two minutes, and
 * acknowledging the notice unmounts the dialog long before that.
 */
let withdrawTimeout: ReturnType<typeof setTimeout> | null = null;

function scheduleClipboardWithdrawal(recoveryKey: string): void {
  if (withdrawTimeout) clearTimeout(withdrawTimeout);
  withdrawTimeout = setTimeout(() => {
    withdrawTimeout = null;
    void withdrawFromClipboard(recoveryKey);
  }, CLIPBOARD_LIFETIME_MS);
}

/**
 * The recovery key, shown once and never retrievable again — hence no dismiss
 * gesture: leaving by accident costs the user the only way back into their own
 * data if they forget their PIN.
 *
 * Mounted at app level rather than by the screen that minted the key, because
 * minting is the same moment the vault unlocks and the router drops that
 * screen out of the navigator.
 */
export function RecoveryKeyNotice() {
  const notice = useVaultStore((state) => state.pendingRecoveryNotice);
  if (notice === null) return null;

  return notice.kind === "minted" ? (
    <MintedKeyDialog recoveryKey={notice.recoveryKey} />
  ) : (
    <MintFailedDialog />
  );
}

/** How many groups of four the key shows on a line, as the boards' `.acs-key`. */
const GROUPS_PER_LINE = 4;

function MintedKeyDialog({ recoveryKey }: { recoveryKey: string }) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  const { t } = useTranslation();
  const [isCopied, setIsCopied] = useState(false);
  const resetTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimeout.current) clearTimeout(resetTimeout.current);
    },
    [],
  );

  async function copy() {
    await Clipboard.setStringAsync(recoveryKey);
    hapticSuccess();
    setIsCopied(true);

    if (resetTimeout.current) clearTimeout(resetTimeout.current);
    resetTimeout.current = setTimeout(
      () => setIsCopied(false),
      COPIED_RESET_MS,
    );
    scheduleClipboardWithdrawal(recoveryKey);
  }

  const groups = formatRecoveryKey(recoveryKey).split("-");
  const lines = Array.from(
    { length: Math.ceil(groups.length / GROUPS_PER_LINE) },
    (_, index) =>
      groups.slice(index * GROUPS_PER_LINE, (index + 1) * GROUPS_PER_LINE),
  );

  // One selectable text, so a long press takes the whole key and not one group.
  const keyText = lines.map((line) => line.join("  ")).join("\n");

  return (
    // Never dismissed by a tap outside or by back: leaving by accident costs
    // the only way back into the data, so the only way out is the button.
    <FormModal
      isVisible
      onDismiss={() => undefined}
      showsCloseButton={false}
      footer={
        <ActionButton
          onPress={() => {
            captureRecoveryKeyAcknowledged();
            acknowledgeRecoveryNotice();
          }}
        >
          {t("vault.notice.acknowledge")}
        </ActionButton>
      }
    >
      <View style={styles.intro}>
        <EntryDisc icon="key-outline" />
        <Text
          accessibilityRole="header"
          // "Wiederherstellungsschlüssel" is wider than the sheet: it shrinks rather than breaking inside the word.
          adjustsFontSizeToFit
          numberOfLines={2}
          minimumFontScale={0.7}
          style={[
            BRAND_TYPE.keyTitle,
            styles.title,
            { color: theme.colors.onSurface },
          ]}
        >
          {t("vault.notice.title")}
        </Text>
        <Text style={[styles.body, { color: theme.colors.onSurfaceVariant }]}>
          {t("vault.notice.mintedBody")}
        </Text>
      </View>

      <View
        style={[
          styles.keyCard,
          { backgroundColor: theme.colors.surface, borderColor: v2.line },
        ]}
      >
        <View
          accessible
          accessibilityLabel={formatRecoveryKey(recoveryKey)}
          style={styles.keyLines}
        >
          <Text
            selectable
            style={[styles.key, { color: theme.colors.onSurface }]}
          >
            {keyText}
          </Text>
        </View>
        <ActionButton
          variant="secondary"
          size="small"
          icon={isCopied ? "check" : "content-copy"}
          onPress={() => void copy()}
          accessibilityLabel={
            isCopied ? t("vault.notice.copiedA11y") : t("vault.notice.copyA11y")
          }
        >
          {t(isCopied ? "vault.notice.copied" : "vault.notice.copy")}
        </ActionButton>
        <Text
          style={[styles.caption, { color: theme.colors.onSurfaceVariant }]}
        >
          {t("vault.notice.clipboardClears")}
        </Text>
      </View>

      <View style={[styles.warning, { backgroundColor: v2.overWash }]}>
        <MaterialCommunityIcons
          name="alert-circle-outline"
          size={ICON_SIZE.md - 2}
          color={financial.overBudget}
          importantForAccessibility="no"
        />
        <Text style={[styles.warningText, { color: theme.colors.onSurface }]}>
          {t("vault.notice.warning")}
        </Text>
      </View>
    </FormModal>
  );
}

/**
 * The vault was rewrapped but the replacement key never arrived. Access is
 * intact, so this is a warning with a way forward, not a failure.
 */
function MintFailedDialog() {
  const { t } = useTranslation();
  return (
    <ConfirmAlert
      isVisible
      dismissable={false}
      onDismiss={acknowledgeRecoveryNotice}
      title={t("vault.notice.title")}
      message={t("vault.notice.mintFailedBody")}
      confirmLabel={t("vault.notice.understood")}
      onConfirm={acknowledgeRecoveryNotice}
      cancelLabel={null}
    />
  );
}

const styles = StyleSheet.create({
  intro: {
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    paddingTop: SPACING.xs,
  },
  title: { textAlign: "center" },
  body: { fontSize: 15, lineHeight: 21, textAlign: "center" },
  keyCard: {
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    padding: SPACING.md,
    borderRadius: RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 2,
  },
  keyLines: { alignItems: "center" },
  key: {
    fontFamily: "monospace",
    fontSize: 18,
    lineHeight: 32,
    // Android's monospace has only regular and bold: 600 falls back to regular.
    fontWeight: "700",
    letterSpacing: 0.5,
    textAlign: "center",
  },
  caption: { fontSize: 13, lineHeight: 18, textAlign: "center" },
  warning: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.sm + SPACING.xs,
    padding: SPACING.md - 2,
    borderRadius: RADIUS.tile,
  },
  warningText: { flex: 1, fontSize: 15, lineHeight: 21 },
});

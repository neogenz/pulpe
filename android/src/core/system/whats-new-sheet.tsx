import { Canvas, Group, Path, Skia } from "@shopify/react-native-skia";
import { useEffect, useMemo } from "react";
import type { WhatsNewEntry } from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useSessionStore } from "@/core/auth/session-store";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { FormModal } from "@/core/ui/sheet";
import { BRAND_TYPE, RADIUS, SPACING } from "@/core/ui/theme";
import { useVaultStore } from "@/core/vault/vault-store";

import {
  acknowledgeWhatsNew,
  canShowWhatsNew,
  checkWhatsNew,
  clearWhatsNewSession,
  useWhatsNewStore,
  whatsNewIdentity,
} from "./whats-new-store";
import { CURRENT_APP_VERSION } from "./system-store";

/** The leaf and its vein, in a 24-unit box. */
const LEAF_OUTLINE =
  "M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12";
const LEAF_GRID = 24;
const LEAF_SIZE = 28;

/**
 * What changed since the last version this device ran. Checked once the vault
 * is open, because the feed is authenticated and because a user still staring
 * at a PIN pad has not arrived yet.
 *
 * Mounted at app level: the check outlives whichever screen the unlock happens
 * to land on.
 */
export function WhatsNewSheet() {
  const { locale } = useTranslation();
  const isAuthenticated = useSessionStore(
    (state) => state.status === "authenticated",
  );
  const userId = useSessionStore((state) => state.user?.id ?? null);
  const isUnlocked = useVaultStore((state) => state.status === "unlocked");
  const whatsNew = useWhatsNewStore();
  const identity =
    isAuthenticated && isUnlocked && userId !== null
      ? whatsNewIdentity(userId, locale)
      : null;

  useEffect(() => {
    if (identity === null) {
      clearWhatsNewSession();
      return;
    }
    void checkWhatsNew(locale, identity);
  }, [identity, locale]);

  if (!canShowWhatsNew(whatsNew, identity)) return null;

  return (
    <WhatsNewModal
      version={CURRENT_APP_VERSION}
      entries={whatsNew.entries}
      onDismiss={acknowledgeWhatsNew}
    />
  );
}

/**
 * The sheet itself, shared by the launch check and by Compte, which opens the
 * latest note on demand. Only the launch check marks a version as seen.
 */
export function WhatsNewModal({
  version,
  entries,
  onDismiss,
}: {
  version: string;
  entries: WhatsNewEntry[];
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <FormModal
      isVisible
      onDismiss={onDismiss}
      showsCloseButton={false}
      footer={
        <ActionButton onPress={onDismiss}>
          {t("system.whatsNew.acknowledge")}
        </ActionButton>
      }
    >
      <View style={styles.hero}>
        <View style={styles.heroText}>
          <Text
            style={[styles.version, { color: theme.colors.onSurfaceVariant }]}
          >
            {t("system.whatsNew.version", { version })}
          </Text>
          <Text
            accessibilityRole="header"
            style={[BRAND_TYPE.pageTitle, { color: theme.colors.onSurface }]}
          >
            {t("system.whatsNew.title")}
          </Text>
        </View>
        <View style={[styles.badge, { backgroundColor: theme.colors.primary }]}>
          <LeafGlyph color={theme.colors.onPrimary} />
        </View>
      </View>
      <Text style={[styles.lead, { color: theme.colors.onSurfaceVariant }]}>
        {t("system.whatsNew.lead")}
      </Text>
      {entries.map((entry) => (
        <Release
          key={entry.version}
          version={entry.version}
          body={entry.body}
          showVersion={entries.length > 1}
        />
      ))}
    </FormModal>
  );
}

/** The board's leaf in outline: the icon font only has a filled one. */
function LeafGlyph({ color }: { color: string }) {
  const path = useMemo(() => Skia.Path.MakeFromSVGString(LEAF_OUTLINE), []);
  return (
    <Canvas
      style={{ width: LEAF_SIZE, height: LEAF_SIZE }}
      importantForAccessibility="no-hide-descendants"
    >
      {path !== null && (
        <Group transform={[{ scale: LEAF_SIZE / LEAF_GRID }]}>
          <Path
            path={path}
            style="stroke"
            strokeWidth={2}
            strokeCap="round"
            strokeJoin="round"
            color={color}
          />
        </Group>
      )}
    </Canvas>
  );
}

interface ReleaseProps {
  version: string;
  body: string;
  /** Only an aggregate of several skipped versions needs to say which is which. */
  showVersion: boolean;
}

/**
 * The body arrives as one markdown block per release, a
 * `- **Title** — detail` line per note. Only that shape occurs, so it is read
 * here rather than through a markdown renderer.
 */
export function Release({ version, body, showVersion }: ReleaseProps) {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <View style={styles.release}>
      {showVersion && (
        <Text style={styles.version}>
          {t("system.whatsNew.version", { version })}
        </Text>
      )}
      {body
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line, index) => {
          const { title, detail } = parseNote(line);
          return (
            <View key={index} style={styles.note}>
              {title !== undefined && (
                <Text
                  style={[styles.noteTitle, { color: theme.colors.onSurface }]}
                >
                  {title}
                </Text>
              )}
              <Text
                style={[
                  styles.noteDetail,
                  {
                    color:
                      title === undefined
                        ? theme.colors.onSurface
                        : theme.colors.onSurfaceVariant,
                  },
                ]}
              >
                {detail}
              </Text>
            </View>
          );
        })}
    </View>
  );
}

export function parseNote(line: string): { title?: string; detail: string } {
  const content = line.trim().replace(/^- /, "");
  const match = /^\*\*(.+?)\*\*\s*(?:[—-]\s*)?(.*)$/.exec(content);
  if (match === null) return { detail: content.replaceAll("**", "") };
  return { title: match[1], detail: match[2].replaceAll("**", "") };
}

const styles = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
  heroText: { flex: 1, gap: SPACING.xs },
  version: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  badge: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.tile,
    alignItems: "center",
    justifyContent: "center",
  },
  lead: { fontSize: 15, lineHeight: 22 },
  release: { gap: SPACING.lg },
  note: { gap: SPACING.xs },
  noteTitle: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  noteDetail: { fontSize: 15, lineHeight: 22 },
});

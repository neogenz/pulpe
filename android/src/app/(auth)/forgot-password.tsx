import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { z } from "zod";

import { PASSWORD_RESET_REDIRECT_URL, supabase } from "@/core/auth/supabase";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { EntryDisc } from "@/core/ui/entry-disc";
import { EntryError } from "@/core/ui/entry-error";
import { useKeyboardHeight } from "@/core/ui/keyboard-inset";
import {
  SheetCaption,
  SheetLabel,
  SheetTextField,
} from "@/core/ui/sheet-parts";
import { SheetPageHeader } from "@/core/ui/sheet-page-header";
import { splitTagged, stripTags } from "@/core/ui/tagged-text";
import { BRAND_TYPE, SHEET, SPACING } from "@/core/ui/theme";

const emailSchema = z.email();

export default function ForgotPasswordScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  async function send() {
    const address = email.trim();
    setIsSending(true);
    setErrorMessage(null);
    const { error } = await supabase.auth.resetPasswordForEmail(address, {
      redirectTo: PASSWORD_RESET_REDIRECT_URL,
    });
    setIsSending(false);

    // Deliberately not surfaced per address: a per-address failure would tell
    // an attacker which e-mails have an account here. Offline, the request never
    // left: confirming an e-mail would be a lie.
    if (
      error &&
      (isAuthRetryableFetchError(error) ||
        (error.status !== undefined && error.status >= 500))
    ) {
      setErrorMessage(t("auth.forgot.error"));
      return;
    }
    setSentTo(address);
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <SheetPageHeader
        title={t("auth.forgot.title")}
        closeLabel={t("common.close")}
        onClose={() => router.back()}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {sentTo !== null ? (
          <SentConfirmation address={sentTo} />
        ) : (
          <>
            <Text
              style={[styles.intro, { color: theme.colors.onSurfaceVariant }]}
            >
              {t("auth.forgot.intro")}
            </Text>
            <View style={styles.field}>
              <SheetLabel>{t("common.email")}</SheetLabel>
              <SheetTextField
                testID="forgot-email"
                label={t("common.email")}
                placeholder={t("common.emailExample")}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                editable={!isSending}
              />
              <SheetCaption>{t("auth.forgot.reassurance")}</SheetCaption>
            </View>
            {errorMessage !== null && <EntryError>{errorMessage}</EntryError>}
          </>
        )}
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            paddingBottom: Math.max(insets.bottom, SPACING.md) + keyboardHeight,
          },
        ]}
      >
        {sentTo !== null ? (
          <ActionButton variant="secondary" onPress={() => router.back()}>
            {t("common.backToSignIn")}
          </ActionButton>
        ) : (
          <ActionButton
            loading={isSending}
            disabled={isSending || !emailSchema.safeParse(email.trim()).success}
            onPress={() => void send()}
            accessibilityLabel={
              isSending ? t("auth.forgot.sending") : undefined
            }
          >
            {t("auth.forgot.send")}
          </ActionButton>
        )}
      </View>
    </View>
  );
}

/**
 * Neutral on purpose, mirroring `ForgotPasswordSheet`: confirming that an
 * address has no account would turn this screen into an account enumerator.
 */
function SentConfirmation({ address }: { address: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const body = t("auth.forgot.sentBody", { email: address });

  return (
    <View style={styles.confirmation}>
      <EntryDisc icon="email-outline" />
      <Text
        accessibilityRole="header"
        style={[BRAND_TYPE.sectionTitle, { color: theme.colors.onSurface }]}
      >
        {t("auth.forgot.sentTitle")}
      </Text>
      <Text
        accessibilityLabel={stripTags(body)}
        style={[styles.sentBody, { color: theme.colors.onSurfaceVariant }]}
      >
        {splitTagged(body).map((part, index) =>
          part.tag === "b" ? (
            <Text
              key={index}
              style={[styles.strong, { color: theme.colors.onSurface }]}
            >
              {part.text}
            </Text>
          ) : (
            part.text
          ),
        )}
      </Text>
      <SheetCaption style={styles.centred}>
        {t("auth.forgot.spam")}
      </SheetCaption>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: SHEET.gutter,
    paddingTop: SPACING.sm + SPACING.xs,
    gap: SHEET.gap,
  },
  intro: { fontSize: 16, lineHeight: 23 },
  field: { gap: SPACING.xs + SPACING.xxs },
  footer: { paddingHorizontal: SHEET.gutter, paddingTop: SPACING.sm },
  confirmation: {
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    paddingTop: SPACING.md,
    paddingHorizontal: SPACING.sm,
  },
  sentBody: { fontSize: 15, lineHeight: 21, textAlign: "center" },
  strong: { fontWeight: "600" },
  centred: { textAlign: "center" },
});

import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  isGoogleSignInAvailable,
  signInWithGoogle,
} from "@/core/auth/google-sign-in";
import { preferSignIn } from "@/core/navigation/landing-preference";
import { useTranslation } from "@/core/i18n/locale-store";
import {
  captureLoginFailed,
  captureSignupStarted,
} from "@/core/observability/product-events";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import { formatMonthName } from "@/core/ui/date-format";
import { EntryError } from "@/core/ui/entry-error";
import { EntryForest, EntryLeaf } from "@/core/ui/entry-zone";
import { GoogleMark } from "@/core/ui/google-mark";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import {
  BRAND_TYPE,
  ENTRY,
  ENTRY_COLORS,
  RADIUS,
  SPACING,
} from "@/core/ui/theme";

import { captureWelcomeViewed } from "../onboarding-analytics";
import { LegalConsent } from "../components/legal-consent";
import { OnboardingBudgetRing } from "../components/onboarding-budget-ring";
import { beginOnboarding, configureSocialUser } from "../onboarding-store";

/** A sample month whose figures add up to the ring's centre: a budget app's first figures must check out. */
const SAMPLE = { income: 6200, charges: 3021.5, savings: 588 } as const;
const STAGE_HEIGHT = 316;

/**
 * The pitch, and the fork between the two signup paths. Google is offered
 * first because it is one tap and skips two questions; e-mail is the path that
 * always works. Both land in the same flow.
 */
export function WelcomeStep() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { locale, t } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const now = new Date();

  useEffect(() => captureWelcomeViewed(), []);

  async function continueWithGoogle() {
    setIsSigningIn(true);
    setErrorMessage(null);
    try {
      captureSignupStarted("google");
      const result = await signInWithGoogle();
      if (result === null) return;
      // The vault bootstrap decides whether this is a signup or a returning
      // account. Until then, keep only the provider data needed by either path.
      configureSocialUser(result.firstName);
    } catch (error) {
      captureLoginFailed("google", error);
      setErrorMessage(t("onboarding.welcome.googleError"));
    } finally {
      setIsSigningIn(false);
    }
  }

  return (
    <EntryForest style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top, paddingBottom: insets.bottom + SPACING.md },
        ]}
      >
        <View style={styles.brand}>
          <EntryLeaf size={30} />
          <Text style={styles.brandName}>pulpe</Text>
        </View>

        <Animated.View
          entering={shouldReduceMotion ? undefined : FadeInDown.delay(100)}
          style={styles.stage}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          <View style={styles.ring}>
            <OnboardingBudgetRing
              {...SAMPLE}
              currency="CHF"
              subtitle={`CHF · ${formatMonthName(now.getMonth() + 1, now.getFullYear(), locale)}`}
            />
          </View>
          <RentSticker style={[styles.rent, tilt(-6)]} />
          <PointedSticker style={[styles.pointed, tilt(5)]} />
          <EncryptedSticker style={[styles.encrypted, tilt(-3)]} />
        </Animated.View>

        <Animated.View
          entering={shouldReduceMotion ? undefined : FadeInDown.delay(250)}
        >
          <Text style={styles.title} accessibilityRole="header">
            {t("onboarding.welcome.title")}
          </Text>
          <Text style={styles.subtitle}>
            {t("onboarding.welcome.subtitle")}
          </Text>
        </Animated.View>

        <View style={styles.grow} />

        <View style={styles.actions}>
          {errorMessage !== null && <EntryError>{errorMessage}</EntryError>}

          {isGoogleSignInAvailable && (
            <>
              <ActionButton
                style={styles.white}
                textColor={ENTRY_COLORS.cardInk}
                disabled={isSigningIn}
                loading={isSigningIn}
                icon={() => <GoogleMark />}
                onPress={() => void continueWithGoogle()}
              >
                {t("onboarding.welcome.google")}
              </ActionButton>
              <View style={styles.or}>
                <View style={styles.rule} />
                <Text style={styles.orText}>{t("common.or")}</Text>
                <View style={styles.rule} />
              </View>
            </>
          )}

          <ActionButton
            style={isGoogleSignInAvailable ? styles.tint : styles.white}
            textColor={
              isGoogleSignInAvailable ? ENTRY_COLORS.ink : ENTRY_COLORS.cardInk
            }
            disabled={isSigningIn}
            onPress={beginOnboarding}
          >
            {t("onboarding.welcome.emailSignup")}
          </ActionButton>

          <ActionButton
            variant="text"
            textColor={ENTRY_COLORS.link}
            disabled={isSigningIn}
            onPress={() => {
              // The ask is recorded before the move: `/` re-states the landing
              // decision every time it regains focus, and the router passes back
              // through it on the way across. On record, that re-statement agrees
              // with where the user is going; without it, it sends them back.
              preferSignIn();
              router.replace("/sign-in");
            }}
          >
            {t("onboarding.welcome.signIn")}
          </ActionButton>

          <LegalConsent text={t("onboarding.welcome.legal")} tone="forest" />
        </View>
      </ScrollView>
    </EntryForest>
  );
}

function tilt(degrees: number) {
  return { transform: [{ rotate: `${degrees}deg` }] };
}

/** A card pinned on the ring, tilted like a sticker, opaque so the ring does not show through. */
function Sticker({
  style,
  children,
}: {
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return <View style={[styles.sticker, style]}>{children}</View>;
}

function StickerDisc({
  background,
  children,
}: {
  background: string;
  children: ReactNode;
}) {
  return (
    <View style={[styles.stickerDisc, { backgroundColor: background }]}>
      {children}
    </View>
  );
}

function RentSticker({ style }: { style: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const financial = useFinancialColors();
  const v2 = useV2Colors();
  return (
    <Sticker style={style}>
      <StickerDisc background={v2.overWash}>
        <MaterialCommunityIcons
          name="home-outline"
          size={18}
          color={financial.expense}
        />
      </StickerDisc>
      <View style={styles.stack}>
        <Text style={styles.stickerCaption}>
          {t("onboarding.welcome.stickers.rent")}
        </Text>
        <Text style={styles.stickerFigure}>{formatAmount(1850, "CHF")}</Text>
      </View>
    </Sticker>
  );
}

function PointedSticker({ style }: { style: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  return (
    <Sticker style={style}>
      <StickerDisc background={ENTRY_COLORS.pointed}>
        <MaterialCommunityIcons
          name="check"
          size={18}
          color={ENTRY_COLORS.ink}
        />
      </StickerDisc>
      <View style={styles.stack}>
        <Text style={styles.stickerLabel}>
          {t("onboarding.welcome.stickers.merchant")}
        </Text>
        <Text style={styles.stickerCaption}>
          {t("onboarding.welcome.stickers.pointed")}
        </Text>
      </View>
      <Text style={styles.stickerFigure}>{formatAmount(84.3, "CHF")}</Text>
    </Sticker>
  );
}

function EncryptedSticker({ style }: { style: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const financial = useFinancialColors();
  const v2 = useV2Colors();
  return (
    <Sticker style={style}>
      <StickerDisc background={v2.accentWash}>
        <MaterialCommunityIcons
          name="lock-outline"
          size={18}
          color={financial.savings}
        />
      </StickerDisc>
      <Text style={styles.stickerLabel}>
        {t("onboarding.welcome.stickers.encrypted")}
      </Text>
    </Sticker>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1 },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + 2,
    height: 44,
    paddingHorizontal: SPACING.lg,
  },
  brandName: { ...BRAND_TYPE.brandName, color: ENTRY_COLORS.ink },
  stage: { height: STAGE_HEIGHT },
  ring: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 34,
    alignItems: "center",
  },
  rent: { left: 12, top: 14 },
  pointed: { right: 8, top: 214 },
  encrypted: { left: 14, bottom: 0 },
  title: {
    ...BRAND_TYPE.welcomeTitle,
    color: ENTRY_COLORS.ink,
    paddingTop: SPACING.lg - 2,
    paddingHorizontal: SPACING.lg,
  },
  subtitle: {
    fontSize: 17,
    lineHeight: 24,
    color: ENTRY_COLORS.soft,
    paddingTop: SPACING.xs + 2,
    paddingHorizontal: SPACING.lg,
  },
  grow: { flexGrow: 1 },
  actions: {
    gap: SPACING.sm + 2,
    paddingHorizontal: SPACING.md + SPACING.xs,
    paddingTop: SPACING.lg,
  },
  white: { backgroundColor: ENTRY_COLORS.card },
  tint: { backgroundColor: ENTRY_COLORS.wash },
  or: { flexDirection: "row", alignItems: "center", gap: SPACING.md - 4 },
  rule: { flex: 1, height: 1, backgroundColor: ENTRY_COLORS.rule },
  orText: { fontSize: 13, lineHeight: 18, color: ENTRY_COLORS.soft },
  sticker: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + 1,
    paddingVertical: SPACING.sm,
    paddingLeft: SPACING.sm,
    paddingRight: SPACING.md - 2,
    borderRadius: ENTRY.stickerRadius,
    backgroundColor: ENTRY_COLORS.card,
    elevation: 8,
  },
  stickerDisc: {
    width: ENTRY.stickerDisc,
    height: ENTRY.stickerDisc,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  stack: { gap: 1 },
  stickerLabel: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "600",
    color: ENTRY_COLORS.cardInk,
  },
  stickerCaption: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    color: ENTRY_COLORS.cardSoft,
  },
  stickerFigure: { ...BRAND_TYPE.stickerFigure, color: ENTRY_COLORS.cardInk },
});

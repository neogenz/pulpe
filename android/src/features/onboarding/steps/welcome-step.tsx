import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextProps,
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
const BRAND_HEIGHT = 44;
/** Smaller than this the illustration says nothing any more: its room goes to the words. */
const MIN_STAGE_SCALE = 0.5;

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

  const [viewportHeight, setViewportHeight] = useState(0);
  const [wordsHeight, setWordsHeight] = useState(0);
  const [buttonsHeight, setButtonsHeight] = useState(0);
  const isMeasured = viewportHeight > 0 && wordsHeight > 0 && buttonsHeight > 0;
  // The illustration takes the room that is left, so the way in to an existing
  // account stays on the first screen.
  const room =
    viewportHeight -
    insets.top -
    BRAND_HEIGHT -
    wordsHeight -
    buttonsHeight -
    insets.bottom;
  const stageScale = isMeasured ? Math.min(1, room / STAGE_HEIGHT) : 1;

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
        testID="welcome-scroll"
        onLayout={heightTo(setViewportHeight)}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top, paddingBottom: insets.bottom + SPACING.md },
        ]}
      >
        <View style={styles.brand}>
          <EntryLeaf size={30} />
          <Text style={styles.brandName}>pulpe</Text>
        </View>

        {stageScale >= MIN_STAGE_SCALE && (
          <Animated.View
            entering={shouldReduceMotion ? undefined : FadeInDown.delay(100)}
            testID="welcome-stage"
            style={{ height: STAGE_HEIGHT * stageScale }}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
          >
            <View
              style={[styles.stage, { transform: [{ scale: stageScale }] }]}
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
            </View>
          </Animated.View>
        )}

        <Animated.View
          entering={shouldReduceMotion ? undefined : FadeInDown.delay(250)}
          testID="welcome-words"
          onLayout={heightTo(setWordsHeight)}
        >
          <Text style={styles.title} accessibilityRole="header">
            {t("onboarding.welcome.title")}
          </Text>
          <Text style={styles.subtitle}>
            {t("onboarding.welcome.subtitle")}
          </Text>
        </Animated.View>

        <View style={styles.grow} />

        <View
          testID="welcome-buttons"
          style={styles.actions}
          onLayout={heightTo(setButtonsHeight)}
        >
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
        </View>
        <View style={styles.legal}>
          <LegalConsent text={t("onboarding.welcome.legal")} tone="forest" />
        </View>
      </ScrollView>
    </EntryForest>
  );
}

function heightTo(setHeight: (height: number) => void) {
  return (event: LayoutChangeEvent) =>
    setHeight(event.nativeEvent.layout.height);
}

function tilt(degrees: number) {
  return { transform: [{ rotate: `${degrees}deg` }] };
}

/** The words of the illustration are drawn with it: they keep its size, not the user's text size. */
function StickerText(props: TextProps) {
  return <Text {...props} allowFontScaling={false} />;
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
  return (
    <Sticker style={style}>
      <StickerDisc background={ENTRY_COLORS.rentWash}>
        <MaterialCommunityIcons
          name="home-outline"
          size={18}
          color={ENTRY_COLORS.rentInk}
        />
      </StickerDisc>
      <View style={styles.stack}>
        <StickerText style={styles.stickerCaption}>
          {t("onboarding.welcome.stickers.rent")}
        </StickerText>
        <StickerText style={styles.stickerFigure}>
          {formatAmount(1850, "CHF")}
        </StickerText>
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
        <StickerText style={styles.stickerLabel}>
          {t("onboarding.welcome.stickers.merchant")}
        </StickerText>
        <StickerText style={styles.stickerCaption}>
          {t("onboarding.welcome.stickers.pointed")}
        </StickerText>
      </View>
      <StickerText style={styles.stickerFigure}>
        {formatAmount(84.3, "CHF")}
      </StickerText>
    </Sticker>
  );
}

function EncryptedSticker({ style }: { style: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  return (
    <Sticker style={style}>
      <StickerDisc background={ENTRY_COLORS.lockWash}>
        <MaterialCommunityIcons
          name="lock-outline"
          size={18}
          color={ENTRY_COLORS.lockInk}
        />
      </StickerDisc>
      <StickerText style={styles.stickerLabel}>
        {t("onboarding.welcome.stickers.encrypted")}
      </StickerText>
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
    height: BRAND_HEIGHT,
    paddingHorizontal: SPACING.lg,
  },
  brandName: { ...BRAND_TYPE.brandName, color: ENTRY_COLORS.ink },
  stage: { height: STAGE_HEIGHT, transformOrigin: "top" },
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
  legal: {
    paddingTop: SPACING.sm + 2,
    paddingHorizontal: SPACING.md + SPACING.xs,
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

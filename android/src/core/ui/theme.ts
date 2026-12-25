import { PixelRatio, type TextStyle } from "react-native";
import {
  configureFonts,
  MD3DarkTheme,
  MD3LightTheme,
  type MD3Theme,
} from "react-native-paper";

/**
 * Pulpe on Material 3.
 *
 * The palette is already expressed in MD3 roles — `DESIGN.md` names primary,
 * secondary and tertiary, and the webapp runs on Angular Material — so a MD3
 * kit carries the direction artistique rather than fighting it. Seeds named in
 * the root `DESIGN.md` win; roles it leaves to the platforms take the values
 * `ios/Pulpe/Shared/Extensions/Color+Pulpe.swift` already resolved, so the two
 * native apps render the same surface ladder.
 */

const PALETTE = {
  light: {
    primary: "#006E25",
    onPrimary: "#FFFFFF",
    primaryContainer: "#99F89D",
    onPrimaryContainer: "#00531A",

    secondary: "#406741",
    onSecondary: "#FFFFFF",
    secondaryContainer: "#C1EEBE",
    onSecondaryContainer: "#00210B",

    tertiary: "#0061A6",
    onTertiary: "#FFFFFF",
    tertiaryContainer: "#D2E4FF",
    onTertiaryContainer: "#001D36",

    // The paper of the « feutre hybride » boards. Cards sit on it in `surface`,
    // white, so a list reads as a stack of paper on a calm ground rather than
    // grey slabs on grey.
    background: "#F7F6F3",
    onBackground: "#1A1C19",
    surface: "#FFFFFF",
    onSurface: "#1A1C19",
    // V2 `sunk` and `ink2`.
    surfaceVariant: "#ECEAE4",
    onSurfaceVariant: "#4A4540",

    // `outline` stays dark enough to be read: Paper draws field borders and
    // some labels with it. The V2 hairline is `outlineVariant` (`line`).
    outline: "#77706A",
    outlineVariant: "#E6E2DA",

    // Amber, not red: a form error is not a punishment. True red is reserved
    // for irreversible actions, exposed below as `destructive`.
    //
    // Darkened from the `#D4760A` this opened on, which measured 3.28:1 on
    // `surface` and 2.71:1 on `surfaceVariant`. Paper wires this role into
    // every `HelperText`, so the screen where someone is already stuck was the
    // one whose message they could least read. Tuned the way `overBudget`
    // below was — same hue, moved until it clears 4.5:1 on the darkest
    // background it lands on.
    error: "#9A5500",
    onError: "#FFFFFF",
    errorContainer: "#FFF3E0",
    onErrorContainer: "#3A2510",

    inverseSurface: "#2F312D",
    inverseOnSurface: "#F0F1EC",
    inversePrimary: "#7EDB83",
  },
  dark: {
    primary: "#7EDB83",
    onPrimary: "#0A1F0D",
    primaryContainer: "#00531A",
    onPrimaryContainer: "#99F89D",

    secondary: "#A6D2A3",
    onSecondary: "#0D260F",
    secondaryContainer: "#294F2B",
    onSecondaryContainer: "#C1EEBE",

    tertiary: "#6BAAEE",
    onTertiary: "#00325A",
    tertiaryContainer: "#00497F",
    onTertiaryContainer: "#D2E4FF",

    background: "#121611",
    onBackground: "#F5F3EF",
    surface: "#1A1816",
    onSurface: "#F5F3EF",
    surfaceVariant: "#2A2826",
    onSurfaceVariant: "#C4BCB3",

    outline: "#A39C94",
    outlineVariant: "#3A3733",

    error: "#F0A050",
    onError: "#3A2510",
    errorContainer: "#3A2510",
    onErrorContainer: "#F0A050",

    inverseSurface: "#E5E2DD",
    inverseOnSurface: "#2F312D",
    inversePrimary: "#006E25",
  },
} as const;

/**
 * Semantic financial accents. They are not MD3 roles: MD3 has no vocabulary for
 * "this amount is income", and mapping them onto tertiary/secondary would make
 * the palette lie about meaning — see the Color Means Something Rule.
 *
 * `overBudget` keeps the iOS light value rather than the `DESIGN.md` seed: it
 * is tuned to clear 4.5:1 on the hero's mint surface, the darkest background it
 * lands on.
 */
export const FINANCIAL_COLORS = {
  light: {
    income: "#0061A6",
    expense: "#B35800",
    savings: "#157038",
    overBudget: "#905800",
    /** Irreversible actions only — never over-budget feedback. */
    destructive: "#C62828",
    /** The pale red under an irreversible action, as the boards draw it. */
    destructiveContainer: "#FBE7E6",
    /** An envelope past half its budget, before it overruns. */
    warning: "#8A6400",
  },
  dark: {
    income: "#5AA8E0",
    expense: "#F0A050",
    savings: "#50C882",
    overBudget: "#E5A33A",
    destructive: "#FF6B6B",
    destructiveContainer: "#3A1818",
    warning: "#FFD54F",
  },
} as const;

/**
 * The surface a form sheet rises on: warmer than the canvas, so the white
 * fields and cards inside it lift off it the way iOS's `sheetBackground` does.
 * Dark mode takes the lifted surface rather than the near-black iOS uses — on
 * Android a sheet has no material behind it to tell it from the page.
 */
export const SHEET_COLORS = {
  light: { background: "#F6F5F1" },
  dark: { background: "#1A1816" },
} as const;

/**
 * The forest of the entry screens, from the boards' `.oz`: a vertical fall from
 * `top` to `bottom` with a pale green glow behind the middle. It is the same in
 * both schemes, since it is already the dark end of the palette; `soft` is the
 * text laid on it, `wash` what a secondary control is tinted with.
 */
export const ENTRY_COLORS = {
  top: "#14512A",
  bottom: "#0E3A1C",
  glow: "#7EDB83",
  /** The glow's strength at its centre, as the boards' `rgba(126, 219, 131, 0.20)`. */
  glowAlpha: 0.2,
  ink: "#FFFFFF",
  soft: "#CFE8D6",
  /** The link on the forest. */
  link: "#7EDB83",
  /** A tinted pill or disc on the forest: `rgba(255, 255, 255, 0.12)`. */
  wash: "rgba(255, 255, 255, 0.12)",
  rule: "rgba(255, 255, 255, 0.2)",
  /** The empty track of the welcome ring. */
  track: "rgba(255, 255, 255, 0.14)",
  /** The charges arc of the welcome ring, on the forest. */
  arcCharges: "#E5A33A",
  /** A white card or pill laid on the forest, and the ink and the grey it carries. */
  card: "#FFFFFF",
  cardInk: "#1A1C19",
  cardSoft: "#4A4540",
  /** The green disc of a pointed sticker. */
  pointed: "#006E25",
  /** The other two discs: like their white card, the same in both schemes. */
  rentWash: "#F6EBDB",
  rentInk: "#B35800",
  lockWash: "#E2F0E5",
  lockInk: "#157038",
  /** The leaf of the logo, and its vein. */
  leaf: "#7EDB83",
  vein: "#0E3A1C",
} as const;

/**
 * The V2 board tokens MD3 has no role for, from `Color+Pulpe.swift`. Green
 * acts, ink reads, ocre says « dépassé »: `accentWash` is the fill of a
 * selected chip or a secondary action, `sunk` a recessed block, `overWash` the
 * ground under an ocre label, `coral` a share of the net worth, `pointRing` the
 * ring of a circle not pointed yet, `ink3` a placeholder or a struck-through
 * figure.
 */
export const V2_COLORS = {
  light: {
    accentWash: "#E2F0E5",
    accentInk: "#0B4F1E",
    /** A pill that cannot be pressed yet; its label reads in the secondary ink. */
    accentIdle: "#D6E8DC",
    sunk: "#ECEAE4",
    overWash: "#F6EBDB",
    coral: "#C45028",
    pointRing: "#8F877C",
    ink3: "#77706A",
    /** The pen of the hand-drawn tick of a pointed row. */
    handMark: "#0E3A1C",
    /** What is left of the month in the two-tone gauge. */
    gaugeRemaining: "#AAEC96",
    /** The area under a balance curve, as the boards fill it on the paper. */
    chartArea: "#D6F4CD",
    /** The empty track of a goal's progress bar. */
    goalTrack: "#E3DFD5",
    /** The chosen segment of a picker, lifted off its track. */
    segmentOn: "#FFFFFF",
    /** The felt-tip band behind the one highlighted figure of a screen. */
    highlight: "#C2F3B5",
    line: "#E6E2DA",
    line2: "#CFC8BC",
    /** The surface of a centred alert, a shade lighter than a sheet's. */
    alert: "#FAF9F6",
    /** A month under way or to come in the year's grid. */
    liveCell: "#FFFFFF",
    /** The light edge of a card: only the dark page is too close to its cards to do without. */
    cardRim: null,
  },
  dark: {
    accentWash: "#1F3B27",
    accentInk: "#A6E6AA",
    accentIdle: "#2D3D31",
    sunk: "#2A2826",
    overWash: "#3A2A10",
    coral: "#E8825A",
    pointRing: "#8A837A",
    ink3: "#A39C94",
    handMark: "#CFE8D6",
    gaugeRemaining: "#3E8E52",
    chartArea: "#1F3B27",
    goalTrack: "#2A2826",
    segmentOn: "#4A4640",
    highlight: "#2E6B3C",
    line: "#3A3733",
    line2: "#4A4640",
    alert: "#262321",
    liveCell: "#3A3733",
    cardRim: "#FFFFFF1A",
  },
} as const;

/**
 * The hero: since the V2 boards it is a white card on the canvas, not a forest.
 * Ink reads, the state sentence included, green is the one accent, and ocre
 * says « dépassé » or « à combler ». The surface never turns colour.
 * `surfaceTop` is the canvas the app bar and the hero's margin sit on;
 * `surface` is the card.
 */
export const HERO_COLORS = {
  light: {
    surfaceTop: "#F7F6F3",
    surface: "#FFFFFF",
    ink: "#1A1C19",
    support: "#4A4540",
    /** A tile, a track: a recessed block in the card, never a signal. */
    tile: "#ECEAE4",
    /** The disc behind an app bar action, so the glyph keeps a 48dp target. */
    disc: "#ECEAE4",
    muted: "#77706A",
    positive: "#006E25",
    caution: "#905800",
    info: "#0061A6",
  },
  dark: {
    surfaceTop: "#121611",
    surface: "#1A1816",
    ink: "#F5F3EF",
    support: "#C4BCB3",
    tile: "#2A2826",
    disc: "#2A2826",
    muted: "#A39C94",
    positive: "#7EDB83",
    caution: "#E5A33A",
    info: "#5AA8E0",
  },
} as const;

/** Mirrors `DesignTokens.Spacing` on iOS so both apps share one rhythm. */
export const SPACING = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
} as const;

/**
 * Material's minimum touch target, which is 48 and not the 44 iOS asks for. The
 * distinction matters on the controls both apps share: a ring sized to Apple's
 * floor is four points short of Android's, and no amount of `hitSlop` was ever
 * going to be added to a control that had already declared itself compliant.
 */
export const TOUCH_TARGET = 48;

/**
 * Paper draws its icon buttons 40 wide, and the 10 dp `hitSlop` it adds does not
 * reach past the button's own parent on Android (a tap 6 dp outside the eye disc
 * does nothing on the emulator). The box itself has to be 48, and so does the
 * circle: Paper keeps the radius of its 40 dp button, which squares a disc off.
 */
export const TOUCH_BOX = {
  width: TOUCH_TARGET,
  height: TOUCH_TARGET,
  borderRadius: TOUCH_TARGET / 2,
} as const;

/** Android font scale for layouts that need more room for accessibility text. */
export const ACCESSIBLE_FONT_SCALE = 1.5;

/** The tall pill every full-width action is drawn as, and its shorter text form. */
export const ACTION_HEIGHT = { pill: 52, text: TOUCH_TARGET } as const;

/**
 * How much of an accent a surface takes when tinted by it, as a hex alpha
 * suffix. `surface` is M3's own pressed-state opacity, which is also what a
 * ripple lays over the thing it is acknowledging; `icon` is the shade a disc
 * needs to read as a disc behind a glyph of the same colour.
 */
export const TINT_ALPHA = { subtle: "14", surface: "1F", icon: "26" } as const;

/**
 * Every icon in the app is one of these five. The ladder is the Material one,
 * and the sizes between its rungs — 13, 14, 18, 22, 28 — were each a judgement
 * call made once, in one file, against nothing.
 */
export const ICON_SIZE = { xs: 12, sm: 16, md: 20, lg: 24, xl: 32 } as const;

/** The measures of the amount slider of a sheet: its rail, its thumb and the ring around it. */
export const SLIDER = { rail: 6, thumb: 28, thumbRing: 2 } as const;

/** The words of a legend, in the system face, around its Poppins figures. */
export const LEGEND_LABEL = { fontSize: 13, lineHeight: 18 } as const;

/** The one sentence a sheet answers with: « tu atteins ta cible dès mai ». */
export const SHEET_VERDICT = {
  fontSize: 17,
  lineHeight: 24,
  fontWeight: "600",
} as const;

/** The pen of the hand-drawn marks, from the validated `Coche` board. */
export const HAND_MARKS = {
  /** The tick, drawn a little smaller than the 28dp ring it replaces. */
  tickSize: 26,
  lineWidth: 2,
} as const;

/**
 * The only two opacities allowed to dim anything, and none dims text that
 * still has to be read: 0.72 laid over a whole card took its metadata to
 * 3.64:1. `pending` is worn for the length of a request, `disabled` by a
 * control with no contrast contract left to keep, M3's own value.
 */
export const EMPHASIS = { pending: 0.5, disabled: 0.38 } as const;

/**
 * The one spring anything that moves rides: `DESIGN.md` asks for soft springs
 * (response 0.4-0.6 s, damping 0.65-0.85), and this is iOS's `defaultSpring`
 * (response 0.5, damping 0.8) in Reanimated's terms. `duration` is the
 * perceptual duration Reanimated's `springify` takes, in milliseconds.
 */
export const SPRING = { duration: 500, dampingRatio: 0.8 } as const;

/**
 * Letter-spacing for a label set in capitals. Capitals lose the word-shape the
 * eye reads by, and without the extra tracking they close up into a block.
 */
export const UPPERCASE_TRACKING = 2;

/**
 * The gutter every screen keeps between its content and the display edge.
 * A horizontal rail is the exception: it runs edge to edge and applies this to
 * its *content* instead, so the first and last item can scroll past the gutter
 * rather than being clipped by it.
 */
export const SCREEN_PADDING = SPACING.md;

/**
 * The icon size an `IconButton` takes when it sits at the end of a list row.
 * Paper's default sizes the button at 1.5× its icon and hangs six points of
 * margin off every side, so a pencil and a bin together cost a hundred of the
 * three hundred and sixty a row has to give — enough to truncate the name while
 * the amount column is still half empty, and to make the row half again as tall
 * as the text in it. Pair it with `margin: 0` and `TOUCH_BOX` on the button's
 * own style.
 */
export const ROW_ACTION_ICON_SIZE = ICON_SIZE.md;

/** Mirrors `DesignTokens.CornerRadius` on iOS. */
export const RADIUS = {
  xs: 4,
  sm: 8,
  /** A tile or a recessed block inside a card. */
  tile: 16,
  card: 22,
  /** A toast, a shade tighter than a card. */
  toast: 20,
  /** A text field of a sheet, framed. */
  field: 14,
  /** The card of a sheet's rows. */
  formCard: 18,
  md: 24,
  /** A large card on the page: Material's extra-large shape. */
  zone: 28,
  full: 999,
} as const;

/**
 * What a list must leave under its last row so a floating action button does
 * not sit on top of it: 56 for the button, 16 for its margin, 24 to read past.
 * A notice on a screen with a FAB rises by the same amount, above it, as M3
 * places a snackbar.
 */
export const FAB_CLEARANCE = 96;

/**
 * The measures of a sheet's body, from the boards' `.sheet-b`, `.input`,
 * `.frow` and `.impact`: its side gutter, the gap between blocks, a field's and
 * a form row's floors.
 */
export const SHEET = {
  gutter: 20,
  gap: 18,
  fieldHeight: 50,
  rowHeight: 52,
} as const;

/**
 * The measures of the boards' `.alert`: how far it sits from the screen's
 * sides, its padding, the gap between its paragraphs and between its buttons.
 */
export const ALERT = {
  inset: 45,
  maxWidth: 360,
  paddingTop: 22,
  paddingHorizontal: 18,
  paddingBottom: 14,
  gap: 6,
  actionsGap: 8,
  actionsTop: 12,
  /** What a screen's height leaves the text before it scrolls. */
  bodyMaxHeight: 0.6,
} as const;

/** A ledger row: its disc column and its floor. */
export const ROW = {
  disc: 36,
  minHeight: 56,
} as const;

/** A row of a settings card, from the boards' `.row` and `.sico`. */
export const SETTINGS_ROW = { minHeight: 60, square: 32, glyph: 18 } as const;

/** The code pad as the boards draw it: round keys, the dots above them. */
export const PIN_PAD = {
  key: 78,
  columnGap: 26,
  rowGap: 16,
  dot: 14,
  dotGap: 18,
  dotBorder: 2,
} as const;

/** The mark of the entry screens: a leaf, and the disc that holds an icon. */
export const ENTRY = {
  disc: 56,
  /** A sticker of the welcome: its icon disc and its corners. */
  stickerDisc: 30,
  stickerRadius: 18,
} as const;

/**
 * Poppins as one static file per weight, each its own family. Android matches a
 * custom family by name and weight, and a style asking a single variable file
 * for 800 fell back to Roboto: every figure was drawn in the system face. Expo
 * SDK 57 does not read variable fonts, so each weight is its own `.ttf`, always
 * used with `fontWeight: "normal"`.
 */
export const DISPLAY_FAMILY = {
  medium: "Poppins-Medium",
  semiBold: "Poppins-SemiBold",
  bold: "Poppins-Bold",
  extraBold: "Poppins-ExtraBold",
} as const;

/**
 * The shortest line, over its size, that holds a Poppins « g » and « É »: under
 * it Android cuts the foot of the last line. Figures have neither and go lower.
 */
export const DISPLAY_LINE_FLOOR = 1.26;

/**
 * The line of a role that writes words. With a larger system text, Android
 * enlarges a 28 line less than the 21 title it holds and cuts the title's foot:
 * the font's own line, left unset, grows with the letters.
 *
 * shortcut: read at launch, so a text size changed while Pulpe runs shows at
 * the next one; read it on render if that is ever noticed.
 */
export function wordLine(lineHeight: number): number | undefined {
  return PixelRatio.getFontScale() > 1 ? undefined : lineHeight;
}

/**
 * How far the letters of a role are pulled together. From Android 14 on, the
 * largest text setting doubles this small number but barely grows a 60 pt
 * figure: left as it is, « 11 » merges into one shape. Divided by the setting,
 * it stays the pull the boards draw. Read at launch, like `wordLine`.
 */
export function tracking(letterSpacing: number): number {
  return letterSpacing / Math.max(PixelRatio.getFontScale(), 1);
}

/**
 * The brand roles MD3's scale has no slot for, each measured on the validated
 * boards (computed style, not by eye). Poppins carries titles and figures;
 * everything else stays on the system face. Line heights run about 1.2 times
 * the size: Poppins is tall, and a tighter box clips its figures.
 */
export const BRAND_TYPE = {
  /** The currency set beside a hero figure, on the same baseline. */
  heroCurrency: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 22,
    lineHeight: 28,
  },
  /** The question an onboarding step asks, under the top of the month. */
  stepQuestion: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 26,
    lineHeight: wordLine(33),
    letterSpacing: tracking(-0.5),
  },
  /** « Une dernière chose »: the title of the screen that closes the onboarding. */
  handoffTitle: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 34,
    lineHeight: wordLine(43),
    letterSpacing: tracking(-0.9),
  },
  /** A tab's or a settings screen's large title. */
  pageTitle: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 34,
    lineHeight: wordLine(43),
    letterSpacing: tracking(-1.4),
  },
  /** « À faire », « Revenus »: the name of a section above its card. */
  sectionTitle: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 21,
    lineHeight: wordLine(28),
    letterSpacing: tracking(-0.5),
  },
  /** The title a sheet opens on: « Ton avis sur Pulpe ». */
  sheetHeading: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 24,
    lineHeight: wordLine(31),
    letterSpacing: tracking(-0.3),
  },
  /** The title of a full-screen state: « Mise à jour requise », « Connexion impossible ». */
  statusTitle: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 28,
    lineHeight: wordLine(36),
    letterSpacing: tracking(-0.6),
  },
  /** The title of an empty-state card. */
  emptyTitle: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 20,
    lineHeight: wordLine(27),
    letterSpacing: tracking(-0.3),
  },
  /** The title of a top bar or a sheet. */
  barTitle: {
    fontFamily: DISPLAY_FAMILY.semiBold,
    fontSize: 17,
    lineHeight: wordLine(22),
    letterSpacing: tracking(-0.2),
  },
  /** A month's figure, its cents and its currency. */
  monthFigure: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 60,
    lineHeight: 72,
    letterSpacing: tracking(-2.8),
  },
  monthCents: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: tracking(-1.2),
  },
  monthCurrency: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 16,
    lineHeight: 22,
  },
  /** The Home's figure, its cents and its currency. */
  homeFigure: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 78,
    lineHeight: 94,
    letterSpacing: tracking(-3.1),
  },
  homeCents: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 40,
    lineHeight: 48,
    letterSpacing: tracking(-1.6),
  },
  homeCurrency: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 20,
    lineHeight: 26,
  },
  /** The pointed balance on « À pointer »: a figure under a label, not a hero. */
  balanceFigure: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: tracking(-1.2),
  },
  balanceCents: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 20,
    lineHeight: 28,
    letterSpacing: tracking(-0.8),
  },
  balanceCurrency: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 15,
    lineHeight: 20,
  },
  /** The figure on a goal or month tile. */
  tileFigure: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: tracking(-1.4),
  },
  /** The big amount typed in a sheet, as the boards' `.hero-num`. */
  entryAmount: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 52,
    lineHeight: 62,
    letterSpacing: tracking(-2.6),
  },
  /** Its cents, 0.56 of the figure. */
  entryCents: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 29,
    lineHeight: 34,
    letterSpacing: tracking(-1.2),
  },
  /** Its currency, 0.42 of the figure. */
  entryCurrency: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 22,
    lineHeight: 28,
  },
  /** The one amount a sheet's slider moves. */
  paceFigure: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: tracking(-1.6),
  },
  /** « avant → après » of an impact block. */
  impactFigure: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 17,
    lineHeight: 24,
  },
  /** An amount typed in a row of a form card, right-aligned. */
  rowEntry: {
    fontFamily: DISPLAY_FAMILY.semiBold,
    fontSize: 17,
    lineHeight: 24,
    letterSpacing: tracking(-0.3),
  },
  /** A ledger row's amount, the one figure the row exists for. */
  rowAmount: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 16,
    lineHeight: 22,
  },
  /** The amount at the right of a choice row, over its « disponible ». */
  choiceAmount: {
    fontFamily: DISPLAY_FAMILY.semiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  /** The closing figure of a sheet's card: the total the rows above add up to. */
  totalFigure: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 18,
    lineHeight: 24,
  },
  /** The sentence that says where the month stands, under the Home figure. */
  verdict: {
    fontFamily: DISPLAY_FAMILY.semiBold,
    fontSize: 20,
    lineHeight: wordLine(28),
    letterSpacing: tracking(-0.4),
  },
  /** A figure inside a recessed block: « 400 », « juil. 2027 ». */
  midFigure: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 22,
    lineHeight: wordLine(28),
    letterSpacing: tracking(-0.5),
  },
  /** The title of the goals introduction. */
  introTitle: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 30,
    lineHeight: wordLine(38),
    letterSpacing: tracking(-0.3),
  },
  /** The amount set aside in the sentence that opens the goals tab. */
  totalMark: {
    fontFamily: DISPLAY_FAMILY.semiBold,
    fontSize: 17,
    lineHeight: 24,
  },
  /** The remaining amount in a cell of the year grid. */
  gridFigure: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 13,
    lineHeight: 18,
  },
  /** The figure that answers a state card: « fin décembre ». */
  stateFigure: {
    fontFamily: DISPLAY_FAMILY.semiBold,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: tracking(-0.3),
  },
  /** A figure inside a sentence of a card: « 530.77 par mois ». */
  bodyFigure: {
    fontFamily: DISPLAY_FAMILY.semiBold,
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: tracking(-0.3),
  },
  /** A figure in a legend or under a gauge. */
  legendFigure: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 14,
    lineHeight: 19,
  },
  /** The note written beside a figure, like a margin remark. */
  handNote: {
    fontFamily: DISPLAY_FAMILY.medium,
    fontSize: 15,
    lineHeight: wordLine(19),
  },
  /** « Ton mois, prévu d'avance. » on the forest of the welcome. */
  welcomeTitle: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 36,
    lineHeight: wordLine(46),
    letterSpacing: tracking(-0.6),
  },
  /** The name of the app beside its leaf. */
  brandName: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 20,
    lineHeight: wordLine(27),
    letterSpacing: tracking(-0.4),
  },
  /** « Content de te revoir » on the header of the sign-in. */
  signInTitle: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 30,
    lineHeight: wordLine(38),
    letterSpacing: tracking(-0.6),
  },
  /** The figure at the centre of the welcome ring. */
  ringFigure: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 34,
    lineHeight: 36,
    letterSpacing: tracking(-1),
  },
  /** The figure on a sticker of the welcome. */
  stickerFigure: {
    fontFamily: DISPLAY_FAMILY.extraBold,
    fontSize: 14,
    lineHeight: 19,
  },
  /** The title of a PIN step, of the recovery and of the greeting. */
  pinTitle: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 28,
    lineHeight: wordLine(36),
    letterSpacing: tracking(-0.3),
  },
  /** The title of a screen that says one thing: « Ce lien n'est plus valable ». */
  noticeTitle: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 24,
    lineHeight: wordLine(31),
    letterSpacing: tracking(-0.3),
  },
  /** « Ta clé de récupération ». */
  keyTitle: {
    fontFamily: DISPLAY_FAMILY.bold,
    fontSize: 26,
    lineHeight: wordLine(33),
    letterSpacing: tracking(-0.3),
  },
  /** A digit of the code pad. */
  pinKey: {
    fontFamily: DISPLAY_FAMILY.semiBold,
    fontSize: 30,
    lineHeight: 40,
  },
} as const satisfies Record<string, TextStyle>;

/**
 * Two families, per the Two-Family Rule. Poppins carries the brand on display
 * and headline sizes; everything that is chrome — body, labels, buttons — stays
 * on the Android system font, which is what SF Pro is to iOS.
 *
 * The system font is left unnamed: Paper calls it « sans-serif », and React
 * Native draws a named system font in regular or bold only, so a text asking
 * for 600 came out regular.
 */
function pulpeFonts(base: MD3Theme["fonts"]): MD3Theme["fonts"] {
  const brandVariants = [
    "displayLarge",
    "displayMedium",
    "displaySmall",
    "headlineLarge",
    "headlineMedium",
    "headlineSmall",
  ] as const;

  const fonts = Object.fromEntries(
    Object.entries(base).map(([variant, font]) => [
      variant,
      { ...font, fontFamily: undefined },
    ]),
  ) as unknown as MD3Theme["fonts"];
  for (const variant of brandVariants) {
    fonts[variant] = {
      ...base[variant],
      fontFamily: DISPLAY_FAMILY.extraBold,
      fontWeight: "normal",
    };
  }
  return fonts;
}

/** How much of the tint M3 lays over the surface, at levels 1 through 5. */
const ELEVATION_TINT_OPACITIES = [0.05, 0.08, 0.11, 0.12, 0.14] as const;
const HEX_CHANNEL_STARTS = [1, 3, 5] as const;
const HEX_RADIX = 16;
const HEX_CHANNEL_LENGTH = 2;

/**
 * MD3's elevation ladder is its baseline purple mixed into its baseline
 * surface, and overriding `colors` leaves that ladder untouched — which is how
 * a `Searchbar`, whose view mode sits on level 3, opened lilac in a green app.
 * Every elevated Paper surface reads from it: menus, dialogs, snackbars.
 *
 * Rebuilt from the palette's own surface and primary, in M3's proportions.
 */
export function elevationLadder(
  surface: string,
  tint: string,
): MD3Theme["colors"]["elevation"] {
  const [level1, level2, level3, level4, level5] = ELEVATION_TINT_OPACITIES.map(
    (opacity) => mixHex(surface, tint, opacity),
  );

  // Level 0 is the absence of elevation, not a colour of its own.
  return { level0: "transparent", level1, level2, level3, level4, level5 };
}

function mixHex(base: string, overlay: string, ratio: number): string {
  const channels = HEX_CHANNEL_STARTS.map((start) => {
    const read = (hex: string) =>
      parseInt(hex.slice(start, start + HEX_CHANNEL_LENGTH), HEX_RADIX);
    return Math.round(read(base) * (1 - ratio) + read(overlay) * ratio);
  });

  return `#${channels.map((value) => value.toString(HEX_RADIX).padStart(HEX_CHANNEL_LENGTH, "0")).join("")}`;
}

// Paper's Dialog (and the Searchbar's view mode) sit on level 3: the V2 card
// surface, untinted, rather than the sage wash the ladder would give them.
export const pulpeLightTheme: MD3Theme = {
  ...MD3LightTheme,
  roundness: RADIUS.sm,
  colors: {
    ...MD3LightTheme.colors,
    ...PALETTE.light,
    elevation: {
      ...elevationLadder(PALETTE.light.surface, PALETTE.light.primary),
      level3: PALETTE.light.surface,
    },
  },
  fonts: configureFonts({ config: pulpeFonts(MD3LightTheme.fonts) }),
};

export const pulpeDarkTheme: MD3Theme = {
  ...MD3DarkTheme,
  roundness: RADIUS.sm,
  colors: {
    ...MD3DarkTheme.colors,
    ...PALETTE.dark,
    elevation: {
      ...elevationLadder(PALETTE.dark.surface, PALETTE.dark.primary),
      level3: PALETTE.dark.surface,
    },
  },
  fonts: configureFonts({ config: pulpeFonts(MD3DarkTheme.fonts) }),
};

/**
 * Tabular figures for the system face. Poppins has none, so this no longer
 * steadies an amount drawn in it; it is kept until each caller is revisited.
 */
export const TABULAR_DIGITS: TextStyle = {
  fontVariant: ["tabular-nums"],
};

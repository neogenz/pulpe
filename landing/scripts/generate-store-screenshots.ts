/**
 * Play Store phone screenshots: the real app captures (android/scripts/store-screenshots.sh)
 * framed under the App Store headlines, one 1080x1920 PNG per visual.
 * Run with: tsx scripts/generate-store-screenshots.ts <fr|de|it|en> <captures dir> <output dir>
 */

import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WIDTH = 1080;
const HEIGHT = 1920;
const CAPTURE = { width: 1080, height: 2400 };

const colors = {
  background: "#F7F6F3",
  leaf: "#DDF5D4",
  marker: "#AAEC96",
  primary: "#006E25",
  text: "#1A1C19",
  textSecondary: "#454744",
};

type Visual = {
  // Words between asterisks get the marker, as on the App Store.
  title: string;
  subtitle: string;
  screens?: [string] | [string, string];
  points?: [string, string][];
};

// French is the App Store copy; "Données chiffrées" says what the landing
// says (never stored in clear), and the last point names Android.
const copy: Record<string, Visual[]> = {
  fr: [
    {
      title: "Tu sais comment ton *mois finit.*",
      subtitle:
        "Le solde estimé de fin de mois, dès le 1er. Plus besoin d'attendre le 31.",
      screens: ["01-accueil"],
    },
    {
      title: "Vois *plus loin* que ce mois.",
      subtitle:
        "Prépare tes 12 mois. Les dépenses n'arrivent plus par surprise.",
      screens: ["02-vue-annuelle"],
    },
    {
      title: "Prépare *une fois.* Réutilise toute l'année.",
      subtitle:
        "Tes modèles mensuels réutilisables posent le cadre. Tu ajustes seulement ce qui change.",
      screens: ["03-modeles", "04-modele"],
    },
    {
      title: "Prévisions face au *réel,* ligne par ligne.",
      subtitle: "Tu pointes et l'écart se met à jour. Sans culpabiliser.",
      screens: ["05-prevu-vs-reel", "06-nouvelle-depense"],
    },
    {
      title: "Vérifie *avant* de t'engager.",
      subtitle:
        "Épargne prévue : vérifie si ton projet tient dans le budget avant de t'engager.",
      screens: ["07-objectifs", "08-objectif"],
    },
    {
      title: "Tes budgets, *ton rythme.*",
      subtitle: "Pulpe reste simple, manuelle et maîtrisée.",
      points: [
        ["Données chiffrées", "Tes montants ne sont jamais stockés en clair."],
        [
          "Aucun accès à ton compte bancaire",
          "Tu saisis ce que tu veux, quand tu veux.",
        ],
        [
          "Sur Android, iPhone et le web",
          "Ton plan te suit sur chaque appareil.",
        ],
      ],
    },
  ],
  de: [
    {
      title: "Du weisst, wie dein *Monat endet.*",
      subtitle:
        "Der geschätzte Kontostand am Monatsende, schon ab dem 1. Kein Warten mehr bis zum 31.",
      screens: ["01-accueil"],
    },
    {
      title: "Schau *weiter* als diesen Monat.",
      subtitle:
        "Plane deine 12 Monate. Ausgaben kommen nicht mehr überraschend.",
      screens: ["02-vue-annuelle"],
    },
    {
      title: "Einmal *vorbereiten.* Das ganze Jahr nutzen.",
      subtitle:
        "Deine monatlichen Vorlagen geben den Rahmen vor. Du passt nur an, was sich ändert.",
      screens: ["03-modeles", "04-modele"],
    },
    {
      title: "Geplant gegen *tatsächlich,* Zeile für Zeile.",
      subtitle:
        "Du hakst ab und die Abweichung passt sich an. Ohne schlechtes Gewissen.",
      screens: ["05-prevu-vs-reel", "06-nouvelle-depense"],
    },
    {
      title: "Prüfe, *bevor* du dich festlegst.",
      subtitle:
        "Geplantes Sparen: Prüfe, ob dein Vorhaben ins Budget passt, bevor du dich festlegst.",
      screens: ["07-objectifs", "08-objectif"],
    },
    {
      title: "Deine Budgets, *dein Tempo.*",
      subtitle: "Pulpe bleibt einfach, manuell und in deiner Hand.",
      points: [
        [
          "Verschlüsselte Daten",
          "Deine Beträge werden nie im Klartext gespeichert.",
        ],
        [
          "Kein Zugriff auf dein Bankkonto",
          "Du erfasst, was du willst, wann du willst.",
        ],
        [
          "Auf Android, iPhone und im Web",
          "Dein Plan begleitet dich auf jedem Gerät.",
        ],
      ],
    },
  ],
  it: [
    {
      title: "Sai come *finisce il mese.*",
      subtitle:
        "Il saldo stimato di fine mese, già dal 1°. Non serve più aspettare il 31.",
      screens: ["01-accueil"],
    },
    {
      title: "Guarda *più lontano* di questo mese.",
      subtitle:
        "Prepara i tuoi 12 mesi. Le spese non arrivano più di sorpresa.",
      screens: ["02-vue-annuelle"],
    },
    {
      title: "Prepara *una volta.* Riusa tutto l'anno.",
      subtitle:
        "I tuoi modelli mensili riutilizzabili fissano la base. Correggi solo ciò che cambia.",
      screens: ["03-modeles", "04-modele"],
    },
    {
      title: "Previsto contro *effettivo,* riga per riga.",
      subtitle: "Spunti e lo scarto si aggiorna. Senza sensi di colpa.",
      screens: ["05-prevu-vs-reel", "06-nouvelle-depense"],
    },
    {
      title: "Verifica *prima* di impegnarti.",
      subtitle:
        "Risparmio previsto: verifica se il tuo progetto sta nel budget prima di impegnarti.",
      screens: ["07-objectifs", "08-objectif"],
    },
    {
      title: "I tuoi budget, *il tuo ritmo.*",
      subtitle: "Pulpe resta semplice, manuale e nelle tue mani.",
      points: [
        ["Dati cifrati", "I tuoi importi non sono mai salvati in chiaro."],
        ["Nessun accesso al tuo conto", "Inserisci ciò che vuoi, quando vuoi."],
        [
          "Su Android, iPhone e web",
          "Il tuo piano ti segue su ogni dispositivo.",
        ],
      ],
    },
  ],
  en: [
    {
      title: "Know how your *month ends.*",
      subtitle:
        "Your estimated end-of-month balance from the 1st. No more waiting for the 31st.",
      screens: ["01-accueil"],
    },
    {
      title: "See *further* than this month.",
      subtitle: "Plan your 12 months. Expenses stop catching you by surprise.",
      screens: ["02-vue-annuelle"],
    },
    {
      title: "Set it up *once.* Reuse it all year.",
      subtitle:
        "Your reusable monthly templates set the frame. You only adjust what changes.",
      screens: ["03-modeles", "04-modele"],
    },
    {
      title: "Planned versus *actual,* line by line.",
      subtitle: "Check items off and the gap updates. No guilt.",
      screens: ["05-prevu-vs-reel", "06-nouvelle-depense"],
    },
    {
      title: "Check *before* you commit.",
      subtitle:
        "Planned savings: see whether your project fits the budget before you commit.",
      screens: ["07-objectifs", "08-objectif"],
    },
    {
      title: "Your budgets, *your pace.*",
      subtitle: "Pulpe stays simple, manual and in your hands.",
      points: [
        ["Encrypted data", "Your amounts are never stored in plain text."],
        [
          "No access to your bank account",
          "You enter what you want, when you want.",
        ],
        [
          "On Android, iPhone and the web",
          "Your plan follows you on every device.",
        ],
      ],
    },
  ],
};

type Style = Record<string, string | number>;
type Node = {
  type: string;
  props: { style?: Style; children?: unknown; [key: string]: unknown };
};
const h = (
  type: string,
  style: Style,
  children?: unknown,
  extra = {},
): Node => ({ type, props: { style, children, ...extra } });

const dataUrl = (path: string) =>
  `data:image/png;base64,${readFileSync(path).toString("base64")}`;

function title(text: string): Node {
  // Satori lays text out as flex items and trims the spaces between them, so
  // each word carries its own gap; a marked phrase stays one item.
  const words = text
    .split(/(\*[^*]+\*)/)
    .filter(Boolean)
    .flatMap((part) =>
      part.startsWith("*")
        ? [
            h(
              "span",
              { backgroundColor: colors.marker, marginRight: 22 },
              part.slice(1, -1),
            ),
          ]
        : part
            .split(" ")
            .filter(Boolean)
            .map((word) => h("span", { marginRight: 22 }, word)),
    );
  return h(
    "div",
    {
      display: "flex",
      flexWrap: "wrap",
      fontSize: 92,
      fontWeight: 700,
      lineHeight: 1.08,
      letterSpacing: -2,
      color: colors.text,
      marginTop: 56,
    },
    words,
  );
}

function phone(src: string, width: number, position: Style): Node {
  const height = Math.round((width * CAPTURE.height) / CAPTURE.width);
  return h(
    "div",
    {
      position: "absolute",
      display: "flex",
      border: "14px solid #FFFFFF",
      borderRadius: 64,
      overflow: "hidden",
      boxShadow: "0 24px 60px rgba(26, 28, 25, 0.18)",
      ...position,
    },
    h("img", { width, height }, undefined, { src, width, height }),
  );
}

function body(visual: Visual, captures: string): Node {
  if (visual.screens?.length === 1) {
    return phone(dataUrl(join(captures, `${visual.screens[0]}.png`)), 760, {
      left: 88,
      top: 0,
    });
  }
  if (visual.screens) {
    const [back, front] = visual.screens.map((screen) =>
      dataUrl(join(captures, `${screen}.png`)),
    );
    return h("div", { display: "flex", width: "100%", height: "100%" }, [
      phone(back, 560, { left: -8, top: 90 }),
      phone(front, 600, { right: -8, top: 0 }),
    ]);
  }
  return h(
    "div",
    { display: "flex", flexDirection: "column", gap: 64, marginTop: 40 },
    (visual.points ?? []).map(([heading, text]) =>
      h(
        "div",
        {
          display: "flex",
          borderLeft: `12px solid ${colors.primary}`,
          paddingLeft: 36,
          flexDirection: "column",
        },
        [
          h(
            "div",
            {
              fontSize: 54,
              fontWeight: 700,
              lineHeight: 1.15,
              color: colors.text,
            },
            heading,
          ),
          h(
            "div",
            {
              fontSize: 40,
              lineHeight: 1.35,
              color: colors.textSecondary,
              marginTop: 12,
            },
            text,
          ),
        ],
      ),
    ),
  );
}

async function render(
  visual: Visual,
  captures: string,
  icon: string,
  fonts: Parameters<typeof satori>[1]["fonts"],
) {
  const element = h(
    "div",
    {
      width: WIDTH,
      height: HEIGHT,
      display: "flex",
      flexDirection: "column",
      padding: "88px 72px 0",
      fontFamily: "Poppins",
      backgroundColor: colors.background,
      backgroundImage: `linear-gradient(180deg, ${colors.leaf} 0%, ${colors.background} 45%)`,
    },
    [
      h("div", { display: "flex", alignItems: "center", gap: 22 }, [
        h("img", { width: 84, height: 84, borderRadius: 20 }, undefined, {
          src: icon,
          width: 84,
          height: 84,
        }),
        h(
          "div",
          { fontSize: 48, fontWeight: 700, color: colors.text },
          "Pulpe",
        ),
      ]),
      title(visual.title),
      h(
        "div",
        {
          fontSize: 42,
          lineHeight: 1.35,
          color: colors.textSecondary,
          marginTop: 28,
        },
        visual.subtitle,
      ),
      h(
        "div",
        { display: "flex", flexGrow: 1, position: "relative", marginTop: 64 },
        body(visual, captures),
      ),
    ],
  );
  const svg = await satori(element as unknown as React.ReactNode, {
    width: WIDTH,
    height: HEIGHT,
    fonts,
  });
  return new Resvg(svg, { fitTo: { mode: "width", value: WIDTH } })
    .render()
    .asPng();
}

async function main() {
  const [lang, captures, output] = process.argv.slice(2);
  const visuals = copy[lang];
  if (!visuals || !captures || !output) {
    console.error(
      "Usage: generate-store-screenshots.ts <fr|de|it|en> <captures dir> <output dir>",
    );
    process.exit(1);
  }
  const fonts = [400, 700].map((weight) => ({
    name: "Poppins",
    data: readFileSync(
      join(
        __dirname,
        "fonts",
        weight === 400 ? "Poppins-Regular.ttf" : "Poppins-Bold.ttf",
      ),
    ),
    weight: weight as 400 | 700,
    style: "normal" as const,
  }));
  const icon = dataUrl(join(__dirname, "../../android/assets/images/icon.png"));
  mkdirSync(output, { recursive: true });
  for (const [index, visual] of visuals.entries()) {
    const file = join(output, `${String(index + 1).padStart(2, "0")}.png`);
    writeFileSync(file, await render(visual, captures, icon, fonts));
    console.log(`PNG saved to: ${file}`);
  }
}

main();

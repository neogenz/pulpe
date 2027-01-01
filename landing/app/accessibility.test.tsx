import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { LOCALES } from "../lib/i18n";
import {
  ANDROID_PLAY_STORE_URL,
  angularUrl,
  APP_STORE_PROVIDER_TOKEN,
  appStoreCampaignUrl,
  IOS_APP_URL,
} from "../lib/config";
import { socialPreviewFile, socialPreviewImage } from "../lib/metadata";
import {
  ASSISTANT_ROUTE,
  OPEN_GRAPH_LOCALE,
  openGraphAlternates,
  ROUTES,
} from "../lib/routes";
import {
  DE_COMPARISON_SLUG,
  DE_PREMIUMS_SLUG,
} from "../components/guides/guides.de";
import {
  changelogMetadata,
  supportAssistantMetadata,
  supportMetadata,
} from "../components/pages/metadata";
import { MOBILE_NAV_ID, MOBILE_NAV_PANEL_ID } from "../lib/config";
import type { PostHog } from "posthog-js/dist/module.slim";
import { renderToStaticMarkup } from "react-dom/server";
import { Testimonials } from "../components/sections/Testimonials";
import { renderPage } from "../lib/testing";
import { FULL_MONTH, MONTH_AVAILABLE, ONE_OFFS } from "../lib/yearPlan";
import { AccordionItem } from "../components/ui/AccordionItem";
import { SignupCta } from "../components/ui/SignupCta";
// Nommés `…Dict` : `it` importé nu masquerait le `it` de `node:test`, et la
// suite entière se charge alors sans exécuter un seul bloc.
import frDict from "../content/dictionaries/fr";
import enDict from "../content/dictionaries/en";
import deDict from "../content/dictionaries/de";
import itDict from "../content/dictionaries/it";

const CATALOGS = {
  fr: frDict,
  en: enDict,
  de: deDict,
  it: itDict,
} as const;

/**
 * Toutes les chaînes d'une tranche de catalogue, à plat. Les assertions de
 * copie portent désormais sur le catalogue et non sur le texte source des
 * composants : le balisage ne contient plus un mot de français.
 */
function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(allStrings);
  }
  return [];
}

function joined(value: unknown): string {
  return allStrings(value).join("\n");
}

type SupportFaq = (typeof frDict)["support"]["faq"];
type SupportFaqEntry = SupportFaq[keyof SupportFaq];

/**
 * La réponse telle que la page la recolle pour le JSON-LD. Une entrée qui porte
 * un lien en ligne est écrite en trois morceaux ; le texte nu est leur somme,
 * jamais une seconde rédaction.
 */
function answerText(entry: SupportFaqEntry): string {
  return "answer" in entry
    ? entry.answer
    : `${entry.answerBefore}${entry.answerLink}${entry.answerAfter}`;
}

function supportFaq(catalog: (typeof CATALOGS)[keyof typeof CATALOGS]) {
  return Object.values(catalog.support.faq) as SupportFaqEntry[];
}

const { RootDocument } = await import("../components/RootDocument");
const { Header } = await import("../components/sections/Header");
const { Support } = await import("../components/pages/Support");
const { Footer } = await import("../components/sections/Footer");
const { Home } = await import("../components/pages/Home");

const globalsCss = readFileSync(
  new URL("./globals.css", import.meta.url),
  "utf8",
);

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

function getDeclarations(selector: string): string {
  const ruleStart = globalsCss.indexOf(`${selector} {`);
  assert.notEqual(ruleStart, -1, `Missing CSS rule: ${selector}`);

  const declarationsStart = globalsCss.indexOf("{", ruleStart) + 1;
  const declarationsEnd = globalsCss.indexOf("}", declarationsStart);
  return globalsCss.slice(declarationsStart, declarationsEnd);
}

const rootHtml = renderToStaticMarkup(
  <RootDocument locale="fr" graphDescription="" featureList={[]}>
    <main />
  </RootDocument>,
);

const outside = { closest: () => null };
const panelLink = { closest: () => ({}) };

/** Runs the inline head script against the few DOM calls it makes. */
function runHeaderScript(userAgent: string) {
  const script = rootHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script, "the header script is missing");
  type Listeners = Record<string, (event: object) => void>;
  const documentListeners: Listeners = {};
  const windowListeners: Listeners = {};
  const flags = new Set<string>();
  const menu = {
    open: false,
    querySelector: () => ({ focus: () => undefined }),
  };
  const panel = { inert: false };
  new Function("window", "document", "navigator", script)(
    {
      innerWidth: 390,
      addEventListener: (type: string, listener: Listeners[string]) => {
        windowListeners[type] = listener;
      },
    },
    {
      readyState: "complete",
      documentElement: { setAttribute: (name: string) => flags.add(name) },
      getElementById: (id: string) =>
        id === MOBILE_NAV_ID ? menu : id === MOBILE_NAV_PANEL_ID ? panel : null,
      addEventListener: (type: string, listener: Listeners[string]) => {
        documentListeners[type] = listener;
      },
    },
    { userAgent },
  );
  return {
    flags,
    menu,
    panel,
    window: windowListeners,
    document: documentListeners,
    toggle(open: boolean) {
      menu.open = open;
      documentListeners.toggle({ target: { id: MOBILE_NAV_ID, open } });
    },
  };
}

describe("landing accessibility contracts", () => {
  it("goes straight from the trail to reviews, setup, the creator and signup", async () => {
    for (const locale of LOCALES) {
      const dict = CATALOGS[locale];
      const html = await renderPage(<Home locale={locale} />);
      const main = html.split("</main>")[0];
      assert.deepEqual(
        [...main.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]),
        ["hero", "testimonials", "how-it-works", "why-free", "final-cta"],
      );
      assert.doesNotMatch(main, /role="radiogroup"|FAQPage/);
      assert.equal((main.match(/<figure\b/g) ?? []).length, 1);
      assert.ok(!main.includes(`>${dict.home.yearBoard.title}<`));
      assert.equal((main.match(/<blockquote/g) ?? []).length, 3);
      assert.equal((main.match(/<ol\b/g) ?? []).length, 1);
      assert.equal(dict.home.howItWorks.steps.length, 3);
      for (const step of dict.home.howItWorks.steps)
        assert.ok(main.includes(step.title));
      assert.equal(dict.home.whyFree.promises.length, 3);
      for (const check of dict.home.whyFree.promises)
        assert.ok(main.includes(check));
      assert.match(
        main,
        /id="final-cta"[\s\S]*bg-panel[\s\S]*data-cta-location="final_cta"/,
      );
      assert.match(html, /<\/main><footer[\s\S]*id="platforms"/);
      assert.ok(
        html.includes(
          "/login?utm_source=landing&amp;utm_medium=cta&amp;utm_content=header_login&amp;lang=" +
            locale,
        ),
      );
    }
  });

  it("keeps both expenses readable without the year chart", async () => {
    assert.equal(FULL_MONTH, 1400);
    for (const [month, left] of [
      [6, 500],
      [11, 200],
    ]) {
      assert.equal(MONTH_AVAILABLE[month], left);
      assert.equal(left + ONE_OFFS[month]!.amount, FULL_MONTH);
    }
    const html = await renderPage(<Home locale="fr" />);
    const trail = html.slice(
      html.indexOf('class="hero-scene"'),
      html.indexOf('id="testimonials"'),
    );
    assert.doesNotMatch(
      trail,
      /aria-hidden="true"[^>]*>\s*<div class="hero-pin/,
    );
    assert.match(
      trail,
      /Juillet[\s\S]*Impôts[\s\S]*500[\s\S]*Décembre[\s\S]*Noël[\s\S]*200/,
    );
  });

  it("keeps all five amounts visible in both trail formats", async () => {
    for (const locale of LOCALES) {
      const dict = CATALOGS[locale];
      const html = await renderPage(<Home locale={locale} />);
      const trail = html
        .split('class="hero-pin hero-pin-start"')[1]
        .split("</section>")[0];
      assert.ok(trail.includes(dict.home.hero.trailStartShort));
      const [start, july, december] = trail
        .replace(/<span class="hero-(?:long|short)[^"]*">.*?<\/span>/g, "")
        .split('class="hero-pin"');
      assert.match(start, /1’400\sCHF/);
      assert.match(july, /900\sCHF[\s\S]*500\sCHF/);
      assert.match(december, /1’200\sCHF[\s\S]*200\sCHF/);
    }
  });

  it("tracks the demo in the hero and in the support CTA", async () => {
    const html = await renderPage(<Home locale="fr" />);
    const support = await renderPage(<Support locale="fr" />);
    for (const [page, location] of [
      [html, "hero"],
      [support, "final_cta"],
    ]) {
      assert.match(
        page,
        new RegExp(
          `data-cta-name="essayer_demo" data-cta-location="${location}" data-cta-destination="/welcome"`,
        ),
      );
    }
  });

  it("sends search engines the support answers the catalogue shows", async () => {
    const html = await renderPage(<Support locale="fr" />);
    const [, json] =
      html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) ??
      [];
    const { mainEntity } = JSON.parse(json) as {
      mainEntity: { name: string; acceptedAnswer: { text: string } }[];
    };

    assert.equal(mainEntity.length, 9);
    assert.deepEqual(
      new Map(mainEntity.map((q) => [q.name, q.acceptedAnswer.text])),
      new Map(supportFaq(frDict).map((e) => [e.question, answerText(e)])),
    );
  });

  it("limits native hero parallax to visitors who allow motion", () => {
    const pin = getDeclarations(".hero-pin");
    assert.match(pin, /width: 1px/);
    assert.match(pin, /height: 1px/);

    const motion = globalsCss
      .split("@media (prefers-reduced-motion: no-preference) {")[1]
      ?.split("\n}")[0];
    assert.ok(motion);
    assert.match(motion, /#hero-copy \{[^}]*position: sticky/);
    assert.match(motion, /100svh/);
    assert.doesNotMatch(motion, /animation-timeline:|min-height:/);
  });

  it("shields the hero buttons only where the mountain covers them", async () => {
    const html = await renderPage(<Home locale="fr" />);
    // A missing property leaves clip-path at none: the shield then covers the
    // whole picture and the buttons stop taking taps before any scroll.
    assert.match(html, /--shield-wide:[^;"]+\(/);
    assert.match(html, /--shield-phone:[^;"]+\(/);
  });

  it("links to the app preview from both menus and keeps sign-up in the header", async () => {
    for (const locale of LOCALES) {
      const html = await renderPage(<Home locale={locale} />);
      const header = html.split("</header>")[0];
      const path = locale === "fr" ? "/" : "/" + locale;
      assert.equal(
        header.split('href="' + path + '#how-it-works"').length - 1,
        2,
      );
      assert.match(header, /<details[^>]*><summary/);
      assert.ok(header.includes("utm_content=header_commencer"));
      assert.ok(header.includes("utm_content=mobile_menu_commencer"));
    }
  });

  it("shows the app each visitor signs up to, with localized descriptions, and marks the result", async () => {
    // The descriptions quote the amounts of the picture. A retaken picture fails
    // here: reread `screenAlt` or `webScreenAlt` in the four languages, then
    // update its hash and the expected amounts.
    for (const [file, md5] of Object.entries({
      "ios-accueil": "59efe0647d135531908c5209fd2b6101",
      "ios-accueil-sombre": "7a5dc849ba20fbbd5d13a6888abb5951",
      "web-accueil": "888a6e36f540aa4e48477f989fbf0478",
      "web-accueil-sombre": "826fc24fd60ed340957d86023382b2e2",
      "web-accueil-mobile": "62e237dcf78e511141da0ad7bfb34bbc",
      "web-accueil-mobile-sombre": "962ba01809a469e408f30eb512f1a093",
    })) {
      const picture = readFileSync(`public/screenshots/${file}.webp`);
      assert.equal(
        createHash("md5").update(picture).digest("hex"),
        md5,
        `${file}.webp changed: is its description still true?`,
      );
    }
    for (const locale of LOCALES) {
      const dict = CATALOGS[locale];
      assert.match(dict.home.howItWorks.screenAlt, /4[’,]870 CHF/);
      assert.match(dict.home.howItWorks.webScreenAlt, /8[’,]760\.49 CHF/);
      const html = await renderPage(<Home locale={locale} />);
      const setup = html
        .split('<section id="how-it-works"')[1]
        .split("</section>")[0];
      const figure = setup.split("<figure")[1]?.split("</figure>")[0];
      assert.ok(figure);
      assert.match(setup, /<\/ol>[\s\S]*<figure/);
      const { howItWorks } = dict.home;
      // One caption and one picture per platform, switched by the flags the
      // head script sets before first paint: the iPhone app on an iPhone, the
      // web app in a phone frame on a narrow screen, and in a window with the
      // iPhone in front from lg up.
      const caption = figure.split("</figcaption>")[0];
      assert.match(
        caption,
        new RegExp(`class="not-ios:hidden">${howItWorks.screenCaption}<`),
      );
      assert.match(
        caption,
        new RegExp(
          `class="ios:hidden lg:hidden">${howItWorks.webPhoneCaption}<`,
        ),
      );
      assert.match(
        caption,
        new RegExp(
          `class="hidden lg:not-ios:inline">${howItWorks.webScreenCaption}<`,
        ),
      );
      const alts = [
        ...figure.matchAll(/<img src="[^"]*\/([\w-]+)\.webp" alt="([^"]*)"/g),
      ].map(([, file, alt]) => `${file}: ${alt}`);
      // Every app picture comes in a pair, light then dark.
      assert.deepEqual(alts, [
        `ios-accueil: ${howItWorks.screenAlt}`,
        `ios-accueil-sombre: ${howItWorks.screenAlt}`,
        `web-accueil-mobile: ${howItWorks.webScreenAlt}`,
        `web-accueil-mobile-sombre: ${howItWorks.webScreenAlt}`,
        `web-accueil: ${howItWorks.webScreenAlt}`,
        `web-accueil-sombre: ${howItWorks.webScreenAlt}`,
        `ios-accueil: ${howItWorks.screenAlt}`,
        `ios-accueil-sombre: ${howItWorks.screenAlt}`,
      ]);
      assert.ok(
        setup.includes(
          '<mark class="marker-highlight">' +
            dict.home.howItWorks.steps[2].title +
            "</mark>",
        ),
      );
    }
  });

  it("opens a new page at its top despite the CSS smooth scroll", () => {
    // Without the attribute Next.js keeps the smooth scroll during navigation,
    // and Samsung Internet lands on the footer of the new page.
    assert.match(globalsCss, /scroll-behavior: smooth;/);
    assert.match(rootHtml, /<html[^>]* data-scroll-behavior="smooth"/);
  });

  it("sends phones to their store from the sign-up buttons", () => {
    // Flagged before first paint, like `data-scrolled`, so no button swaps.
    assert.match(globalsCss, /@custom-variant ios \(html\[data-ios\] &\);/);
    assert.match(
      globalsCss,
      /@custom-variant android \(html\[data-android\] &\);/,
    );
    const flags = (userAgent: string) => [...runHeaderScript(userAgent).flags];
    assert.deepEqual(flags("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)"), [
      "data-ios",
    ]);
    assert.deepEqual(
      flags("Mozilla/5.0 (Linux; Android 16; Pixel 9) Mobile Safari/537.36"),
      ["data-android"],
    );
    // Tablets and computers stay on web sign-up.
    assert.deepEqual(flags("Mozilla/5.0 (iPad)"), []);
    assert.deepEqual(
      flags("Mozilla/5.0 (Linux; Android 16; SM-X710) Safari/537.36"),
      [],
    );
    assert.deepEqual(flags("Mozilla/5.0 (Macintosh; Intel Mac OS X 15)"), []);

    const html = renderToStaticMarkup(
      <SignupCta
        locale="en"
        utmContent="hero_commencer"
        ctaName="commencer"
        ctaLocation="hero"
        label="Create my budget for free"
        appStoreLabel={enDict.common.appStoreCta}
        playStoreLabel={enDict.common.playStoreCta}
      />,
    );
    const [web, appStore, playStore] = [
      ...html.matchAll(/<a [^>]*>[^<]*<\/a>/g),
    ].map((match) => match[0]);
    assert.match(web, /class="[^"]* ios:hidden android:hidden[ "]/);
    assert.match(web, /href="[^"]*\/signup\?[^"]*lang=en"/);
    assert.match(web, /data-cta-destination="\/signup"/);
    assert.match(appStore, /class="[^"]*\bnot-ios:hidden\b/);
    assert.ok(appStore.includes(`href="${IOS_APP_URL}"`));
    assert.ok(appStore.includes(`data-cta-destination="${IOS_APP_URL}"`));
    assert.match(appStore, /data-cta-name="commencer"/);
    assert.match(appStore, />Download on the App Store</);
    assert.match(playStore, /class="[^"]* not-android:hidden[ "]/);
    assert.ok(playStore.includes(`href="${ANDROID_PLAY_STORE_URL}"`));
    assert.ok(
      playStore.includes(`data-cta-destination="${ANDROID_PLAY_STORE_URL}"`),
    );
    assert.match(playStore, /data-cta-name="commencer"/);
    assert.match(playStore, />Get it on the Play Store</);
  });

  it("offers each platform its sign-up in the hero, and every app in the footer", async () => {
    const html = await renderPage(<Home locale="fr" />);
    const hero = html.split('<section id="hero"')[1].split("</section>")[0];
    assert.deepEqual(
      [
        ...hero.matchAll(
          /data-cta-name="commencer"[^>]* data-cta-destination="([^"]*)"/g,
        ),
      ].map(([, destination]) => destination),
      ["/signup", IOS_APP_URL, ANDROID_PLAY_STORE_URL],
    );
    // The demo is the only other link.
    assert.equal(hero.match(/<a /g)?.length, 4);
    assert.match(html, /<footer[\s\S]*id="platforms"/);
  });

  it("tags App Store links with the arrival campaign", () => {
    // The exact shape App Store Connect generates for this app.
    assert.equal(
      appStoreCampaignUrl("il-me-reste-combien"),
      `${IOS_APP_URL}?pt=128500600&ct=il-me-reste-combien&mt=8`,
    );
    assert.equal(
      new URL(appStoreCampaignUrl(null)).searchParams.get("ct"),
      "landing",
    );
    // App Store Connect accepts 30 characters at most.
    assert.equal(
      new URL(
        appStoreCampaignUrl("reel_<script>_" + "x".repeat(40)),
      ).searchParams.get("ct"),
      "reel_script_" + "x".repeat(18),
    );
  });

  it("keeps the top safe area out of everything but the menu panel", () => {
    // Sur iPad et iPhone Duo, Safari fait varier l'encart du haut par paliers
    // pendant que sa barre se replie : une marge, le header ou l'accroche
    // épinglée qui le suivraient sauteraient en plein défilement. Seul le
    // panneau du menu y a droit, car il bloque le défilement de la page.
    const topInsetFiles = ["app", "components", "lib"].flatMap((dir) =>
      readdirSync(new URL(`../${dir}/`, import.meta.url), { recursive: true })
        .map(String)
        .filter((file) => /\.(tsx?|css)$/.test(file) && !/\.test\./.test(file))
        .flatMap((file) =>
          (
            readFileSync(
              new URL(`../${dir}/${file}`, import.meta.url),
              "utf8",
            ).match(/safe-area-inset-top/g) ?? []
          ).map(() => `${dir}/${file}`),
        ),
    );
    assert.deepEqual(topInsetFiles, ["components/sections/Header.tsx"]);
  });

  it("hides a collapsed accordion panel from assistive technology", () => {
    const html = renderToStaticMarkup(
      <AccordionItem question="Question" answer="Réponse" />,
    );

    // L'état ouvert, le clavier et l'annonce viennent désormais de `<details>`,
    // qui répond sans attendre l'hydratation. `invisible` remplace l'ancien
    // `aria-hidden` pour retirer le contenu replié de l'arbre d'accessibilité,
    // le `display: none` natif ne se transitionnant pas.
    assert.match(html, /^<details/);
    assert.match(html, /<summary/);
    assert.doesNotMatch(html, /\bopen\b=|<details open/);
    const panel = html.match(/<div class="[^"]*grid-rows-\[0fr\][^"]*"/)?.[0];
    assert.ok(panel, "Accordion collapsed panel is missing");
    assert.match(panel, /\binvisible\b/);
    assert.match(panel, /group-open:visible/);
  });

  it("propagates each landing locale through the webapp URL", () => {
    for (const locale of LOCALES) {
      const url = angularUrl("/signup", "test", locale);
      assert.match(url, new RegExp(`[?&]lang=${locale}(?:&|$)`));
      assert.match(url, /[?&]utm_source=landing(?:&|$)/);
    }
  });

  it("animates the sticky CTA translation and respects reduced motion", () => {
    const stickyCta = source("../components/ui/StickyCTA.tsx");
    assert.match(stickyCta, /transition-\[opacity,translate,visibility\]/);
    assert.match(stickyCta, /motion-reduce:transition-none/);
  });

  it("keeps the closed mobile panel out of the render tree", () => {
    const html = renderToStaticMarkup(
      <Header dict={frDict.header} locale="fr" />,
    );
    // Outside the bar, whose `backdrop-filter` would trap the fixed panel.
    const panel = html.match(
      /<\/details><nav id="mobile-nav-panel"[^>]*? class="([^"]*)"/,
    )?.[1];
    assert.ok(panel, "the mobile panel must follow the menu button");
    const classes = panel.split(" ");
    // Closed, the panel is `display: none`: Safari 26 reads the background of
    // fixed elements to tint its bottom bar, and `opacity: 0` let the green
    // button of the menu colour it on the whole landing. `max-lg:` because
    // `peer-open:flex` alone outweighs `lg:hidden` on a wide screen.
    for (const token of ["hidden", "max-lg:peer-open:flex", "lg:hidden"]) {
      assert.ok(classes.includes(token), token);
    }
    assert.ok(classes.includes("h-dvh") && !classes.includes("peer-open:flex"));
  });

  it("initializes isolated persistence before tracking and bounds slow CTA delivery", async () => {
    const originalEnabled = process.env.NEXT_PUBLIC_POSTHOG_ENABLED;
    const originalKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    const originalWindow = Object.getOwnPropertyDescriptor(
      globalThis,
      "window",
    );
    const cookies = new Map([
      ["ph_test-landing-key_posthog", "legacy-identity"],
    ]);
    const cookieWrites: string[] = [];
    const fakeDocument = {
      get cookie() {
        return [...cookies]
          .map(([name, value]) => `${name}=${value}`)
          .join("; ");
      },
      set cookie(value: string) {
        cookieWrites.push(value);
        const [pair, ...attributes] = value.split(";");
        const separator = pair.indexOf("=");
        const name = pair.slice(0, separator);
        const cookieValue = pair.slice(separator + 1);
        if (
          attributes.some((attribute) =>
            attribute.trim().toLowerCase().startsWith("max-age=0"),
          )
        ) {
          cookies.delete(name);
        } else {
          cookies.set(name, cookieValue);
        }
      },
    };

    process.env.NEXT_PUBLIC_POSTHOG_ENABLED = "true";
    process.env.NEXT_PUBLIC_POSTHOG_KEY = "test-landing-key";
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        document: fakeDocument,
        location: {
          hostname: "pulpe.app",
        },
        clearTimeout,
        setTimeout,
      },
    });

    try {
      let nonce = 0;
      const importFresh = () =>
        import(
          `${new URL("../lib/posthog.ts", import.meta.url).href}?test=${nonce++}`
        ) as Promise<typeof import("../lib/posthog")>;

      let initOptions: Parameters<PostHog["init"]>[1];
      const captures: Parameters<PostHog["capture"]>[] = [];
      const registrations: Parameters<PostHog["register"]>[] = [];
      const posthog = {
        init: (_key: string, options: Parameters<PostHog["init"]>[1]) => {
          assert.equal(
            cookies.has("ph_test-landing-key_posthog"),
            false,
            "legacy identity must be removed before SDK init",
          );
          initOptions = options;
        },
        register: (...args: Parameters<PostHog["register"]>) => {
          registrations.push(args);
        },
        capture: (...args: Parameters<PostHog["capture"]>) => {
          captures.push(args);
          return undefined;
        },
      } as unknown as PostHog;

      const fast = await importFresh();
      await fast.initPostHog("de", async () => ({ default: posthog }));
      await fast.trackCTAClick("commencer", "hero", "/signup");

      assert.ok(
        cookieWrites.some((write) => write.includes("Domain=.pulpe.app")),
        "the legacy cross-subdomain cookie must be expired on its own domain",
      );
      assert.equal(initOptions?.persistence_name, "pulpe_landing");
      assert.equal(initOptions?.cross_subdomain_cookie, false);
      assert.deepEqual(registrations[0]?.[0], {
        environment: "local",
        locale: "de",
        platform: "landing",
      });
      assert.deepEqual(captures[0]?.[2], {
        send_instantly: true,
        transport: "sendBeacon",
      });

      const slow = await importFresh();
      slow.initPostHog("fr", () => new Promise(() => undefined));
      let trackingFinished = false;
      const tracking = slow
        .trackCTAClick("commencer", "hero", "/signup")
        .then(() => {
          trackingFinished = true;
        });
      await Promise.resolve();
      assert.equal(trackingFinished, false);
      const startedAt = performance.now();
      await tracking;
      assert.ok(performance.now() - startedAt < 1_000);

      const failed = await importFresh();
      const consoleError = console.error;
      console.error = () => undefined;
      try {
        const failedInit = failed.initPostHog("fr", async () => {
          throw new Error("module unavailable");
        });
        await Promise.all([
          failedInit,
          failed.trackCTAClick("commencer", "hero", "/signup"),
        ]);
        assert.equal(captures.length, 1);
      } finally {
        console.error = consoleError;
      }
    } finally {
      if (originalEnabled === undefined) {
        delete process.env.NEXT_PUBLIC_POSTHOG_ENABLED;
      } else {
        process.env.NEXT_PUBLIC_POSTHOG_ENABLED = originalEnabled;
      }
      if (originalKey === undefined) {
        delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
      } else {
        process.env.NEXT_PUBLIC_POSTHOG_KEY = originalKey;
      }
      if (originalWindow) {
        Object.defineProperty(globalThis, "window", originalWindow);
      } else {
        Reflect.deleteProperty(globalThis, "window");
      }
    }
  });

  it("uses targeted reduced-motion states", () => {
    const accordion = source("../components/ui/AccordionItem.tsx");
    const header = source("../components/sections/Header.tsx");
    assert.doesNotMatch(
      globalsCss,
      /(?:animation|transition)-duration:\s*0\.01ms/,
    );
    // Chaque animation porte sa propre sortie `motion-reduce:`, plutôt qu'un
    // interrupteur global qui couperait aussi les transitions utiles au repère.
    assert.match(accordion, /motion-reduce:transition-none/);
    assert.match(header, /motion-reduce:transition-none/);
  });

  it("dismisses the mobile navigation without waiting for hydration", () => {
    for (const [name, dismiss] of [
      ["Escape", (page) => page.document.keydown({ key: "Escape" })],
      // The panel is opaque: without this, Tab goes on to hidden links.
      ["focus", (page) => page.document.focusin({ target: outside })],
      ["link", (page) => page.document.click({ target: panelLink })],
      ["scroll", (page) => page.window.scroll({})],
    ] as [string, (page: ReturnType<typeof runHeaderScript>) => void][]) {
      const page = runHeaderScript("");
      page.toggle(true);
      assert.ok(!page.panel.inert);
      dismiss(page);
      assert.ok(!page.menu.open, name);
      page.toggle(false);
      // Unfocusable while it fades out.
      assert.ok(page.panel.inert, name);
    }
  });

  it("leaves the transitions of glowing buttons to the button", () => {
    // This rule sits outside any `@layer`, so it would beat the `Button` classes.
    assert.doesNotMatch(getDeclarations(".glow-primary"), /transition/);
  });

  it("draws the marker strokes when JavaScript is off", () => {
    assert.match(
      globalsCss,
      /\(scripting: none\) \{\s*\.marker-highlight \{\s*background-size: 100%/,
    );
  });

  it("keeps the changelog platform badges readable in both themes", () => {
    const channels = (hex: string) =>
      [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
    const luminance = (rgb: number[]) =>
      rgb
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (text: string, tint: string, page: string) => {
      const back = channels(page).map(
        (v, i) => v * 0.9 + channels(tint)[i] * 0.1,
      );
      const [low, high] = [luminance(channels(text)), luminance(back)].sort(
        (a, b) => a - b,
      );
      return (high + 0.05) / (low + 0.05);
    };
    const badges = [
      ...readFileSync("components/pages/Changelog.tsx", "utf8").matchAll(
        /bg-\[(#\w{6})\]\/10 text-\[(#\w{6})\] dark:text-\[(#\w{6})\]/g,
      ),
    ];
    assert.equal(badges.length, 2);
    for (const [, tint, light, dark] of badges) {
      assert.ok(contrast(light, tint, "#f7f6f3") >= 4.5, light);
      assert.ok(contrast(dark, tint, "#0d131a") >= 4.5, dark);
    }
  });

  it("keeps the names and dates of the three testimonials", () => {
    // Les témoignages sont des propos rapportés : ils gardent le nom et la date
    // d'inscription de leur auteur dans les quatre langues, jamais réécrits.
    for (const catalog of Object.values(CATALOGS)) {
      assert.deepEqual(
        catalog.home.testimonials.items.map((item) => item.name),
        ["Ismaël S.", "Sylvie G.", "Julie D."],
      );
      assert.match(
        joined(catalog.home.testimonials.items.map((item) => item.since)),
        /2025[\s\S]*2026[\s\S]*2025/,
      );
    }
  });

  it("keeps testimonials flat and editorial with one proof emphasis each", () => {
    const testimonialMarkup = renderToStaticMarkup(
      <Testimonials dict={frDict.home.testimonials} />,
    );

    // `openQuote` and `closeQuote` already wrap each review.
    for (const catalog of Object.values(CATALOGS)) {
      for (const item of catalog.home.testimonials.items) {
        assert.doesNotMatch(item.lead, /^[«“"]/);
        assert.doesNotMatch(item.tail, /[»”"]$/);
      }
    }
    assert.equal(
      testimonialMarkup.match(
        /class="marker-highlight marker-highlight-proof"/g,
      )?.length,
      3,
    );
    assert.match(
      testimonialMarkup,
      /snap-x[\s\S]*overflow-x-auto[\s\S]*lg:grid-cols-3/,
    );
    assert.match(testimonialMarkup, /<h2 id="reviews-title" class="sr-only">/);
    assert.ok(testimonialMarkup.includes(frDict.home.testimonials.hint));
    for (const item of frDict.home.testimonials.items) {
      assert.ok(testimonialMarkup.includes(item.name));
      assert.ok(testimonialMarkup.includes(item.since));
      assert.ok(testimonialMarkup.includes(item.highlight));
    }
  });

  it("ships a fresh large social preview for Open Graph and X", () => {
    // Le français garde le nom d'origine : cette URL circule déjà dans des
    // partages, et la renommer y remplacerait la vignette par un carré vide.
    assert.equal(socialPreviewFile("fr"), "pulpe-social-preview.png");
    // Chaque langue a sa carte, écrite dans sa langue et présente sur le disque.
    for (const locale of LOCALES) {
      assert.ok(
        existsSync(
          new URL(`../public/${socialPreviewFile(locale)}`, import.meta.url),
        ),
        `carte sociale manquante pour ${locale}`,
      );
    }
  });

  it("shows the creator behind Pulpe without inventing additional social proof", async () => {
    assert.equal(frDict.home.whyFree.portraitAlt, "Maxime, créateur de Pulpe");
    const html = await renderPage(<Home locale="fr" />);
    const story = html.split('id="why-free"')[1].split("</section>")[0];
    assert.match(story, /Maxime.*tableurs.*gratuite.*sans pub ni abonnement/);
    assert.match(
      story,
      /href="https:\/\/github\.com\/neogenz\/pulpe"[^>]*>le code est public<\/a>/,
    );
  });

  it("keeps final conversion copy factual and aligned with metadata", () => {
    assert.match(frDict.site.titleDefault, /App de budget/i);
    assert.match(frDict.site.titleDefault, /combien il te restera/i);
    for (const catalog of Object.values(CATALOGS)) {
      assert.doesNotMatch(
        catalog.site.titleDefault,
        /suisse|schweiz|swiss|svizzera/i,
      );
    }
    assert.match(
      joined(frDict.home.finalCta),
      /mois habituel[\s\S]*reste de l’année/i,
    );
  });

  it("uses concrete, natural wording for the future available amount", () => {
    for (const slice of [
      frDict.home.hero,
      frDict.home.howItWorks,
      frDict.home.finalCta,
      frDict.site,
    ]) {
      assert.doesNotMatch(joined(slice), /ce qu(?:’|')il te restera/i);
    }

    // The promise is said once at most; repeating it in every section wore it
    // out.
    const promiseCount = [
      frDict.home.hero,
      frDict.home.howItWorks,
      frDict.home.finalCta,
    ]
      .map(joined)
      .join(" ")
      .match(/combien il te restera/gi)?.length;
    assert.ok((promiseCount ?? 0) <= 1);

    const [template, exceptions, tracking] = frDict.home.howItWorks.steps;
    assert.match(joined(template), /modèle/i);
    assert.match(
      exceptions.description,
      /dépense ponctuelle.*impôts.*juillet/i,
    );
    assert.match(joined([template, exceptions]), /objectif d’épargne/i);
    assert.match(tracking.title, /te reste à dépenser/);
    assert.match(tracking.description, /note.*pointe.*compte/i);
  });

  it("explains when to edit a model versus a monthly budget", () => {
    const guide = joined(frDict.guide);
    assert.match(guide, /base de départ/);
    assert.match(guide, /mois précis/);
    assert.match(guide, /Appliquer/);
    assert.match(guide, /modifiée manuellement/);
    assert.match(guide, /Changer uniquement ce mois/);
    // Le mot « catégorie » ne fait pas partie du vocabulaire produit : aucune
    // des quatre langues ne doit le réintroduire par la traduction.
    for (const catalog of Object.values(CATALOGS)) {
      assert.doesNotMatch(joined(catalog.guide), /catégor|categor|Kategori/i);
    }
  });

  it("keeps the app and assistant links in every language", async () => {
    const { Platforms } = await import("../components/sections/Platforms");
    for (const locale of LOCALES) {
      const html = renderToStaticMarkup(
        <Platforms dict={CATALOGS[locale].home.platforms} locale={locale} />,
      );
      assert.ok(html.includes(IOS_APP_URL));
      assert.ok(html.includes(`href="${ANDROID_PLAY_STORE_URL}"`));
      assert.ok(html.includes("/welcome?utm_source=landing"));
      assert.match(
        html,
        new RegExp(
          `data-cta-name="decouvrir_assistant" data-cta-location="platforms" data-cta-destination="${ASSISTANT_ROUTE}"`,
        ),
      );
      assert.ok(
        html.includes(
          `href="${locale === "fr" ? "" : `/${locale}`}${ASSISTANT_ROUTE}"`,
        ),
      );
    }
    const assistant = joined(frDict.assistant);
    assert.match(assistant, /lecture seule/i);
    assert.match(assistant, /lecture et écriture/i);
    for (const client of ["ChatGPT", "Claude", "Claude Code"]) {
      assert.ok(frDict.assistant.clients.some((c) => c.name === client));
    }
    // Le lecteur doit savoir couper avant d'avoir branché : la révocation vit
    // sur la page, pas seulement dans les paramètres de l'app.
    assert.ok(frDict.assistant.revokeSteps.length > 0);
    assert.match(assistant, /paramètres/);

    // L'adresse du serveur et la commande du terminal ne sont pas traduisibles.
    // Les catalogues ne doivent donc pas en porter de copie, qui prendrait sa
    // propre vie à la première relecture.
    for (const catalog of Object.values(CATALOGS)) {
      assert.doesNotMatch(joined(catalog.assistant), /https?:\/\/|claude mcp/i);
    }
    // La route est dans la table, donc le sitemap et les `hreflang` la servent
    // dans les quatre langues sans qu'on les touche.
    assert.ok(ROUTES.includes(ASSISTANT_ROUTE));
    const metadata = await supportAssistantMetadata("fr");
    assert.ok(metadata.openGraph && "type" in metadata.openGraph);
    assert.equal(metadata.openGraph.type, "article");
    assert.equal(metadata.alternates?.canonical, ASSISTANT_ROUTE);
  });

  it("owns support and changelog social metadata in every locale", async () => {
    for (const locale of LOCALES) {
      for (const [route, section, generate] of [
        ["/support", CATALOGS[locale].support, supportMetadata],
        ["/changelog", CATALOGS[locale].changelog, changelogMetadata],
      ] as const) {
        const metadata = await generate(locale);
        const title = `${section.metaTitle} | Pulpe`;
        const canonical = locale === "fr" ? route : `/${locale}${route}`;
        const images = [
          {
            url: socialPreviewImage(locale),
            width: 1200,
            height: 630,
            alt: CATALOGS[locale].site.socialImageAlt,
            type: "image/png",
          },
        ];

        assert.ok(metadata.openGraph && "type" in metadata.openGraph);
        assert.equal(metadata.openGraph.type, "website");
        assert.equal(metadata.openGraph?.title, title);
        assert.equal(metadata.openGraph?.description, section.metaDescription);
        assert.equal(metadata.openGraph?.url, canonical);
        assert.equal(metadata.openGraph?.locale, OPEN_GRAPH_LOCALE[locale]);
        assert.deepEqual(
          metadata.openGraph?.alternateLocale,
          openGraphAlternates(locale),
        );
        assert.deepEqual(metadata.openGraph?.images, images);
        assert.equal(metadata.twitter?.title, title);
        assert.equal(metadata.twitter?.description, section.metaDescription);
        assert.deepEqual(metadata.twitter?.images, images);
      }
    }
  });

  it("keeps audited support details polished on mobile and keyboard", () => {
    const questions = supportFaq(frDict).map((entry) => entry.question);
    // An ordinary space looks the same in a diff and lets the `?` wrap alone.
    assert.ok(questions.every((question) => question.endsWith("\u202f?")));
    assert.ok(questions.includes("Ça marche en Suisse et en France\u202f?"));
    assert.match(frDict.support.intro, /Si la tienne manque, écris-moi\./);
    assert.doesNotMatch(
      frDict.support.intro,
      /Si la tienne manque, écris-moi directement\./,
    );
  });

  it("keeps the support FAQ factual", () => {
    const source = joined(frDict.support.faq);
    assert.match(source, /prestataires externes/);
    assert.match(source, /contraintes réglementaires/);
    assert.match(source, /coût est trop élevé/);
    assert.match(source, /saisie reste manuelle/);
    assert.match(source, /deux clés conservées séparément/);
    assert.match(source, /dérivée de (?:ton|votre) code PIN/);
    assert.match(source, /fuite de la base seule/);
    assert.match(source, /AES-256-GCM/);
    assert.match(source, /déchiffrés côté serveur/);
    assert.match(
      source,
      /montants et libellés financiers ne sont ni transmis à des fins publicitaires ni revendus/,
    );
    assert.doesNotMatch(
      source,
      /choix délibéré|banques et les armées|zero-knowledge|—|–/,
    );

    // Aucune traduction ne doit promettre plus que le produit ne tient : le
    // chiffrement est en base, déchiffré côté serveur, jamais de bout en bout.
    for (const catalog of Object.values(CATALOGS)) {
      assert.doesNotMatch(
        joined(catalog.support.faq),
        /bout en bout|end-to-end|Ende-zu-Ende|end to end|punto a punto|zero-knowledge/i,
      );
    }
  });

  it("keeps the facts behind every linked support answer", () => {
    for (const linkedAnswer of [
      {
        key: "trust",
        facts: [
          "Tes montants ne sont jamais stockés en clair.",
          "deux clés conservées séparément",
          "code source est public",
        ],
      },
      {
        key: "demo",
        facts: [
          "mode démo",
          "utiliser Pulpe sans compte",
          "sans saisir tes propres",
        ],
      },
      {
        key: "free",
        facts: [
          "Pulpe est gratuit, sans publicité ni abonnement.",
          "projet solo",
          "code source est public",
        ],
      },
      {
        key: "deletion",
        facts: [
          "demander la suppression",
          "paramètres",
          "programmés pour être supprimés dans trois jours",
          "supprimés des systèmes actifs",
          "sauvegardes techniques",
          "politique de rétention",
        ],
      },
    ] as const) {
      const text = answerText(frDict.support.faq[linkedAnswer.key]);
      for (const fact of linkedAnswer.facts) {
        assert.ok(
          text.includes(fact),
          `la réponse « ${linkedAnswer.key} » ne dit plus « ${fact} »`,
        );
      }
    }
  });

  it("links the French footer to About without advertising missing translations", () => {
    for (const locale of LOCALES) {
      const catalog = CATALOGS[locale];
      const html = renderToStaticMarkup(
        <Footer
          dict={catalog.footer}
          language={catalog.language}
          locale={locale}
          route={null}
        />,
      );

      if (locale === "fr") {
        assert.match(html, /<a\b[^>]*href="\/about"[^>]*>À propos<\/a>/);
      } else {
        assert.doesNotMatch(html, /href="[^"]*\/about"/);
      }
    }
  });

  it("propagates the landing locale through both legal links", () => {
    for (const locale of LOCALES) {
      const catalog = CATALOGS[locale];
      const html = renderToStaticMarkup(
        <Footer
          dict={catalog.footer}
          language={catalog.language}
          locale={locale}
          route={null}
        />,
      );
      const legalHrefs = [
        ...html.matchAll(/href="([^"]*\/legal\/[^"]+)"/g),
      ].map(([, href]) => href.replaceAll("&amp;", "&"));

      assert.deepEqual(legalHrefs, [
        angularUrl("/legal/cgu", "footer_terms", locale),
        angularUrl("/legal/confidentialite", "footer_privacy", locale),
      ]);
      for (const href of legalHrefs) {
        assert.equal(href.match(/[?&]lang=/g)?.length, 1);
        assert.match(href, new RegExp(`[?&]lang=${locale}$`));
      }
    }
  });

  it("shows German guide links only on the German footer", () => {
    for (const locale of LOCALES) {
      const catalog = CATALOGS[locale];
      const html = renderToStaticMarkup(
        <Footer
          dict={catalog.footer}
          language={catalog.language}
          locale={locale}
          route={null}
        />,
      );
      const hasComparison = html.includes("Beste Budget-App Schweiz");
      const hasPremiums = html.includes("Krankenkassenprämien budgetieren");
      assert.equal(
        html.includes('href="/it/guida-budget"'),
        locale === "it",
        locale,
      );
      if (locale === "de") {
        assert.ok(hasComparison);
        assert.ok(hasPremiums);
        assert.match(html, /href="\/de\/budget-ratgeber"/);
        assert.match(
          html,
          new RegExp(`href="/de/budget-ratgeber/${DE_COMPARISON_SLUG}"`),
        );
        assert.match(
          html,
          new RegExp(`href="/de/budget-ratgeber/${DE_PREMIUMS_SLUG}"`),
        );
        assert.ok(!html.includes("Conseils budget"));
        assert.ok(!html.includes("Calculateur de budget"));
      } else {
        assert.ok(!hasComparison);
        assert.ok(!hasPremiums);
        assert.doesNotMatch(html, /href="[^"]*\/budget-ratgeber/);
      }
    }
    const frenchFooter = renderToStaticMarkup(
      <Footer
        dict={frDict.footer}
        language={frDict.language}
        locale="fr"
        route={null}
      />,
    );
    assert.ok(frenchFooter.includes("Conseils budget"));
    assert.ok(frenchFooter.includes("Calculateur de budget"));
  });

  it("keeps static public assets out of Vercel redirects and rewrites", () => {
    const vercelConfig = JSON.parse(
      readFileSync(new URL("../vercel.json", import.meta.url), "utf8"),
    ) as {
      redirects?: Array<{ source: string }>;
      rewrites?: Array<{ source: string }>;
    };
    const routePatterns = [
      ...(vercelConfig.redirects ?? []),
      ...(vercelConfig.rewrites ?? []),
    ].map(({ source }) => {
      const pattern = source.replace(
        /\/:[A-Za-z0-9_]+\*|:[A-Za-z0-9_]+\(\.\*\)|:[A-Za-z0-9_]+|[.*+?^${}()|[\]\\]/g,
        (token) => {
          if (token.startsWith("/:") && token.endsWith("*")) return "(?:/.*)?";
          if (token.startsWith(":") && token.endsWith("(.*)")) return ".*";
          if (token.startsWith(":")) return "[^/]+";
          return `\\${token}`;
        },
      );
      return { source, regex: new RegExp(`^${pattern}$`) };
    });

    const publicRoot = new URL("../public/", import.meta.url);
    const collectPublicPaths = (dir: URL, prefix = ""): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (entry.isDirectory()) {
          return collectPublicPaths(
            new URL(`${entry.name}/`, dir),
            `${prefix}/${entry.name}`,
          );
        }
        return [`${prefix}/${entry.name}`];
      });

    for (const assetPath of collectPublicPaths(publicRoot)) {
      for (const { source, regex } of routePatterns) {
        assert.equal(
          regex.test(assetPath),
          false,
          `public asset ${assetPath} is shadowed by Vercel rule ${source}`,
        );
      }
    }
  });

  it("sends phones and old /android links to their store", () => {
    const { redirects } = JSON.parse(
      readFileSync(new URL("../vercel.json", import.meta.url), "utf8"),
    ) as {
      redirects: Array<{
        source: string;
        has?: Array<{ value: string }>;
        destination: string;
      }>;
    };
    // Vercel applies the first rule that matches.
    const destination = (path: string, userAgent = "") =>
      redirects.find(
        ({ source, has = [] }) =>
          source === path &&
          has.every(({ value }) => new RegExp(`^${value}$`).test(userAgent)),
      )?.destination;

    const pixel = "Mozilla/5.0 (Linux; Android 16; Pixel 9) Mobile Safari";
    const iPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)";
    assert.equal(destination("/telecharger", pixel), ANDROID_PLAY_STORE_URL);
    assert.equal(
      destination("/telecharger", iPhone),
      `${IOS_APP_URL}?pt=${APP_STORE_PROVIDER_TOKEN}&mt=8`,
    );
    assert.equal(destination("/telecharger", "Mozilla/5.0 (Macintosh)"), "/");
    assert.equal(destination("/android"), ANDROID_PLAY_STORE_URL);
    assert.equal(destination("/:lang/android"), ANDROID_PLAY_STORE_URL);
  });

  it("ships the portrait that the home page shows", () => {
    assert.ok(
      existsSync(new URL("../public/maxime-portrait.webp", import.meta.url)),
    );
  });
});

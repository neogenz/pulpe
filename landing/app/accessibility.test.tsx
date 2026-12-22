import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it, mock } from "node:test";
import { LOCALES } from "../lib/i18n";
import { angularUrl, appStoreCampaignUrl, IOS_APP_URL } from "../lib/config";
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
import type { PostHog } from "posthog-js/dist/module.slim";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Testimonials } from "../components/sections/Testimonials";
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

Object.assign(globalThis, { React });

const nextImageMock = {
  cache: false,
  exports: {
    default: (props: Record<string, unknown>) =>
      React.createElement("img", { src: props.src, alt: props.alt }),
  },
};
mock.module("next/image", nextImageMock);
const { Footer } = await import("../components/sections/Footer");
const { Home } = await import("../components/pages/Home");

const globalsCss = readFileSync(
  new URL("./globals.css", import.meta.url),
  "utf8",
);

const componentSources = {
  button: readFileSync(
    new URL("../components/ui/Button.tsx", import.meta.url),
    "utf8",
  ),
  header: readFileSync(
    new URL("../components/sections/Header.tsx", import.meta.url),
    "utf8",
  ),
  hero: readFileSync(
    new URL("../components/sections/Hero.tsx", import.meta.url),
    "utf8",
  ),
  mountain: readFileSync(
    new URL("../components/sections/HeroMountain.tsx", import.meta.url),
    "utf8",
  ),
  page: readFileSync(
    new URL("../components/pages/Home.tsx", import.meta.url),
    "utf8",
  ),
  support: readFileSync(
    new URL("../components/pages/Support.tsx", import.meta.url),
    "utf8",
  ),
  supportGuide: readFileSync(
    new URL("../components/pages/SupportGuide.tsx", import.meta.url),
    "utf8",
  ),
  supportAssistant: readFileSync(
    new URL("../components/pages/SupportAssistant.tsx", import.meta.url),
    "utf8",
  ),
  guidesIndex: readFileSync(
    new URL("../components/guides/GuideIndex.tsx", import.meta.url),
    "utf8",
  ),
  guideArticle: readFileSync(
    new URL(
      "./(fr)/conseils-budget/comment-faire-son-budget-en-suisse/page.tsx",
      import.meta.url,
    ),
    "utf8",
  ),
  articleLayout: readFileSync(
    new URL("../components/guides/ArticleLayout.tsx", import.meta.url),
    "utf8",
  ),
  section: readFileSync(
    new URL("../components/ui/Section.tsx", import.meta.url),
    "utf8",
  ),
  howItWorks: readFileSync(
    new URL("../components/sections/HowItWorks.tsx", import.meta.url),
    "utf8",
  ),
  accordionItem: readFileSync(
    new URL("../components/ui/AccordionItem.tsx", import.meta.url),
    "utf8",
  ),
  fadeIn: readFileSync(
    new URL("../components/ui/FadeIn.tsx", import.meta.url),
    "utf8",
  ),
  whyFree: readFileSync(
    new URL("../components/sections/WhyFree.tsx", import.meta.url),
    "utf8",
  ),
  testimonials: readFileSync(
    new URL("../components/sections/Testimonials.tsx", import.meta.url),
    "utf8",
  ),
  finalCta: readFileSync(
    new URL("../components/sections/FinalCTA.tsx", import.meta.url),
    "utf8",
  ),
  platforms: readFileSync(
    new URL("../components/sections/Platforms.tsx", import.meta.url),
    "utf8",
  ),
  stickyCta: readFileSync(
    new URL("../components/ui/StickyCTA.tsx", import.meta.url),
    "utf8",
  ),
  arrowNote: readFileSync(
    new URL("../components/ui/ArrowNote.tsx", import.meta.url),
    "utf8",
  ),
  footer: readFileSync(
    new URL("../components/sections/Footer.tsx", import.meta.url),
    "utf8",
  ),
  // Le document racine partagé par les deux layouts, français et préfixé.
  layout: readFileSync(
    new URL("../components/RootDocument.tsx", import.meta.url),
    "utf8",
  ),
  metadata: readFileSync(
    new URL("../lib/metadata.ts", import.meta.url),
    "utf8",
  ),
  pageMetadata: readFileSync(
    new URL("../components/pages/metadata.ts", import.meta.url),
    "utf8",
  ),
  ogGenerator: readFileSync(
    new URL("../scripts/generate-og-image.ts", import.meta.url),
    "utf8",
  ),
  posthog: readFileSync(new URL("../lib/posthog.ts", import.meta.url), "utf8"),
  posthogProvider: readFileSync(
    new URL("../components/PostHogProvider.tsx", import.meta.url),
    "utf8",
  ),
};

// Les trois documents qui portent leur propre `<html>` : la racine française,
// la racine préfixée et le 404 global.
const rootDocuments = {
  french: readFileSync(new URL("./(fr)/layout.tsx", import.meta.url), "utf8"),
  prefixed: readFileSync(
    new URL("./[lang]/layout.tsx", import.meta.url),
    "utf8",
  ),
  notFound: readFileSync(
    new URL("./global-not-found.tsx", import.meta.url),
    "utf8",
  ),
};

function getDeclarations(selector: string): string {
  const ruleStart = globalsCss.indexOf(`${selector} {`);
  assert.notEqual(ruleStart, -1, `Missing CSS rule: ${selector}`);

  const declarationsStart = globalsCss.indexOf("{", ruleStart) + 1;
  const declarationsEnd = globalsCss.indexOf("}", declarationsStart);
  return globalsCss.slice(declarationsStart, declarationsEnd);
}

describe("landing accessibility contracts", () => {
  it("keeps component geometry unchanged while focused", () => {
    for (const selector of [":focus-visible", ".focus-on-dark:focus-visible"]) {
      assert.doesNotMatch(
        getDeclarations(selector),
        /\bborder-radius\s*:/,
        `${selector} must not override the component border radius`,
      );
    }
  });

  it("keeps ambient gradients valid when oklab interpolation is supported", () => {
    assert.match(globalsCss, /--gradient-interpolation:\s*in oklab;/);
    assert.doesNotMatch(globalsCss, /--gradient-interpolation:\s*in oklab,;/);
    assert.match(
      globalsCss,
      /radial-gradient\(\s*var\(--gradient-interpolation\)\s*62% 11% at -5% 8%,/,
    );
    assert.doesNotMatch(
      globalsCss,
      /at\s+[-\d.%]+\s+[-\d.%]+\s+var\(--gradient-interpolation\)/,
    );
  });

  it("keeps secondary copy readable across the ambient gradient", () => {
    assert.match(globalsCss, /--color-text-secondary:\s*#454744;/);
  });

  it("fades the landscape into the same cream canvas as the reviews", () => {
    assert.match(componentSources.page, /<div className="bg-background">/);
    assert.match(
      getDeclarations(".hero-sky"),
      /var\(--color-background\) 85%\s*\)/,
    );
    assert.doesNotMatch(
      componentSources.hero + componentSources.testimonials,
      /hero-mesh|testimonials-mesh/,
    );
    assert.match(globalsCss, /--color-background:\s*#f7f6f3/);
  });

  it("keeps the light mobile halos on secondary pages without blur", () => {
    const field = getDeclarations(".hero-mesh::after");
    assert.doesNotMatch(field, /filter:\s*blur/);
    assert.match(field, /radial-gradient\([\s\S]*var\(--halo\)/);
    assert.match(field, /opacity:\s*0\.07;/);
    assert.match(
      globalsCss,
      /@media \(max-width: 767px\)[\s\S]*body \{\s*background-image: none;/,
    );
  });

  it("goes straight from the trail to reviews, setup, the creator and signup", () => {
    for (const locale of LOCALES) {
      const dict = CATALOGS[locale];
      const html = renderToStaticMarkup(<Home dict={dict} locale={locale} />);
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

  it("keeps both expenses readable without the year chart", () => {
    assert.equal(FULL_MONTH, 1400);
    for (const [month, left] of [
      [6, 500],
      [11, 200],
    ]) {
      assert.equal(MONTH_AVAILABLE[month], left);
      assert.equal(left + ONE_OFFS[month]!.amount, FULL_MONTH);
    }
    const html = renderToStaticMarkup(<Home dict={frDict} locale="fr" />);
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

  it("keeps all five amounts visible in both trail formats", () => {
    for (const locale of LOCALES) {
      const dict = CATALOGS[locale];
      const html = renderToStaticMarkup(<Home dict={dict} locale={locale} />);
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

  it("tracks the demo in the hero and in the support CTA", () => {
    for (const [source, location] of [
      [componentSources.hero, "hero"],
      [componentSources.finalCta, "final_cta"],
    ] as const) {
      assert.match(
        source,
        new RegExp(
          `data-cta-name="essayer_demo"[\\s\\S]*?data-cta-location="${location}"[\\s\\S]*?data-cta-destination="/welcome"`,
        ),
      );
    }
  });

  it("keeps the hero to one dominant CTA without competing proof", () => {
    assert.match(componentSources.hero, /\btext-center\b/);
    assert.match(componentSources.hero, /\bjustify-center\b/);
    // La citation de Julie vit dans Testimonials. La re-servir ici mettait les
    // mêmes mots deux fois sur la page, et poussait la preuve produit sous la
    // ligne de flottaison d'un portable en 900px de haut.
    assert.doesNotMatch(componentSources.hero, /<blockquote/);
    assert.doesNotMatch(joined(frDict.home.hero), /Julie D\./);
    assert.doesNotMatch(
      joined(frDict.home.hero),
      /dépenses que je ne voyais pas/,
    );
    assert.ok(
      frDict.home.testimonials.items.some((testimonial) =>
        /prévoir nos vacances sur l’année/.test(testimonial.highlight),
      ),
    );
    // The short promise stands on its own: no highlighter, no bold, so the
    // buttons and the picture fit on a phone's first screen.
    assert.doesNotMatch(componentSources.hero, /marker-highlight|<strong/);
    assert.equal(
      frDict.home.hero.headline,
      "Tes grosses dépenses, tu les vois venir.",
    );
    assert.match(
      frDict.home.hero.subhead,
      /budget.*année.*reste à dépenser chaque mois/,
    );
    assert.doesNotMatch(componentSources.hero, /href="#how-it-works"/);
  });

  it("keeps the mountain and clouds flush with the screen edges", () => {
    for (const layer of [".hero-scene", ".hero-clouds"]) {
      assert.doesNotMatch(getDeclarations(layer), /max-width:/);
    }
    assert.doesNotMatch(
      globalsCss,
      /linear-gradient\(90deg, transparent, #000 7%/,
    );
  });

  it("limits native hero parallax to visitors who allow motion", () => {
    assert.doesNotMatch(
      componentSources.mountain,
      /scrollY|style\.translate|addEventListener\("scroll"/,
    );
    assert.match(componentSources.mountain, /IntersectionObserver/);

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
    assert.match(componentSources.hero, /relative overflow-clip/);
  });

  it("keeps covered hero buttons out of the Tab order, not out of reach", () => {
    assert.match(componentSources.hero, /className="hero-cover"/);
    assert.match(componentSources.stickyCta, /skip\(pinned && heroGone\)/);
    assert.match(
      componentSources.stickyCta,
      /setAttribute\("tabindex", "-1"\)[\s\S]*removeAttribute\("tabindex"\)/,
    );
    assert.doesNotMatch(componentSources.stickyCta, /\.inert\b/);
    assert.match(globalsCss, /clip-path: var\(--shield-wide\)/);
    assert.match(globalsCss, /clip-path: var\(--shield-phone\)/);
    // A missing property leaves clip-path at none: the shield then covers the
    // whole picture and the buttons stop taking taps before any scroll.
    assert.match(
      componentSources.mountain,
      /"--shield-wide": trail\.wide\.shield/,
    );
    assert.match(
      componentSources.mountain,
      /"--shield-phone": trail\.phone\.shield/,
    );
  });

  it("keeps the home capsule solid as the mountain passes behind it", () => {
    const html = renderToStaticMarkup(<Home dict={frDict} locale="fr" />);
    const bar = html.match(/<header[^>]*><nav[^>]*>/)?.[0] ?? "";
    assert.match(bar, /rounded-full/);
    assert.match(bar, /bg-surface/);
    assert.doesNotMatch(bar, /scrolled:|backdrop-blur/);
    assert.doesNotMatch(globalsCss, /header\[data-home/);
  });

  it("links to the app preview from both menus and keeps sign-up in the header", () => {
    for (const locale of LOCALES) {
      const html = renderToStaticMarkup(
        <Home dict={CATALOGS[locale]} locale={locale} />,
      );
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

  it("shows the app each visitor signs up to, with localized descriptions, and marks the result", () => {
    const source = componentSources.howItWorks;
    assert.match(
      source,
      /"contents not-ios:hidden">\s*<ThemedImage\s+src="\/screenshots\/ios-accueil\.webp"\s+darkSrc="\/screenshots\/ios-accueil-sombre\.webp"[^/]*className=\{PHONE_FRAME\}/,
    );
    assert.match(
      source,
      /"contents ios:hidden lg:hidden">\s*<ThemedImage\s+src="\/screenshots\/web-accueil-mobile\.webp"\s+darkSrc="\/screenshots\/web-accueil-mobile-sombre\.webp"[^/]*className=\{PHONE_FRAME\}/,
    );
    assert.match(
      source,
      /"relative hidden w-full pb-12 lg:not-ios:block"[\s\S]*web-accueil\.webp[\s\S]*ios-accueil\.webp"\s+darkSrc="\/screenshots\/ios-accueil-sombre\.webp"[^/]*className="absolute /,
    );
    assert.match(
      source,
      /lg:not-ios:grid-cols-\[minmax\(0,26rem\)_minmax\(0,1fr\)\]/,
    );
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
      const html = renderToStaticMarkup(<Home dict={dict} locale={locale} />);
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

  it("keeps the liquid-glass navbar readable over page content", () => {
    assert.match(
      componentSources.header,
      /scrolled:bg-surface\/80 scrolled:shadow-\[0_4px_30px_rgba\(0,0,0,0\.1\)\] scrolled:ring-surface\/60 scrolled:backdrop-blur-\[14px\] scrolled:backdrop-saturate-150/,
    );
    assert.match(
      componentSources.header,
      /bg-surface\/40 px-6 shadow-none ring-1 ring-transparent backdrop-blur-none/,
    );
    assert.match(
      componentSources.header,
      /transition-\[background-color,box-shadow\] duration-500/,
    );
    assert.match(
      componentSources.header,
      /href=\{link\.href\}[\s\S]*?className="[^"]*\btext-text\b[^"]*"/,
    );
  });

  it("drives the scrolled navbar without waiting for hydration", () => {
    assert.match(
      globalsCss,
      /@custom-variant scrolled \(html\[data-scrolled\] &\);/,
    );
    // The sentinel lives in the layout: rendering it again on client navigation
    // would orphan the IntersectionObserver and freeze `data-scrolled`.
    assert.match(componentSources.layout, /id=\{SCROLL_SENTINEL_ID\}/);
    assert.doesNotMatch(componentSources.header, /SCROLL_SENTINEL_ID/);
    assert.match(componentSources.layout, /toggleAttribute\('data-scrolled'/);
    assert.doesNotMatch(componentSources.header, /IntersectionObserver/);
  });

  it("opens a new page at its top despite the CSS smooth scroll", () => {
    // Without the attribute Next.js keeps the smooth scroll during navigation,
    // and Samsung Internet lands on the footer of the new page.
    assert.match(globalsCss, /scroll-behavior: smooth;/);
    assert.match(componentSources.layout, /data-scroll-behavior="smooth"/);
  });

  it("sends iPhone visitors to the App Store from the sign-up buttons", () => {
    // Flagged before first paint, like `data-scrolled`, so no button swaps.
    assert.match(globalsCss, /@custom-variant ios \(html\[data-ios\] &\);/);
    assert.match(
      componentSources.layout,
      /if\(\/iPhone\|iPod\/\.test\(navigator\.userAgent\)\)document\.documentElement\.setAttribute\('data-ios',''\);/,
    );

    const html = renderToStaticMarkup(
      <SignupCta
        locale="en"
        utmContent="hero_commencer"
        ctaName="commencer"
        ctaLocation="hero"
        label="Create my budget for free"
        appStoreLabel={enDict.common.appStoreCta}
      />,
    );
    const [web, appStore] = [...html.matchAll(/<a [^>]*>[^<]*<\/a>/g)].map(
      (match) => match[0],
    );
    assert.match(web, /class="[^"]*\bios:hidden\b/);
    assert.match(web, /href="[^"]*\/signup\?[^"]*lang=en"/);
    assert.match(web, /data-cta-destination="\/signup"/);
    assert.match(appStore, /class="[^"]*\bnot-ios:hidden\b/);
    assert.ok(appStore.includes(`href="${IOS_APP_URL}"`));
    assert.ok(appStore.includes(`data-cta-destination="${IOS_APP_URL}"`));
    assert.match(appStore, /data-cta-name="commencer"/);
    assert.match(appStore, />Download on the App Store</);
  });

  it("leaves the hero to sign-up, with /android a footer link away", () => {
    // The closed test reads as a developer thing to newcomers: Android
    // visitors get the web app from the hero. "keeps the app and assistant
    // links in every language" checks the footer link to /android.
    assert.doesNotMatch(componentSources.hero, /android/i);
    assert.match(componentSources.hero, /<SignupCta/);
    assert.match(componentSources.page, /<Footer[\s\S]*<Platforms /);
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

  it("extends the landing into the iOS safe area without hiding the header", () => {
    assert.match(
      componentSources.metadata,
      /export const rootViewport: Viewport = \{[\s\S]*themeColor: \[[\s\S]*"#eaf6e6"[\s\S]*"#14251d"[\s\S]*\],[\s\S]*viewportFit: "cover"/,
    );
    // Les trois documents racines partagent la même fenêtre. Celui qui
    // l'oublierait ne se trahirait que sur un appareil à encoche.
    for (const [name, source] of Object.entries(rootDocuments)) {
      assert.match(source, /export const viewport = rootViewport;/, name);
    }
    assert.match(
      getDeclarations("html"),
      /background-color:\s*var\(--color-surface-alt\)/,
    );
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
    assert.match(
      getDeclarations(".hero-sky"),
      /padding-top: var\(--intro-top\)/,
    );
    assert.match(
      globalsCss,
      /padding-inline:\s*env\(safe-area-inset-left\)\s+env\(safe-area-inset-right\)/,
    );
    assert.match(
      componentSources.header,
      /left-\[calc\(env\(safe-area-inset-left\)\+0\.625rem\)\][^"]*right-\[calc\(env\(safe-area-inset-right\)\+0\.625rem\)\]/,
    );
    assert.match(
      componentSources.header,
      /pl-\[max\(1rem,env\(safe-area-inset-left\)\)\][^"]*pr-\[max\(1rem,env\(safe-area-inset-right\)\)\]/,
    );
  });

  it("treats section spacing as a shared boundary instead of doubling it", () => {
    assert.match(componentSources.section, /\bpy-10\b/);
    assert.match(componentSources.section, /\blg:py-15\b/);
    assert.match(componentSources.section, /\bscroll-mt-24\b/);
    assert.doesNotMatch(componentSources.section, /\bpy-20\b/);
    assert.doesNotMatch(componentSources.section, /\blg:py-30\b/);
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

  it("keeps the accordion out of the client bundle", () => {
    assert.doesNotMatch(componentSources.accordionItem, /use client/);
    assert.doesNotMatch(componentSources.accordionItem, /useState/);
  });

  it("tracks every CTA through a single delegated listener", () => {
    // Un seul écouteur émet l'évènement. Si une section reposait encore son
    // propre `onClick` de suivi, chaque clic compterait deux fois.
    assert.match(
      componentSources.posthogProvider,
      /closest<HTMLElement>\(\s*"\[data-cta-name\]",?\s*\)/,
    );
    for (const source of [
      componentSources.header,
      componentSources.hero,
      componentSources.finalCta,
      componentSources.platforms,
      componentSources.stickyCta,
    ]) {
      assert.doesNotMatch(source, /trackCTAClick/);
      // `ctaName=` : la section passe par `SignupCta`, qui pose l'attribut.
      assert.match(source, /data-cta-name=|ctaName=/);
    }
  });

  it("propagates each landing locale through every webapp CTA", () => {
    for (const locale of LOCALES) {
      const url = angularUrl("/signup", "test", locale);
      assert.match(url, new RegExp(`[?&]lang=${locale}(?:&|$)`));
      assert.match(url, /[?&]utm_source=landing(?:&|$)/);
    }

    for (const source of [
      componentSources.header,
      componentSources.hero,
      componentSources.finalCta,
      componentSources.platforms,
      componentSources.stickyCta,
      componentSources.support,
    ]) {
      for (const call of source.matchAll(/angularUrl\([\s\S]*?\)/g)) {
        assert.match(call[0], /,\s*(?:locale|DEFAULT_LOCALE)\s*\)$/);
      }
    }
  });

  it("keeps sections that only tracked clicks out of the client bundle", () => {
    // La devise dépend du visiteur, mais elle ne concerne que les nœuds de
    // montant : la frontière client est descendue jusqu'à eux, donc les sections
    // qui les contiennent restent rendues côté serveur.
    for (const source of [
      componentSources.header,
      componentSources.finalCta,
      componentSources.platforms,
      componentSources.hero,
      componentSources.howItWorks,
    ]) {
      assert.doesNotMatch(source, /use client/);
    }
    assert.match(componentSources.stickyCta, /use client/);
  });

  it("keeps the sticky button off the footer after the signup panel scrolls away", () => {
    assert.match(componentSources.stickyCta, /observer\.observe\(footer\)/);
    assert.match(
      componentSources.stickyCta,
      /heroGone && !finalVisible && !footerVisible/,
    );
  });

  it("animates the sticky CTA translation and respects reduced motion", () => {
    assert.match(
      componentSources.stickyCta,
      /transition-\[opacity,translate,visibility\]/,
    );
    assert.match(componentSources.stickyCta, /motion-reduce:transition-none/);
  });

  it("transitions only the properties that change", () => {
    for (const [component, source] of Object.entries(componentSources)) {
      assert.doesNotMatch(
        source,
        /\btransition-all\b/,
        `${component} must not use transition-all`,
      );
    }
  });

  it("uses consistent press feedback and desktop navigation hit areas", () => {
    assert.doesNotMatch(componentSources.button, /active:scale-\[(?:0\.98)\]/);
    assert.doesNotMatch(
      componentSources.header,
      /active:scale-(?:95|\[0\.98\])/,
    );
    assert.match(componentSources.button, /active:scale-\[0\.96\]/);
    assert.match(componentSources.header, /min-h-11/);
  });

  it("keeps long CTAs inside narrow mobile viewports", () => {
    assert.match(componentSources.button, /\bmax-w-full\b/);
    assert.match(componentSources.button, /\bwhitespace-normal\b/);
    assert.match(componentSources.button, /\bsm:whitespace-nowrap\b/);
  });

  it("cross-fades both mobile menu icons without unmounting either icon", () => {
    assert.doesNotMatch(componentSources.header, /mobileMenuOpen \? <X/);
    assert.match(
      componentSources.header,
      /scale-\[0\.25\] opacity-0 blur-\[4px\]/,
    );
    assert.match(
      componentSources.header,
      /transition-\[opacity,filter,scale\]/,
    );
    assert.match(componentSources.header, /group-open:blur-\[4px\]/);
    assert.match(componentSources.header, /group-open:blur-none/);
    // `blur-0` est une classe Tailwind v3 : la v4 ne la génère pas et l'ignore
    // en silence, ce qui laissait la croix floutée une fois le menu ouvert.
    assert.doesNotMatch(componentSources.header, /[\s"]blur-0[\s"]/);
  });

  it("opens the mobile menu without waiting for hydration", () => {
    // `<details>`/`<summary>` associe nativement le bouton à son panneau et
    // annonce l'état ouvert : plus besoin d'`aria-controls` ni d'`aria-expanded`
    // pilotés à la main, et surtout le menu répond avant l'hydratation.
    assert.match(componentSources.header, /<details id=\{MOBILE_NAV_ID\}/);
    assert.match(componentSources.header, /<summary/);
    assert.match(
      componentSources.header,
      /aria-controls=\{MOBILE_NAV_PANEL_ID\}/,
    );
    assert.match(componentSources.header, /id=\{MOBILE_NAV_PANEL_ID\}/);
    assert.doesNotMatch(componentSources.header, /useState/);
    assert.doesNotMatch(componentSources.header, /onClick=\{\(\) => setMobile/);
    // Le panneau ne doit jamais retourner sous le `<nav>` de la barre : celui-ci
    // porte un `backdrop-filter` en état scrollé, ce qui en ferait un bloc
    // conteneur et casserait son `fixed inset-0`.
    assert.match(
      componentSources.header,
      /<\/nav>\s*\n[\s\S]*<details id=\{MOBILE_NAV_ID\}/,
    );
  });

  it("keeps the closed mobile panel out of the render tree", () => {
    assert.match(componentSources.header, /className="group peer"/);
    assert.match(
      componentSources.header,
      /<\/details>[\s\S]*?<nav\s+id=\{MOBILE_NAV_PANEL_ID\}/,
    );
    assert.match(componentSources.header, /\binert\b/);
    assert.match(componentSources.header, /aria-hidden="true"/);
    // Toutes les classes qui suivent se lisent sur le panneau lui-même. Portées
    // par n'importe quel `className` du fichier, elles passaient en le laissant
    // peint au repos — l'état même qui a causé le défaut.
    const panelClasses = componentSources.header.match(
      /<nav\s+id=\{MOBILE_NAV_PANEL_ID\}[^>]*?\sclassName="([^"]*)"/,
    )?.[1];
    assert.ok(panelClasses, "le panneau mobile doit porter un className");
    const panelHas = (token: string) =>
      panelClasses.split(/\s+/).includes(token);

    // The CTA must stay above Safari's expanded toolbar, not at 100vh's
    // larger, toolbar-collapsed edge where its green fills the scroll pocket.
    assert.ok(panelHas("pt-[calc(6rem+env(safe-area-inset-top))]"));
    assert.ok(panelHas("fixed") && panelHas("h-dvh"));
    assert.ok(!panelHas("h-screen"));
    // Replié, le panneau vaut `display: none`. `opacity: 0` le laisserait dans
    // l'arbre de rendu, où Safari 26 lit le fond des éléments fixes pour teinter
    // sa barre du bas : le bouton vert du menu, ancré en bas d'un panneau plein
    // écran, lui donnait son aplat sur toute la landing.
    assert.ok(panelHas("hidden"), "replié, le panneau doit quitter le rendu");
    // `max-lg:` et non `peer-open:` seul : `:is(:where(.peer):is([open])~*)` pèse
    // (0,2,0) contre (0,1,0) pour `lg:hidden`, qui perdrait donc sur un écran
    // large — le panneau resterait ouvert par-dessus la barre de bureau.
    assert.ok(
      panelHas("max-lg:peer-open:flex") && !panelHas("peer-open:flex"),
      "l'ouverture doit être bornée sous le point de rupture desktop",
    );
    assert.ok(panelHas("lg:hidden"));
    // Le fondu, que la bascule de `display` casserait sinon.
    assert.ok(
      panelHas("transition-[opacity,display]") &&
        panelHas("transition-discrete") &&
        panelHas("peer-open:starting:opacity-0"),
      "le fondu doit survivre à la bascule de display",
    );
    assert.ok(
      panelHas("pointer-events-none") &&
        panelHas("peer-open:pointer-events-auto") &&
        panelHas("peer-open:opacity-100"),
    );
    assert.equal(componentSources.header.match(/tabIndex=\{-1\}/g)?.length, 2);
    assert.doesNotMatch(componentSources.header, /\binvisible\b/);
    assert.doesNotMatch(componentSources.header, /\bbackdrop-blur-xl\b/);
    // Delegate to the document in capture mode (`toggle` does not bubble): the
    // Header renders again on client navigation, so an element listener would
    // become orphaned and leave the panel inert.
    assert.match(
      componentSources.layout,
      /panel\.inert=closed[\s\S]*setAttribute\('aria-hidden','true'\)[\s\S]*removeAttribute\('aria-hidden'\)[\s\S]*setAttribute\('tabindex','-1'\)[\s\S]*removeAttribute\('tabindex'\)[\s\S]*document\.addEventListener\('toggle',[\s\S]*\},true\)/,
    );
    assert.doesNotMatch(
      componentSources.layout,
      /nav\.addEventListener|panel\.addEventListener/,
    );
  });

  it("keeps landing analytics isolated from authenticated app identity", () => {
    assert.doesNotMatch(componentSources.posthogProvider, /getDistinctId/);
    assert.doesNotMatch(componentSources.posthogProvider, /ph_did/);
    assert.doesNotMatch(componentSources.posthog, /get_distinct_id/);
    assert.doesNotMatch(
      componentSources.posthog,
      /cross_subdomain_cookie:\s*true/,
    );
    assert.match(
      componentSources.posthog,
      /persistence_name:\s*POSTHOG_PERSISTENCE_NAME/,
    );
    assert.match(componentSources.posthog, /cross_subdomain_cookie:\s*false/);
    assert.match(componentSources.posthog, /Domain=\.pulpe\.app/);
    assert.match(componentSources.posthogProvider, /e\.preventDefault\(\)/);
    assert.match(componentSources.posthogProvider, /e\.button === 0/);
    assert.match(componentSources.posthogProvider, /!e\.metaKey/);
    assert.match(componentSources.posthogProvider, /!e\.ctrlKey/);
    assert.match(componentSources.posthogProvider, /!anchor\.download/);
    assert.match(
      componentSources.posthogProvider,
      /\(!anchor\.target \|\| anchor\.target === "_self"\)/,
    );
    assert.match(
      componentSources.posthogProvider,
      /window\.location\.assign\(href\)/,
    );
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
    const fakeDocument = {
      get cookie() {
        return [...cookies]
          .map(([name, value]) => `${name}=${value}`)
          .join("; ");
      },
      set cookie(value: string) {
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
    assert.doesNotMatch(
      globalsCss,
      /(?:animation|transition)-duration:\s*0\.01ms/,
    );
    // Chaque animation porte sa propre sortie `motion-reduce:`, plutôt qu'un
    // interrupteur global qui couperait aussi les transitions utiles au repère.
    assert.match(
      componentSources.accordionItem,
      /motion-reduce:transition-none/,
    );
    assert.match(componentSources.header, /motion-reduce:transition-none/);
  });

  it("keeps the mobile navigation non-modal and the page scrollable", () => {
    assert.doesNotMatch(componentSources.header, /lockBodyScroll/);
    assert.doesNotMatch(componentSources.header, /aria-modal/);
    assert.doesNotMatch(componentSources.header, /e\.key === ['"]Tab['"]/);
  });

  it("does not force pointer focus when the mobile navigation toggles", () => {
    assert.doesNotMatch(componentSources.header, /focusables\[0\]\?\.focus/);
    assert.doesNotMatch(
      componentSources.header,
      /else if \(wasOpen\.current\)/,
    );
  });

  it("dismisses the mobile navigation without waiting for hydration", () => {
    // Les fermetures automatiques vivent dans le script inline du layout, au
    // même titre que l'ouverture : sinon elles ne répondraient qu'après les
    // 3,2 s d'attente du bundle.
    const script = componentSources.layout;
    assert.match(
      script,
      /window\.addEventListener\('scroll',close,\{passive:true\}\)/,
    );
    assert.match(script, /e\.key!=='Escape'/);
    assert.match(script, /window\.innerWidth>=\$\{DESKTOP_BREAKPOINT_PX\}/);
    assert.match(script, /MOBILE_NAV_PANEL_ID\} a'\)\)close\(\)/);
    // The panel is opaque: without this, Tab goes on to links hidden behind it.
    assert.match(
      script,
      /'focusin'[\s\S]{0,120}!e\.target\.closest\('#\$\{MOBILE_NAV_ID\},#\$\{MOBILE_NAV_PANEL_ID\}'\)\)close\(\)/,
    );
    assert.doesNotMatch(componentSources.header, /addEventListener/);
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

  it("keeps marketing content and product proof visible by default", () => {
    assert.doesNotMatch(componentSources.fadeIn, /IntersectionObserver/);
    assert.doesNotMatch(
      componentSources.fadeIn,
      /js-scroll-hidden|fade-in-view/,
    );
    assert.doesNotMatch(
      globalsCss,
      /feTurbulence|cubic-bezier\(0\.34,\s*1\.56/,
    );
  });

  it("draws the CTA annotation once without hiding its fallback", () => {
    assert.match(componentSources.arrowNote, /IntersectionObserver/);
    assert.match(componentSources.arrowNote, /prefers-reduced-motion: reduce/);
    assert.match(componentSources.arrowNote, /observer\.disconnect\(\)/);
    assert.doesNotMatch(getDeclarations(".arrow-note-label"), /opacity:\s*0/);
    assert.match(
      getDeclarations(".arrow-note-ready .arrow-note-label"),
      /clip-path:\s*inset\(0 100% 0 0\)/,
    );
    assert.doesNotMatch(
      getDeclarations(".arrow-note-path"),
      /stroke-dashoffset:\s*1/,
    );
    assert.match(globalsCss, /\.arrow-note-ready \.arrow-note-label/);
    assert.match(globalsCss, /@media \(prefers-reduced-motion: reduce\)/);
  });

  it("keeps the names and dates of the three testimonials", () => {
    assert.match(componentSources.testimonials, /<blockquote/);
    // Person names are not works: no <cite>, plain styled text instead.
    assert.doesNotMatch(componentSources.testimonials, /<cite/);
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
    assert.doesNotMatch(componentSources.testimonials, /carousel|autoPlay/);
    assert.doesNotMatch(componentSources.testimonials, /background="primary"/);
  });

  it("keeps testimonials flat and editorial with one proof emphasis each", () => {
    const testimonialMarkup = renderToStaticMarkup(
      <Testimonials dict={frDict.home.testimonials} />,
    );

    assert.match(
      globalsCss,
      /\.marker-highlight\s*\{[\s\S]*?background-image:\s*linear-gradient\(/,
    );
    assert.match(globalsCss, /--color-marker-highlight:\s*#c2f3b5/);
    assert.match(globalsCss, /--color-marker-highlight-strong:\s*#aaec96/);
    assert.match(globalsCss, /--color-marker-highlight-proof:\s*#f4df8a/);
    assert.match(
      globalsCss,
      /\.marker-highlight\s*\{[\s\S]*?margin-inline:\s*-0\.1em;[\s\S]*?padding-inline:\s*0\.1em;[\s\S]*?border-radius:\s*0\.12em 0\.08em 0\.1em 0\.06em;[\s\S]*?176\.5deg[\s\S]*?background-size:\s*0% 0\.92em;[\s\S]*?background-position:\s*0 56%;/,
    );
    // Le biais de 3,5deg fait dériver la bande d'environ 19px sur une marque
    // de 300px, alors qu'une marque à 16px ne fait que 15px de haut. Des
    // arrêts trop rentrés laissaient 3px du coin bas-droit sans encre, donc
    // un trait qui décollait du dernier mot. Ne pas les resserrer.
    assert.match(
      globalsCss,
      /\.marker-highlight\s*\{[\s\S]*?transparent 4%,\s*var\(--marker-color\) 5%,\s*var\(--marker-color\) 95%,\s*transparent 96%/,
    );
    assert.match(
      globalsCss,
      /\.marker-highlight-strong\s*\{[\s\S]*?--marker-color:\s*var\(--color-marker-highlight-strong\);/,
    );
    assert.match(
      globalsCss,
      /\.marker-highlight-proof\s*\{[\s\S]*?--marker-color:\s*var\(--color-marker-highlight-proof\);[\s\S]*?color:\s*var\(--color-text\);/,
    );
    // Un seul extrait mis en avant par témoignage, dans les quatre langues :
    // la traduction ne peut ni en ajouter un second ni laisser la marque vide.
    for (const catalog of Object.values(CATALOGS)) {
      assert.equal(catalog.home.testimonials.items.length, 3);
      assert.ok(catalog.home.testimonials.heading.trim().length > 0);
      for (const item of catalog.home.testimonials.items) {
        assert.ok(item.highlight.trim().length > 0);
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
    assert.match(
      componentSources.metadata,
      /card: "summary_large_image"[\s\S]*images: socialImages\(locale, site\.socialImageAlt\)/,
    );
    assert.match(
      componentSources.metadata,
      /url: socialPreviewImage\(locale\),\s*width: 1200,\s*height: 630,\s*alt,/,
    );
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
      assert.ok(CATALOGS[locale].site.socialCard.subhead.trim().length > 0);
      assert.ok(CATALOGS[locale].site.socialImageAlt.trim().length > 0);
    }
    // Le générateur lit le catalogue : plus une phrase française en dur, sinon
    // les trois autres cartes reviendraient au français sans rien casser.
    assert.match(
      componentSources.ogGenerator,
      /for \(const locale of LOCALES\)/,
    );
    assert.match(
      componentSources.ogGenerator,
      /children: dict\.site\.socialCard\.subhead/,
    );
    // La carte montre le tableau de l'année de la page, avec les mêmes
    // chiffres : un partage ne doit pas raconter un autre budget que le site.
    assert.match(componentSources.ogGenerator, /from "@\/lib\/yearPlan"/);
    assert.match(
      componentSources.ogGenerator,
      /const board = dict\.home\.yearBoard/,
    );
    assert.match(
      componentSources.ogGenerator,
      /formatAmount\(MONTH_AVAILABLE\[FEATURED_MONTH\], OG_CURRENCY\)/,
    );
    assert.doesNotMatch(
      componentSources.ogGenerator,
      /Tableau de bord|Mois en cours/,
    );
    assert.doesNotMatch(
      componentSources.ogGenerator,
      /PRODUCT_SCREENSHOT|social-preview-screenshot/,
    );
    assert.match(componentSources.ogGenerator, /socialPreviewFile\(locale\)/);
    assert.match(componentSources.ogGenerator, /process\.exitCode = 1/);
  });

  it("shows the creator behind Pulpe without inventing additional social proof", () => {
    assert.match(componentSources.whyFree, /import Image from "next\/image"/);
    assert.match(componentSources.whyFree, /src="\/maxime-portrait\.webp"/);
    assert.equal(frDict.home.whyFree.portraitAlt, "Maxime, créateur de Pulpe");
    const html = renderToStaticMarkup(<Home dict={frDict} locale="fr" />);
    const story = html.split('id="why-free"')[1].split("</section>")[0];
    assert.match(story, /Maxime.*tableurs.*gratuite.*sans pub ni abonnement/);
    assert.match(
      story,
      /href="https:\/\/github\.com\/neogenz\/pulpe"[^>]*>le code est public<\/a>/,
    );
  });

  it("keeps final conversion copy factual and aligned with metadata", () => {
    assert.doesNotMatch(componentSources.finalCta, /Julie|blockquote/);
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

  it("reuses the landing composition and accordion on the support page", () => {
    assert.match(componentSources.support, /href="#main-content"/);
    assert.match(componentSources.support, /<main id="main-content"/);
    assert.match(componentSources.support, /hero-mesh/);
    assert.match(componentSources.support, /max-w-3xl/);
    assert.match(componentSources.support, /<AccordionItem/);
    assert.match(
      componentSources.support,
      /<FinalCTA\s+dict=\{[^}]+\}[^>]*\/>/,
    );
    assert.doesNotMatch(componentSources.support, /<details|<summary/);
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
    assert.doesNotMatch(componentSources.supportGuide, /<Image|next\/image/);
  });

  it("keeps the app and assistant links in every language", async () => {
    const { Platforms } = await import("../components/sections/Platforms");
    for (const locale of LOCALES) {
      const html = renderToStaticMarkup(
        <Platforms dict={CATALOGS[locale].home.platforms} locale={locale} />,
      );
      assert.ok(html.includes(IOS_APP_URL));
      assert.ok(
        html.includes(
          locale === "fr"
            ? 'href="/android"'
            : 'href="/' + locale + '/android"',
        ),
      );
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
    // The data-sharing notice sits on the guide, in the consent block right
    // before the authorization steps.
    assert.match(
      componentSources.supportAssistant,
      /\{assistant\.dataSharing\}/,
    );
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
    assert.match(componentSources.supportAssistant, /MCP_SERVER_URL/);
    assert.match(
      componentSources.supportAssistant,
      /claude mcp add --transport http pulpe \$\{MCP_SERVER_URL\}/,
    );

    // La route est dans la table, donc le sitemap et les `hreflang` la servent
    // dans les quatre langues sans qu'on les touche.
    assert.ok(ROUTES.includes(ASSISTANT_ROUTE));
    const metadata = await supportAssistantMetadata("fr");
    assert.ok(metadata.openGraph && "type" in metadata.openGraph);
    assert.equal(metadata.openGraph.type, "article");
    assert.equal(metadata.alternates?.canonical, ASSISTANT_ROUTE);
  });

  it("owns the guide social metadata instead of inheriting the homepage", () => {
    assert.match(
      componentSources.pageMetadata,
      /supportGuideMetadata[\s\S]*socialMetadata\(\{[\s\S]*path: alternates\.canonical/,
    );
    assert.match(
      componentSources.metadata,
      /openGraph:\s*\{[\s\S]*type: "article"/,
    );
    assert.match(
      componentSources.metadata,
      /twitter:\s*\{[\s\S]*card: "summary_large_image"/,
    );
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

  it("links the first help journey from support and navigation", () => {
    // « Guides » et « Aide » se marchent dessus pour un visiteur : l'éditorial
    // s'appelle « Conseils budget », l'aide parle de tutoriels.
    assert.match(frDict.support.guidesHeading, /Bien démarrer avec Pulpe/);
    assert.doesNotMatch(frDict.support.guidesHeading, /Guides pour utiliser/);
    assert.equal(frDict.footer.links.support, "FAQ et tutoriels");
    // Chaque hub de conseils n'existe que dans sa langue : son lien se retire
    // des autres footers. `[^}]*` reste dans l'objet du lien, sinon le
    // `onlyIn` d'un lien voisin ferait passer le test.
    assert.match(
      componentSources.footer,
      /id: "guides",\s*href: ADVICE_INDEX_ROUTE,[^}]*onlyIn: "fr"/,
    );
    assert.match(componentSources.footer, /id: "deGuides",[^}]*onlyIn: "de"/);
    assert.match(componentSources.footer, /id: "itGuides",[^}]*onlyIn: "it"/);
    // Les deux tutoriels sont listés depuis leur constante de route : le
    // sitemap et les `hreflang` partent de la même table, donc une carte ne
    // peut plus pointer vers une URL que le site ne sert pas.
    assert.match(
      componentSources.support,
      /\{ href: GUIDE_ROUTE, card: support\.guideCard \}/,
    );
    assert.match(
      componentSources.support,
      /\{ href: ASSISTANT_ROUTE, card: support\.assistantCard \}/,
    );
    // La destination est structurelle et reste dans le code ; seul le libellé
    // change de langue, et les quatre catalogues doivent en fournir un.
    assert.match(
      componentSources.header,
      /\{ id: "support", href: "\/support" \}/,
    );
    assert.match(
      componentSources.footer,
      /\{ id: "support", href: "\/support", internal: true \}/,
    );
    for (const catalog of Object.values(CATALOGS)) {
      assert.ok(catalog.header.nav.support.trim().length > 0);
      assert.ok(catalog.footer.links.support.trim().length > 0);
    }
  });

  it("keeps skip links keyboard-only and moves focus to main content", () => {
    for (const source of [
      componentSources.page,
      componentSources.support,
      componentSources.supportGuide,
      componentSources.supportAssistant,
      componentSources.guidesIndex,
      componentSources.articleLayout,
    ]) {
      const skipLinkClass = source.match(
        /href="#main-content"\s+className="([^"]+)"/,
      )?.[1];

      assert.ok(skipLinkClass, "Skip link classes are missing");
      assert.match(skipLinkClass, /focus-visible:not-sr-only/);
      assert.doesNotMatch(skipLinkClass, /(?:^|\s)focus:/);
      const mainOpenTag = source.match(/<main[^>]*>/)?.[0];
      assert.ok(mainOpenTag, "Main landmark is missing");
      assert.match(mainOpenTag, /id="main-content"/);
      assert.match(mainOpenTag, /tabIndex=\{-1\}/);
      assert.ok(
        source.indexOf('href="#main-content"') < source.indexOf("<Header"),
      );
    }
  });

  it("keeps guides copy free of em and en dashes", () => {
    const copyFiles = [
      "./(fr)/conseils-budget/meilleure-app-budget-suisse/page.tsx",
      "./(fr)/conseils-budget/app-budget-sans-connexion-bancaire/page.tsx",
      "./(fr)/conseils-budget/modele-budget-excel-suisse/page.tsx",
      "./[lang]/budget-ratgeber/page.tsx",
      "./[lang]/budget-ratgeber/[slug]/page.tsx",
      "./[lang]/guida-budget/page.tsx",
      "./[lang]/guida-budget/[slug]/page.tsx",
      "./(fr)/conseils-budget/page.tsx",
      "../components/guides/budgetApps.ts",
      "../components/guides/TemplateArticle.tsx",
      "../components/guides/de/NoBankArticle.tsx",
      "../components/guides/de/BudgetHowToArticle.tsx",
    ].map((path) => readFileSync(new URL(path, import.meta.url), "utf8"));
    for (const source of [
      componentSources.guidesIndex,
      componentSources.guideArticle,
      componentSources.articleLayout,
      ...copyFiles,
    ]) {
      assert.doesNotMatch(source, /—|–/);
    }
  });

  it("keeps audited support details polished on mobile and keyboard", () => {
    assert.match(
      componentSources.accordionItem,
      /focus:outline-none[^"]*focus-visible:ring-2[^"]*focus-visible:ring-inset[^"]*focus-visible:ring-primary/,
    );
    assert.match(componentSources.layout, /<html[^>]*suppressHydrationWarning/);

    const questions = supportFaq(frDict).map((entry) => entry.question);
    assert.equal(questions.length, 9);
    // L'insécable fine devant le `?` est une règle française : les trois autres
    // langues ne la portent pas, et la compter ici évite qu'elle disparaisse
    // d'une question au fil d'une relecture.
    assert.ok(questions.every((question) => question.endsWith("\u202f?")));
    assert.ok(questions.includes("Ça marche en Suisse et en France\u202f?"));
    assert.match(frDict.support.intro, /Si la tienne manque, écris-moi\./);
    assert.doesNotMatch(
      frDict.support.intro,
      /Si la tienne manque, écris-moi directement\./,
    );
  });

  it("keeps the support FAQ factual", () => {
    assert.equal(supportFaq(frDict).length, 9);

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

    assert.match(componentSources.support, /mainEntity: faqs\.map/);
    assert.match(componentSources.support, /text: faq\.plainAnswer/);
    // Aucune traduction ne doit promettre plus que le produit ne tient : le
    // chiffrement est en base, déchiffré côté serveur, jamais de bout en bout.
    for (const catalog of Object.values(CATALOGS)) {
      assert.doesNotMatch(
        joined(catalog.support.faq),
        /bout en bout|end-to-end|Ende-zu-Ende|end to end|punto a punto|zero-knowledge/i,
      );
    }
  });

  it("keeps support links accessible and answer copy canonical", () => {
    assert.match(
      componentSources.support,
      /angularUrl\("\/settings", "faq_delete_account", locale\)/,
    );
    // Le texte nu du JSON-LD est recollé des trois morceaux de la réponse au
    // lieu d'être rédigé une seconde fois : les deux versions ne peuvent plus
    // diverger, et il n'y a plus rien à comparer ici.
    assert.match(
      componentSources.support,
      /plainAnswer: `\$\{entry\.answerBefore\}\$\{entry\.answerLink\}\$\{entry\.answerAfter\}`/,
    );
    assert.match(componentSources.support, /answer: ReactNode;/);
    assert.match(componentSources.support, /answer=\{faq\.answer\}/);
    assert.equal(
      componentSources.support.match(/inline-flex min-h-11 items-center/g)
        ?.length,
      2,
    );
    assert.doesNotMatch(
      componentSources.support,
      /const linkClass\s*=\s*"[^"]*min-h-11/,
    );
    assert.equal(
      componentSources.support.match(/linkedFaq\(faq\./g)?.length,
      4,
    );

    // La destination de chaque lien vit dans le code, son libellé dans le
    // catalogue : une traduction ne peut pas déplacer un lien, et un lien ne
    // peut pas se retrouver sans texte.
    for (const linkedAnswer of [
      {
        key: "trust",
        wiring:
          /linkedFaq\(faq\.trust, \{ href: GITHUB_URL, external: true \}\)/,
        facts: [
          "Tes montants ne sont jamais stockés en clair.",
          "deux clés conservées séparément",
          "code source est public",
        ],
      },
      {
        key: "demo",
        wiring:
          /linkedFaq\(faq\.demo, \{[\s\S]*angularUrl\("\/welcome", "faq_demo", locale\)[\s\S]*\}\)/,
        facts: [
          "mode démo",
          "utiliser Pulpe sans compte",
          "sans saisir tes propres",
        ],
      },
      {
        key: "free",
        wiring:
          /linkedFaq\(faq\.free, \{ href: GITHUB_URL, external: true \}\)/,
        facts: [
          "Pulpe est gratuit, sans publicité ni abonnement.",
          "projet solo",
          "code source est public",
        ],
      },
      {
        key: "deletion",
        wiring:
          /linkedFaq\(faq\.deletion, \{[\s\S]*angularUrl\("\/settings", "faq_delete_account", locale\)[\s\S]*\}\)/,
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
      assert.match(componentSources.support, linkedAnswer.wiring);

      const entry = frDict.support.faq[linkedAnswer.key];
      assert.ok(entry.answerLink.trim().length > 0);
      const text = answerText(entry);
      for (const fact of linkedAnswer.facts) {
        assert.ok(
          text.includes(fact),
          `la réponse « ${linkedAnswer.key} » ne dit plus « ${fact} »`,
        );
      }

      // Les trois autres langues gardent le lien, sans reprendre le français.
      for (const [code, catalog] of Object.entries(CATALOGS)) {
        const translated = catalog.support.faq[linkedAnswer.key];
        assert.ok(
          translated.answerLink.trim().length > 0,
          `${code} : le libellé du lien « ${linkedAnswer.key} » est vide`,
        );
      }
    }
  });

  it("keeps final CTA supporting copy legible over the ambient field", () => {
    assert.match(componentSources.finalCta, /max-w-2xl[^"\n]*text-text\/80/);
    assert.doesNotMatch(
      componentSources.finalCta,
      /max-w-2xl[^"\n]*text-text-secondary/,
    );
  });

  it("keeps enough leading between the final CTA headline lines", () => {
    assert.match(componentSources.finalCta, /leading-\[1\.12\]/);
    assert.doesNotMatch(
      componentSources.finalCta,
      /leading-\[(?:0\.98|1\.05)\]/,
    );
  });

  it("keeps the footer grouped into titled columns with tappable links", () => {
    assert.match(
      componentSources.footer,
      /lg:flex-row lg:items-start lg:justify-between/,
    );
    assert.deepEqual(Object.keys(frDict.footer.groups), [
      "discover",
      "help",
      "legal",
    ]);
    for (const catalog of Object.values(CATALOGS)) {
      for (const title of Object.values(catalog.footer.groups)) {
        assert.ok(title.trim().length > 0);
      }
    }
    assert.match(componentSources.footer, /\{dict\.groups\[group\.id\]\}/);
    assert.match(componentSources.footer, /min-h-11 items-center/);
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
      if (locale === "de") {
        assert.ok(hasComparison);
        assert.ok(hasPremiums);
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

    assert.ok(
      existsSync(new URL("../public/maxime-portrait.webp", import.meta.url)),
    );
  });
});

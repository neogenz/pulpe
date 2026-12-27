import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { angularUrl, CONTACT_EMAIL, GITHUB_URL } from "@/lib/config";
import type { Locale } from "@/lib/i18n";
import {
  DE_COMPARISON_SLUG,
  DE_PREMIUMS_SLUG,
} from "@/components/guides/guides.de";
import {
  ABOUT_ROUTE,
  ADVICE_LABEL_FR,
  ADVICE_INDEX_ROUTE,
  CALCULATOR_LABEL_FR,
  CALCULATOR_ROUTE,
  DE_ADVICE_LABEL,
  DE_ADVICE_SECTION_PATH,
  IT_ADVICE_LABEL,
  IT_ADVICE_SECTION_PATH,
  localizedPath,
  type Route,
} from "@/lib/routes";

// Destination reste ici, seuls les libellés changent de langue. L'ordre des
// groupes et de leurs liens est l'ordre affiché. L'adresse dit la nature du
// lien : `/legal/` mène à l'application, `/` à une page du site, `https:` dehors.
// Un `label` écrit ici est celui d'une page publiée dans une seule langue : le
// lien se retire des autres footers (`onlyIn`), une traduction serait morte.
const FOOTER_GROUPS = [
  {
    id: "discover",
    links: [
      { id: "about", href: ABOUT_ROUTE, label: "À propos", onlyIn: "fr" },
      {
        id: "guides",
        href: ADVICE_INDEX_ROUTE,
        label: ADVICE_LABEL_FR,
        onlyIn: "fr",
      },
      {
        id: "calculator",
        href: CALCULATOR_ROUTE,
        label: CALCULATOR_LABEL_FR,
        onlyIn: "fr",
      },
      {
        id: "deGuides",
        href: DE_ADVICE_SECTION_PATH,
        label: DE_ADVICE_LABEL,
        onlyIn: "de",
      },
      {
        id: "itGuides",
        href: IT_ADVICE_SECTION_PATH,
        label: IT_ADVICE_LABEL,
        onlyIn: "it",
      },
      {
        id: "deComparison",
        href: `${DE_ADVICE_SECTION_PATH}/${DE_COMPARISON_SLUG}`,
        label: "Beste Budget-App Schweiz",
        onlyIn: "de",
      },
      {
        id: "dePremiums",
        href: `${DE_ADVICE_SECTION_PATH}/${DE_PREMIUMS_SLUG}`,
        label: "Krankenkassenprämien budgetieren",
        onlyIn: "de",
      },
      { id: "changelog", href: "/changelog" },
      { id: "source", href: GITHUB_URL },
    ],
  },
  {
    id: "help",
    links: [
      { id: "support", href: "/support" },
      { id: "contact", href: `mailto:${CONTACT_EMAIL}` },
    ],
  },
  {
    id: "legal",
    links: [
      { id: "terms", href: "/legal/cgu" },
      { id: "privacy", href: "/legal/confidentialite" },
    ],
  },
] as const satisfies readonly {
  id: keyof Dictionary["footer"]["groups"];
  links: readonly {
    id: string;
    href: string;
    label?: string;
    onlyIn?: Locale;
  }[];
}[];

const linkClassName =
  "inline-flex min-h-11 items-center rounded-md text-sm text-text-secondary transition-colors duration-200 hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none";

export function Footer({
  children,
  dict,
  language,
  locale,
  route,
}: {
  children?: ReactNode;
  dict: Dictionary["footer"];
  language: Dictionary["language"];
  locale: Locale;
  /** `null` sur une page qui n'existe qu'en français : rien vers quoi basculer. */
  route: Route | null;
}) {
  return (
    <footer className="border-t border-text/10 bg-transparent py-12">
      <Container>
        <div className="flex flex-col gap-10 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-xs">
            <div className="flex items-center gap-2 text-xl font-bold text-text">
              <Image
                src="/icon-64.webp"
                alt=""
                width={32}
                height={32}
                className="size-8"
              />
              <span>Pulpe</span>
            </div>
            <p className="mt-2 text-sm font-medium text-text">{dict.tagline}</p>
          </div>

          <nav
            aria-label={dict.navAriaLabel}
            className={
              children
                ? "grid grid-cols-2 gap-x-5 gap-y-6 hyphens-auto [overflow-wrap:anywhere] md:grid-cols-4 lg:gap-x-7"
                : "grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3 sm:gap-x-12"
            }
          >
            {children}
            {FOOTER_GROUPS.map((group) => (
              <div key={group.id}>
                <h2 className="text-sm font-semibold text-text">
                  {dict.groups[group.id]}
                </h2>
                <ul className="mt-2">
                  {group.links
                    .filter(
                      (link) => !("onlyIn" in link) || link.onlyIn === locale,
                    )
                    .map((link) => {
                      const label =
                        "label" in link ? link.label : dict.links[link.id];
                      // `/legal/` first: it also starts with `/`.
                      const toApp = link.href.startsWith("/legal/");
                      const external = link.href.startsWith("https:");
                      return (
                        <li key={link.id}>
                          {!toApp && link.href.startsWith("/") ? (
                            <Link
                              href={localizedPath(locale, link.href)}
                              className={linkClassName}
                            >
                              {label}
                            </Link>
                          ) : (
                            <a
                              href={
                                toApp
                                  ? angularUrl(
                                      link.href,
                                      `footer_${link.id}`,
                                      locale,
                                    )
                                  : link.href
                              }
                              className={linkClassName}
                              target={external ? "_blank" : undefined}
                              rel={external ? "noopener noreferrer" : undefined}
                            >
                              {label}
                            </a>
                          )}
                        </li>
                      );
                    })}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        {/* Groupe distinct des liens utiles : ces ancres ne mènent pas ailleurs
            dans le site, elles mènent à la même page dans une autre langue. */}
        {route !== null && (
          <div className="mt-6 border-t border-text/10 pt-4">
            <LanguageSwitcher dict={language} locale={locale} route={route} />
          </div>
        )}
      </Container>
    </footer>
  );
}

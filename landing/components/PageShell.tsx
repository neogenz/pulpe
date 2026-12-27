import type { ReactNode } from "react";
import { Footer, Header } from "@/components/sections";
import { getDictionary } from "@/content/dictionary";
import type { Locale } from "@/lib/i18n";
import type { Route } from "@/lib/routes";

/** The frame of every page: skip link, header, main landmark and footer. */
export async function PageShell({
  locale,
  route,
  home,
  mainClassName,
  footerLinks,
  children,
}: {
  locale: Locale;
  /** `null` on a page that exists in one language: nothing to switch to. */
  route: Route | null;
  home?: boolean;
  mainClassName?: string;
  footerLinks?: ReactNode;
  children: ReactNode;
}) {
  const dict = await getDictionary(locale);

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:left-4 focus-visible:top-4 focus-visible:z-[60] focus-visible:rounded-lg focus-visible:bg-primary focus-visible:px-4 focus-visible:py-2 focus-visible:text-on-primary"
      >
        {dict.common.skipToContent}
      </a>

      <Header dict={dict.header} locale={locale} home={home} />

      {/* `StickyCTA` finds the footer as `main + footer`: keep them siblings. */}
      <main id="main-content" tabIndex={-1} className={mainClassName}>
        {children}
      </main>

      <Footer
        dict={dict.footer}
        language={dict.language}
        locale={locale}
        route={route}
      >
        {footerLinks}
      </Footer>
    </>
  );
}

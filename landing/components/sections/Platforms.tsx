import Link from "next/link";
import type { Dictionary } from "@/content/dictionary";
import { angularUrl, IOS_APP_URL } from "@/lib/config";
import type { Locale } from "@/lib/i18n";
import { ANDROID_ROUTE, ASSISTANT_ROUTE, localizedPath } from "@/lib/routes";

const linkStyle =
  "inline-flex min-h-11 items-center rounded-md text-sm text-text-secondary hover:text-primary hover:underline";

export function Platforms({
  dict,
  locale,
}: {
  dict: Dictionary["home"]["platforms"];
  locale: Locale;
}) {
  return (
    <div id="platforms">
      <h2 className="text-sm font-semibold text-text">{dict.heading}</h2>
      <ul className="mt-2">
        <li>
          <a
            href={angularUrl("/welcome", "platforms_ouvrir", locale)}
            className={linkStyle}
            data-cta-name="ouvrir_navigateur"
            data-cta-location="platforms"
            data-cta-destination="/welcome"
          >
            {dict.web}
          </a>
        </li>
        <li>
          <a
            href={IOS_APP_URL}
            className={linkStyle}
            data-cta-name="download_app_store"
            data-cta-location="platforms"
            data-cta-destination={IOS_APP_URL}
          >
            iPhone
          </a>
        </li>
        <li>
          <Link
            href={localizedPath(locale, ANDROID_ROUTE)}
            className={linkStyle}
            data-cta-name="rejoindre_beta_android"
            data-cta-location="platforms"
            data-cta-destination={ANDROID_ROUTE}
          >
            {dict.android}
          </Link>
        </li>
        <li>
          <Link
            href={localizedPath(locale, ASSISTANT_ROUTE)}
            className={linkStyle}
            data-cta-name="decouvrir_assistant"
            data-cta-location="platforms"
            data-cta-destination={ASSISTANT_ROUTE}
          >
            {dict.assistant}
          </Link>
        </li>
      </ul>
    </div>
  );
}

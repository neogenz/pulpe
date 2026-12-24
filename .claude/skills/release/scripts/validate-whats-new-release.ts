#!/usr/bin/env bun

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

type Locale = "fr" | "en" | "de" | "it";
type TranslatedLocale = Exclude<Locale, "fr">;
type IosMode = "none" | "notes" | "silent" | "build" | "skip";
type ChangeItem = { title: string; description: string };
type Changes = {
  features: ChangeItem[];
  fixes: ChangeItem[];
  technical: ChangeItem[];
};
type ReleaseCopy = {
  headline?: string;
  description?: string;
  changes: Changes;
};
type Release = ReleaseCopy & {
  version: string;
  iosVersion?: string;
  iosSilence?: string;
  date: string;
  githubUrl?: string;
  platforms: string[];
  translations?: Partial<Record<TranslatedLocale, ReleaseCopy>>;
};
type SilentWebRelease = { version: string; reason: string };
type WebRelease = {
  version: string;
  features: Record<Locale, readonly string[]>;
};

const locales: readonly Locale[] = ["fr", "en", "de", "it"];
const translatedLocales: readonly TranslatedLocale[] = ["en", "de", "it"];
const iosModes = new Set<IosMode>(["none", "notes", "silent", "build", "skip"]);
const semverPattern = /^\d+\.\d+\.\d+$/;

function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function sameValues(a: readonly string[], b: readonly string[]): boolean {
  return [...a].sort().join("\u0000") === [...b].sort().join("\u0000");
}

function itemKey(item: ChangeItem): string {
  return `${item.title}\u0000${item.description}`;
}

function validateItems(items: readonly ChangeItem[], path: string): void {
  const keys = new Set<string>();
  for (const item of items) {
    invariant(item.title.trim().length > 0, `${path} has an empty title`);
    invariant(
      item.description.trim().length > 0,
      `${path} note "${item.title}" has no description`,
    );
    const key = itemKey(item);
    invariant(!keys.has(key), `${path} contains a duplicate note`);
    keys.add(key);
  }
}

function validateChanges(changes: Changes, path: string): void {
  invariant(changes !== undefined, `${path} is missing`);
  for (const category of ["features", "fixes", "technical"] as const) {
    invariant(
      Array.isArray(changes[category]),
      `${path}.${category} is missing`,
    );
    validateItems(changes[category], `${path}.${category}`);
  }
}

function validateTranslations(release: Release): void {
  invariant(
    release.translations !== undefined,
    `Release ${release.version} is missing localized product copy`,
  );
  invariant(
    sameValues(Object.keys(release.translations), translatedLocales),
    `Release ${release.version} must contain exactly en, de, and it translations`,
  );

  for (const locale of translatedLocales) {
    const copy = release.translations[locale];
    invariant(
      copy !== undefined,
      `Release ${release.version} misses ${locale}`,
    );
    validateChanges(copy.changes, `${release.version}.${locale}.changes`);
    for (const category of ["features", "fixes", "technical"] as const) {
      invariant(
        copy.changes[category].length === release.changes[category].length,
        `Release ${release.version} ${locale}.${category} count differs from French`,
      );
    }
    if (release.headline !== undefined) {
      invariant(
        copy.headline?.trim().length,
        `Release ${release.version} ${locale} headline is missing`,
      );
    }
    if (release.description !== undefined) {
      invariant(
        copy.description?.trim().length,
        `Release ${release.version} ${locale} description is missing`,
      );
    }
  }
}

function validateWebDecision(
  productVersion: string,
  landing: Release | undefined,
  latest: WebRelease,
  silent: SilentWebRelease | null,
): void {
  const isToast = latest.version === productVersion;
  invariant(
    isToast ? silent === null : silent?.version === productVersion,
    `Webapp release ${productVersion} must be either the toast or the silent release`,
  );
  invariant(
    silent === null || silent.reason.trim().length > 0,
    `Silent web release ${productVersion} has no reason`,
  );
  invariant(
    !isToast || landing?.platforms.includes("web"),
    `Webapp toast ${productVersion} has no web scope`,
  );

  invariant(semverPattern.test(latest.version), "Invalid webapp toast SemVer");
  invariant(
    sameValues(Object.keys(latest.features), locales),
    "Webapp toast must contain exactly fr, en, de, and it",
  );
  const counts = locales.map((locale) => {
    const features = latest.features[locale];
    invariant(
      features.every((feature) => feature.trim().length > 0),
      `Webapp toast ${locale} contains an empty item`,
    );
    return features.length;
  });
  invariant(
    counts[0] >= 1 && counts[0] <= 4,
    "Webapp toast must contain 1–4 items",
  );
  invariant(new Set(counts).size === 1, "Webapp toast locale counts differ");
}

async function main(): Promise<void> {
  const [productVersion, rawMode, iosVersion] = process.argv.slice(2);
  invariant(
    productVersion && rawMode,
    "Usage: validate-whats-new-release.ts <product-version> <none|notes|silent|build|skip> [ios-version]",
  );
  invariant(semverPattern.test(productVersion), "Invalid product SemVer");
  invariant(iosModes.has(rawMode as IosMode), `Invalid iOS mode: ${rawMode}`);
  const mode = rawMode as IosMode;
  const shipsIosVersion = mode === "notes" || mode === "silent";
  if (shipsIosVersion || mode === "build") {
    invariant(
      iosVersion && semverPattern.test(iosVersion),
      "A valid iOS SemVer is required",
    );
  }

  const root = process.cwd();
  const productPackage = JSON.parse(
    await readFile(resolve(root, "package.json"), "utf8"),
  ) as { version?: string };
  invariant(
    productPackage.version === productVersion,
    "Root product version mismatch",
  );

  const landing = JSON.parse(
    await readFile(resolve(root, "landing/data/releases.json"), "utf8"),
  ) as Release[];
  const landingMatches = landing.filter(
    ({ version }) => version === productVersion,
  );
  const duplicateVersions = landing.map(({ version }) => version);
  invariant(
    new Set(duplicateVersions).size === duplicateVersions.length,
    "Landing contains duplicate release versions",
  );
  for (const release of landing) {
    invariant(
      isIsoDate(release.date),
      `Release ${release.version} has an invalid date`,
    );
    validateChanges(release.changes, `${release.version}.fr.changes`);
    if (release.translations !== undefined) validateTranslations(release);
  }

  const webModule = await import(
    pathToFileURL(
      resolve(
        root,
        "frontend/projects/webapp/src/app/layout/whats-new/whats-new-releases.ts",
      ),
    ).href
  );
  const latestWeb = webModule.LATEST_RELEASE as WebRelease;
  const silentWeb = webModule.SILENT_RELEASE as SilentWebRelease | null;

  if (mode === "skip") {
    invariant(landingMatches.length === 0, "Skipped release leaked to landing");
    validateWebDecision(productVersion, undefined, latestWeb, silentWeb);
    console.log(`Validated What's New release ${productVersion}: skip`);
    return;
  }

  invariant(landingMatches.length === 1, "Expected one landing release entry");
  const landingRelease = landingMatches[0];
  invariant(
    landingRelease.githubUrl ===
      `https://github.com/neogenz/pulpe/releases/tag/v${productVersion}`,
    "Landing GitHub URL mismatch",
  );
  validateTranslations(landingRelease);
  validateWebDecision(productVersion, landingRelease, latestWeb, silentWeb);

  invariant(
    landingRelease.iosVersion === (shipsIosVersion ? iosVersion : undefined),
    `Landing iOS version does not match the ${mode} mode`,
  );
  invariant(
    (landingRelease.iosSilence !== undefined) === (mode === "silent"),
    `Landing iosSilence does not match the ${mode} mode`,
  );
  if (mode !== "none") {
    const projectYml = await readFile(resolve(root, "ios/project.yml"), "utf8");
    const marketingVersion = projectYml.match(
      /MARKETING_VERSION:\s*["']?(\d+\.\d+\.\d+)/,
    )?.[1];
    invariant(
      marketingVersion === iosVersion,
      "ios/project.yml version mismatch",
    );
  }

  console.log(`Validated What's New release ${productVersion}: ${mode}`);
}

await main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`What's New release validation failed: ${message}`);
  process.exit(1);
});

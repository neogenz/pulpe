import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { releasesForLocale } from "@/components/pages/Changelog";

type Changes = Record<string, { title: string; description: string }[]>;

const releases = JSON.parse(
  readFileSync(new URL("./releases.json", import.meta.url), "utf8"),
) as {
  version: string;
  changes: Changes;
  translations?: Record<string, { changes: Changes }>;
}[];

const TRANSLATED = ["de", "en", "it"] as const;

describe("localized release data", () => {
  it("keeps the complete history on the canonical French page", () => {
    assert.equal(releasesForLocale("fr").length, releases.length);
  });

  for (const locale of TRANSLATED) {
    it(`shows the translated releases, translated, on the ${locale} page`, () => {
      assert.deepEqual(
        releasesForLocale(locale).map(({ version, changes }) => ({
          version,
          changes,
        })),
        releases.flatMap(({ version, translations }) =>
          translations?.[locale]
            ? [{ version, changes: translations[locale].changes }]
            : [],
        ),
      );
    });
  }

  it("translates every release since 0.44.0 into the three languages", () => {
    const first = releases.findIndex(({ version }) => version === "0.44.0");
    assert.ok(first >= 0, "0.44.0 is missing from releases.json");
    for (const { version, translations } of releases.slice(0, first + 1)) {
      assert.deepEqual(
        Object.keys(translations ?? {}).sort(),
        TRANSLATED,
        version,
      );
    }
  });

  it("keeps every translated category complete and aligned with French", () => {
    for (const { version, changes, translations } of releases) {
      for (const translation of Object.values(translations ?? {})) {
        assert.deepEqual(
          Object.keys(translation.changes).sort(),
          Object.keys(changes).sort(),
          version,
        );
        for (const [category, items] of Object.entries(translation.changes)) {
          assert.equal(items.length, changes[category]?.length, version);
          assert.ok(
            items.every(
              ({ title, description }) =>
                title.trim().length > 0 && description.trim().length > 0,
            ),
            version,
          );
        }
      }
    }
  });
});

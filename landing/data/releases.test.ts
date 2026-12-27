import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { releasesForLocale } from "@/components/pages/Changelog";

type Changes = Record<
  string,
  { title: string; description: string; inApp?: string[] }[]
>;
type Copy = { headline?: string; description?: string; changes: Changes };
type Release = Copy & {
  version: string;
  iosVersion?: string;
  iosSilence?: string;
  date: string;
  platforms: string[];
  translations?: Record<string, Copy>;
};

const releases = JSON.parse(
  readFileSync(new URL("./releases.json", import.meta.url), "utf8"),
) as Release[];

/** The releases published since `version`, that one included. */
function releasesSince(version: string): Release[] {
  const first = releases.findIndex((release) => release.version === version);
  assert.ok(first >= 0, `${version} is missing from releases.json`);
  return releases.slice(0, first + 1);
}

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
    for (const { version, translations } of releasesSince("0.44.0")) {
      assert.deepEqual(
        Object.keys(translations ?? {}).sort(),
        TRANSLATED,
        version,
      );
    }
  });

  it("keeps every translated category complete and aligned with French", () => {
    for (const { version, changes, translations } of releases) {
      assert.deepEqual(
        Object.keys(changes).sort(),
        ["features", "fixes", "technical"],
        version,
      );
      for (const translation of Object.values(translations ?? {})) {
        assert.deepEqual(
          Object.keys(translation.changes).sort(),
          Object.keys(changes).sort(),
          version,
        );
        for (const [category, items] of Object.entries(translation.changes)) {
          assert.equal(items.length, changes[category]?.length, version);
        }
      }
    }
  });

  it("gives every note a title and a description in every language", () => {
    for (const { version, changes, translations } of releases) {
      for (const copy of [{ changes }, ...Object.values(translations ?? {})]) {
        for (const { title, description } of Object.values(
          copy.changes,
        ).flat()) {
          assert.ok(title.trim() && description.trim(), version);
        }
      }
    }
  });

  it("translates the headline and the description of a release that has them", () => {
    for (const { version, headline, description, translations } of releases) {
      for (const copy of Object.values(translations ?? {})) {
        assert.ok(headline === undefined || copy.headline?.trim(), version);
        assert.ok(
          description === undefined || copy.description?.trim(),
          version,
        );
      }
    }
  });

  it("never repeats a note inside a category", () => {
    for (const { version, changes, translations } of releases) {
      for (const copy of [{ changes }, ...Object.values(translations ?? {})]) {
        for (const items of Object.values(copy.changes)) {
          const notes = items.map(
            ({ title, description }) => `${title}\n${description}`,
          );
          assert.deepEqual(notes, [...new Set(notes)], version);
        }
      }
    }
  });
});

describe("notes shown in the phone apps after an update", () => {
  const phones = ["ios", "android"];
  const notesFor = (phone: string, { changes }: Release) =>
    Object.values(changes)
      .flat()
      .filter(({ inApp }) => inApp?.includes(phone));

  it("lists each release once", () => {
    const versions = releases.map(({ version }) => version);
    assert.deepEqual(versions, [...new Set(versions)]);
  });

  // The phone feed trusts this file: a note with an unreadable version would show after every update.
  it("gives every release a real date, x.y.z versions and known platforms", () => {
    for (const { version, iosVersion = version, date, platforms } of releases) {
      assert.equal(new Date(date).toJSON(), `${date}T00:00:00.000Z`, version);
      assert.match(version, /^\d+\.\d+\.\d+$/);
      assert.match(iosVersion, /^\d+\.\d+\.\d+$/, version);
      for (const platform of platforms) {
        assert.ok(["web", ...phones].includes(platform), version);
      }
    }
  });

  it("gives every App Store release either iOS notes or a reason for silence", () => {
    for (const release of releases) {
      const { version, iosVersion, iosSilence, platforms } = release;
      const decisions = [
        notesFor("ios", release).length > 0,
        iosSilence !== undefined,
      ].filter(Boolean);
      assert.equal(decisions.length, iosVersion === undefined ? 0 : 1, version);
      assert.ok(iosVersion === undefined || platforms.includes("ios"), version);
      assert.notEqual(iosSilence?.trim(), "", version);
    }
  });

  it("shows a feature or a fix only on a phone the release ships on", () => {
    for (const { version, platforms, changes } of releases) {
      for (const [category, items] of Object.entries(changes)) {
        for (const phone of items.flatMap(({ inApp }) => inApp ?? [])) {
          assert.ok(phones.includes(phone), `${version}: ${phone}`);
          assert.ok(platforms.includes(phone), `${version}: ${phone}`);
          assert.notEqual(category, "technical", version);
        }
      }
    }
  });

  it("keeps the sheet to four notes per phone since 0.37.0", () => {
    for (const release of releasesSince("0.37.0")) {
      for (const phone of phones) {
        assert.ok(notesFor(phone, release).length <= 4, release.version);
      }
    }
  });
});

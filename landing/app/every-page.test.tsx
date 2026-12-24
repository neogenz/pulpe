import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { Metadata } from "next";
import type { ReactElement } from "react";
import { PREFIXED_LOCALES } from "../lib/i18n";
import { renderPage } from "../lib/testing";
import sitemap from "./sitemap";

type Params = Record<string, string>;
type PageModule = {
  default: (props: { params: Promise<Params> }) => Promise<ReactElement>;
  metadata?: Metadata;
  generateMetadata?: (props: { params: Promise<Params> }) => Promise<Metadata>;
  generateStaticParams?: () => Params[];
};

// Every `page.tsx` is found on its own, so a page added tomorrow goes through
// the same checks as the pages of today.
async function renderEveryPage() {
  const pages: { name: string; html: string; metadata: Metadata }[] = [];
  const files = (
    readdirSync(new URL(".", import.meta.url), { recursive: true }) as string[]
  ).filter((file) => file.endsWith("page.tsx"));

  for (const file of files) {
    const page = (await import(`./${file}`)) as PageModule;
    const variants = page.generateStaticParams?.() ?? [
      ...(file.startsWith("[lang]")
        ? PREFIXED_LOCALES.map((lang) => ({ lang }))
        : [{}]),
    ];
    for (const variant of variants) {
      const props = { params: Promise.resolve(variant as Params) };
      try {
        pages.push({
          name: `${file} ${Object.values(variant).join(" ")}`.trim(),
          html: await renderPage(await page.default(props)),
          metadata:
            page.metadata ?? (await page.generateMetadata?.(props)) ?? {},
        });
      } catch (error) {
        // A section that exists in one language only answers `notFound()`.
        const { digest } = error as { digest?: string };
        if (digest !== "NEXT_HTTP_ERROR_FALLBACK;404") throw error;
      }
    }
  }
  return pages;
}

const pages = await renderEveryPage();

describe("every landing page", () => {
  it("renders every page of the sitemap", () => {
    assert.equal(pages.length, sitemap().length);
  });

  it("lets the keyboard skip the header", () => {
    for (const { name, html } of pages) {
      assert.match(html, /<a href="#main-content"[\s\S]*?<header/, name);
      // Visible to keyboard users only: `focus:` would also show it on a click.
      const skip =
        /<a href="#main-content" class="([^"]*)"/.exec(html)?.[1] ?? "";
      assert.match(skip, /focus-visible:not-sr-only/, name);
      assert.doesNotMatch(skip, /(?:^| )focus:/, name);
      const main = /<main\b[^>]*>/.exec(html)?.[0] ?? "";
      assert.match(main, / id="main-content"/, name);
      assert.match(main, / tabindex="-1"/, name);
    }
  });

  it("opens every outline with its only h1 and never skips a level", () => {
    for (const { name, html } of pages) {
      const levels = [...html.matchAll(/<h([1-6])\b/g)].map(([, level]) =>
        Number(level),
      );
      assert.equal(levels.indexOf(1), 0, `${name}: opens with ${levels[0]}`);
      assert.equal(levels.lastIndexOf(1), 0, `${name}: more than one h1`);
      assert.ok(levels.includes(2), `${name}: no h2`);
      levels.reduce((previous, level) => {
        assert.ok(level <= previous + 1, `${name}: h${previous} to h${level}`);
        return level;
      });
    }
  });

  it("keeps guides copy free of em and en dashes", () => {
    const guides = pages.filter(({ name }) =>
      /conseils-budget|budget-ratgeber|guida-budget/.test(name),
    );
    assert.ok(guides.length >= 20, `${guides.length} guide pages`);
    for (const { name, html } of guides) {
      // A dash alone in a table cell means "no value", it is not prose.
      assert.doesNotMatch(html.replaceAll("<td>—</td>", ""), /—|–/, name);
    }
  });

  it("shares each page under its own title and description", () => {
    for (const { name, metadata } of pages) {
      const { title, alternates, openGraph, twitter } = metadata;
      assert.ok(title && openGraph?.title, `${name}: no title to share`);
      assert.equal(twitter?.title, openGraph?.title, name);
      assert.equal(twitter?.description, openGraph?.description, name);
      if (alternates?.languages) continue;
      const translations = [openGraph?.alternateLocale ?? []]
        .flat()
        .filter((code) => code !== "fr_FR");
      assert.deepEqual(translations, [], `${name}: exists in one language`);
    }
  });

  it("keeps a punctuation sign on the same line as its word", () => {
    for (const { name, html } of pages) {
      // Split, because CodeQL refuses a regular expression that strips tags.
      const text = html
        .split("<")
        .filter((part) => !part.startsWith("script"))
        .map((part) => part.slice(part.indexOf(">") + 1))
        .join("");
      const loose = [...text.matchAll(/.{0,30}(?: [:;!?»%]|« ).{0,10}/g)];
      assert.deepEqual(
        loose.map(([excerpt]) => excerpt),
        [],
        `${name}: write a non-breaking space (&nbsp; in JSX, U+00A0 in a string)`,
      );
    }
  });

  it("opens every scrolling block and names every table column", () => {
    for (const { name, html } of pages) {
      for (const [tag] of html.matchAll(
        /<pre\b[^>]*>|<div class="table-scroll"[^>]*>/g,
      )) {
        assert.match(tag, /role="region"/, `${name}: ${tag}`);
        assert.match(tag, /aria-label="[^"]+"/, `${name}: ${tag}`);
        assert.match(tag, /tabindex="0"/, `${name}: ${tag}`);
      }
      assert.doesNotMatch(
        html,
        /(?<!<div class="table-scroll"[^>]*>)<table\b/,
        `${name}: put the table directly in <div className="table-scroll">`,
      );
      assert.doesNotMatch(html, /<th[^>]*><\/th>/, name);
    }
  });

  it("leaves the text typed in the calculator alone and announces the result", () => {
    const page = pages.find(({ name }) => name.includes("calculateur-budget"));
    assert.ok(page);
    // A value set by React rewrites the field while the visitor types: changing
    // 1000 to 2000 left 2. A number field drops the comma of 1200,50.
    assert.doesNotMatch(
      readFileSync(
        new URL(
          "../components/calculator/BudgetCalculator.tsx",
          import.meta.url,
        ),
        "utf8",
      ),
      /\bvalue=\{|type="number"/,
    );
    assert.match(page.html, /<div role="status"><p[^>]*>Disponible/);
    // Without a bounded column, the added lines overflow a 320 px screen.
    assert.match(page.html, /class="grid grid-cols-1 /);
  });

  it("never gives an element two classes that contradict each other", () => {
    // `cn()` only joins classes. Between `hidden` and `inline-flex`, or `px-2` and
    // `px-4`, the order of the stylesheet decides, not the caller. A variant such
    // as `max-sm:px-2` or `not-android:hidden` always wins.
    const families = [
      /^(hidden|contents|inline|(inline-)?(block|flex|grid))$/,
      /^text-(xs|sm|base|lg|\d?xl)$/,
      /^font-(normal|medium|semibold|bold|extrabold)$/,
      /^rounded(-\w+|-\[.+)?$/,
      /^px-/,
      /^py-/,
      /^min-h-/,
    ];
    for (const { name, html } of pages) {
      for (const [, classes] of html.matchAll(/ class="([^"]+)"/g)) {
        const names = classes.split(/\s+/);
        for (const family of families) {
          const rivals = names.filter((entry) => family.test(entry));
          assert.ok(rivals.length < 2, `${name}: ${rivals} in "${classes}"`);
        }
      }
    }
  });
});

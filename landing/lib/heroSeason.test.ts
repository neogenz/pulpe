import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { currentSeason, HERO_TRAILS, labelSpots, seasonOf } from "./heroSeason";

test("each month shows the picture of its season", () => {
  const seasons = Array.from({ length: 12 }, (_, month) => seasonOf(month));
  assert.deepEqual(seasons, [
    "hiver",
    "hiver",
    "printemps",
    "printemps",
    "printemps",
    "ete",
    "ete",
    "ete",
    "automne",
    "automne",
    "automne",
    "hiver",
  ]);
});

// The page renders in UTC: at 23:30 UTC on November 30th it is already half past
// midnight on December 1st in Valais, and the hero must already be in winter.
test("the season follows Swiss time, not the server's", () => {
  assert.equal(currentSeason(new Date("2026-11-30T23:30:00Z")), "hiver");
  assert.equal(currentSeason(new Date("2026-11-30T22:30:00Z")), "automne");
});

test("the start, July and December labels stand on the measured path", () => {
  for (const season of ["hiver", "printemps", "ete", "automne"] as const) {
    for (const format of ["wide", "phone"] as const) {
      const spots = labelSpots(season, format);
      const [width, height] = format === "wide" ? [1536, 864] : [864, 1536];
      assert.equal(spots.length, 3);
      // Labels light up in the order of the year as the line reaches them.
      const shares = HERO_TRAILS[season][format].labels;
      assert.ok(shares.every((at, i) => at > (shares[i - 1] ?? -1) && at <= 1));
      for (const spot of spots) {
        const near = HERO_TRAILS[season][format].centreline.some(
          ([x, y]) =>
            Math.hypot(
              (spot.x / 100) * width - x,
              (spot.y / 100) * height - y,
            ) < 4,
        );
        assert.ok(near, `${season} ${format} ${spot.at}`);
      }
      assert.equal(HERO_TRAILS[season][format].ink.match(/M/g)?.length, 1);
    }
  }
});

test("each trail rounds the two painted bends", () => {
  // These landmarks come from the illustrations, independently of the SVG.
  const bends = [
    ["hiver", "wide", [181, 773], [1376, 708]],
    ["hiver", "phone", [114, 1336], [812, 1196]],
    ["printemps", "wide", [175, 775], [1372, 714]],
    ["printemps", "phone", [109, 1336], [821, 1197]],
    ["ete", "wide", [177, 776], [1374, 711]],
    ["ete", "phone", [91, 1330], [812, 1195]],
    ["automne", "wide", [179, 769], [1377, 712]],
    ["automne", "phone", [106, 1332], [816, 1192]],
  ] as const;
  for (const [season, format, ...points] of bends) {
    const { centreline } = HERO_TRAILS[season][format];
    for (const [x, y] of points) {
      assert.ok(
        centreline.some(([a, b]) => Math.hypot(a - x, b - y) < 6),
        `${season} ${format} bend at ${x},${y}`,
      );
    }
  }
});

test("the phone trail keeps heading right from July past the signpost", () => {
  for (const { phone } of Object.values(HERO_TRAILS)) {
    const crossing = phone.centreline.filter(
      ([x, y]) => x >= 280 && x <= 620 && y >= 1230 && y <= 1290,
    );
    assert.ok(crossing.some(([x]) => x >= 540 && x <= 568));
    assert.ok(crossing.every(([x], i) => !i || x > crossing[i - 1][0]));
  }
});

test("each reveal stays within a single WebKit dash", () => {
  // On the long polylines WebKit restarted the dash at vertices 128 and 256.
  for (const { phone, wide } of Object.values(HERO_TRAILS)) {
    for (const trail of [phone, wide]) {
      assert.ok(trail.centreline.length <= 128);
    }
  }
});

// The hero buttons stop taking taps where this outline covers them, so it must
// match the picture: on the phone, its highest point is the summit the clouds
// already line up on.
test("the tap shield follows the painted mountains", () => {
  for (const season of ["hiver", "printemps", "ete", "automne"] as const) {
    const { pm, wide, phone } = HERO_TRAILS[season];
    for (const { shield } of [wide, phone]) {
      assert.match(
        shield,
        /^polygon\(0\.00% [\d.]+%, .*, 100% 100%, 0 100%\)$/,
      );
    }
    const tops = [...phone.shield.matchAll(/% ([\d.]+)%/g)].map(([, y]) =>
      Number(y),
    );
    assert.ok(Math.abs(Math.min(...tops) / 100 - pm) < 0.005, season);
  }
});

// A webp with an alpha channel starts with a VP8X chunk: its flags carry the
// alpha bit and the canvas size follows, each side stored minus one.
function webpCanvas(file: string) {
  const bytes = readFileSync(
    new URL(`../public/hero/${file}.webp`, import.meta.url),
  );
  assert.equal(bytes.toString("ascii", 12, 16), "VP8X", file);
  return {
    alpha: (bytes[20] & 0x10) !== 0,
    width: bytes.readUIntLE(24, 3) + 1,
    height: bytes.readUIntLE(27, 3) + 1,
  };
}

// The night pictures reuse the measures of the day ones, so they must keep the
// same canvas and the cut-out sky.
test("each season has a night picture with the day canvas and a cut-out sky", () => {
  for (const season of ["hiver", "printemps", "ete", "automne"] as const) {
    for (const format of ["desktop", "mobile"] as const) {
      const day = webpCanvas(`${season}-${format}`);
      const night = webpCanvas(`${season}-${format}-nuit`);
      assert.deepEqual(night, day, `${season} ${format}`);
      assert.ok(night.alpha, `${season} ${format}`);
      readFileSync(
        new URL(
          `../public/hero/${season}-${format}-nuit.avif`,
          import.meta.url,
        ),
      );
    }
  }
});

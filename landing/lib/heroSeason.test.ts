import assert from "node:assert/strict";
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
      // On the phone the line stops behind the grass crest, then starts again.
      const pieces = HERO_TRAILS[season][format].ink.match(/M/g)?.length;
      assert.equal(pieces, format === "phone" ? 2 : 1);
    }
  }
});

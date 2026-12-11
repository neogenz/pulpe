import assert from "node:assert/strict";
import { test } from "node:test";
import { currentSeason, HERO_TRAILS, labelSpots, seasonOf } from "./heroSeason";

test("chaque mois montre l'image de sa saison", () => {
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

// Le rendu tourne en UTC : le 30 novembre à 23h30 UTC, il est déjà minuit et
// demi le 1er décembre en Valais, et le hero doit déjà être en hiver.
test("la saison suit l'heure suisse, pas celle du serveur", () => {
  assert.equal(currentSeason(new Date("2026-11-30T23:30:00Z")), "hiver");
  assert.equal(currentSeason(new Date("2026-11-30T22:30:00Z")), "automne");
});

test("les étiquettes tombent sur le chemin mesuré, sauf août sur téléphone", () => {
  for (const season of ["hiver", "printemps", "ete", "automne"] as const) {
    for (const format of ["wide", "phone"] as const) {
      const spots = labelSpots(season, format);
      const [width, height] = format === "wide" ? [1536, 864] : [864, 1536];
      assert.equal(spots.length, 4);
      assert.equal(spots[2] === null, format === "phone");
      // Labels light up in the order of the year as the line reaches them.
      const shares = HERO_TRAILS[season][format].labels.filter(
        (at) => at !== null,
      );
      assert.ok(shares.every((at, i) => at > (shares[i - 1] ?? -1) && at <= 1));
      for (const spot of spots) {
        if (!spot) continue;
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

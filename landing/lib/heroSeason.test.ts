import assert from "node:assert/strict";
import { test } from "node:test";
import { currentSeason, HERO_TRAILS, seasonOf, trailPath } from "./heroSeason";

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

test("chaque saison a un chemin pour les deux formats d'image", () => {
  for (const season of ["hiver", "printemps", "ete", "automne"] as const) {
    const path = trailPath(HERO_TRAILS[season].d);
    assert.match(path, /^M\d+,\d+ C/);
    assert.ok(HERO_TRAILS[season].m.length > 100);
  }
});

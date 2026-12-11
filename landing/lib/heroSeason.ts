import trails from "./heroTrails.json";

// The trail drawn on each hero illustration, point by point in the picture's own
// pixels: `d` on the wide picture (1536×864), `m` on the phone one (864×1536).
// They were traced on the drawn path of each picture, so a new picture needs new
// points. `pm` is the height of the Matterhorn's summit as a share of the phone
// picture, which the clouds line up on.
export const HERO_TRAILS = trails;

export type Season = keyof typeof trails;

// December to February is winter, March to May spring, and so on.
export function seasonOf(month: number): Season {
  if (month === 11 || month < 2) return "hiver";
  if (month < 5) return "printemps";
  if (month < 8) return "ete";
  return "automne";
}

// The month is read in Switzerland's timezone, not the server's: the page is
// rendered in UTC, where December 1st starts an hour after it does in Valais.
export function currentSeason(now = new Date()): Season {
  const month = new Intl.DateTimeFormat("en", {
    month: "numeric",
    timeZone: "Europe/Zurich",
  }).format(now);
  return seasonOf(Number(month) - 1);
}

// A smooth curve through the points (Catmull-Rom turned into cubic Béziers), so
// the line follows the drawn path without corners between two points. Control
// points keep one decimal: a tenth of a picture pixel is invisible, and full
// precision tripled the weight of the page's HTML.
export function trailPath(points: readonly (readonly number[])[]): string {
  const at = (n: number) => Math.round(n * 10) / 10;
  let d = `M${points[0]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i - 1] ?? points[i];
    const b = points[i];
    const c = points[i + 1];
    const e = points[i + 2] ?? c;
    d += ` C${at(b[0] + (c[0] - a[0]) / 6)} ${at(b[1] + (c[1] - a[1]) / 6)} ${at(c[0] - (e[0] - b[0]) / 6)} ${at(c[1] - (e[1] - b[1]) / 6)} ${c}`;
  }
  return d;
}

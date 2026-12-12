import measures from "./heroTrails.json";

// The painted path of each hero illustration, measured on its colour, in the
// picture's own pixels: `wide` on the 1536×864 picture, `phone` on the 864×1536
// one, so a new picture needs new measures. `centreline` runs from the bottom of
// the picture to December, `labels` are where the start chip, July and December
// stand as shares of its length, and `ink` is the outline of the green line
// drawn on it, thinner in the distance. On phones `foreground` hides the line
// behind the signpost. `shield` is the outline of the painted mountains, read
// where the cut-out sky turns opaque: what lies under it takes the taps meant
// for the hero buttons behind the picture. The clouds line up with `pm`, the
// height of the summit as a share of the phone picture.
type Format = {
  centreline: [number, number][];
  labels: number[];
  shield: string;
  ink: string;
};
export type Season = keyof typeof measures;
export const HERO_TRAILS = measures as Record<
  Season,
  { pm: number; wide: Format; phone: Format & { foreground: string } }
>;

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

const SIZES = {
  wide: [1536, 864],
  phone: [864, 1536],
} as const;

export type HeroFormat = keyof typeof SIZES;

// Where each label stands on the picture, in percent of its size, found by
// walking that share of the path's length along its centreline.
export function labelSpots(season: Season, format: HeroFormat) {
  const { centreline, labels } = HERO_TRAILS[season][format];
  const [width, height] = SIZES[format];
  const steps = centreline
    .slice(1)
    .map((point, i) =>
      Math.hypot(point[0] - centreline[i][0], point[1] - centreline[i][1]),
    );
  const length = steps.reduce((sum, step) => sum + step, 0);
  return labels.map((share) => {
    let left = share * length;
    let i = 0;
    while (i < steps.length - 1 && left > steps[i]) left -= steps[i++];
    const t = Math.min(left / steps[i], 1);
    const [ax, ay] = centreline[i];
    const [bx, by] = centreline[i + 1];
    return {
      at: share,
      x: ((ax + (bx - ax) * t) / width) * 100,
      y: ((ay + (by - ay) * t) / height) * 100,
    };
  });
}

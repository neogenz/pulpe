// The sample month drawn by the social preview image, `scripts/generate-og-image.ts`.
// The page hero no longer uses it (it shows the year board from `lib/yearPlan.ts`);
// it stays a plain module because the OG script runs under `tsx`, outside Next,
// where importing a component would pull in `next/image` that nothing resolves.
export const HERO_AVAILABLE = 926;
export const HERO_SPENT = 3374;
export const HERO_BUDGET = 4300;

// La part remplie de la barre, arrondie ici une seule fois : la page l'anime et
// l'aperçu la fige, mais aucun des deux ne doit refaire la division de tête.
export const HERO_SPENT_PERCENT = Math.round((HERO_SPENT / HERO_BUDGET) * 100);

// `ticks` est la ligne qui se coche pendant l'animation de la page. L'aperçu
// social est une image fixe : il la montre déjà cochée, donc tout ce qui n'est
// pas `unchecked` y est rendu coché.
//
// Le libellé n'est pas ici : il change de langue, et ces trois lignes sont des
// montants. Les deux surfaces le lisent dans `dashboard.previsions` du
// catalogue, à cette clé.
export const HERO_PREVISIONS = [
  { id: "rent", amount: 1200, state: "checked" },
  { id: "insurance", amount: 25, state: "ticks" },
  { id: "electricity", amount: 85, state: "unchecked" },
] as const;

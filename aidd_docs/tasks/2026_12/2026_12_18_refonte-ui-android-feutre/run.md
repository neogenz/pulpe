# Run: Refonte de l'interface Android, direction « feutre hybride »

## Run 1

- Head: `befdb951c`
- Left: Maestro jamais lancé (non installé sur ce Mac, rien installé) : aucun des six parcours n'a tourné, la CI `android-e2e.yml` les lancera sur la PR ; le job `workspace` et la CI Android n'ont jamais tourné sur cette branche ; rien n'est poussé. Écarts contre les planches listés dans `evidence/phase-11/verdicts.md`. Onboarding en anglais et en italien relevé jusqu'au prénom seulement. TalkBack lu par l'arbre d'accessibilité, non écouté. `origin/main` était déjà dans la branche (0 commit de retard).

| Task | Validation | Result |
| ---- | ---------- | ------ |
| 11.1 | Patrimoine, feuilles et écrans sans planche parcourus sur l'émulateur ; `grep -rn "HeroZone" android/src` | Plus de carte blanche de héros ; seule occurrence : le garde-fou `direction-rules.spec.ts` ; commit `3670bc758` liste les écrans |
| 11.2 | Neuf paires sous `evidence/phase-11/` ; `pnpm exec jest src/core/ui/theme.spec.ts` | Paires prises, écarts corrigés (centimes, courbe, aire, segment) ; contrastes des jetons vérifiés dans les deux thèmes |
| 11.3 | Texte 1.3 et 2.0, allemand, anglais, italien, animations à 0, arbre d'accessibilité par uiautomator | Corrections faites, restes listés dans `verdicts.md` ; cibles de 48 dp mesurées (126 px) |
| 11.4 | `grep -rn "Manrope\|F2F1EC" android/src android/assets android/app.json android/DESIGN.md` | Aucune ligne |
| 11.5 | `ls evidence/apres \| wc -l` | 12 captures, build final |
| 11.6 | `pnpm quality` (racine), `pnpm deps:check`, `pnpm build:android`, `cd android && pnpm test` | exit 0 ; 19 tâches sur 19 ; aucune dépendance circulaire ; exit 0 ; 288 suites, 2395 tests, couverture 76.54 / 77 / 68.44 / 77.25 |

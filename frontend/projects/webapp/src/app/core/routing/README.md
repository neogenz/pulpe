# Page titles

A route gets its title from `title: PAGE_TITLES.X` (a translation key). `PulpeTitleStrategy` translates it and sets the tab title to `Title • Pulpe`.

- A heading that repeats a fixed route title uses the same key: `{{ 'pageTitle.budget' | transloco }}`.
- A title that comes from data is set with `inject(PulpeTitleStrategy).setTitle(name)`, which keeps the suffix.

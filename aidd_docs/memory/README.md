# memory/ - Project Memory

Structured context the AI assistant reads so it does not rediscover the project each time.

## How it loads

Nothing here loads on its own. The files at the root of `memory/` are linked, one by one, in the "Memory Management" section of [`CLAUDE.md`](../../CLAUDE.md), and a session opens the ones its task needs. That list is kept by hand: add the link when you add a file. `internal/` and `external/` are read only when relevant.

## How to maintain it

- One file per concern (architecture, database, vcs, ...).
- Capture the macro and the non-derivable. Point to the code, do not copy it.
- Keep each file small, well under 200 lines.
- Update a file when the underlying reality changes.
- Current state only. Never personal notes or future TODOs.

## Subdirectories

- `internal/`: AIDD workflow traces (the capability profile, audit notes, learn captures).
- `external/`: external references the project pulls in (specs, design docs).

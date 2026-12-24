# Project AI Docs

Structured context the AI assistant reads to work on this project, so it does not rediscover the codebase each session. AIDD generates this folder and keeps it in sync.

## What lives here

- `memory/`: the project memory bank. See [`memory/README.md`](memory/README.md).
- `tasks/`: specs, plans, and run summaries, created as work happens.

`CLAUDE.md` (and its `AGENTS.md` symlink) lists the memory files as plain links, so a session opens the ones its task needs instead of loading them all. The list is kept by hand: adding or removing a file under `memory/` means updating it there.

## The framework

AIDD ships skills, agents, rules, and generators as a plugin marketplace. For the full catalog, the install guide, and the end-to-end workflow, see the framework docs: <https://github.com/ai-driven-dev/framework>.

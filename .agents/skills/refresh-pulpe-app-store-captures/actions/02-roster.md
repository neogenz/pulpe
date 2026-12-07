# 02 - Roster

Add, refresh one, or remove a capture from the roster.

## Input

The user's explicit request naming a PNG and, for an addition, its navigation.

## Process

1. To refresh everything, run with no include flags; only existing PNG names are captured.
2. To refresh one existing screen, pass `--only <filename.png>`; the filename must already belong to the folder roster.
3. To add a screen, add its stable route to `references/routes.json`, then run with `--include <filename.png>`. After the first successful capture, the file joins all future refreshes automatically.
4. To remove a screen, delete only the requested PNG. Optionally remove its stale catalog route; absence from the folder is already authoritative.
5. For an unknown existing PNG, stop. Register its route from the user's explicit navigation request; never infer or silently skip it.

## Output

An updated roster, captured with [01 - Refresh](01-refresh.md).

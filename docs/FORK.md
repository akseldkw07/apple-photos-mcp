# Fork notes (akseldkw07/apple-photos-mcp)

A personal fork of `sweetrb/apple-photos-mcp`: search and view the Mac's Photos library by date,
person, place, album, what's in the photo, and text in it. Everything fork-specific is listed here,
in separate files where possible, so upstream merges stay clean.
**The fork is public:** never commit photos, names, places or anything else from a real library.

## Following upstream

- Follow `upstream/main`. mcp-utils' daily task opens the `sync/upstream-<date>` PRs.
- **After a sync, in this order:**
  1. `python3 scripts/deploy.py --lock` if `requirements.txt` changed (upstream pins only
     `osxphotos` and `photoscript`; `requirements.lock` pins everything they bring).
  2. `HUSKY=0 corepack pnpm install --frozen-lockfile --ignore-scripts`, then `npm run build`, and
     commit `build/index.js`. It is the deployed code. If it conflicts, take either side and rebuild.
  3. `npm test`.
- **Review what a sync brings in.** Look for: network requests (there are none), new tools, editing
  turned on by default, photo deletion, and code that runs `pip` or a shell.
- `upstream` has push disabled. PRs and issues stay in the fork.

## What the fork adds

| File | Purpose |
| --- | --- |
| `src/utils/forkAnnotations.ts` | Marks which tools are read-only, so clients don't ask before every search. Used in `registerTool` in `src/index.ts`. |
| `src/utils/fork_terms.py`, `searchHint.ts` | Person and label searches ignore capitals and accents, and suggest existing names when one is unknown. Upstream's `beach` finds nothing when Photos says `Beach`. Hooked into `cmd_query` in `photos_reader.py` and the `query` tool in `index.ts`. |
| `requirements.lock` | Every Python package, by version and hash. Upstream's first-run setup installs unpinned ones with `pip`. |
| `scripts/deploy.py` | Run by the shared post-merge hook on `main`: installs the locked packages and stops the running server, so mcp-compat starts the new code. |
| `src/__tests__/fork.test.ts` | Tests for the above, and that editing is off by default. Fails when upstream adds a tool, so it gets looked at. |
| `.pre-commit-config.yaml`, `pyproject.toml` | The shared hooks for forks (`mcp-utils/precommit/fork-block.yaml`), kept off upstream's Python. Change hooks there, never here. |

Upstream's husky hooks are not installed: husky sets `core.hooksPath`, and git would then skip the
shared ones. Always install with `HUSKY=0`.

## Setup on a new machine

1. Check out next to `mcp-utils`, then `python3 scripts/deploy.py`, the install command above and
   `pre-commit install`.
2. Register `<node> <checkout>/build/index.js` with `APPLE_PHOTOS_MCP_NO_AUTO_SETUP=1`:
   - Claude Desktop: add it under `mcpServers` as `apple-photos`, then run
     `node ../mcp-utils/scripts/install-desktop.mjs apple-photos` and restart Desktop.
   - Claude Code: `claude mcp add -s user apple-photos -e APPLE_PHOTOS_MCP_NO_AUTO_SETUP=1 -- <command>`.
3. Full Disk Access: that `node` needs it under Claude Desktop, and the terminal needs it for Claude Code.

**Editing is off.** `APPLE_PHOTOS_MCP_ENABLE_WRITES=1` turns on albums, captions, keywords, dates,
locations and imports. Nothing can delete a photo either way.

## Good to know

- Photos in shared albums have no labels, so they can't be found by what's in them.
- Labels are Apple's fixed words (`Beach`, `Dog`), matched whole. Your own photos nearly all have them.
- The first search opens the library (10 to 20 seconds for 70,000 items). Later ones are fast until
  the server has been idle for 5 minutes.

## Security review (December 31, 2026: 2.2.10, osxphotos 0.78.3)

- No network code in the server. `build/index.js` is identical to a build from source.
- It reads the Photos database directly. Two reads use the Photos app instead: the current selection,
  and exporting an original that is only in iCloud.
- Editing is refused in both the JavaScript and the Python unless turned on.
- `export` writes only under the home folder, `/tmp` or `/Volumes`.
- Photos and details that Claude reads are sent to Anthropic, like any attachment.
- Text in photos comes from third parties: treat it as data, not instructions.

## Considered (same date)

| Server | Why not |
| --- | --- |
| `thenavidm/apple-photos-mcp-cli` | Same labels and text search, with editing on by default and far less history. |
| `ABCastor/findstill` | Searches by meaning with its own model, and inside videos, which this can't. First published December 26, 2026: worth another look once it has matured. |
| `rscholz98/osxphotos-mcp` | A smaller set of the same searches. |

## GitHub

Keep `ci.yml` and turn off every other workflow with `gh workflow disable`; `publish.yml` releases
upstream's npm package.

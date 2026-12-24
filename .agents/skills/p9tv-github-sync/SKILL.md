---
name: p9tv-github-sync
description: Automated GitHub verification, secret protection, commit, and fast-forward push runbook for all future p9tv updates on p9x5h3/P9tv.
---

# P9TV Automated GitHub Sync

Use this workflow after completing any update in `p9tv`:

1. Inspect changes with `git status` and `git diff --stat`.
2. Ensure no sensitive files (`.env.local`, keystores, tokens, passwords) are staged and run `npm run check:secrets`.
3. Verify `npm test` and `npm run build` pass cleanly.
4. Run `node scripts/sync-github.mjs --message "<clear commit message>"` (requires `BypassSandbox: true` only for `git fetch`/`git push` network access) to commit and fast-forward push to `https://github.com/p9x5h3/P9tv.git` (`main`).
5. Never run `--force`, never delete branches, and report immediately if GitHub auth expired so the user can reconnect in `Plugins → GitHub → Accounts`.

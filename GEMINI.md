# P9TV Workspace Instructions (Always Active)

Whenever completing changes or new features in `p9tv`:

1. Detect all modified and new files with `git status` and review changes carefully so unrelated files are never overwritten.
2. Confirm `.gitignore` excludes `.env.local`, Firebase Admin/Service Account JSONs, Android keystores (`keystore.properties`, `*.keystore`, `*.jks`), `server-data/`, and build artifacts (`dist/`, `release/`, `website/live-app/`, `website/downloads/`).
3. Run `npm run check:secrets`, `npm test`, and `npm run build` cleanly — never commit or push failing builds or unfinished work.
4. Run `npm run sync:github -- -m "<type>(<scope>): <clear summary>"` (or stage, commit, and `git push origin main` using the Antigravity GitHub CLI credential helper if needed) so changes are synced automatically to `https://github.com/p9x5h3/P9tv` while keeping full commit history.
5. Never force-push (`--force`/`-f`), never delete branches or recreate the repo, never commit API keys/passwords/tokens, ask before major breaking changes, and ask the user to reconnect GitHub (`Plugins → GitHub → Accounts`) if authentication expires.

# P9TV Automated GitHub Synchronization & Safety Rules

This repository is permanently connected to `https://github.com/p9x5h3/P9tv.git` (`main` branch).
All AI assistants and developers working in this workspace MUST follow this workflow for every future update:

1. **Automatically Sync Completed Changes:** Whenever a user request finishes changing or adding features in `p9tv`, after verifying everything compiles and passes tests cleanly, review all modified and newly created files (`git status`), verify zero secrets are included, commit with a clear descriptive commit message, and push cleanly to `origin main`.
2. **Never Push Broken or Unfinished Work:** `npm test` and `npm run build` (`tsc && vite build && node scripts/generate-ota.mjs`) MUST pass before any commit/push. You can run `node scripts/sync-github.mjs -m "<clear descriptive message>"` (or `npm run sync:github -- -m "..."`) which enforces `.gitignore`, secret scanning, `npm test`, `npm run build`, and safe non-force fast-forward push.
3. **Preserve History & Branches:**
   - Never delete or recreate the `p9x5h3/P9tv` repository.
   - Never run `git push --force`, `git push -f`, or delete remote/local branches.
   - Never overwrite unrelated existing files or changes.
4. **Zero Secrets in Git:**
   - Never commit `.env`, `.env.local`, `.env.*.local`, `server-data/`, `android/keystore.properties`, `*.keystore`, `*.jks`, `*service-account*.json`, `*firebase-adminsdk*.json`, API keys, passwords, or tokens.
   - Always confirm `.gitignore` keeps sensitive files ignored (`npm run check:secrets`).
5. **Major Changes & Auth Expiration:**
   - Ask the user for explicit approval before major breaking changes (e.g., destructive refactors, changing Firebase project ID, removing features, or schema resets).
   - If `git fetch` / `git push` fails due to expired or missing GitHub authentication (`401`/`403`/credential failure), stop and tell the user to reconnect GitHub in Antigravity (`Plugins → GitHub → Accounts`).
6. **Spark Free Tier Guard:** Keep Firebase strictly on the free Spark plan — never enable billing or Blaze-only services.

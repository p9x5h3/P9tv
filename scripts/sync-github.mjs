import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const EXPECTED_REMOTE = 'https://github.com/p9x5h3/P9tv.git';
const REQUIRED_IGNORES = [
  '.env',
  '.env.local',
  '.env.*.local',
  'server-data/',
  'android/keystore.properties',
  'android/app/*.keystore',
  'android/app/*.jks',
  '*service-account*.json',
  '*firebase-adminsdk*.json',
];

const BLOCKED_TRACKED_PATTERNS = [
  /(^|\/)\.env($|\.)/i,
  /^server-data\//i,
  /keystore\.properties$/i,
  /\.(keystore|jks|pem|p12|pfx|key)$/i,
  /service[-_]?account.*\.json$/i,
  /firebase[-_]?adminsdk.*\.json$/i,
];

// Exempt only the literal unit-test fixture strings inside src/__tests__/authAndSecurity.test.ts
const ALLOWED_TEST_FIXTURE_PATH = 'src/__tests__/authAndSecurity.test.ts';
const TEST_FAKE_API_KEY = ['AIzaSy', 'TestPublicWebKeyOnly123456'].join('');
const TEST_FAKE_PRIVATE_KEY = ['-----BEGIN', ' PRIVATE ', 'KEY-----'].join('');

const SECRET_CONTENT_PATTERNS = [
  { name: 'Google/Firebase API Key (AIza...)', regex: /AIza[0-9A-Za-z_-]{25,}/g },
  { name: 'GitHub PAT (ghp_/gho_/github_pat_)', regex: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/g },
  {
    name: 'Private Key Block',
    regex: new RegExp(
      ['-----BEGIN\\s+(?:RSA\\s+|EC\\s+|OPENSSH\\s+|PGP\\s+)?PRIVATE\\s+KEY', '-----'].join(''),
      'g'
    ),
  },
  {
    name: 'Firebase Admin Service Account JSON',
    regex: new RegExp(['"type"\\s*:\\s*"service_', 'account"'].join(''), 'g'),
  },
  { name: 'TMDB v3 API Key Assignment', regex: /tmdbApiKey\s*:\s*['"][0-9a-f]{32}['"]/gi },
];

const args = process.argv.slice(2);
const checkOnly = args.includes('--check-only');
const dryRun = args.includes('--dry-run');
const msgIndex = args.findIndex((a) => a === '--message' || a === '-m');
const customMessage = msgIndex >= 0 ? String(args[msgIndex + 1] || '').trim() : '';

function run(cmd, cmdArgs, opts = {}) {
  const res = spawnSync(cmd, cmdArgs, {
    cwd: process.cwd(),
    encoding: 'utf8',
    shell: false,
    ...opts,
  });
  return res;
}

function fail(msg) {
  console.error(`\n[P9TV GitHub Sync BLOCKED] ${msg}\n`);
  process.exit(1);
}

// 1. Verify .gitignore protections
if (!fs.existsSync('.gitignore')) {
  fail('.gitignore is missing!');
}
const gitignoreLines = fs
  .readFileSync('.gitignore', 'utf8')
  .split(/\r?\n/)
  .map((l) => l.trim());
for (const entry of REQUIRED_IGNORES) {
  if (!gitignoreLines.includes(entry)) {
    fail(`.gitignore is missing mandatory protection rule: "${entry}"`);
  }
}

// Keep !.env.example allowed so template remains documented while .env.local stays ignored
if (fs.existsSync('.env.local')) {
  const ignoredCheck = run('git', ['check-ignore', '-q', '.env.local']);
  if (ignoredCheck.status !== 0) {
    fail('.env.local is NOT ignored by Git! Aborting to protect Firebase keys.');
  }
}

// 2. Verify repository state, remote & branch (never detached, never force push)
const branchRes = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
if (branchRes.status !== 0) {
  fail('Not inside an initialized Git repository.');
}
const branch = branchRes.stdout.trim();
if (branch !== 'main') {
  fail(`Expected branch "main", found "${branch}". Switch cleanly to main before syncing.`);
}

const remoteRes = run('git', ['remote', 'get-url', 'origin']);
if (remoteRes.status !== 0) {
  fail(`Remote "origin" is missing. Expected ${EXPECTED_REMOTE}`);
}
const actualRemote = remoteRes.stdout.trim().replace(/\/+$/, '');
if (actualRemote.toLowerCase() !== EXPECTED_REMOTE.toLowerCase()) {
  fail(`Remote origin mismatch: "${actualRemote}". Expected "${EXPECTED_REMOTE}".`);
}

// Abort if unmerged conflicts exist
const unmergedRes = run('git', ['diff', '--name-only', '--diff-filter=U']);
if (unmergedRes.stdout.trim()) {
  fail(`Unresolved merge conflicts detected:\n${unmergedRes.stdout.trim()}`);
}

// 3. Gather candidate tracked + untracked non-ignored files & scan for secrets BEFORE staging/pushing
const candidateRes = run('git', [
  'ls-files',
  '--cached',
  '--others',
  '--exclude-standard',
]);
if (candidateRes.status !== 0) {
  fail('Failed to list candidate repository files.');
}
const candidateFiles = candidateRes.stdout
  .split(/\r?\n/)
  .map((f) => f.trim())
  .filter(Boolean);

for (const relPath of candidateFiles) {
  if (relPath === '.env.example') continue;
  for (const pat of BLOCKED_TRACKED_PATTERNS) {
    if (pat.test(relPath)) {
      fail(`Sensitive path would be tracked by Git: "${relPath}". Check .gitignore!`);
    }
  }

  const fullPath = path.resolve(process.cwd(), relPath);
  if (!fs.existsSync(fullPath)) continue;
  const stat = fs.statSync(fullPath);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) continue;

  const buf = fs.readFileSync(fullPath);
  if (buf.includes(0)) continue; // skip binary assets (icons, gradle wrapper jar, etc.)
  const text = buf.toString('utf8');

  for (const rule of SECRET_CONTENT_PATTERNS) {
    const matches = text.match(rule.regex);
    if (!matches) continue;
    if (relPath === ALLOWED_TEST_FIXTURE_PATH) {
      const nonFixture = matches.filter(
        (m) => m !== TEST_FAKE_API_KEY && !m.includes(TEST_FAKE_PRIVATE_KEY)
      );
      if (nonFixture.length === 0) continue;
    }
    fail(`Detected ${rule.name} inside "${relPath}". Remove secrets before syncing to GitHub.`);
  }
}

console.log(`[OK] Secret & .gitignore check passed (${candidateFiles.length} trackable files scanned).`);
if (checkOnly) {
  process.exit(0);
}

// 4. Verify tests & production build succeed (never push broken or untested code)
console.log('[Step 1/4] Running npm test...');
const testRun = spawnSync('npm', ['test'], { stdio: 'inherit', shell: true });
if (testRun.status !== 0) {
  fail('Unit tests failed. Fix tests before syncing to GitHub.');
}

console.log('[Step 2/4] Running npm run build...');
const buildRun = spawnSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true });
if (buildRun.status !== 0) {
  fail('Production build failed. Fix build errors before syncing to GitHub.');
}

// 5. Inspect changed & newly created files
const statusRes = run('git', ['status', '--porcelain']);
const changedLines = statusRes.stdout
  .split(/\r?\n/)
  .map((l) => l.trimEnd())
  .filter(Boolean);

if (changedLines.length === 0) {
  console.log('[OK] Working tree is clean — nothing new to commit.');
  process.exit(0);
}

console.log(`[Step 3/4] Staging ${changedLines.length} changed/new file(s)...`);
if (!dryRun) {
  const addRes = run('git', ['add', '-A']);
  if (addRes.status !== 0) {
    fail(`git add failed: ${addRes.stderr}`);
  }
}

// Double-check staged paths after git add
const stagedRes = run('git', dryRun ? ['status', '--short'] : ['diff', '--cached', '--name-only']);
const stagedPaths = stagedRes.stdout
  .split(/\r?\n/)
  .map((s) => s.trim())
  .filter(Boolean);

for (const p of stagedPaths) {
  const cleanP = dryRun ? p.slice(3).trim() : p;
  if (cleanP !== '.env.example' && BLOCKED_TRACKED_PATTERNS.some((pat) => pat.test(cleanP))) {
    if (!dryRun) run('git', ['reset', 'HEAD', '--', cleanP]);
    fail(`Blocked sensitive file from staging: ${cleanP}`);
  }
}

const summaryNames = stagedPaths
  .slice(0, 5)
  .map((p) => path.basename(dryRun ? p.slice(3).trim() : p))
  .join(', ');
const commitMessage =
  customMessage ||
  `chore(p9tv): update ${stagedPaths.length} file${stagedPaths.length === 1 ? '' : 's'} (${summaryNames}${
    stagedPaths.length > 5 ? ', ...' : ''
  })`;

if (dryRun) {
  console.log(`[Dry Run] Would commit: "${commitMessage}" and push cleanly to origin/main.`);
  process.exit(0);
}

const commitRes = run('git', ['commit', '-m', commitMessage]);
if (commitRes.status !== 0) {
  fail(`git commit failed:\n${commitRes.stdout}\n${commitRes.stderr}`);
}

// 6. Verify remote fast-forward safety & push cleanly (NEVER force push)
console.log('[Step 4/4] Pushing commit to GitHub (origin/main)...');
const ghCmdPath = path.join(
  process.env.USERPROFILE || '',
  '.gemini',
  'antigravity',
  'bin',
  'gh.cmd'
);

const gitCredentialArgs = fs.existsSync(ghCmdPath)
  ? ['-c', `credential.helper=!"${ghCmdPath.replace(/\\/g, '/')}" auth git-credential`]
  : [];

const fetchRes = run('git', [...gitCredentialArgs, 'fetch', 'origin', 'main']);
if (fetchRes.status !== 0) {
  const errOut = `${fetchRes.stdout}\n${fetchRes.stderr}`;
  if (/401|403|Authentication failed|could not read Username/i.test(errOut)) {
    fail(
      'GitHub authentication expired or missing. Reconnect GitHub in Antigravity (Plugins → GitHub → Accounts) and retry.'
    );
  }
  fail(`git fetch origin main failed:\n${errOut}`);
}

const behindCountRes = run('git', ['rev-list', '--count', 'HEAD..origin/main']);
const behindCount = Number(behindCountRes.stdout.trim() || 0);
if (behindCount > 0) {
  const rebaseRes = run('git', ['rebase', 'origin/main']);
  if (rebaseRes.status !== 0) {
    run('git', ['rebase', '--abort']);
    fail(
      'Remote main has conflicting commits that could not rebase automatically. Resolve conflicts manually without force-pushing.'
    );
  }
}

try {
  execFileSync('git', [...gitCredentialArgs, 'push', 'origin', 'main'], {
    stdio: 'inherit',
  });
} catch {
  fail(
    'git push origin main failed. If GitHub authentication expired, reconnect GitHub in Antigravity (Plugins → GitHub → Accounts) or check network access.'
  );
}

console.log('[OK] Successfully synced changes to https://github.com/p9x5h3/P9tv (main).');

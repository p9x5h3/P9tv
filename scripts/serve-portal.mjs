import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const rootDir = path.join(process.cwd(), 'website');
const repoRoot = process.cwd();
const dataDir = path.join(repoRoot, 'server-data');
const accountsFile = path.join(dataDir, 'accounts.json');
const port = Number(process.env.PORT || 8090);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.apk': 'application/vnd.android.package-archive',
  '.exe': 'application/octet-stream',
};

const SIMPLE_ALIASES = {
  'p9tv-phone.apk': 'downloads/P9TV-Android-Phone.apk',
  'p9tv-tv.apk': 'downloads/P9TV-Android-TV.apk',
  'p9tv-windows-setup.exe': 'downloads/P9TV-1.0.0-Windows-Setup.exe',
  'p9tv-windows-portable.exe': 'downloads/P9TV-1.0.0-Windows-Portable.exe',
  'readme': 'readme.html',
};

function ensureAccountsStore() {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(accountsFile)) {
    fs.writeFileSync(accountsFile, JSON.stringify({ accounts: [] }, null, 2));
  }
}

function readAccounts() {
  ensureAccountsStore();
  try {
    const raw = fs.readFileSync(accountsFile, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.accounts) ? parsed.accounts : [];
  } catch {
    return [];
  }
}

function writeAccounts(accounts) {
  ensureAccountsStore();
  const tmpFile = `${accountsFile}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify({ accounts }, null, 2));
  fs.renameSync(tmpFile, accountsFile);
}

function sha256HexNode(input) {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function verifyPasswordNode(password, expectedHash, salt) {
  let digest = sha256HexNode(`${salt}:${password}:p9tv-v1`);
  for (let i = 0; i < 12; i += 1) {
    digest = sha256HexNode(`${digest}:${salt}:${i}`);
  }
  return digest === expectedHash;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function findAccount(accounts, identifier) {
  const clean = String(identifier || '').trim().toLowerCase();
  return accounts.find(
    (a) =>
      String(a.email || '').toLowerCase() === clean ||
      String(a.username || '').toLowerCase() === clean
  );
}

async function handleApi(req, res, reqPath) {
  if (reqPath === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
    const accounts = readAccounts();
    return sendJson(res, 200, {
      ok: true,
      service: 'p9tv-sync-server',
      accountsCount: accounts.length,
    });
  }

  if (reqPath === '/api/auth/signup' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const incoming = body.account;
    const allowMigrate = Boolean(body.allowMigrate);
    if (!incoming || !incoming.email || !incoming.username || !incoming.passwordHash) {
      return sendJson(res, 400, { ok: false, error: 'Missing required account fields.' });
    }

    const accounts = readAccounts();
    const byEmail = findAccount(accounts, incoming.email);
    const byUsername = findAccount(accounts, incoming.username);

    if (byEmail || byUsername) {
      const existing = byEmail || byUsername;
      if (allowMigrate && existing.passwordHash === incoming.passwordHash) {
        return sendJson(res, 200, { ok: true, account: existing });
      }
      return sendJson(res, 409, {
        ok: false,
        error: byEmail
          ? 'An account with this email already exists on the sync server.'
          : 'That username is already taken on the sync server.',
      });
    }

    const stored = { ...incoming, syncedAt: Date.now() };
    accounts.push(stored);
    writeAccounts(accounts);
    return sendJson(res, 200, { ok: true, account: stored });
  }

  if (reqPath === '/api/auth/login' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const identifier = String(body.identifier || '').trim();
    const password = String(body.password || '');
    if (!identifier || !password) {
      return sendJson(res, 400, { ok: false, error: 'Enter your email/username and password.' });
    }

    const accounts = readAccounts();
    const account = findAccount(accounts, identifier);
    if (!account) {
      return sendJson(res, 404, {
        ok: false,
        error: 'No account found with that email or username on the sync server.',
      });
    }

    if (!verifyPasswordNode(password, account.passwordHash, account.passwordSalt)) {
      return sendJson(res, 401, { ok: false, error: 'Invalid password.' });
    }

    return sendJson(res, 200, { ok: true, account });
  }

  if (reqPath === '/api/account/sync' && (req.method === 'PUT' || req.method === 'POST')) {
    const body = await readJsonBody(req);
    const incoming = body.account;
    if (!incoming || !incoming.email || !incoming.passwordHash) {
      return sendJson(res, 400, { ok: false, error: 'Invalid account sync payload.' });
    }

    const accounts = readAccounts();
    const idx = accounts.findIndex(
      (a) =>
        a.id === incoming.id ||
        String(a.email || '').toLowerCase() === String(incoming.email).toLowerCase()
    );

    if (idx === -1) {
      const created = { ...incoming, syncedAt: Date.now() };
      accounts.push(created);
      writeAccounts(accounts);
      return sendJson(res, 200, { ok: true, account: created });
    }

    const existing = accounts[idx];
    if (existing.passwordHash !== incoming.passwordHash) {
      return sendJson(res, 403, { ok: false, error: 'Account credentials mismatch during sync.' });
    }

    const updated = {
      ...existing,
      ...incoming,
      syncedAt: Date.now(),
    };
    accounts[idx] = updated;
    writeAccounts(accounts);
    return sendJson(res, 200, { ok: true, account: updated });
  }

  if (reqPath === '/api/account/pull' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const passwordHash = String(body.passwordHash || '');
    const accounts = readAccounts();
    const account = findAccount(accounts, email);
    if (!account) {
      return sendJson(res, 404, { ok: false, error: 'Account not found on sync server.' });
    }
    if (account.passwordHash !== passwordHash) {
      return sendJson(res, 403, { ok: false, error: 'Invalid sync session.' });
    }
    return sendJson(res, 200, { ok: true, account });
  }

  if (reqPath === '/api/account/update-credentials' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const accountId = String(body.accountId || '').trim();
    const currentEmail = String(body.currentEmail || '').trim().toLowerCase();
    const newEmail = String(body.newEmail || '').trim().toLowerCase();
    const newUsername = String(body.newUsername || '').trim();
    const password = String(body.password || '');

    if (!password) {
      return sendJson(res, 400, { ok: false, error: 'Password is required.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(newEmail)) {
      return sendJson(res, 400, { ok: false, error: 'Enter a valid email address.' });
    }
    if (newUsername.length < 3) {
      return sendJson(res, 400, {
        ok: false,
        error: 'Username must be at least 3 characters.',
      });
    }

    const accounts = readAccounts();
    const idx = accounts.findIndex(
      (a) => a.id === accountId || String(a.email || '').toLowerCase() === currentEmail
    );
    if (idx === -1) {
      return sendJson(res, 404, { ok: false, error: 'Account not found on sync server.' });
    }

    const target = accounts[idx];
    if (!verifyPasswordNode(password, target.passwordHash, target.passwordSalt)) {
      return sendJson(res, 401, { ok: false, error: 'Incorrect password.' });
    }

    const conflict = accounts.find(
      (a, i) =>
        i !== idx &&
        (String(a.email || '').toLowerCase() === newEmail ||
          String(a.username || '').toLowerCase() === newUsername.toLowerCase())
    );
    if (conflict) {
      const emailTaken = String(conflict.email || '').toLowerCase() === newEmail;
      return sendJson(res, 409, {
        ok: false,
        error: emailTaken
          ? 'Another account already uses that email.'
          : 'Another account already uses that username.',
      });
    }

    const updated = {
      ...target,
      email: newEmail,
      username: newUsername,
      settings: {
        ...target.settings,
        account: {
          ...target.settings?.account,
          handle: String(body.newHandle || target.settings?.account?.handle || `@${newUsername}`),
        },
      },
      syncedAt: Date.now(),
    };
    accounts[idx] = updated;
    writeAccounts(accounts);
    return sendJson(res, 200, { ok: true, account: updated });
  }

  if (reqPath === '/api/account/delete' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const accountId = String(body.accountId || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!password) {
      return sendJson(res, 400, { ok: false, error: 'Enter your password to delete account.' });
    }

    const accounts = readAccounts();
    const idx = accounts.findIndex(
      (a) => a.id === accountId || String(a.email || '').toLowerCase() === email
    );
    if (idx === -1) {
      return sendJson(res, 404, { ok: false, error: 'Account not found on sync server.' });
    }

    const target = accounts[idx];
    if (!verifyPasswordNode(password, target.passwordHash, target.passwordSalt)) {
      return sendJson(res, 401, { ok: false, error: 'Incorrect password.' });
    }

    accounts.splice(idx, 1);
    writeAccounts(accounts);
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { ok: false, error: 'Unknown API endpoint.' });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqPath = (req.url || '/').split('?')[0];

  if (reqPath.startsWith('/api/')) {
    try {
      await handleApi(req, res, reqPath);
    } catch (err) {
      sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
    return;
  }

  // Serve root README.md cleanly
  if (reqPath.toLowerCase() === '/readme.md') {
    const readmePath = path.join(repoRoot, 'README.md');
    fs.stat(readmePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404);
        res.end('README.md not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME_TYPES['.md'],
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
      });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(readmePath).pipe(res);
    });
    return;
  }

  let rel = reqPath === '/' ? 'index.html' : decodeURIComponent(reqPath).replace(/^\/+/, '');
  if (SIMPLE_ALIASES[rel.toLowerCase()]) {
    rel = SIMPLE_ALIASES[rel.toLowerCase()];
  }

  const safePath = path.resolve(rootDir, rel);
  if (!safePath.startsWith(rootDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(safePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.json' || ext === '.html' ? 'no-store' : 'public, max-age=60',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(safePath).pipe(res);
  });
});

ensureAccountsStore();

server.listen(port, '0.0.0.0', () => {
  console.log(`P9TV Download, Sync & OTA Server listening on http://0.0.0.0:${port}`);
});

const { app, BrowserWindow, shell, ipcMain } = require('electron');
const crypto = require('crypto');
const dns = require('dns');
const fs = require('fs');
const http = require('http');
const https = require('https');
const net = require('net');
const path = require('path');

const isDev = !app.isPackaged;
let mainWindow = null;
let pendingDeepLinkUrl = null;

function extractDeepLinkFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  return argv.find((a) => typeof a === 'string' && a.startsWith('p9tv://')) || null;
}

const initialDeepLink = extractDeepLinkFromArgv(process.argv);
if (initialDeepLink) {
  pendingDeepLinkUrl = initialDeepLink;
}

if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('p9tv', process.execPath, [path.resolve(process.argv[1])]);
  }
} else {
  app.setAsDefaultProtocolClient('p9tv');
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const url = extractDeepLinkFromArgv(argv);
    if (url) {
      pendingDeepLinkUrl = url;
      if (mainWindow) {
        mainWindow.webContents.send('p9tv:deep-link', url);
      }
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function getBundledBuildNumber() {
  try {
    const p = path.join(__dirname, '../dist/bundled-version.json');
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      return Number(parsed.build) || 0;
    }
  } catch {
    // ignore
  }
  return 0;
}

function getOtaPaths() {
  const userDir = app.getPath('userData');
  return {
    otaDir: path.join(userDir, 'ota-dist'),
    stagingDir: path.join(userDir, 'ota-staging'),
    otaIndex: path.join(userDir, 'ota-dist', 'index.html'),
    otaMeta: path.join(userDir, 'ota-dist', 'ota-meta.json'),
  };
}

function resolveStartHtmlFile() {
  const bundledIndex = path.join(__dirname, '../dist/index.html');
  const { otaIndex, otaMeta } = getOtaPaths();
  try {
    if (fs.existsSync(otaIndex) && fs.existsSync(otaMeta)) {
      const meta = JSON.parse(fs.readFileSync(otaMeta, 'utf8'));
      if (Number(meta.build) >= getBundledBuildNumber()) {
        return otaIndex;
      }
    }
  } catch {
    // fallback to bundled
  }
  return bundledIndex;
}

function fetchBuffer(targetUrl, redirectsLeft = 5, onProgress = null) {
  return new Promise((resolve, reject) => {
    const lib = targetUrl.startsWith('https://') ? https : http;
    const req = lib.get(
      targetUrl,
      {
        timeout: 30000,
        headers: {
          'User-Agent': 'P9TV-Desktop-Updater/1.0',
          Accept: 'application/vnd.github+json, application/json, */*',
        },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          if (redirectsLeft <= 0) {
            reject(new Error('Too many redirects'));
            return;
          }
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          fetchBuffer(nextUrl, redirectsLeft - 1, onProgress).then(resolve, reject);
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const total = Number(res.headers['content-length'] || 0);
        let received = 0;
        const chunks = [];
        res.on('data', (c) => {
          chunks.push(c);
          received += c.length;
          if (onProgress && total > 0) {
            onProgress(Math.min(99, Math.round((received * 100) / total)));
          }
        });
        res.on('end', () => {
          if (onProgress) onProgress(100);
          resolve(Buffer.concat(chunks));
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', reject);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#09090B',
    title: 'P9TV',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (isDev && process.env.P9TV_DEV_URL) {
    mainWindow.loadURL(process.env.P9TV_DEV_URL);
  } else {
    mainWindow.loadFile(resolveStartHtmlFile());
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('p9tv:consume-deep-link', () => {
  const url = pendingDeepLinkUrl || '';
  pendingDeepLinkUrl = null;
  return url;
});

ipcMain.handle('p9tv:toggle-fullscreen', () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('p9tv:set-fullscreen', (_evt, flag) => {
  if (!mainWindow) return false;
  mainWindow.setFullScreen(Boolean(flag));
  return mainWindow.isFullScreen();
});

ipcMain.handle('p9tv:is-fullscreen', () => {
  if (!mainWindow) return false;
  return mainWindow.isFullScreen();
});

ipcMain.handle('p9tv:get-platform-info', () => {
  const { otaMeta } = getOtaPaths();
  let activeBuild = getBundledBuildNumber();
  let usingOta = false;
  try {
    if (fs.existsSync(otaMeta)) {
      const m = JSON.parse(fs.readFileSync(otaMeta, 'utf8'));
      if (Number(m.build) >= activeBuild) {
        activeBuild = Number(m.build);
        usingOta = true;
      }
    }
  } catch {
    // ignore
  }
  return {
    platform: process.platform,
    arch: process.arch,
    isElectron: true,
    isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
    version: app.getVersion(),
    activeBuild,
    usingOta,
  };
});

ipcMain.handle('p9tv:fetch-version-json', async (_evt, endpointUrl) => {
  const clean = String(endpointUrl || '').trim();
  if (!clean) throw new Error('Missing GitHub Releases API URL');
  const buf = await fetchBuffer(clean);
  return buf.toString('utf8');
});

ipcMain.handle('p9tv:download-and-open-asset', async (_evt, opts) => {
  const targetUrl = String(opts?.url || '').trim();
  const fileName = String(opts?.fileName || 'P9TV-Update.exe').replace(/[\\/:*?"<>|]/g, '_');
  if (!targetUrl.startsWith('https://')) {
    throw new Error('Release asset URL must use HTTPS.');
  }
  const downloadsDir = app.getPath('downloads');
  const destPath = path.join(downloadsDir, fileName);
  const data = await fetchBuffer(targetUrl, 5, (percent) => {
    mainWindow?.webContents?.send('p9tv:update-progress', { percent });
  });
  fs.writeFileSync(destPath, data);
  const openError = await shell.openPath(destPath);
  if (openError) {
    await shell.showItemInFolder(destPath);
  }
  return { ok: true, filePath: destPath };
});

ipcMain.handle('p9tv:apply-ota-from-asset-url', async (_evt, assetUrl) => {
  const clean = String(assetUrl || '').trim();
  if (!clean.startsWith('https://')) {
    throw new Error('Live update bundle URL must use HTTPS.');
  }
  const { otaDir, stagingDir, otaIndex, otaMeta } = getOtaPaths();
  fs.rmSync(stagingDir, { recursive: true, force: true });
  fs.mkdirSync(stagingDir, { recursive: true });

  try {
    mainWindow?.webContents?.send('p9tv:update-progress', { percent: 5 });
    const bundleBuf = await fetchBuffer(clean, 5, (pct) => {
      mainWindow?.webContents?.send('p9tv:update-progress', {
        percent: Math.min(75, Math.max(5, Math.round(pct * 0.75))),
      });
    });
    const bundle = JSON.parse(bundleBuf.toString('utf8'));
    const files = Array.isArray(bundle.files) ? bundle.files : [];
    if (files.length === 0) {
      throw new Error('Live update bundle contained zero files.');
    }

    const canonicalRoot = path.resolve(stagingDir);
    for (let i = 0; i < files.length; i++) {
      const fileEntry = files[i];
      const rel = String(fileEntry.path || '');
      const expectedSha = String(fileEntry.sha256 || '').toLowerCase();
      const b64 = String(fileEntry.contentBase64 || '');
      const dest = path.resolve(stagingDir, rel);
      if (!dest.startsWith(canonicalRoot + path.sep)) {
        throw new Error(`Invalid file path in OTA bundle: ${rel}`);
      }
      const dataBuf = Buffer.from(b64, 'base64');
      const actualSha = crypto.createHash('sha256').update(dataBuf).digest('hex').toLowerCase();
      if (actualSha !== expectedSha) {
        throw new Error(`SHA-256 verification failed for ${rel}`);
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, dataBuf);
      const extractPct = 75 + Math.round(((i + 1) * 25) / files.length);
      mainWindow?.webContents?.send('p9tv:update-progress', { percent: extractPct });
    }

    fs.writeFileSync(
      path.join(stagingDir, 'ota-meta.json'),
      JSON.stringify({
        version: bundle.version || '1.0.0',
        build: Number(bundle.build) || Date.now(),
        releasedAt: bundle.releasedAt || '',
      })
    );

    fs.rmSync(otaDir, { recursive: true, force: true });
    fs.renameSync(stagingDir, otaDir);

    if (mainWindow && !isDev && fs.existsSync(otaIndex)) {
      setTimeout(() => {
        mainWindow?.loadFile(otaIndex);
      }, 400);
    }

    const metaSaved = JSON.parse(fs.readFileSync(otaMeta, 'utf8'));
    return { ok: true, version: metaSaved.version, build: metaSaved.build };
  } catch (err) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    throw err;
  }
});

function doElectronHttpRequest(targetUrl, method, bodyStr, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    try {
      const parsed = new URL(String(targetUrl || ''));
      const lib = parsed.protocol === 'https:' ? https : http;
      const headers = {
        Accept: 'application/vnd.github+json, application/json, text/plain, */*',
        'User-Agent': 'P9TV-Desktop/1.0',
      };
      if (bodyStr && (method === 'POST' || method === 'PUT')) {
        headers['Content-Type'] = 'application/json; charset=utf-8';
        headers['Content-Length'] = Buffer.byteLength(bodyStr, 'utf8');
      }
      const req = lib.request(
        parsed,
        { method, headers, timeout: 12000 },
        (res) => {
          if (
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location &&
            redirectsLeft > 0
          ) {
            res.resume();
            const nextUrl = new URL(res.headers.location, parsed).toString();
            doElectronHttpRequest(nextUrl, 'GET', null, redirectsLeft - 1).then(resolve, reject);
            return;
          }
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            resolve({
              status: res.statusCode || 500,
              body: Buffer.concat(chunks).toString('utf8'),
            });
          });
        }
      );
      req.on('timeout', () => {
        req.destroy(new Error('Request timed out'));
      });
      req.on('error', reject);
      if (bodyStr && (method === 'POST' || method === 'PUT')) {
        req.write(bodyStr, 'utf8');
      }
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

ipcMain.handle('p9tv:http-request', (_evt, opts) => {
  const targetUrl = String(opts?.url || '');
  const method = String(opts?.method || 'GET').toUpperCase();
  const bodyStr = typeof opts?.body === 'string' ? opts.body : null;
  return doElectronHttpRequest(targetUrl, method, bodyStr, 5);
});

const PLUGIN_PROXY_TIMEOUT_MS = 10000;
const PLUGIN_PROXY_MAX_BYTES = 2 * 1024 * 1024;
const PLUGIN_PROXY_MAX_REDIRECTS = 5;
const PLUGIN_ALLOWED_HEADERS = new Set([
  'accept',
  'accept-language',
  'content-type',
  'referer',
  'origin',
  'user-agent',
  'cookie',
  'x-requested-with',
  'range',
]);

function isDisallowedPluginIp(rawIp) {
  const clean = String(rawIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (!clean) return true;
  if (net.isIPv4(clean)) {
    const [a, b, c] = clean.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1' || clean === '0:0:0:0:0:0:0:1' || clean === '0:0:0:0:0:0:0:0') {
      return true;
    }
    if (clean.startsWith('::ffff:')) {
      const rest = clean.slice('::ffff:'.length);
      if (net.isIPv4(rest)) return isDisallowedPluginIp(rest);
      const parts = rest.split(':');
      if (parts.length === 2 && parts.every((p) => /^[0-9a-f]{1,4}$/.test(p))) {
        const hi = parseInt(parts[0], 16);
        const lo = parseInt(parts[1], 16);
        return isDisallowedPluginIp(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`);
      }
      return true;
    }
    const firstWord = parseInt(clean.split(':')[0] || '0', 16);
    if ((firstWord & 0xfe00) === 0xfc00) return true;
    if ((firstWord & 0xffc0) === 0xfe80) return true;
    if ((firstWord & 0xffc0) === 0xfec0) return true;
    if ((firstWord & 0xff00) === 0xff00) return true;
    if (firstWord === 0) return true;
    return false;
  }
  return true;
}

function validateAndNormalizePluginUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('Blocked: Invalid or oversized plugin request URL.');
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:') {
    throw new Error(`Blocked: Plugin requests must use HTTPS (got ${parsed.protocol}).`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Blocked: Embedded URL credentials are disallowed.');
  }
  if (parsed.port && parsed.port !== '443' && parsed.port !== '8443') {
    throw new Error(`Blocked: Disallowed port ${parsed.port}.`);
  }
  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host || !host.includes('.')) {
    throw new Error(`Blocked: Non-public hostname "${host}".`);
  }
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.lan') ||
    host.endsWith('.home') ||
    host.endsWith('.arpa') ||
    host === 'firebaseio.com' ||
    host.endsWith('.firebaseio.com') ||
    host === 'firebaseapp.com' ||
    host.endsWith('.firebaseapp.com') ||
    host === 'firebasestorage.app' ||
    host.endsWith('.firebasestorage.app') ||
    host === 'firebase.com' ||
    host.endsWith('.firebase.com') ||
    host === 'web.app' ||
    host.endsWith('.web.app') ||
    host === 'googleapis.com' ||
    host.endsWith('.googleapis.com') ||
    host === 'accounts.google.com' ||
    host.endsWith('.accounts.google.com') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error(`Blocked: Host "${host}" is protected.`);
  }
  if (net.isIP(host) && isDisallowedPluginIp(host)) {
    throw new Error(`Blocked SSRF target IP "${host}".`);
  }
  return parsed;
}

async function resolvePublicDnsAddresses(hostname) {
  if (net.isIP(hostname)) {
    if (isDisallowedPluginIp(hostname)) {
      throw new Error(`Blocked SSRF IP "${hostname}".`);
    }
    return [{ address: hostname, family: net.isIPv6(hostname) ? 6 : 4 }];
  }
  const records = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error(`DNS lookup returned no addresses for "${hostname}".`);
  }
  for (const rec of records) {
    if (isDisallowedPluginIp(rec.address)) {
      throw new Error(`Blocked SSRF DNS resolution for "${hostname}" -> ${rec.address}.`);
    }
  }
  return records;
}

async function doHardenedPluginHttpRequest(targetUrl, method, rawHeaders, bodyStr, redirectsLeft = PLUGIN_PROXY_MAX_REDIRECTS) {
  const parsed = validateAndNormalizePluginUrl(targetUrl);
  const resolved = await resolvePublicDnsAddresses(parsed.hostname);
  const pinned = resolved[0];
  const safeMethod = method === 'POST' || method === 'HEAD' ? method : 'GET';

  const headers = {
    'User-Agent': 'P9TV-PluginSandbox/1.0',
    Accept: 'text/html,application/xhtml+xml,application/json,text/plain,*/*',
  };
  if (rawHeaders && typeof rawHeaders === 'object') {
    for (const [k, v] of Object.entries(rawHeaders)) {
      const lower = String(k || '').trim().toLowerCase();
      if (!PLUGIN_ALLOWED_HEADERS.has(lower)) continue;
      const val = String(v ?? '').replace(/[\r\n]/g, ' ').trim().slice(0, 2048);
      if (val) headers[lower] = val;
    }
  }
  if (bodyStr && safeMethod === 'POST') {
    headers['content-length'] = String(Buffer.byteLength(bodyStr, 'utf8'));
  }

  return new Promise((resolve, reject) => {
    const req = https.request(
      parsed,
      {
        method: safeMethod,
        headers,
        timeout: PLUGIN_PROXY_TIMEOUT_MS,
        // Pin socket connection strictly to the validated public DNS address (blocks DNS rebinding)
        lookup: (_hostname, opts, cb) => {
          if (opts && opts.all) {
            cb(null, [{ address: pinned.address, family: pinned.family }]);
          } else {
            cb(null, pinned.address, pinned.family);
          }
        },
      },
      (res) => {
        const status = res.statusCode || 500;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            reject(new Error('Blocked: Exceeded maximum redirects (5).'));
            return;
          }
          const nextUrl = new URL(res.headers.location, parsed).toString();
          doHardenedPluginHttpRequest(nextUrl, 'GET', headers, null, redirectsLeft - 1).then(
            resolve,
            reject
          );
          return;
        }

        const contentLen = Number(res.headers['content-length'] || 0);
        if (contentLen > PLUGIN_PROXY_MAX_BYTES) {
          req.destroy(new Error(`Blocked: Response size ${contentLen} exceeds 2 MiB limit.`));
          return;
        }

        const chunks = [];
        let totalBytes = 0;
        let overflowed = false;
        res.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes > PLUGIN_PROXY_MAX_BYTES) {
            overflowed = true;
            req.destroy(new Error('Blocked: Response stream exceeded 2 MiB limit.'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          if (overflowed) return;
          const flatHeaders = {};
          for (const [hk, hv] of Object.entries(res.headers || {})) {
            if (hk.toLowerCase() === 'set-cookie') continue; // Do not persist/leak cookies
            flatHeaders[hk.toLowerCase()] = Array.isArray(hv) ? hv.join(', ') : String(hv || '');
          }
          resolve({
            ok: status >= 200 && status < 300,
            status,
            statusText: res.statusMessage || '',
            url: parsed.toString(),
            headers: flatHeaders,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Plugin HTTP request timed out (10s limit).'));
    });
    req.on('error', reject);
    if (bodyStr && safeMethod === 'POST') {
      req.write(bodyStr, 'utf8');
    }
    req.end();
  });
}

ipcMain.handle('p9tv:plugin-http-request', (_evt, opts) => {
  const targetUrl = String(opts?.url || '');
  const method = String(opts?.method || 'GET').toUpperCase();
  const headers = opts?.headers && typeof opts.headers === 'object' ? opts.headers : {};
  const bodyStr = typeof opts?.body === 'string' ? opts.body : null;
  return doHardenedPluginHttpRequest(targetUrl, method, headers, bodyStr, PLUGIN_PROXY_MAX_REDIRECTS);
});

ipcMain.handle('p9tv:get-sandbox-wasm', () => {
  const startHtml = resolveStartHtmlFile();
  const activeWasm = path.join(path.dirname(startHtml), 'sandbox', 'quickjs.wasm');
  const bundledWasm = path.join(__dirname, '../dist/sandbox/quickjs.wasm');
  const targetPath = fs.existsSync(activeWasm) ? activeWasm : bundledWasm;
  if (!fs.existsSync(targetPath)) {
    throw new Error('QuickJS sandbox WASM binary not found.');
  }
  return fs.readFileSync(targetPath);
});

ipcMain.handle('p9tv:apply-ota-update', async (_evt, serverUrl) => {
  const clean = String(serverUrl || '').replace(/\/+$/, '');
  if (!clean) throw new Error('Missing serverUrl');
  const { otaDir, stagingDir, otaIndex, otaMeta } = getOtaPaths();
  fs.rmSync(stagingDir, { recursive: true, force: true });
  fs.mkdirSync(stagingDir, { recursive: true });

  try {
    const manifestBuf = await fetchBuffer(`${clean}/live-app/ota-manifest.json?t=${Date.now()}`);
    const manifest = JSON.parse(manifestBuf.toString('utf8'));
    const files = Array.isArray(manifest.files) ? manifest.files : [];
    const canonicalRoot = path.resolve(stagingDir);

    for (const fileEntry of files) {
      const rel = String(fileEntry.path || '');
      const expectedSha = String(fileEntry.sha256 || '').toLowerCase();
      const dest = path.resolve(stagingDir, rel);
      if (!dest.startsWith(canonicalRoot + path.sep)) {
        throw new Error(`Invalid file path in OTA manifest: ${rel}`);
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const dataBuf = await fetchBuffer(`${clean}/live-app/${rel}`);
      const actualSha = crypto.createHash('sha256').update(dataBuf).digest('hex').toLowerCase();
      if (actualSha !== expectedSha) {
        throw new Error(`SHA-256 verification failed for ${rel}`);
      }
      fs.writeFileSync(dest, dataBuf);
    }

    fs.writeFileSync(
      path.join(stagingDir, 'ota-meta.json'),
      JSON.stringify({
        version: manifest.version || '1.0.0',
        build: Number(manifest.build) || Date.now(),
        releasedAt: manifest.releasedAt || '',
      })
    );

    fs.rmSync(otaDir, { recursive: true, force: true });
    fs.renameSync(stagingDir, otaDir);

    if (mainWindow && !isDev && fs.existsSync(otaIndex)) {
      setTimeout(() => {
        mainWindow?.loadFile(otaIndex);
      }, 350);
    }

    const metaSaved = JSON.parse(fs.readFileSync(otaMeta, 'utf8'));
    return { ok: true, version: metaSaved.version, build: metaSaved.build };
  } catch (err) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    throw err;
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

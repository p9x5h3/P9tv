import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const versionTsPath = path.join(root, 'src', 'version.ts');
const websiteDir = path.join(root, 'website');
const liveAppDir = path.join(websiteDir, 'live-app');

const versionSrc = fs.readFileSync(versionTsPath, 'utf8');
const matchStr = (name, fallback) => {
  const m = versionSrc.match(new RegExp(`export const ${name}\\s*=\\s*'([^']*)'`));
  return m ? m[1] : fallback;
};
const matchNum = (name, fallback) => {
  const m = versionSrc.match(new RegExp(`export const ${name}\\s*=\\s*(\\d+)`));
  return m ? Number(m[1]) : fallback;
};
const multilineChangelogMatch = versionSrc.match(
  /export const APP_CHANGELOG\s*=\s*\r?\n?\s*'([^']*)'/
);

const appVersion = matchStr('APP_VERSION', '1.0.0');
const appBuild = matchNum('APP_BUILD_NUMBER', Date.now());
const releaseDate = matchStr('APP_RELEASE_DATE', new Date().toISOString().slice(0, 10));
const changelog = multilineChangelogMatch ? multilineChangelogMatch[1] : 'Latest P9TV build.';

if (!fs.existsSync(distDir)) {
  console.error('dist/ folder not found. Run vite build first.');
  process.exit(1);
}

// Recreate website/live-app cleanly from dist/
fs.rmSync(liveAppDir, { recursive: true, force: true });
fs.mkdirSync(liveAppDir, { recursive: true });
fs.cpSync(distDir, liveAppDir, { recursive: true });

// Walk dist files to build SHA-256 manifest
function collectFiles(dir, base = dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, base));
    } else {
      const rel = path.relative(base, full).replace(/\\/g, '/');
      if (rel === 'ota-manifest.json' || rel === 'version.json') continue;
      const buf = fs.readFileSync(full);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      results.push({ path: rel, sha256, size: buf.length });
    }
  }
  return results;
}

const files = [];
const embeddedFiles = [];
for (const entry of collectFiles(liveAppDir)) {
  files.push(entry);
  const full = path.join(liveAppDir, entry.path);
  const buf = fs.readFileSync(full);
  embeddedFiles.push({
    path: entry.path,
    sha256: entry.sha256,
    contentBase64: buf.toString('base64'),
  });
}

const otaManifest = {
  version: appVersion,
  build: appBuild,
  releasedAt: releaseDate,
  changelog,
  files,
};

const liveBundle = {
  version: appVersion,
  build: appBuild,
  releasedAt: releaseDate,
  changelog,
  files: embeddedFiles,
};

const releaseDir = path.join(root, 'release');
fs.mkdirSync(releaseDir, { recursive: true });
fs.writeFileSync(path.join(liveAppDir, 'ota-manifest.json'), JSON.stringify(otaManifest, null, 2));
fs.writeFileSync(path.join(liveAppDir, 'p9tv-live-bundle.json'), JSON.stringify(liveBundle));
fs.writeFileSync(path.join(releaseDir, 'p9tv-live-bundle.json'), JSON.stringify(liveBundle));

const versionInfo = {
  version: appVersion,
  build: appBuild,
  releasedAt: releaseDate,
  changelog,
  otaManifestPath: 'live-app/ota-manifest.json',
  liveBundlePath: 'live-app/p9tv-live-bundle.json',
  downloads: {
    windowsSetup: 'downloads/P9TV-1.0.0-Windows-Setup.exe',
    windowsPortable: 'downloads/P9TV-1.0.0-Windows-Portable.exe',
    androidPhone: 'downloads/P9TV-Android-Phone.apk',
    androidTv: 'downloads/P9TV-Android-TV.apk',
  },
};

fs.writeFileSync(path.join(websiteDir, 'version.json'), JSON.stringify(versionInfo, null, 2));
fs.writeFileSync(
  path.join(distDir, 'bundled-version.json'),
  JSON.stringify({ version: appVersion, build: appBuild, releasedAt: releaseDate }, null, 2)
);

console.log(
  `Generated OTA manifest & p9tv-live-bundle.json: v${appVersion} (build ${appBuild}), ${files.length} verified files.`
);

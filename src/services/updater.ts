import { Capacitor } from '@capacitor/core';
import {
  APP_BUILD_NUMBER,
  APP_VERSION,
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_PAGE_URL,
} from '../version';

export type UpdaterPlatformTarget =
  | 'android-phone'
  | 'android-tv'
  | 'windows-setup'
  | 'windows-portable'
  | 'web';

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size?: number;
}

export interface RemoteVersionInfo {
  version: string;
  tagName: string;
  build: number;
  releasedAt: string;
  changelog: string;
  downloadUrl: string;
  otaBundleUrl?: string;
  assetName: string;
  releasePageUrl: string;
  platformTarget: UpdaterPlatformTarget;
  serverUrl: string;
  allAssets: GitHubReleaseAsset[];
}

interface DesktopUpdaterBridge {
  getPlatformInfo?: () => Promise<{
    platform?: string;
    isElectron?: boolean;
    isPortable?: boolean;
    activeBuild?: number;
    usingOta?: boolean;
  }>;
  fetchVersionJson?: (endpointUrl: string) => Promise<string>;
  httpRequest?: (opts: { url: string; method: string }) => Promise<{ status: number; body: string }>;
  applyOtaFromAssetUrl?: (assetUrl: string) => Promise<{ ok: boolean; version?: string; build?: number }>;
  downloadAndOpenAsset?: (opts: {
    url: string;
    fileName: string;
  }) => Promise<{ ok: boolean; filePath?: string }>;
  onUpdateProgress?: (cb: (payload: { percent?: number }) => void) => () => void;
}

interface CapacitorUpdaterPlugin {
  getLocalBuildInfo?: () => Promise<{
    packageName?: string;
    isTv?: boolean;
    usingOta?: boolean;
    version?: string;
    build?: number;
  }>;
  fetchVersionJson?: (opts: { serverUrl: string }) => Promise<{ json: string }>;
  httpRequest?: (opts: { url: string; method: string }) => Promise<{ status: number; body: string }>;
  applyOtaFromAssetUrl?: (opts: { assetUrl: string }) => Promise<{ ok: boolean; version?: string; build?: number }>;
  downloadAndInstallApk?: (opts: { url: string; fileName?: string }) => Promise<{ ok: boolean; filePath?: string }>;
  openDownloadUrl?: (opts: { url: string }) => Promise<{ ok: boolean }>;
  addListener?: (
    eventName: 'updateProgress',
    cb: (payload: { percent?: number }) => void
  ) => Promise<{ remove: () => Promise<void> }>;
}

const UPDATE_ENDPOINT_STORAGE_KEY = 'p9tv_github_releases_api_url';

/**
 * Accepts `owner/repo`, `https://github.com/owner/repo`, `https://github.com/owner/repo/releases...`,
 * or `https://api.github.com/repos/owner/repo/releases/latest` and normalizes to the API endpoint.
 */
export function normalizeGitHubReleasesApiUrl(input: string): string {
  const clean = input.trim().replace(/\/+$/, '').replace(/p9x3h3\/P9tv/gi, 'p9x5h3/P9tv');
  if (!clean) return GITHUB_RELEASES_API_URL;

  const ghPageMatch = clean.match(/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)/i);
  if (ghPageMatch) {
    const owner = ghPageMatch[1];
    const repo = ghPageMatch[2].replace(/\.git$/i, '');
    return `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
  }

  if (/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(clean)) {
    return `https://api.github.com/repos/${clean}/releases/latest`;
  }

  return clean;
}

export function extractGitHubOwnerRepo(endpointUrl: string): { owner: string; repo: string } | null {
  const m = endpointUrl.match(/api\.github\.com\/repos\/([^/]+)\/([^/]+)/i);
  if (m) return { owner: m[1], repo: m[2] };
  const gh = endpointUrl.match(/github\.com\/([^/]+)\/([^/]+)/i);
  if (gh) return { owner: gh[1], repo: gh[2].replace(/\.git$/i, '') };
  return null;
}

export function getSavedUpdateServerUrl(): string {
  try {
    const saved = localStorage.getItem(UPDATE_ENDPOINT_STORAGE_KEY)?.trim();
    if (saved && saved.startsWith('https://')) {
      return normalizeGitHubReleasesApiUrl(saved);
    }
  } catch {
    // ignore storage access issues
  }
  return GITHUB_RELEASES_API_URL;
}

export function setSavedUpdateServerUrl(url: string): void {
  try {
    const clean = normalizeGitHubReleasesApiUrl(url);
    if (clean && clean.startsWith('https://')) {
      localStorage.setItem(UPDATE_ENDPOINT_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(UPDATE_ENDPOINT_STORAGE_KEY);
    }
  } catch {
    // ignore storage access issues
  }
}

export function getRuntimePlatformLabel(): 'Windows Desktop' | 'Android TV' | 'Android Phone' | 'Web App' {
  const desktop = (window as unknown as { p9tvDesktop?: DesktopUpdaterBridge }).p9tvDesktop;
  if (desktop?.getPlatformInfo || desktop?.downloadAndOpenAsset) return 'Windows Desktop';
  if (Capacitor.isNativePlatform()) {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
    if (ua.includes('aft') || ua.includes('bravia') || ua.includes('android tv') || ua.includes('shield')) {
      return 'Android TV';
    }
    return 'Android Phone';
  }
  return 'Web App';
}

export function stripLeadingV(version: string): string {
  return version.trim().replace(/^v/i, '');
}

export function compareVersions(remoteRaw: string, localRaw: string): number {
  const cleanRemote = stripLeadingV(remoteRaw).split(/[-+]/)[0];
  const cleanLocal = stripLeadingV(localRaw).split(/[-+]/)[0];
  const rParts = cleanRemote.split('.').map((n) => parseInt(n, 10) || 0);
  const lParts = cleanLocal.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(rParts.length, lParts.length);
  for (let i = 0; i < len; i++) {
    const r = rParts[i] ?? 0;
    const l = lParts[i] ?? 0;
    if (r > l) return 1;
    if (r < l) return -1;
  }
  return 0;
}

async function detectPlatformTarget(): Promise<UpdaterPlatformTarget> {
  const desktop = (window as unknown as { p9tvDesktop?: DesktopUpdaterBridge }).p9tvDesktop;
  if (desktop?.getPlatformInfo) {
    try {
      const info = await desktop.getPlatformInfo();
      return info?.isPortable ? 'windows-portable' : 'windows-setup';
    } catch {
      return 'windows-setup';
    }
  }

  const capUpdater = (Capacitor as unknown as { Plugins?: { P9Updater?: CapacitorUpdaterPlugin } })
    .Plugins?.P9Updater;
  if (Capacitor.isNativePlatform()) {
    try {
      const info = await capUpdater?.getLocalBuildInfo?.();
      if (info?.isTv || info?.packageName === 'com.p9tv.tv') {
        return 'android-tv';
      }
      return 'android-phone';
    } catch {
      return getRuntimePlatformLabel() === 'Android TV' ? 'android-tv' : 'android-phone';
    }
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  if (ua.includes('windows')) return 'windows-setup';
  if (ua.includes('android')) return 'android-phone';
  return 'web';
}

function selectAssetForPlatform(
  assets: GitHubReleaseAsset[],
  target: UpdaterPlatformTarget
): GitHubReleaseAsset | null {
  for (const asset of assets) {
    const name = String(asset.name || '');
    const lower = name.toLowerCase();
    if (!asset.browser_download_url) continue;

    if (target === 'android-phone') {
      if (
        name === 'P9TV-Android-Phone.apk' ||
        name === 'p9tv-phone.apk' ||
        (lower.endsWith('.apk') && lower.includes('phone'))
      ) {
        return asset;
      }
    } else if (target === 'android-tv') {
      if (
        name === 'P9TV-Android-TV.apk' ||
        name === 'P9TV-TV.apk' ||
        (lower.endsWith('.apk') && lower.includes('tv'))
      ) {
        return asset;
      }
    } else if (target === 'windows-portable') {
      if (
        name === 'P9TV-1.0.0-Windows-Portable.exe' ||
        name === 'p9tv-windows-portable.exe' ||
        (lower.endsWith('.exe') && lower.includes('portable'))
      ) {
        return asset;
      }
    } else if (target === 'windows-setup' || target === 'web') {
      if (
        name === 'P9TV-Windows-Setup.exe' ||
        name === 'P9TV-1.0.0-Windows-Setup.1.exe' ||
        name === 'P9TV-1.0.0-Windows-Setup.exe' ||
        (lower.endsWith('.exe') && lower.includes('setup'))
      ) {
        return asset;
      }
    }
  }

  if (target === 'windows-portable' || target === 'windows-setup') {
    for (const asset of assets) {
      const lower = String(asset.name || '').toLowerCase();
      if (lower.endsWith('.exe') && asset.browser_download_url) {
        return asset;
      }
    }
  }

  return null;
}

async function fetchUrlStatus(endpointUrl: string): Promise<{ status: number; body: string }> {
  const desktop = (window as unknown as { p9tvDesktop?: DesktopUpdaterBridge }).p9tvDesktop;
  if (desktop?.httpRequest) {
    return desktop.httpRequest({ url: endpointUrl, method: 'GET' });
  }

  const capUpdater = (Capacitor as unknown as { Plugins?: { P9Updater?: CapacitorUpdaterPlugin } })
    .Plugins?.P9Updater;
  if (Capacitor.isNativePlatform() && capUpdater?.httpRequest) {
    return capUpdater.httpRequest({ url: endpointUrl, method: 'GET' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(endpointUrl, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    const body = await res.text();
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForAppUpdate(customUrl?: string): Promise<{
  checked: boolean;
  updateAvailable: boolean;
  currentVersion: string;
  currentBuild: number;
  remote?: RemoteVersionInfo;
  repoStatus?: 'ready' | 'no-releases' | 'repo-not-found' | 'offline';
  error?: string;
}> {
  const endpoint = normalizeGitHubReleasesApiUrl(
    customUrl || getSavedUpdateServerUrl() || GITHUB_RELEASES_API_URL
  );

  if (!endpoint.startsWith('https://')) {
    return {
      checked: true,
      updateAvailable: false,
      currentVersion: APP_VERSION,
      currentBuild: APP_BUILD_NUMBER,
      repoStatus: 'offline',
      error: 'Updater endpoint must use HTTPS (e.g., https://api.github.com/repos/p9x5h3/P9tv/releases/latest).',
    };
  }

  try {
    let res = await fetchUrlStatus(endpoint);

    // If `/releases/latest` returned 404, check `/releases` list (covers pre-releases) & `/repos/owner/repo`
    let parsed: {
      tag_name?: string;
      name?: string;
      body?: string;
      published_at?: string;
      html_url?: string;
      assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
    } | null = null;

    if (res.status >= 200 && res.status < 300) {
      parsed = JSON.parse(res.body);
    } else if (res.status === 404) {
      const ownerRepo = extractGitHubOwnerRepo(endpoint);
      if (ownerRepo) {
        const listRes = await fetchUrlStatus(
          `https://api.github.com/repos/${ownerRepo.owner}/${ownerRepo.repo}/releases`
        );
        if (listRes.status >= 200 && listRes.status < 300) {
          const list = JSON.parse(listRes.body);
          if (Array.isArray(list) && list.length > 0) {
            parsed = list[0];
          } else {
            return {
              checked: true,
              updateAvailable: false,
              currentVersion: APP_VERSION,
              currentBuild: APP_BUILD_NUMBER,
              repoStatus: 'no-releases',
              error: `Repository github.com/${ownerRepo.owner}/${ownerRepo.repo} exists, but no Release is published yet. Create a GitHub Release with your APK & EXE files first.`,
            };
          }
        } else {
          const repoCheck = await fetchUrlStatus(
            `https://api.github.com/repos/${ownerRepo.owner}/${ownerRepo.repo}`
          );
          if (repoCheck.status === 404) {
            return {
              checked: true,
              updateAvailable: false,
              currentVersion: APP_VERSION,
              currentBuild: APP_BUILD_NUMBER,
              repoStatus: 'repo-not-found',
              error: `GitHub repo "${ownerRepo.owner}/${ownerRepo.repo}" returned 404 (not created, misspelled, or private). Push P9TV to github.com/${ownerRepo.owner}/${ownerRepo.repo} as a Public repo and publish a Release.`,
            };
          }
        }
      }
      if (!parsed) {
        return {
          checked: true,
          updateAvailable: false,
          currentVersion: APP_VERSION,
          currentBuild: APP_BUILD_NUMBER,
          repoStatus: 'repo-not-found',
          error: 'No public GitHub Release was found at that URL (HTTP 404).',
        };
      }
    } else {
      throw new Error(`HTTP ${res.status}`);
    }

    const ownerRepo = extractGitHubOwnerRepo(endpoint);
    const defaultPageUrl = ownerRepo
      ? `https://github.com/${ownerRepo.owner}/${ownerRepo.repo}/releases`
      : GITHUB_RELEASES_PAGE_URL;

    const tagName = String(parsed?.tag_name || parsed?.name || `v${APP_VERSION}`).trim();
    const latestVersion = stripLeadingV(tagName);
    const changelog = String(parsed?.body || 'New P9TV release is available on GitHub.').trim();
    const releasePageUrl = String(parsed?.html_url || defaultPageUrl);
    const releasedAt = parsed?.published_at ? String(parsed.published_at).slice(0, 10) : '';

    const rawAssets: GitHubReleaseAsset[] = Array.isArray(parsed?.assets)
      ? parsed.assets
          .filter((a) => Boolean(a?.name && a?.browser_download_url))
          .map((a) => ({
            name: String(a.name),
            browser_download_url: String(a.browser_download_url),
            size: typeof a.size === 'number' ? a.size : undefined,
          }))
      : [];

    const platformTarget = await detectPlatformTarget();
    const matchedAsset = selectAssetForPlatform(rawAssets, platformTarget);
    const otaBundleAsset = rawAssets.find(
      (a) => a.name.toLowerCase() === 'p9tv-live-bundle.json'
    );
    const updateAvailable = compareVersions(latestVersion, APP_VERSION) > 0;
    const chosenAsset = matchedAsset || rawAssets[0];

    const remoteInfo: RemoteVersionInfo = {
      version: latestVersion,
      tagName,
      build: APP_BUILD_NUMBER,
      releasedAt,
      changelog,
      downloadUrl: matchedAsset?.browser_download_url || '',
      otaBundleUrl: otaBundleAsset?.browser_download_url || '',
      assetName: matchedAsset?.name || chosenAsset?.name || '',
      releasePageUrl,
      platformTarget,
      serverUrl: endpoint,
      allAssets: rawAssets,
    };

    if (!matchedAsset && !otaBundleAsset && updateAvailable) {
      return {
        checked: true,
        updateAvailable: true,
        currentVersion: APP_VERSION,
        currentBuild: APP_BUILD_NUMBER,
        remote: remoteInfo,
        repoStatus: 'ready',
        error: `Release v${latestVersion} is live, but no matching installer asset was attached for ${platformTarget}.`,
      };
    }

    return {
      checked: true,
      updateAvailable,
      currentVersion: APP_VERSION,
      currentBuild: APP_BUILD_NUMBER,
      remote: remoteInfo,
      repoStatus: 'ready',
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    const friendlyError = rawMsg.includes('HTTP 403')
      ? 'GitHub API rate limit reached temporarily. Try again in a moment.'
      : 'Unable to reach GitHub Releases right now. Check your internet connection and try again.';

    return {
      checked: true,
      updateAvailable: false,
      currentVersion: APP_VERSION,
      currentBuild: APP_BUILD_NUMBER,
      repoStatus: 'offline',
      error: friendlyError,
    };
  }
}

export function subscribeUpdateProgress(cb: (percent: number) => void): () => void {
  const desktop = (window as unknown as { p9tvDesktop?: DesktopUpdaterBridge }).p9tvDesktop;
  if (desktop?.onUpdateProgress) {
    return desktop.onUpdateProgress((p) => {
      if (typeof p?.percent === 'number') cb(p.percent);
    });
  }

  const capUpdater = (Capacitor as unknown as { Plugins?: { P9Updater?: CapacitorUpdaterPlugin } })
    .Plugins?.P9Updater;
  if (Capacitor.isNativePlatform() && capUpdater?.addListener) {
    let handle: { remove: () => Promise<void> } | null = null;
    let active = true;
    void capUpdater
      .addListener('updateProgress', (p) => {
        if (active && typeof p?.percent === 'number') cb(p.percent);
      })
      .then((h) => {
        if (!active) {
          void h.remove();
        } else {
          handle = h;
        }
      });
    return () => {
      active = false;
      void handle?.remove();
    };
  }

  return () => {};
}

export async function downloadAndInstallReleaseUpdate(
  remote: RemoteVersionInfo
): Promise<{ ok: boolean; inAppOta?: boolean; message: string }> {
  const desktop = (window as unknown as { p9tvDesktop?: DesktopUpdaterBridge }).p9tvDesktop;
  const capUpdater = (Capacitor as unknown as { Plugins?: { P9Updater?: CapacitorUpdaterPlugin } })
    .Plugins?.P9Updater;

  // 1) Prefer true in-app OTA web bundle when attached to the GitHub Release
  if (remote.otaBundleUrl) {
    if (desktop?.applyOtaFromAssetUrl) {
      try {
        const res = await desktop.applyOtaFromAssetUrl(remote.otaBundleUrl);
        if (res?.ok) {
          return {
            ok: true,
            inAppOta: true,
            message: `Updated to v${res.version || remote.version} inside P9TV! Reloading...`,
          };
        }
      } catch (err) {
        // Fall through to binary installer if live bundle fails
        console.warn('Desktop in-app OTA failed, falling back to installer:', err);
      }
    }

    if (Capacitor.isNativePlatform() && capUpdater?.applyOtaFromAssetUrl) {
      try {
        const res = await capUpdater.applyOtaFromAssetUrl({ assetUrl: remote.otaBundleUrl });
        if (res?.ok) {
          return {
            ok: true,
            inAppOta: true,
            message: `Updated to v${res.version || remote.version} inside P9TV! Reloading...`,
          };
        }
      } catch (err) {
        console.warn('Android in-app OTA failed, falling back to APK installer:', err);
      }
    }
  }

  const url = (remote.downloadUrl || remote.releasePageUrl || '').trim();
  if (!url) {
    return {
      ok: false,
      message: 'No downloadable asset URL was found for your device in this GitHub Release.',
    };
  }

  // 2) Windows Desktop in-app installer download
  if (desktop?.downloadAndOpenAsset && remote.downloadUrl && remote.assetName) {
    try {
      const res = await desktop.downloadAndOpenAsset({
        url: remote.downloadUrl,
        fileName: remote.assetName,
      });
      return {
        ok: Boolean(res?.ok),
        message: res?.filePath
          ? `Downloaded ${remote.assetName} to ${res.filePath} and launched installer.`
          : `Downloaded ${remote.assetName}.`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? `Download failed: ${err.message}`
            : 'Could not download Windows installer from GitHub.',
      };
    }
  }

  // 3) Android Phone & TV in-app APK download + native Android Package Installer (no Chrome redirect)
  if (
    Capacitor.isNativePlatform() &&
    remote.downloadUrl &&
    remote.downloadUrl.toLowerCase().includes('.apk') &&
    capUpdater?.downloadAndInstallApk
  ) {
    try {
      await capUpdater.downloadAndInstallApk({
        url: remote.downloadUrl,
        fileName: remote.assetName || 'P9TV-Update.apk',
      });
      return {
        ok: true,
        message: `Downloaded ${remote.assetName || 'P9TV APK'} inside P9TV. Tap Install to finish updating.`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? `In-app APK download failed: ${err.message}`
            : 'Could not download P9TV APK inside the app.',
      };
    }
  }

  if (Capacitor.isNativePlatform() && capUpdater?.openDownloadUrl) {
    try {
      await capUpdater.openDownloadUrl({ url });
      return {
        ok: true,
        message: `Downloading ${remote.assetName || 'P9TV APK'} inside Android Download Manager.`,
      };
    } catch {
      // fallback below
    }
  }

  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  return {
    ok: true,
    message: `Opened ${remote.assetName || 'GitHub Releases'} in browser.`,
  };
}

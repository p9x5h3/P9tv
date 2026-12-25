import { Capacitor } from '@capacitor/core';
import type {
  AddonInstallation,
  AddonManifest,
  AddonPermission,
  MediaType,
  PluginRepository,
  RepoPluginEntry,
  StreamSource,
  SubtitleTrack,
} from '../types';

export interface AddonValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  manifest?: AddonManifest;
}

const ALLOWED_PERMISSIONS: ReadonlySet<AddonPermission> = new Set([
  'catalog',
  'metadata',
  'subtitles',
  'streams',
]);

const ALLOWED_MEDIA_TYPES: ReadonlySet<MediaType> = new Set(['movie', 'tv']);

const VERIFIED_PUBLISHERS: ReadonlySet<string> = new Set([
  'P9TV Core Media',
  'Internet Archive Open Media',
  'OpenSubtitles Community Standard',
]);

export const BUILTIN_VERIFIED_ADDONS: AddonInstallation[] = [
  {
    manifest: {
      id: 'org.p9tv.opensubs-vtt',
      name: 'OpenVTT Subtitle Provider',
      version: '1.0.4',
      description:
        'Provides synchronized WebVTT/SRT subtitle tracks across multiple languages without external script execution.',
      publisher: 'OpenSubtitles Community Standard',
      verifiedPublisher: true,
      manifestUrl: 'https://opensubtitles-v3.strem.io/manifest.json',
      permissions: ['subtitles'],
      types: ['movie', 'tv'],
      catalogCount: 42,
    },
    enabled: true,
    grantedPermissions: ['subtitles'],
    installedAt: Date.UTC(2026, 1, 2),
    installedByProfileId: 'main',
  },
];

/**
 * Redacts IP addresses, auth tokens, and torrent configuration strings from display text or URLs.
 */
export function redactSensitiveText(input: string): string {
  return input
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[redacted-ip]')
    .replace(/\b[a-fA-F0-9]{32,64}\b/g, '[protected-hash]');
}

export function redactAddonUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const segments = u.pathname.split('/').map((seg) => {
      if (!seg || seg === 'manifest.json') return seg;
      if (seg.length > 24 || seg.includes('=') || seg.includes('debrid') || seg.includes('realdebrid')) {
        return '[protected-config]';
      }
      return seg;
    });
    const host = /\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(u.hostname) ? '[protected-host]' : u.hostname;
    return `${u.protocol}//${host}${segments.join('/')}`;
  } catch {
    return redactSensitiveText(rawUrl);
  }
}

/**
 * Normalizes Stremio / HTTPS manifest URLs:
 * - Converts `stremio://host/manifest.json` -> `https://host/manifest.json`
 * - Preserves query strings & configured path segments
 */
export function normalizeManifestUrl(rawUrl: string): string {
  let trimmed = rawUrl.trim();
  if (/^stremio:\/\//i.test(trimmed)) {
    trimmed = trimmed.replace(/^stremio:\/\//i, 'https://');
  }
  return trimmed;
}

/**
 * Security-First Add-on Validator:
 * - Rejects arbitrary JS/APK payloads or script URLs
 * - Enforces HTTPS for remote manifests when required
 * - Validates strict JSON schema & semver (supports P9TV + Stremio manifest protocol)
 * - Flags unverified publishers clearly
 */
export function validateAddonManifestInput(
  rawJson: unknown,
  manifestUrl: string,
  options: { requireHttps: boolean; verifiedOnly: boolean }
): AddonValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const trimmedUrl = normalizeManifestUrl(manifestUrl);
  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(trimmedUrl);
  } catch {
    errors.push('Manifest URL must be a valid absolute URL (https://... or stremio://...).');
  }

  if (parsedUrl) {
    if (options.requireHttps && parsedUrl.protocol !== 'https:') {
      errors.push('Blocked: Remote manifests must use HTTPS (HTTP and file:// are rejected).');
    }
    if (parsedUrl.protocol === 'javascript:' || parsedUrl.protocol === 'data:') {
      errors.push('Blocked: Executable or data URI schemes are strictly prohibited.');
    }
    if (/\.(apk|exe|bat|ps1|sh|dll|so|js|mjs|cjs|cs3|jar|dex)(\?|$)/i.test(parsedUrl.pathname)) {
      errors.push('Blocked: Manifest URL cannot point to an executable binary, CloudStream package, or JavaScript bundle.');
    }
  }

  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    errors.push('Manifest must be a valid JSON object.');
    return { valid: false, errors, warnings };
  }

  const obj = rawJson as Record<string, unknown>;

  // Reject any code-execution fields
  const forbiddenKeys = ['script', 'eval', 'code', 'apkUrl', 'binary', 'worker', 'bundle', 'entry'];
  for (const key of forbiddenKeys) {
    if (key in obj) {
      errors.push(`Blocked: Forbidden executable field "${key}" detected in manifest.`);
    }
  }

  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  const rawVersion = typeof obj.version === 'string' ? obj.version.trim().replace(/^v/i, '') : '1.0.0';
  const version = /^\d+\.\d+$/.test(rawVersion) ? `${rawVersion}.0` : rawVersion;
  const description = typeof obj.description === 'string' ? obj.description.trim() : '';
  const publisher =
    typeof obj.publisher === 'string' && obj.publisher.trim()
      ? obj.publisher.trim()
      : parsedUrl?.hostname || 'Community Stremio Add-on';

  if (id.length < 2 || id.length > 140 || /[\s<>'"`]/.test(id)) {
    errors.push('Manifest "id" must be 2-140 valid identifier characters.');
  }
  if (name.length < 1 || name.length > 120) {
    errors.push('Manifest "name" must be between 1 and 120 characters.');
  }
  if (!/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/.test(version)) {
    errors.push('Manifest "version" must follow semantic versioning (e.g., 1.0.0).');
  }

  // Support both native P9TV `permissions` and standard Stremio `resources` / `catalogs`
  const permissions: AddonPermission[] = [];
  if (Array.isArray(obj.permissions)) {
    for (const p of obj.permissions) {
      if (typeof p === 'string' && ALLOWED_PERMISSIONS.has(p as AddonPermission)) {
        if (!permissions.includes(p as AddonPermission)) {
          permissions.push(p as AddonPermission);
        }
      } else {
        errors.push(`Unsupported or unsafe permission requested: "${String(p)}".`);
      }
    }
  } else {
    const resourceMap: Record<string, AddonPermission> = {
      catalog: 'catalog',
      meta: 'metadata',
      subtitles: 'subtitles',
      stream: 'streams',
    };
    if (Array.isArray(obj.resources)) {
      for (const res of obj.resources) {
        const resName =
          typeof res === 'string'
            ? res
            : res && typeof res === 'object' && typeof (res as { name?: unknown }).name === 'string'
            ? (res as { name: string }).name
            : '';
        const mapped = resourceMap[resName];
        if (mapped && !permissions.includes(mapped)) {
          permissions.push(mapped);
        }
      }
    }
    if (Array.isArray(obj.catalogs) && obj.catalogs.length > 0 && !permissions.includes('catalog')) {
      permissions.push('catalog');
    }
  }

  if (permissions.length === 0) {
    errors.push(
      'Manifest must declare at least one valid permission (catalog, metadata, subtitles, streams) or Stremio resource.'
    );
  }

  // Map Stremio `series` / `anime` -> `tv`
  const rawTypes = Array.isArray(obj.types) ? obj.types : ['movie', 'tv'];
  const types: MediaType[] = [];
  for (const t of rawTypes) {
    if ((t === 'series' || t === 'anime') && !types.includes('tv')) {
      types.push('tv');
    } else if (typeof t === 'string' && ALLOWED_MEDIA_TYPES.has(t as MediaType) && !types.includes(t as MediaType)) {
      types.push(t as MediaType);
    }
  }
  if (types.length === 0) {
    types.push('movie', 'tv');
  }

  const verifiedPublisher = VERIFIED_PUBLISHERS.has(publisher);
  if (!verifiedPublisher) {
    if (options.verifiedOnly) {
      errors.push(
        `Blocked by policy: "${publisher}" is an unverified publisher and "Verified Publishers Only" is enabled.`
      );
    } else {
      warnings.push(
        `Unverified Publisher: "${publisher}" is not on the P9TV verified publisher list. Review requested permissions carefully.`
      );
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  const manifest: AddonManifest = {
    id,
    name,
    version,
    description: description || 'No description provided.',
    publisher,
    verifiedPublisher,
    manifestUrl: trimmedUrl,
    permissions,
    types,
    catalogCount:
      typeof obj.catalogCount === 'number'
        ? obj.catalogCount
        : Array.isArray(obj.catalogs)
        ? obj.catalogs.length
        : undefined,
  };

  return { valid: true, errors, warnings, manifest };
}

/**
 * Fetches and validates an HTTPS JSON manifest safely (no code execution).
 * Automatically supports `stremio://` URLs and appends `/manifest.json` when omitted.
 */
export async function fetchAndValidateRemoteManifest(
  manifestUrl: string,
  options: { requireHttps: boolean; verifiedOnly: boolean }
): Promise<AddonValidationResult> {
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(manifestUrl.trim())
    ? manifestUrl
    : `https://${manifestUrl.trim()}`;
  let normalized = normalizeManifestUrl(withScheme);
  const preCheck = validateAddonManifestInput(
    { id: 'precheck.tmp', name: 'Precheck', version: '1.0.0', permissions: ['catalog'], types: ['movie'] },
    normalized,
    { requireHttps: options.requireHttps, verifiedOnly: false }
  );
  if (!preCheck.valid && preCheck.errors.some((e) => e.startsWith('Blocked:') || e.includes('URL'))) {
    return { valid: false, errors: preCheck.errors, warnings: [] };
  }

  // If user pasted a base Stremio add-on URL without manifest.json, append /manifest.json
  try {
    const u = new URL(normalized);
    if (!u.pathname.endsWith('.json')) {
      u.pathname = `${u.pathname.replace(/\/+$/, '')}/manifest.json`;
      normalized = u.toString();
    }
  } catch {
    // Already caught by preCheck
  }

  const fetched = await smartFetchDetailed(normalized, 9000);
  if (!fetched.ok) {
    return {
      valid: false,
      errors: [
        fetched.status
          ? `Remote manifest returned ${fetched.error || `HTTP ${fetched.status}`}.`
          : `Could not fetch remote manifest (${fetched.error || 'Network error'}). Check CORS or HTTPS connectivity.`,
      ],
      warnings: [],
    };
  }

  let json: unknown;
  try {
    json = JSON.parse(fetched.body);
  } catch {
    return {
      valid: false,
      errors: ['Remote URL did not return valid JSON manifest data.'],
      warnings: [],
    };
  }

  // Surface a helpful error if a Nuvio JS-scraper repository index was pasted directly here
  if (
    json &&
    typeof json === 'object' &&
    !Array.isArray(json) &&
    Array.isArray((json as Record<string, unknown>).scrapers)
  ) {
    return {
      valid: false,
      errors: [
        'This URL is a Nuvio JavaScript-scraper repository index, not an HTTPS JSON Stremio/P9TV add-on manifest. Add it in Plugin Repositories to inspect compatibility.',
      ],
      warnings: [],
    };
  }

  return validateAddonManifestInput(json, normalized, options);
}

export function resolveAuthorizedStreamsForItem(
  _mediaTitle: string,
  _sharedAddons: AddonInstallation[]
): StreamSource[] {
  return [];
}

const imdbCache = new Map<string, string>();

export interface SmartFetchResult {
  ok: boolean;
  status: number;
  body: string;
  error?: string;
}

/**
 * Fetches text over HTTPS with automatic Electron IPC / Android Capacitor native fallback
 * when WebView CORS blocks third-party GitHub/Stremio hosts.
 */
export async function smartFetchDetailed(
  targetUrl: string,
  timeoutMs = 10000
): Promise<SmartFetchResult> {
  let fetchError = 'Network error';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json, text/plain, */*' },
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
      signal: controller.signal,
    });
    clearTimeout(timer);
    const body = await res.text();
    if (res.ok) {
      return { ok: true, status: res.status, body };
    }
    return {
      ok: false,
      status: res.status,
      body,
      error: `HTTP ${res.status} ${res.statusText}`.trim(),
    };
  } catch (err) {
    fetchError = err instanceof Error ? err.message : 'CORS or network error';
  }

  if (typeof window !== 'undefined') {
    const desktop = (
      window as unknown as {
        p9tvDesktop?: {
          httpRequest?: (opts: {
            url: string;
            method: string;
          }) => Promise<{ status: number; body: string }>;
        };
      }
    ).p9tvDesktop;
    if (desktop?.httpRequest) {
      try {
        const res = await desktop.httpRequest({ url: targetUrl, method: 'GET' });
        if (res.status >= 200 && res.status < 300) {
          return { ok: true, status: res.status, body: res.body };
        }
        return {
          ok: false,
          status: res.status,
          body: res.body,
          error: `HTTP ${res.status}`,
        };
      } catch (err) {
        fetchError = err instanceof Error ? err.message : fetchError;
      }
    }

    const capPlugin = (
      Capacitor as unknown as {
        Plugins?: {
          P9Updater?: {
            httpRequest?: (opts: {
              url: string;
              method: string;
            }) => Promise<{ status: number; body: string }>;
          };
        };
      }
    ).Plugins?.P9Updater;
    if (Capacitor.isNativePlatform() && capPlugin?.httpRequest) {
      try {
        const res = await capPlugin.httpRequest({ url: targetUrl, method: 'GET' });
        if (res.status >= 200 && res.status < 300) {
          return { ok: true, status: res.status, body: res.body };
        }
        return {
          ok: false,
          status: res.status,
          body: res.body,
          error: `HTTP ${res.status}`,
        };
      } catch (err) {
        fetchError = err instanceof Error ? err.message : fetchError;
      }
    }
  }

  return { ok: false, status: 0, body: '', error: fetchError };
}

/**
 * Resolves an IMDb ID (`tt...`) for any movie or series via Stremio's public HTTPS Cinemeta catalog
 * so installed Stremio add-ons work even when no TMDB API key is entered.
 */
export async function smartFetchText(
  targetUrl: string,
  timeoutMs = 10000
): Promise<string | null> {
  const res = await smartFetchDetailed(targetUrl, timeoutMs);
  return res.ok ? res.body : null;
}

export async function resolveImdbIdForMedia(item: {
  title: string;
  imdbId?: string;
  mediaType: MediaType;
  releaseYear?: string;
}): Promise<string | undefined> {
  if (item.imdbId && item.imdbId.startsWith('tt')) {
    return item.imdbId;
  }
  const cacheKey = `${item.mediaType}:${item.title.toLowerCase()}:${item.releaseYear || ''}`;
  const cached = imdbCache.get(cacheKey);
  if (cached) return cached;

  const stremioType = item.mediaType === 'tv' ? 'series' : 'movie';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const url = `https://v3-cinemeta.strem.io/catalog/${stremioType}/top/search=${encodeURIComponent(
      item.title
    )}.json`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      metas?: Array<{ id?: string; name?: string; releaseInfo?: string }>;
    };
    const metas = data.metas || [];
    const exact =
      metas.find(
        (m) =>
          m.id?.startsWith('tt') &&
          m.name?.toLowerCase() === item.title.toLowerCase() &&
          (!item.releaseYear || (m.releaseInfo || '').includes(item.releaseYear))
      ) ||
      metas.find((m) => m.id?.startsWith('tt') && m.name?.toLowerCase() === item.title.toLowerCase()) ||
      metas.find((m) => m.id?.startsWith('tt'));

    if (exact?.id) {
      imdbCache.set(cacheKey, exact.id);
      return exact.id;
    }
  } catch {
    // Graceful fallback if offline
  }
  return undefined;
}

function buildStremioResourceUrl(
  manifestUrl: string,
  resource: 'stream' | 'subtitles',
  stremioType: 'movie' | 'series',
  stremioId: string
): string {
  const encodedId = encodeURIComponent(stremioId);
  try {
    const u = new URL(manifestUrl);
    const basePath = u.pathname.replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
    u.pathname = `${basePath}/${resource}/${stremioType}/${encodedId}.json`;
    return u.toString();
  } catch {
    const base = manifestUrl.replace(/\/manifest\.json(\?.*)?$/i, '').replace(/\/+$/, '');
    return `${base}/${resource}/${stremioType}/${encodedId}.json`;
  }
}

/**
 * Queries every enabled, stream-permitted Stremio add-on
 * using the standard Stremio protocol: `<base>/stream/<movie|series>/<id>.json`.
 */
export async function fetchStremioAddonStreams(
  item: { id: number; title: string; imdbId?: string; mediaType: MediaType; releaseYear?: string },
  sharedAddons: AddonInstallation[],
  seasonNumber?: number,
  episodeNumber?: number
): Promise<{ streams: StreamSource[]; resolvedImdbId?: string }> {
  const thirdPartyAddons = sharedAddons.filter(
    (a) =>
      a.enabled &&
      a.manifest.id !== 'org.p9tv.open-cinema' &&
      a.manifest.id !== 'org.p9tv.archive-cinema' &&
      a.grantedPermissions.includes('streams') &&
      /^https?:\/\//i.test(a.manifest.manifestUrl) &&
      a.manifest.types.includes(item.mediaType)
  );

  if (thirdPartyAddons.length === 0) {
    return { streams: [], resolvedImdbId: item.imdbId };
  }

  const resolvedImdbId = await resolveImdbIdForMedia(item);
  const stremioType = item.mediaType === 'tv' ? 'series' : 'movie';
  const baseId = resolvedImdbId || `tmdb:${item.id}`;
  const stremioId =
    item.mediaType === 'tv'
      ? `${baseId}:${seasonNumber || 1}:${episodeNumber || 1}`
      : baseId;

  const collected: StreamSource[] = [];

  await Promise.all(
    thirdPartyAddons.map(async (addon) => {
      try {
        const endpoint = buildStremioResourceUrl(
          addon.manifest.manifestUrl,
          'stream',
          stremioType,
          stremioId
        );
        const rawText = await smartFetchText(endpoint, 10000);
        if (!rawText) return;

        const data = JSON.parse(rawText) as { streams?: Array<Record<string, unknown>> };
        for (const [idx, s] of (data.streams || []).entries()) {
          const url = typeof s.url === 'string' ? s.url.trim() : '';
          const externalUrl = typeof s.externalUrl === 'string' ? s.externalUrl.trim() : '';
          const ytId = typeof s.ytId === 'string' ? s.ytId.trim() : '';

          const rawName = typeof s.name === 'string' ? s.name.trim() : '';
          const rawTitle =
            typeof s.title === 'string'
              ? s.title.trim()
              : typeof s.description === 'string'
              ? s.description.trim()
              : '';
          const cleanLabel = redactSensitiveText(
            [rawName, rawTitle].filter(Boolean).join(' • ').replace(/\s+/g, ' ').slice(0, 140)
          );
          const label = cleanLabel || `${addon.manifest.name} Stream ${idx + 1}`;

          const embeddedSubs: SubtitleTrack[] = Array.isArray(s.subtitles)
            ? (s.subtitles as Array<Record<string, unknown>>)
                .filter((sub) => typeof sub.url === 'string' && String(sub.url).startsWith('http'))
                .map((sub, sIdx) => {
                  const lang = String(sub.lang || 'eng');
                  return {
                    id: `stream-${addon.manifest.id}-${idx}-sub-${sIdx}`,
                    label: `${formatSubtitleLanguage(lang)} (${addon.manifest.name})`,
                    language: lang,
                    src: String(sub.url),
                  };
                })
            : [];

          const quality: StreamSource['quality'] = /4k|2160/i.test(label)
            ? '4K HDR'
            : /1080/i.test(label)
            ? '1080p'
            : /720/i.test(label)
            ? '720p'
            : 'Auto';

          if (url.startsWith('https://') || url.startsWith('http://')) {
            const isHls = /\.m3u8(\?|$)/i.test(url);
            collected.push({
              id: `${addon.manifest.id}-${idx}`,
              label,
              quality,
              url,
              streamKind: isHls ? 'hls' : 'direct',
              mimeType: isHls ? 'application/x-mpegURL' : undefined,
              providerName: addon.manifest.name,
              verified: addon.manifest.verifiedPublisher,
              subtitles: embeddedSubs.length > 0 ? embeddedSubs : undefined,
            });
          } else if (/^https?:\/\//i.test(externalUrl)) {
            collected.push({
              id: `${addon.manifest.id}-ext-${idx}`,
              label,
              quality,
              url: '',
              externalUrl,
              streamKind: 'external',
              providerName: addon.manifest.name,
              verified: addon.manifest.verifiedPublisher,
              subtitles: embeddedSubs.length > 0 ? embeddedSubs : undefined,
            });
          } else if (/^[a-zA-Z0-9_-]{6,20}$/.test(ytId)) {
            collected.push({
              id: `${addon.manifest.id}-yt-${idx}`,
              label,
              quality,
              url: '',
              externalUrl: `https://www.youtube.com/watch?v=${ytId}`,
              streamKind: 'external',
              providerName: addon.manifest.name,
              verified: addon.manifest.verifiedPublisher,
              subtitles: embeddedSubs.length > 0 ? embeddedSubs : undefined,
            });
          }
        }
      } catch {
        // Ignore individual add-on network/CORS failures gracefully
      }
    })
  );

  return { streams: collected, resolvedImdbId };
}

const SUBTITLE_LANG_NAMES: Record<string, string> = {
  en: 'English',
  eng: 'English',
  ar: 'Arabic',
  ara: 'Arabic',
  es: 'Spanish',
  spa: 'Spanish',
  fr: 'French',
  fre: 'French',
  fra: 'French',
  de: 'German',
  ger: 'German',
  deu: 'German',
  ja: 'Japanese',
  jpn: 'Japanese',
  ko: 'Korean',
  kor: 'Korean',
  pt: 'Portuguese',
  por: 'Portuguese',
  pob: 'Portuguese (BR)',
  it: 'Italian',
  ita: 'Italian',
  ru: 'Russian',
  rus: 'Russian',
  tr: 'Turkish',
  tur: 'Turkish',
  hi: 'Hindi',
  hin: 'Hindi',
  zh: 'Chinese',
  chi: 'Chinese',
  zho: 'Chinese',
  nl: 'Dutch',
  dut: 'Dutch',
  pl: 'Polish',
  pol: 'Polish',
  sv: 'Swedish',
  swe: 'Swedish',
};

function formatSubtitleLanguage(code: string): string {
  const clean = code.trim().toLowerCase();
  return SUBTITLE_LANG_NAMES[clean] || code.toUpperCase();
}

function getSubtitleManifestUrl(addon: AddonInstallation): string {
  if (
    addon.manifest.id === 'org.p9tv.opensubs-vtt' ||
    addon.manifest.manifestUrl.includes('subtitles.p9tv.app')
  ) {
    return 'https://opensubtitles-v3.strem.io/manifest.json';
  }
  return addon.manifest.manifestUrl;
}

/**
 * Queries EVERY enabled add-on that has `subtitles` permission using the Stremio protocol:
 * `<base>/subtitles/<movie|series>/<id>.json`
 */
export async function fetchStremioAddonSubtitles(
  item: { id: number; title: string; imdbId?: string; mediaType: MediaType; releaseYear?: string },
  sharedAddons: AddonInstallation[],
  seasonNumber?: number,
  episodeNumber?: number
): Promise<SubtitleTrack[]> {
  const subAddons = sharedAddons.filter(
    (a) =>
      a.enabled &&
      a.grantedPermissions.includes('subtitles') &&
      /^https?:\/\//i.test(a.manifest.manifestUrl) &&
      (a.manifest.types.length === 0 || a.manifest.types.includes(item.mediaType))
  );

  if (subAddons.length === 0) return [];

  const resolvedImdbId = await resolveImdbIdForMedia(item);
  const stremioType = item.mediaType === 'tv' ? 'series' : 'movie';
  const baseId = resolvedImdbId || `tmdb:${item.id}`;
  const stremioId =
    item.mediaType === 'tv'
      ? `${baseId}:${seasonNumber || 1}:${episodeNumber || 1}`
      : baseId;

  const collected: SubtitleTrack[] = [];
  const seenUrls = new Set<string>();
  const perLangCounts = new Map<string, number>();

  await Promise.all(
    subAddons.map(async (addon) => {
      try {
        const endpoint = buildStremioResourceUrl(
          getSubtitleManifestUrl(addon),
          'subtitles',
          stremioType,
          stremioId
        );
        const rawText = await smartFetchText(endpoint, 10000);
        if (!rawText) return;

        const data = JSON.parse(rawText) as { subtitles?: Array<Record<string, unknown>> };
        for (const [idx, sub] of (data.subtitles || []).slice(0, 150).entries()) {
          const rawUrl = typeof sub.url === 'string' ? sub.url.trim() : '';
          if (!rawUrl.startsWith('https://') && !rawUrl.startsWith('http://')) continue;
          if (seenUrls.has(rawUrl)) continue;

          const langCode = String(sub.lang || 'eng');
          const langName = formatSubtitleLanguage(langCode);
          const countForLang = perLangCounts.get(langName) || 0;
          if (countForLang >= 6) continue;

          seenUrls.add(rawUrl);
          perLangCounts.set(langName, countForLang + 1);

          const fileName =
            typeof sub.subtitleFileName === 'string'
              ? sub.subtitleFileName
              : typeof sub.title === 'string'
              ? sub.title
              : '';
          const shortTag = fileName
            ? fileName.replace(/\.(srt|vtt|ass|ssa)$/i, '').slice(0, 32)
            : `#${idx + 1}`;

          collected.push({
            id: `${addon.manifest.id}-${String(sub.id || idx)}`,
            label: `${langName} • ${addon.manifest.name} (${shortTag})`,
            language: langCode,
            src: rawUrl,
          });
        }
      } catch {
        // Ignore individual subtitle add-on failure
      }
    })
  );

  return collected;
}

function parseTimestampSeconds(ts: string): number {
  const clean = ts.trim().replace(',', '.').split(' ')[0];
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return NaN;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return NaN;
}

function cleanSubtitleCueText(raw: string): string {
  return raw
    .replace(/\\N/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

export function parseSrtOrVttText(raw: string): Array<{ start: number; end: number; text: string }> {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Support ASS/SSA Dialogue lines if an add-on serves .ass subtitles
  if (/^\s*Dialogue\s*:/im.test(normalized)) {
    const assCues: Array<{ start: number; end: number; text: string }> = [];
    for (const line of normalized.split('\n')) {
      if (!line.startsWith('Dialogue:')) continue;
      const parts = line.slice('Dialogue:'.length).split(',');
      if (parts.length < 10) continue;
      const start = parseTimestampSeconds(parts[1]);
      const end = parseTimestampSeconds(parts[2]);
      const text = cleanSubtitleCueText(parts.slice(9).join(','));
      if (!Number.isNaN(start) && !Number.isNaN(end) && text) {
        assCues.push({ start, end, text });
      }
    }
    if (assCues.length > 0) return assCues;
  }

  const blocks = normalized.split(/\n{2,}/);
  const cues: Array<{ start: number; end: number; text: string }> = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;

    const [startRaw, endRaw] = lines[timeIdx].split('-->');
    const start = parseTimestampSeconds(startRaw || '');
    const end = parseTimestampSeconds(endRaw || '');
    if (Number.isNaN(start) || Number.isNaN(end)) continue;

    const text = cleanSubtitleCueText(lines.slice(timeIdx + 1).join('\n'));
    if (text) {
      cues.push({ start, end, text });
    }
  }

  return cues;
}

export async function fetchAndParseSubtitleCues(
  srcUrl: string
): Promise<Array<{ start: number; end: number; text: string }>> {
  const text = await smartFetchText(srcUrl, 12000);
  if (!text) return [];
  return parseSrtOrVttText(text);
}

function buildRepositoryCandidateUrls(parsedUrl: URL): string[] {
  const candidates: string[] = [];
  const pushUnique = (u: string) => {
    if (!candidates.includes(u)) candidates.push(u);
  };

  if (parsedUrl.hostname === 'github.com' || parsedUrl.hostname === 'www.github.com') {
    const parts = parsedUrl.pathname.split('/').filter(Boolean);
    if (parts.length >= 4 && (parts[2] === 'blob' || parts[2] === 'raw')) {
      const [owner, repo, , branch, ...rest] = parts;
      pushUnique(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}`);
      return candidates;
    }
    if (parts.length >= 4 && parts[2] === 'tree') {
      const [owner, repo, , branch, ...rest] = parts;
      const prefix = rest.length > 0 ? `${rest.join('/')}/` : '';
      for (const file of ['manifest.json', 'repo.json', 'plugins.json']) {
        pushUnique(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${prefix}${file}`);
      }
      return candidates;
    }
    if (parts.length === 2) {
      const [owner, repoRaw] = parts;
      const repo = repoRaw.replace(/\.git$/i, '');
      for (const branch of ['main', 'master']) {
        for (const file of ['manifest.json', 'repo.json', 'plugins.json']) {
          pushUnique(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${file}`);
        }
      }
      return candidates;
    }
  }

  pushUnique(parsedUrl.toString());
  if (!parsedUrl.pathname.endsWith('.json')) {
    const basePath = parsedUrl.pathname.replace(/\/+$/, '');
    for (const file of ['manifest.json', 'repo.json', 'plugins.json']) {
      const u = new URL(parsedUrl.toString());
      u.pathname = `${basePath}/${file}`;
      pushUnique(u.toString());
    }
  }
  return candidates;
}

/**
 * Fetches & safely parses any HTTPS plugin repository URL (Stremio / Nuvio JSON index,
 * GitHub raw JSON list, array of manifests, or `{ addons/plugins/manifests: [...] }`).
 * Strictly blocks arbitrary executable JS/APK payloads and enforces HTTPS when configured.
 */
export async function fetchPluginRepository(
  rawUrl: string,
  options: { requireHttps: boolean }
): Promise<{
  ok: boolean;
  error?: string;
  warnings?: string[];
  repository?: PluginRepository;
}> {
  const rawTrimmed = rawUrl.trim();
  if (!rawTrimmed) {
    return { ok: false, error: 'Paste a plugin repository URL before clicking Add Repository.' };
  }

  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawTrimmed)
    ? rawTrimmed
    : `https://${rawTrimmed}`;
  const normalized = normalizeManifestUrl(withScheme);

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(normalized);
  } catch {
    return { ok: false, error: 'Repository URL must be a valid https:// JSON or GitHub address.' };
  }

  if (parsedUrl.protocol === 'javascript:' || parsedUrl.protocol === 'data:') {
    return { ok: false, error: 'Blocked: Executable or data URI schemes are strictly prohibited.' };
  }
  if (options.requireHttps && parsedUrl.protocol !== 'https:') {
    return { ok: false, error: 'Blocked: Plugin repository URLs must use HTTPS.' };
  }
  if (/\.(apk|exe|bat|ps1|sh|dll|so|js|mjs|cjs|cs3|jar|dex)(\?|$)/i.test(parsedUrl.pathname)) {
    return { ok: false, error: 'Blocked: Repository URL cannot point to executable scripts or binaries.' };
  }

  const hostLower = parsedUrl.hostname.toLowerCase();
  if (
    (hostLower === 'nuvioplugin.com' || hostLower.endsWith('.nuvioplugin.com')) &&
    !parsedUrl.pathname.endsWith('.json')
  ) {
    return {
      ok: false,
      error:
        'nuvioplugin.com is a Nuvio web catalog linking to JavaScript-scraper repositories (.js files). P9TV strictly forbids arbitrary JavaScript execution and only supports safe HTTPS JSON add-on manifests (Stremio / P9TV protocol).',
    };
  }
  if (
    (hostLower === 'cloudstreamrepo.com' || hostLower.endsWith('.cloudstreamrepo.com')) &&
    !parsedUrl.pathname.endsWith('.json')
  ) {
    return {
      ok: false,
      error:
        'cloudstreamrepo.com is a CloudStream web catalog linking to compiled Android DEX/JAR extensions (.cs3/.jar). P9TV blocks native/compiled code execution and only installs safe HTTPS JSON manifests (Stremio / P9TV protocol).',
    };
  }

  const candidateUrls = buildRepositoryCandidateUrls(parsedUrl);

  let fetchedJson: unknown = null;
  let resolvedUrl = normalized;
  let lastError = 'Could not fetch repository JSON.';

  for (const url of candidateUrls) {
    const res = await smartFetchDetailed(url, 9000);
    if (!res.ok) {
      lastError = res.error || (res.status ? `HTTP ${res.status}` : 'Network or CORS error');
      continue;
    }
    try {
      fetchedJson = JSON.parse(res.body);
      resolvedUrl = url;
      break;
    } catch {
      lastError = `Response from ${url} is not valid JSON`;
    }
  }

  if (!fetchedJson) {
    return { ok: false, error: `Repository load failed (${lastError}).` };
  }

  // Follow CloudStream `repo.json` -> `pluginLists` index if present so `.cs3/.jar` binaries are diagnosed clearly
  if (
    fetchedJson &&
    typeof fetchedJson === 'object' &&
    !Array.isArray(fetchedJson) &&
    Array.isArray((fetchedJson as Record<string, unknown>).pluginLists)
  ) {
    const lists = (fetchedJson as Record<string, unknown>).pluginLists as unknown[];
    const listEntries: Array<Record<string, unknown>> = [];
    for (const rawListUrl of lists.slice(0, 3)) {
      if (typeof rawListUrl !== 'string') continue;
      let absListUrl = '';
      try {
        absListUrl = new URL(normalizeManifestUrl(rawListUrl), resolvedUrl).toString();
      } catch {
        continue;
      }
      if (options.requireHttps && !absListUrl.startsWith('https://')) continue;
      const listRes = await smartFetchDetailed(absListUrl, 9000);
      if (!listRes.ok) continue;
      try {
        const parsedList: unknown = JSON.parse(listRes.body);
        if (Array.isArray(parsedList)) {
          for (const item of parsedList) {
            if (item && typeof item === 'object') {
              listEntries.push(item as Record<string, unknown>);
            }
          }
        }
      } catch {
        // ignore invalid list
      }
    }
    if (listEntries.length > 0) {
      const rootMeta = fetchedJson as Record<string, unknown>;
      fetchedJson = {
        name: typeof rootMeta.name === 'string' ? rootMeta.name : parsedUrl.hostname,
        description: typeof rootMeta.description === 'string' ? rootMeta.description : undefined,
        plugins: listEntries,
      };
    }
  }

  const extractArray = (data: unknown): Array<Record<string, unknown>> => {
    if (Array.isArray(data)) {
      return data.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    }
    if (!data || typeof data !== 'object') return [];
    const obj = data as Record<string, unknown>;
    const listKeys = [
      'plugins',
      'addons',
      'manifests',
      'items',
      'scrapers',
      'extensions',
      'providers',
      'repositories',
    ];
    for (const k of listKeys) {
      const val = obj[k];
      if (Array.isArray(val)) {
        return val.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
      }
    }
    if (typeof obj.id === 'string' && typeof obj.name === 'string') {
      return [obj];
    }
    return [];
  };

  const rootObj =
    fetchedJson && typeof fetchedJson === 'object' && !Array.isArray(fetchedJson)
      ? (fetchedJson as Record<string, unknown>)
      : {};
  const repoName =
    (typeof rootObj.name === 'string' && rootObj.name.trim()) ||
    parsedUrl.hostname ||
    'Plugin Repository';

  const rawEntries = extractArray(fetchedJson);
  const plugins: RepoPluginEntry[] = [];
  const seenUrls = new Set<string>();
  const skippedJsScrapers: Array<{ name: string; file: string }> = [];
  const skippedBinaryPlugins: Array<{ name: string; file: string }> = [];

  for (const [idx, entry] of rawEntries.entries()) {
    const manifestObj =
      entry.manifest && typeof entry.manifest === 'object'
        ? (entry.manifest as Record<string, unknown>)
        : entry;

    const rawFilename =
      (typeof entry.filename === 'string' && entry.filename.trim()) ||
      (typeof entry.script === 'string' && entry.script.trim()) ||
      (typeof entry.entry === 'string' && entry.entry.trim()) ||
      '';

    const rawManifestUrl =
      (typeof entry.transportUrl === 'string' && entry.transportUrl) ||
      (typeof entry.manifestUrl === 'string' && entry.manifestUrl) ||
      (typeof entry.jsonUrl === 'string' && entry.jsonUrl) ||
      (typeof entry.url === 'string' && entry.url) ||
      (typeof entry.manifest === 'string' && entry.manifest) ||
      (typeof manifestObj.manifestUrl === 'string' && manifestObj.manifestUrl) ||
      (rawEntries.length === 1 && !rawFilename ? resolvedUrl : '');

    if (!rawManifestUrl) {
      if (rawFilename && /\.(js|mjs|cjs)(\?|$)/i.test(rawFilename)) {
        skippedJsScrapers.push({
          name: String(manifestObj.name || entry.name || entry.id || `Scraper ${idx + 1}`).trim(),
          file: rawFilename,
        });
      }
      continue;
    }

    const candidateManifestUrl = normalizeManifestUrl(rawManifestUrl);
    let absUrl: string;
    try {
      absUrl = new URL(candidateManifestUrl, resolvedUrl).toString();
    } catch {
      continue;
    }

    if (options.requireHttps && !absUrl.startsWith('https://')) continue;
    if (/\.(cs3|jar|dex|apk|exe|bat|ps1|sh|dll|so)(\?|$)/i.test(absUrl)) {
      skippedBinaryPlugins.push({
        name: String(manifestObj.name || entry.name || entry.internalName || `Extension ${idx + 1}`).trim(),
        file: absUrl,
      });
      continue;
    }
    if (/\.(js|mjs|cjs)(\?|$)/i.test(absUrl)) {
      skippedJsScrapers.push({
        name: String(manifestObj.name || entry.name || `Plugin ${idx + 1}`).trim(),
        file: absUrl,
      });
      continue;
    }
    if (seenUrls.has(absUrl)) continue;
    seenUrls.add(absUrl);

    const id = String(manifestObj.id || entry.id || `repo.plugin.${idx}`).trim();
    const name = String(manifestObj.name || entry.name || `Plugin ${idx + 1}`).trim();
    const version =
      typeof manifestObj.version === 'string'
        ? manifestObj.version
        : typeof entry.version === 'string'
        ? entry.version
        : '1.0.0';
    const description =
      typeof manifestObj.description === 'string'
        ? manifestObj.description
        : typeof entry.description === 'string'
        ? entry.description
        : '';
    const publisher =
      typeof manifestObj.publisher === 'string'
        ? manifestObj.publisher
        : typeof entry.author === 'string'
        ? entry.author
        : parsedUrl.hostname;

    plugins.push({
      id,
      name,
      version,
      description,
      manifestUrl: absUrl,
      publisher,
    });
  }

  if (plugins.length === 0) {
    if (skippedBinaryPlugins.length > 0) {
      const sampleNames = skippedBinaryPlugins
        .slice(0, 4)
        .map((s) => s.name)
        .join(', ');
      return {
        ok: false,
        error: `Incompatible format (blocked for security): "${repoName}" is a CloudStream compiled bytecode repository (${skippedBinaryPlugins.length} binary .cs3/.jar extensions including ${sampleNames}). P9TV strictly forbids compiled native/executable plugins and only installs safe HTTPS JSON manifests (Stremio / P9TV protocol).`,
      };
    }
    if (skippedJsScrapers.length > 0) {
      const sampleNames = skippedJsScrapers
        .slice(0, 4)
        .map((s) => s.name)
        .join(', ');
      return {
        ok: false,
        error: `Incompatible format (blocked for security): "${repoName}" is a Nuvio JavaScript-scraper repository (${skippedJsScrapers.length} executable .js files including ${sampleNames}; e.g. ${skippedJsScrapers[0].file}). P9TV strictly forbids arbitrary JavaScript execution and only installs safe HTTPS JSON manifests (Stremio / P9TV protocol).`,
      };
    }
    return {
      ok: false,
      error:
        'No valid HTTPS JSON add-on manifests found inside this repository (only non-HTTPS, missing manifestUrl/transportUrl, or executable links were present).',
    };
  }

  const warnings: string[] = [];
  if (skippedBinaryPlugins.length > 0) {
    warnings.push(
      `Security filter skipped ${skippedBinaryPlugins.length} compiled CloudStream .cs3/.jar extension(s) in "${repoName}".`
    );
  }
  if (skippedJsScrapers.length > 0) {
    warnings.push(
      `Security filter skipped ${skippedJsScrapers.length} executable .js scraper entry/entries in "${repoName}".`
    );
  }

  const repoDesc =
    typeof rootObj.description === 'string' && rootObj.description.trim()
      ? rootObj.description.trim()
      : `${plugins.length} plugin manifest${plugins.length === 1 ? '' : 's'} available`;

  return {
    ok: true,
    warnings: warnings.length > 0 ? warnings : undefined,
    repository: {
      id: `repo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: repoName,
      url: resolvedUrl,
      description: repoDesc,
      addedAt: Date.now(),
      lastSyncedAt: Date.now(),
      plugins,
    },
  };
}

export interface CrossDeviceSyncPayload {
  v: 1;
  addons: AddonInstallation[];
  repositories: PluginRepository[];
  appLanguage?: string;
  tmdbApiKey?: string;
}

export function encodeCrossDeviceSyncCode(payload: CrossDeviceSyncPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return `P9TV-SYNC:${btoa(binary)}`;
}

export function decodeCrossDeviceSyncCode(raw: string): {
  ok: boolean;
  error?: string;
  payload?: CrossDeviceSyncPayload;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: 'Paste a P9TV sync code or JSON bundle.' };
  try {
    let jsonText = trimmed;
    if (trimmed.startsWith('P9TV-SYNC:')) {
      const b64 = trimmed.slice('P9TV-SYNC:'.length).trim();
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      jsonText = new TextDecoder().decode(bytes);
    }
    const parsed = JSON.parse(jsonText) as Partial<CrossDeviceSyncPayload>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Invalid sync bundle format.' };
    }
    return {
      ok: true,
      payload: {
        v: 1,
        addons: Array.isArray(parsed.addons) ? parsed.addons : [],
        repositories: Array.isArray(parsed.repositories) ? parsed.repositories : [],
        appLanguage: typeof parsed.appLanguage === 'string' ? parsed.appLanguage : undefined,
        tmdbApiKey: typeof parsed.tmdbApiKey === 'string' ? parsed.tmdbApiKey : undefined,
      },
    };
  } catch {
    return { ok: false, error: 'Invalid or corrupted P9TV sync code.' };
  }
}

import { BUILTIN_VERIFIED_ADDONS } from './addons';
import type {
  Account,
  AccountAllSettings,
  ContinueWatchingItem,
  Profile,
} from '../types';

const ACCOUNTS_KEY = 'p9tv.accounts.v1';
const SESSION_KEY = 'p9tv.session.accountId.v1';
const ACCOUNTS_EPOCH_KEY = 'p9tv.accounts.epoch.v1';
const CURRENT_ACCOUNTS_EPOCH = '2026-12-17-wipe-v2';

function ensureAccountsEpoch(): void {
  try {
    if (localStorage.getItem(ACCOUNTS_EPOCH_KEY) !== CURRENT_ACCOUNTS_EPOCH) {
      localStorage.removeItem(ACCOUNTS_KEY);
      localStorage.removeItem(SESSION_KEY);
      localStorage.setItem(ACCOUNTS_EPOCH_KEY, CURRENT_ACCOUNTS_EPOCH);
    }
  } catch {
    // ignore storage errors
  }
}

export interface AvatarPreset {
  id: string;
  label: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
  dataUrl: string;
}

function makePresetSvgDataUrl(bgFrom: string, bgTo: string, accent: string, shape: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bgFrom}"/>
        <stop offset="100%" stop-color="${bgTo}"/>
      </linearGradient>
    </defs>
    <rect width="128" height="128" rx="64" fill="url(#g)"/>
    ${shape.replace(/ACCENT/g, accent)}
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'crimson-cinephile',
    label: 'Crimson Director',
    bgFrom: '#2E0D1B',
    bgTo: '#09090B',
    accent: '#E05268',
    dataUrl: makePresetSvgDataUrl(
      '#2E0D1B',
      '#09090B',
      '#E05268',
      '<circle cx="64" cy="48" r="22" fill="#FFFFFF" fill-opacity="0.92"/><path d="M26 112c6-22 22-32 38-32s32 10 38 32" fill="ACCENT"/>'
    ),
  },
  {
    id: 'obsidian-tv',
    label: 'Living Room TV',
    bgFrom: '#171116',
    bgTo: '#6F1D32',
    accent: '#E05268',
    dataUrl: makePresetSvgDataUrl(
      '#171116',
      '#6F1D32',
      '#E05268',
      '<rect x="26" y="34" width="76" height="50" rx="8" fill="#09090B" stroke="ACCENT" stroke-width="5"/><rect x="46" y="92" width="36" height="6" rx="3" fill="#FFFFFF"/><path d="M56 49L76 59L56 69V49Z" fill="ACCENT"/>'
    ),
  },
  {
    id: 'midnight-orbit',
    label: 'Sci-Fi Explorer',
    bgFrom: '#0F172A',
    bgTo: '#3B0764',
    accent: '#38BDF8',
    dataUrl: makePresetSvgDataUrl(
      '#0F172A',
      '#3B0764',
      '#38BDF8',
      '<circle cx="64" cy="64" r="24" fill="ACCENT"/><ellipse cx="64" cy="64" rx="48" ry="14" transform="rotate(-22 64 64)" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-opacity="0.85"/>'
    ),
  },
  {
    id: 'emerald-pulse',
    label: 'Night Owl',
    bgFrom: '#052E16',
    bgTo: '#09090B',
    accent: '#10B981',
    dataUrl: makePresetSvgDataUrl(
      '#052E16',
      '#09090B',
      '#10B981',
      '<path d="M74 28a36 36 0 1 0 26 58 28 28 0 1 1-26-58z" fill="ACCENT"/><circle cx="88" cy="40" r="5" fill="#FFFFFF"/>'
    ),
  },
  {
    id: 'amber-reel',
    label: 'Cinema Reel',
    bgFrom: '#451A03',
    bgTo: '#171116',
    accent: '#F59E0B',
    dataUrl: makePresetSvgDataUrl(
      '#451A03',
      '#171116',
      '#F59E0B',
      '<circle cx="64" cy="64" r="34" fill="none" stroke="ACCENT" stroke-width="6"/><circle cx="64" cy="42" r="7" fill="#FFFFFF"/><circle cx="84" cy="74" r="7" fill="#FFFFFF"/><circle cx="44" cy="74" r="7" fill="#FFFFFF"/>'
    ),
  },
  {
    id: 'violet-kids',
    label: 'Starlight',
    bgFrom: '#1E1B4B',
    bgTo: '#4C1D95',
    accent: '#F472B6',
    dataUrl: makePresetSvgDataUrl(
      '#1E1B4B',
      '#4C1D95',
      '#F472B6',
      '<path d="M64 26l10 24 26 2-20 17 6 25-22-14-22 14 6-25-20-17 26-2z" fill="ACCENT"/>'
    ),
  },
];

export function resolveAvatarSrc(profile: Pick<Profile, 'avatarType' | 'avatarValue'>): string {
  if (profile.avatarType === 'upload' && profile.avatarValue) {
    return profile.avatarValue;
  }
  const preset = AVATAR_PRESETS.find((p) => p.id === profile.avatarValue);
  return preset ? preset.dataUrl : AVATAR_PRESETS[0].dataUrl;
}

export interface BannerPreset {
  id: string;
  label: string;
  dataUrl: string;
}

function makeBannerSvgDataUrl(c1: string, c2: string, accent: string, motif: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 220" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
      <radialGradient id="glow" cx="72%" cy="30%" r="60%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.48"/>
        <stop offset="100%" stop-color="${c2}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="600" height="220" fill="url(#bg)"/>
    <rect width="600" height="220" fill="url(#glow)"/>
    ${motif.replace(/ACCENT/g, accent)}
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const BANNER_PRESETS: BannerPreset[] = [
  {
    id: 'crimson-syndicate',
    label: 'Crimson Syndicate',
    dataUrl: makeBannerSvgDataUrl(
      '#2E0D1B',
      '#09090B',
      '#E05268',
      '<path d="M0 170 Q 180 95 360 155 T 600 110 L 600 220 L 0 220 Z" fill="ACCENT" fill-opacity="0.22"/><circle cx="480" cy="70" r="46" fill="none" stroke="ACCENT" stroke-opacity="0.45" stroke-width="2"/>'
    ),
  },
  {
    id: 'neon-skyline',
    label: 'Neon Skyline',
    dataUrl: makeBannerSvgDataUrl(
      '#1E1B4B',
      '#09090B',
      '#06B6D4',
      '<rect x="40" y="90" width="38" height="130" fill="ACCENT" fill-opacity="0.16"/><rect x="92" y="60" width="52" height="160" fill="ACCENT" fill-opacity="0.22"/><rect x="160" y="105" width="44" height="115" fill="ACCENT" fill-opacity="0.14"/><rect x="430" y="55" width="60" height="165" fill="ACCENT" fill-opacity="0.22"/><rect x="505" y="85" width="45" height="135" fill="ACCENT" fill-opacity="0.16"/>'
    ),
  },
  {
    id: 'golden-noir',
    label: 'Golden Noir',
    dataUrl: makeBannerSvgDataUrl(
      '#451A03',
      '#09090B',
      '#F59E0B',
      '<line x1="0" y1="40" x2="600" y2="180" stroke="ACCENT" stroke-opacity="0.28" stroke-width="2"/><line x1="0" y1="190" x2="600" y2="30" stroke="ACCENT" stroke-opacity="0.2" stroke-width="2"/><circle cx="450" cy="90" r="65" fill="ACCENT" fill-opacity="0.18"/>'
    ),
  },
  {
    id: 'velvet-orbit',
    label: 'Velvet Orbit',
    dataUrl: makeBannerSvgDataUrl(
      '#3B0764',
      '#09090B',
      '#E05268',
      '<ellipse cx="320" cy="110" rx="240" ry="54" transform="rotate(-14 320 110)" fill="none" stroke="ACCENT" stroke-opacity="0.45" stroke-width="2.5"/><circle cx="490" cy="65" r="24" fill="ACCENT" fill-opacity="0.35"/>'
    ),
  },
  {
    id: 'emerald-mist',
    label: 'Emerald Mist',
    dataUrl: makeBannerSvgDataUrl(
      '#052E16',
      '#09090B',
      '#10B981',
      '<path d="M0 185 L 150 115 L 280 165 L 430 90 L 600 175 L 600 220 L 0 220 Z" fill="ACCENT" fill-opacity="0.2"/>'
    ),
  },
];

export function resolveBannerSrc(
  profile: Pick<Profile, 'bannerType' | 'bannerValue' | 'isMain'>
): string {
  if (profile.bannerType === 'upload' && profile.bannerValue) {
    return profile.bannerValue;
  }
  const preset = BANNER_PRESETS.find((b) => b.id === profile.bannerValue);
  if (preset) return preset.dataUrl;
  return profile.isMain ? BANNER_PRESETS[0].dataUrl : BANNER_PRESETS[1].dataUrl;
}

export function createDefaultSettings(username: string): AccountAllSettings {
  const cleanHandle = username.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'viewer';
  return {
    account: {
      handle: `@${cleanHandle}`,
      regionCode: 'KW',
      kidsRestricted: false,
    },
    watchParty: {
      defaultRoomLabel: `${username}'s Screening Room`,
      syncTimeline: true,
      micChatEnabled: false,
      serverUrl: '',
    },
    appearance: {
      themeVariant: 'obsidian-crimson',
      primaryColor: '#E05268',
      secondaryColor: '#6F1D32',
      showRatingsOnCards: true,
      reduceAnimations: false,
    },
    layout: {
      navMode: 'auto',
      showWeeklyRankings: true,
      appLanguage: 'en',
    },
    content: {
      tmdbApiKey: '',
      includeAdultMetadata: false,
      language: 'en-US',
    },
    playback: {
      defaultQuality: 'Auto',
      preferredSubtitles: 'English',
      audioLanguage: 'en',
      autoResume: true,
    },
    integrations: {
      requireHttpsManifests: true,
      verifiedPublishersOnly: false,
      nuvioPluginsEnabled: true,
      sharedAddons: BUILTIN_VERIFIED_ADDONS,
      repositories: [],
    },
    tracking: {
      localWatchHistoryEnabled: true,
      completionThreshold: 85,
      externalTracker: 'none',
    },
  };
}

export function createInitialSeedContinueWatching(): ContinueWatchingItem[] {
  return [];
}

export function createMainProfile(username: string): Profile {
  return {
    id: 'profile-main',
    name: username || 'Main Viewer',
    isMain: true,
    avatarType: 'preset',
    avatarValue: AVATAR_PRESETS[0].id,
    bannerType: 'preset',
    bannerValue: BANNER_PRESETS[0].id,
    pinEnabled: false,
    pinHash: null,
    myList: [],
    continueWatching: createInitialSeedContinueWatching(),
    watchHistory: [],
    recentSearches: [],
    preferences: {
      preferredGenres: ['Sci-Fi', 'Thriller', 'Drama'],
      maturityFilter: 'all',
    },
    createdAt: Date.now(),
  };
}

/**
 * In-memory profile & account cache backed by localStorage for zero-latency switching.
 */
class LocalProfileCacheStore {
  private accountsCache: Account[] | null = null;
  private profileMapCache: Map<string, Profile> = new Map();

  private ensureLoaded(): Account[] {
    ensureAccountsEpoch();
    if (this.accountsCache !== null) {
      return this.accountsCache;
    }
    try {
      const raw = localStorage.getItem(ACCOUNTS_KEY);
      const parsed = raw ? (JSON.parse(raw) as Account[]) : [];
      const list = Array.isArray(parsed) ? parsed : [];
      // Remove legacy auto-seeded Continue Watching & removed built-in demo stream add-ons
      this.accountsCache = list.map((acc) => {
        const existingAddons = (
          acc.settings?.integrations?.sharedAddons || BUILTIN_VERIFIED_ADDONS
        ).filter(
          (a) =>
            a.manifest.id !== 'org.p9tv.open-cinema' &&
            a.manifest.id !== 'org.p9tv.archive-cinema'
        );
        return {
          ...acc,
          settings: {
            ...acc.settings,
            integrations: {
              requireHttpsManifests: acc.settings?.integrations?.requireHttpsManifests ?? true,
              verifiedPublishersOnly: acc.settings?.integrations?.verifiedPublishersOnly ?? false,
              nuvioPluginsEnabled: acc.settings?.integrations?.nuvioPluginsEnabled ?? true,
              sharedAddons: existingAddons,
              repositories: acc.settings?.integrations?.repositories || [],
            },
          },
          profiles: (acc.profiles || []).map((p) => ({
            ...p,
            recentSearches: Array.isArray(p.recentSearches) ? p.recentSearches : [],
            continueWatching: (p.continueWatching || []).filter(
              (c) =>
                !(
                  (c.positionSeconds === 1996 && c.progressPercent === 64) ||
                  (c.positionSeconds === 2690 && c.progressPercent === 38)
                )
            ),
          })),
        };
      });
    } catch {
      this.accountsCache = [];
    }
    this.rebuildProfileIndex();
    return this.accountsCache;
  }

  private rebuildProfileIndex(): void {
    this.profileMapCache.clear();
    for (const acc of this.accountsCache || []) {
      for (const p of acc.profiles) {
        this.profileMapCache.set(`${acc.id}:${p.id}`, p);
      }
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(this.accountsCache || []));
    } catch {
      // Storage quota exceeded (e.g. very large GIF upload) — handled cleanly in UI
      throw new Error('Local storage quota exceeded. Try a smaller avatar image or GIF.');
    }
  }

  getAllAccounts(): Account[] {
    return this.ensureLoaded();
  }

  findAccountByIdentifier(emailOrUsername: string): Account | undefined {
    const q = emailOrUsername.trim().toLowerCase();
    return this.ensureLoaded().find(
      (a) => a.email.toLowerCase() === q || a.username.toLowerCase() === q
    );
  }

  getActiveSessionAccount(): Account | null {
    const id = localStorage.getItem(SESSION_KEY);
    if (!id) return null;
    return this.ensureLoaded().find((a) => a.id === id) || null;
  }

  setActiveSessionAccountId(accountId: string | null): void {
    if (accountId) {
      localStorage.setItem(SESSION_KEY, accountId);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }

  saveAccount(account: Account): Account {
    const accounts = this.ensureLoaded();
    const idx = accounts.findIndex((a) => a.id === account.id);
    if (idx >= 0) {
      accounts[idx] = account;
    } else {
      accounts.push(account);
    }
    this.accountsCache = [...accounts];
    this.rebuildProfileIndex();
    this.persist();
    return account;
  }

  deleteAccount(accountId: string): void {
    const accounts = this.ensureLoaded().filter((a) => a.id !== accountId);
    this.accountsCache = [...accounts];
    this.rebuildProfileIndex();
    this.persist();
    if (localStorage.getItem(SESSION_KEY) === accountId) {
      localStorage.removeItem(SESSION_KEY);
    }
  }

  getCachedProfile(accountId: string, profileId: string): Profile | undefined {
    this.ensureLoaded();
    return this.profileMapCache.get(`${accountId}:${profileId}`);
  }
}

export const accountStore = new LocalProfileCacheStore();

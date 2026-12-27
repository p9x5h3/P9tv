export type MainTab = 'home' | 'search' | 'library' | 'profile';

export type AppView =
  | { kind: 'tab'; tab: MainTab }
  | { kind: 'platform'; platformId: string }
  | { kind: 'company'; companyId: string }
  | { kind: 'settings'; category: SettingsCategoryId };

export type SettingsCategoryId =
  | 'account'
  | 'profiles'
  | 'appearance'
  | 'layout'
  | 'content'
  | 'playback'
  | 'info'
  | 'about';

export interface SelectedActorProfile {
  id?: number;
  name: string;
  profilePath?: string | null;
  knownFor?: string;
}

export type MediaType = 'movie' | 'tv';

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profilePath?: string | null;
}

export interface EpisodeItem {
  id: number;
  episodeNumber: number;
  seasonNumber: number;
  name: string;
  overview: string;
  runtimeMinutes: number;
  stillPath?: string | null;
  airDate?: string;
}

export interface SeasonInfo {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  episodes: EpisodeItem[];
}

export interface StreamSource {
  id: string;
  label: string;
  quality: 'Auto' | '1080p' | '4K HDR' | '720p';
  url: string;
  externalUrl?: string;
  streamKind?: 'direct' | 'hls' | 'external';
  mimeType?: string;
  providerName: string;
  sourceCategory?: 'stremio-json' | 'nuvio-plugin';
  repositoryName?: string;
  pluginName?: string;
  verified: boolean;
  isDemoPublicDomain?: boolean;
  audioTracks?: AudioTrack[];
  subtitles?: SubtitleTrack[];
  headers?: Record<string, string>;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  language: string;
  src?: string;
  cues?: Array<{ start: number; end: number; text: string }>;
}

export interface AudioTrack {
  id: string;
  label: string;
  language: string;
}

export interface MediaItem {
  id: number;
  imdbId?: string;
  mediaType: MediaType;
  title: string;
  overview: string;
  tagline?: string;
  genres: string[];
  releaseYear: string;
  releaseDate?: string;
  rating: number;
  voteCount?: number;
  runtimeMinutes?: number;
  posterPath: string | null;
  backdropPath: string | null;
  accentGradient?: string;
  posterTheme?: {
    primary: string;
    secondary: string;
    motif: 'orbit' | 'neon' | 'dune' | 'forest' | 'noir' | 'cyber' | 'ocean' | 'crimson';
  };
  cast?: CastMember[];
  seasons?: SeasonInfo[];
  platformIds?: string[];
  companyIds?: string[];
  isKidsSafe?: boolean;
  isDemoFallback?: boolean;
  trailerKey?: string | null;
  trailers?: Array<{ key: string; title: string }>;
  authorizedStreams?: StreamSource[];
}

export interface ContinueWatchingItem {
  mediaId: number;
  mediaType: MediaType;
  title: string;
  backdropPath: string | null;
  posterPath: string | null;
  posterTheme?: MediaItem['posterTheme'];
  progressPercent: number;
  positionSeconds: number;
  durationSeconds: number;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  updatedAt: number;
}

export interface WatchHistoryItem {
  mediaId: number;
  mediaType: MediaType;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  posterTheme?: MediaItem['posterTheme'];
  rating: number;
  releaseYear: string;
  completed: boolean;
  progressPercent: number;
  watchedAt: number;
  seasonNumber?: number;
  episodeNumber?: number;
}

export interface ProfilePreferences {
  preferredGenres: string[];
  maturityFilter: 'all' | 'teen' | 'kids';
}

export interface Profile {
  id: string;
  name: string;
  isMain: boolean;
  avatarType: 'preset' | 'upload';
  avatarValue: string; // preset ID or FileReader data URL (PNG/JPG/WEBP/animated GIF)
  bannerType?: 'preset' | 'upload';
  bannerValue?: string; // preset ID or FileReader data URL (PNG/JPG/WEBP/animated GIF)
  pinEnabled: boolean;
  pinHash: string | null; // SHA-256 salted PIN hash
  myList: MediaItem[];
  continueWatching: ContinueWatchingItem[];
  watchHistory: WatchHistoryItem[];
  recentSearches?: string[];
  preferences: ProfilePreferences;
  createdAt: number;
}

export type RegionCode = 'KW' | 'US' | 'GB' | 'AE' | 'SA' | 'CA' | 'DE' | 'JP';

export interface AccountSettings {
  handle: string;
  regionCode: RegionCode;
  kidsRestricted: boolean;
}

export interface WatchPartySettings {
  defaultRoomLabel: string;
  syncTimeline: boolean;
  micChatEnabled: boolean;
  serverUrl: string;
}

export interface AppearanceSettings {
  themeVariant: 'obsidian-crimson' | 'amoled-black' | 'velvet-rose' | 'custom';
  primaryColor?: string;
  secondaryColor?: string;
  showRatingsOnCards: boolean;
  reduceAnimations: boolean;
}

export type AppLanguage = 'en' | 'ar' | 'ja' | 'es' | 'fr' | 'de' | 'pt' | 'ko' | 'tr';

export interface LayoutSettings {
  navMode: 'auto' | 'top-bar' | 'compact';
  showWeeklyRankings: boolean;
  appLanguage?: AppLanguage;
}

export interface ContentDiscoverySettings {
  tmdbApiKey: string;
  includeAdultMetadata: boolean;
  language: string;
}

export interface PlaybackSettings {
  defaultQuality: 'Auto' | '1080p' | '4K HDR';
  preferredSubtitles: string;
  audioLanguage: string;
  autoResume: boolean;
}

export type AddonPermission = 'catalog' | 'metadata' | 'subtitles' | 'streams';

export interface AddonManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  publisher: string;
  verifiedPublisher: boolean;
  manifestUrl: string;
  permissions: AddonPermission[];
  types: MediaType[];
  catalogCount?: number;
}

export interface AddonInstallation {
  manifest: AddonManifest;
  enabled: boolean;
  grantedPermissions: AddonPermission[];
  installedAt: number;
  installedByProfileId: string;
}

export interface RepoPluginEntry {
  id: string;
  name: string;
  version?: string;
  description?: string;
  manifestUrl: string;
  publisher?: string;
  kind?: 'stremio-json' | 'nuvio-js';
  enabled?: boolean;
  supportedTypes?: MediaType[];
}

export interface PluginRepository {
  id: string;
  name: string;
  url: string;
  description?: string;
  kind?: 'stremio-json' | 'nuvio-js';
  enabled?: boolean;
  consentGranted?: boolean;
  consentGrantedAt?: number;
  addedAt: number;
  lastSyncedAt: number;
  plugins: RepoPluginEntry[];
}

export interface IntegrationsSettings {
  requireHttpsManifests: boolean;
  verifiedPublishersOnly: boolean;
  nuvioPluginsEnabled?: boolean;
  sharedAddons: AddonInstallation[];
  repositories?: PluginRepository[];
}

export interface NuvioHttpTraceEntry {
  host: string;
  status: number;
  error?: string;
}

export interface NuvioProviderDiagnostic {
  providerId: string;
  providerName: string;
  repositoryId: string;
  repositoryName: string;
  status: 'running' | 'success' | 'empty' | 'error' | 'timeout';
  durationMs: number;
  rawCount: number;
  sanitizedCount: number;
  error?: string;
  httpTrace: NuvioHttpTraceEntry[];
}

export interface NuvioDiscoveryReport {
  timestamp: number;
  mediaTitle: string;
  mediaType: MediaType;
  inputId: number;
  resolvedTmdbId: string;
  resolvedImdbId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  globalEnabled: boolean;
  activeRepoCount: number;
  activeProviderCount: number;
  totalStreamsReturned: number;
  providers: NuvioProviderDiagnostic[];
}

export interface TrackingSettings {
  localWatchHistoryEnabled: boolean;
  completionThreshold: number; // 50 - 95
  externalTracker: 'none' | 'trakt' | 'simkl';
}

export interface AccountAllSettings {
  account: AccountSettings;
  watchParty: WatchPartySettings;
  appearance: AppearanceSettings;
  layout: LayoutSettings;
  content: ContentDiscoverySettings;
  playback: PlaybackSettings;
  integrations: IntegrationsSettings;
  tracking: TrackingSettings;
}

export interface Account {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  passwordSalt: string;
  emailVerified: boolean;
  authBackend: 'local-sha256' | 'firebase' | 'supabase';
  createdAt: number;
  profiles: Profile[];
  activeProfileId: string;
  settings: AccountAllSettings;
}

export interface PlatformInfo {
  id: string;
  name: string;
  tmdbProviderId: number;
  tagline: string;
  accentColor: string;
  badgeText: string;
  regions: string[];
}

export interface CompanyInfo {
  id: string;
  name: string;
  tmdbCompanyId: number;
  monogram: string;
  founded: string;
  tagline: string;
  accentColor: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
  codeBadge?: string;
}

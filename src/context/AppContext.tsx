import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEMO_CATALOG,
} from '../data/platformsAndCompanies';
import {
  decodeCrossDeviceSyncCode,
  encodeCrossDeviceSyncCode,
  fetchAndValidateRemoteManifest,
  fetchPluginRepository,
  resolveAuthorizedStreamsForItem,
  validateAddonManifestInput,
} from '../services/addons';
import { Capacitor } from '@capacitor/core';
import {
  clearRuntimeFirebaseConfig,
  getFirebaseServices,
  isFirebaseConfigured,
  resetFirestoreClient,
  saveRuntimeFirebaseConfig,
} from '../services/firebase';
import {
  firebaseLoginWithEmail,
  firebaseReauthenticateAndDeleteUser,
  firebaseReauthenticateAndUpdateEmail,
  firebaseRefreshVerificationState,
  firebaseRegisterWithEmail,
  firebaseResendVerificationEmail,
  firebaseSendPasswordReset,
  firebaseSignOut,
  subscribeFirebaseAuthState,
} from '../services/firebaseAuth';
import {
  checkDeviceAuthorizationActive,
  deleteAllUserDataFromFirestore,
  getSavedPairedOwnerUid,
  loadOrMigrateFirestoreAccount,
  saveAccountToFirestore,
  setSavedPairedOwnerUid,
  subscribeFirestoreAccount,
} from '../services/firestoreSync';
import {
  approveQrLoginRequest,
  consumeApprovedQrLogin,
  inspectPendingQrRequest,
  parseQrAuthUri,
  rejectQrLoginRequest,
  type ParsedQrAuthUri,
  type QrSessionInspectResult,
} from '../services/qrAuth';
import {
  buildParticipantId,
  generateRoomCode,
  normalizeRoomCode,
  publishWatchPartySignal,
  subscribeWatchPartyRoom,
  toPartyMediaSummary,
  type WatchPartyRoom,
  type WatchPartySignal,
} from '../services/watchParty';
import {
  checkForAppUpdate,
  downloadAndInstallReleaseUpdate,
  subscribeUpdateProgress,
  type RemoteVersionInfo,
} from '../services/updater';
import { isRtlLanguage, translate, type TranslationKey } from '../i18n/translations';
import {
  isValidEmail,
  isValidFourDigitPin,
  localAuthAdapter,
} from '../services/crypto';
import {
  accountStore,
  AVATAR_PRESETS,
} from '../services/storage';
import {
  fetchHomeCatalog,
  type HomeCatalogData,
} from '../services/tmdb';
import type {
  Account,
  AccountAllSettings,
  AddonInstallation,
  AddonPermission,
  AppLanguage,
  AppView,
  ContinueWatchingItem,
  MainTab,
  MediaItem,
  NuvioDiscoveryReport,
  PluginRepository,
  Profile,
  SelectedActorProfile,
  StreamSource,
  ToastMessage,
  WatchHistoryItem,
} from '../types';

export interface ActivePlaybackSession {
  sessionId: number;
  media: MediaItem;
  source: StreamSource | null;
  allSources: StreamSource[];
  startAtSeconds: number;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
}

interface AppContextValue {
  account: Account | null;
  activeProfile: Profile | null;
  view: AppView;
  setView: (view: AppView) => void;
  goToTab: (tab: MainTab) => void;
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  t: (key: TranslationKey) => string;
  appLanguage: AppLanguage;
  availableUpdate: RemoteVersionInfo | null;
  checkingUpdate: boolean;
  applyingUpdate: boolean;
  updateProgress: number | null;
  checkUpdatesNow: (customUrl?: string, quiet?: boolean) => Promise<{
    updateAvailable: boolean;
    error?: string;
    remote?: RemoteVersionInfo;
  }>;
  applyAvailableUpdate: (serverUrl?: string) => Promise<{ ok: boolean; message: string }>;

  // Auth & Firebase Session
  firebaseConfigured: boolean;
  firebaseConfigError: string;
  configureFirebaseProject: (rawConfig: unknown) => { ok: boolean; error?: string };
  resetFirebaseProject: () => void;
  pendingVerificationUser: { uid: string; email: string; displayName: string } | null;
  authInitializing: boolean;
  isPairedDeviceSession: boolean;
  firestoreOwnerUid: string | null;
  canApproveQrRequests: boolean;
  signUp: (params: {
    email: string;
    username: string;
    password: string;
    confirmPassword: string;
  }) => Promise<{ ok: boolean; needsVerification?: boolean; error?: string }>;
  login: (identifier: string, password: string) => Promise<{
    ok: boolean;
    needsVerification?: boolean;
    error?: string;
  }>;
  resendVerificationEmail: () => Promise<{ ok: boolean; error?: string }>;
  checkEmailVerificationNow: () => Promise<{ ok: boolean; verified: boolean; error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateAccountCredentials: (params: {
    newEmail: string;
    newUsername: string;
    password: string;
  }) => Promise<{ ok: boolean; verificationSentForNewEmail?: boolean; error?: string }>;
  deleteAccount: (password: string) => Promise<{ ok: boolean; error?: string }>;
  completeApprovedQrSession: (params: {
    sessionId: string;
    approvedByUid: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  pendingQrConfirm: { parsed: ParsedQrAuthUri; inspected: QrSessionInspectResult } | null;
  qrScannerOpen: boolean;
  openQrScanner: () => void;
  closeQrScanner: () => void;
  submitQrUriInput: (rawUri: string) => Promise<{ ok: boolean; error?: string }>;
  confirmPendingQrLogin: () => Promise<{ ok: boolean; error?: string }>;
  rejectPendingQrLogin: () => Promise<{ ok: boolean; error?: string }>;
  dismissQrConfirm: () => void;

  // Profiles (1 Main + up to 5 Non-Main)
  isProfileSwitcherOpen: boolean;
  setProfileSwitcherOpen: (open: boolean) => void;
  pendingPinProfile: Profile | null;
  requestSwitchProfile: (profileId: string) => void;
  submitProfilePin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  cancelPinPrompt: () => void;
  createProfile: (input: {
    name: string;
    avatarType: 'preset' | 'upload';
    avatarValue: string;
    bannerType?: 'preset' | 'upload';
    bannerValue?: string;
    pin?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateProfile: (
    profileId: string,
    input: {
      name: string;
      avatarType: 'preset' | 'upload';
      avatarValue: string;
      bannerType?: 'preset' | 'upload';
      bannerValue?: string;
      pinAction: 'keep' | 'set' | 'remove';
      newPin?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteProfile: (profileId: string) => { ok: boolean; error?: string };

  // Per-profile Lists & Playback Progress
  isInMyList: (mediaId: number, mediaType: MediaItem['mediaType']) => boolean;
  isWatched: (mediaId: number, mediaType: MediaItem['mediaType']) => boolean;
  toggleMyList: (item: MediaItem) => void;
  updateContinueWatching: (entry: ContinueWatchingItem) => void;
  removeContinueWatching: (mediaId: number, mediaType: MediaItem['mediaType']) => void;
  markAsWatched: (entry: {
    mediaId: number;
    mediaType: MediaItem['mediaType'];
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
    posterTheme?: MediaItem['posterTheme'];
    rating?: number;
    releaseYear?: string;
    seasonNumber?: number;
    episodeNumber?: number;
    seasons?: MediaItem['seasons'];
  }) => void;
  logWatchHistory: (entry: WatchHistoryItem) => void;
  clearWatchHistory: () => void;
  addRecentSearch: (term: string) => void;
  removeRecentSearch: (term: string) => void;
  clearRecentSearches: () => void;

  // Settings & Security-First Shared Add-ons
  updateSettings: <K extends keyof AccountAllSettings>(
    section: K,
    patch: Partial<AccountAllSettings[K]>
  ) => void;
  installAddonFromUrl: (
    manifestUrl: string,
    overrideVerifiedOnly?: boolean
  ) => Promise<{ ok: boolean; message: string; warnings?: string[] }>;
  installAddonFromJson: (
    rawJson: string,
    manifestUrl: string
  ) => { ok: boolean; message: string; warnings?: string[] };
  toggleAddonEnabled: (addonId: string) => void;
  toggleAddonPermission: (addonId: string, permission: AddonPermission) => void;
  removeAddon: (addonId: string) => void;
  addPluginRepository: (
    repoUrl: string
  ) => Promise<{ ok: boolean; message: string; warnings?: string[] }>;
  refreshPluginRepository: (
    repoId: string
  ) => Promise<{ ok: boolean; message: string; warnings?: string[] }>;
  removePluginRepository: (repoId: string) => void;
  grantRepositoryConsent: (repoId: string) => void;
  toggleRepositoryEnabled: (repoId: string) => void;
  toggleRepoPluginEnabled: (repoId: string, manifestUrl: string) => void;
  toggleGlobalNuvioPlugins: (enabled: boolean) => void;
  lastNuvioDiscoveryReport: NuvioDiscoveryReport | null;
  setLastNuvioDiscoveryReport: (report: NuvioDiscoveryReport | null) => void;
  exportSyncBundle: () => string;
  importSyncBundle: (raw: string) => { ok: boolean; message: string };

  // Catalog & Modals
  homeCatalog: HomeCatalogData;
  homeLoading: boolean;
  refreshHomeCatalog: () => Promise<void>;
  selectedMedia: MediaItem | null;
  openMediaDetails: (item: MediaItem) => void;
  closeMediaDetails: () => void;
  selectedActor: SelectedActorProfile | null;
  openActorProfile: (actor: SelectedActorProfile) => void;
  closeActorProfile: () => void;
  playbackSession: ActivePlaybackSession | null;
  startPlayback: (
    item: MediaItem,
    options?: {
      startAtSeconds?: number;
      seasonNumber?: number;
      episodeNumber?: number;
      episodeTitle?: string;
      preferredSourceId?: string;
    }
  ) => void;
  closePlayback: () => void;

  // Watch Party
  watchParty: WatchPartyRoom | null;
  watchPartyModalOpen: boolean;
  watchPartySeedMedia: MediaItem | null;
  openWatchPartyModal: (media?: MediaItem | null) => void;
  closeWatchPartyModal: () => void;
  hostWatchParty: (media?: MediaItem | null) => void;
  joinWatchParty: (roomCode: string) => void;
  leaveWatchParty: () => void;
  sendWatchPartyChat: (text: string) => void;
  sendWatchPartyReaction: (emoji: string) => void;
  syncWatchPartyPlayback: (state: 'playing' | 'paused', positionSeconds: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [firebaseConfigured, setFirebaseConfigured] = useState<boolean>(() => isFirebaseConfigured());
  const [firebaseConfigError, setFirebaseConfigError] = useState<string>('');
  const [firebaseConfigEpoch, setFirebaseConfigEpoch] = useState(0);
  const [authInitializing, setAuthInitializing] = useState<boolean>(() => isFirebaseConfigured());
  const [pendingVerificationUser, setPendingVerificationUser] = useState<{
    uid: string;
    email: string;
    displayName: string;
  } | null>(null);
  const [firestoreOwnerUid, setFirestoreOwnerUid] = useState<string | null>(null);
  const [isPairedDeviceSession, setIsPairedDeviceSession] = useState(false);
  const [canApproveQrRequests, setCanApproveQrRequests] = useState(false);

  const [account, setAccount] = useState<Account | null>(null);
  const accountRef = useRef<Account | null>(null);
  const ownerUidRef = useRef<string | null>(null);
  const firestoreUnsubRef = useRef<(() => void) | null>(null);

  const pendingDeepLinkRef = useRef<string | null>(null);

  const [view, setView] = useState<AppView>({ kind: 'tab', tab: 'home' });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [requiresStartupChoice, setRequiresStartupChoice] = useState(false);
  const [isProfileSwitcherOpen, setProfileSwitcherOpen] = useState(false);
  const [pendingPinProfile, setPendingPinProfile] = useState<Profile | null>(null);
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [lastNuvioDiscoveryReport, setLastNuvioDiscoveryReport] =
    useState<NuvioDiscoveryReport | null>(null);
  const [selectedActor, setSelectedActor] = useState<SelectedActorProfile | null>(null);
  const [playbackSession, setPlaybackSession] = useState<ActivePlaybackSession | null>(null);
  const [watchParty, setWatchParty] = useState<WatchPartyRoom | null>(null);
  const [watchPartyModalOpen, setWatchPartyModalOpen] = useState(false);
  const [watchPartySeedMedia, setWatchPartySeedMedia] = useState<MediaItem | null>(null);
  const [pendingQrConfirm, setPendingQrConfirm] = useState<{
    parsed: ParsedQrAuthUri;
    inspected: QrSessionInspectResult;
  } | null>(null);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<RemoteVersionInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);

  const [homeCatalog, setHomeCatalog] = useState<HomeCatalogData>(() => ({
    usingLiveTmdb: false,
    featured: DEMO_CATALOG.slice(0, 6),
    newReleases: [],
    trendingTv: DEMO_CATALOG.filter((m) => m.mediaType === 'tv'),
    trendingMovies: DEMO_CATALOG.filter((m) => m.mediaType === 'movie'),
    animeAndCartoons: DEMO_CATALOG.filter(
      (m) =>
        m.genres.includes('Animation') ||
        m.genres.includes('Anime') ||
        m.genres.includes('Cartoon')
    ),
    weeklyMovies: DEMO_CATALOG.filter((m) => m.mediaType === 'movie').slice(0, 5),
    weeklyTv: DEMO_CATALOG.filter((m) => m.mediaType === 'tv').slice(0, 5),
  }));
  const [homeLoading, setHomeLoading] = useState(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6500);
  }, []);

  const activeProfile = useMemo(() => {
    if (!account) return null;
    const cached = accountStore.getCachedProfile(account.id, account.activeProfileId);
    return (
      cached ||
      account.profiles.find((p) => p.id === account.activeProfileId) ||
      account.profiles[0] ||
      null
    );
  }, [account]);

  const commitAccount = useCallback(
    (next: Account) => {
      try {
        const previousProfileIds = accountRef.current?.profiles.map((p) => p.id);
        accountRef.current = next;
        accountStore.saveAccount(next);
        setAccount(next);

        const activeOwner = ownerUidRef.current;
        if (activeOwner) {
          void saveAccountToFirestore(activeOwner, next, previousProfileIds).then((res) => {
            if (!res.ok && res.error) {
              pushToast({
                title: 'Cloud Sync Notice',
                description: res.error,
                variant: 'warning',
              });
            }
          });
        }
      } catch (err) {
        pushToast({
          title: 'Storage Limit Reached',
          description: err instanceof Error ? err.message : 'Unable to save locally.',
          variant: 'error',
        });
      }
    },
    [pushToast]
  );

  const activateVerifiedFirestoreSession = useCallback(
    async (opts: {
      ownerUid: string;
      email: string;
      username: string;
      canInitializeMissing: boolean;
      pairedDevice: boolean;
      openSwitcher?: boolean;
    }) => {
      firestoreUnsubRef.current?.();
      firestoreUnsubRef.current = null;

      const loaded = await loadOrMigrateFirestoreAccount({
        ownerUid: opts.ownerUid,
        email: opts.email,
        username: opts.username,
        canInitializeMissing: opts.canInitializeMissing,
      });

      if (!loaded.ok || !loaded.account) {
        return { ok: false, error: loaded.error || 'Could not load synchronized account.' };
      }

      ownerUidRef.current = opts.ownerUid;
      setFirestoreOwnerUid(opts.ownerUid);
      setIsPairedDeviceSession(opts.pairedDevice);
      setCanApproveQrRequests(!opts.pairedDevice);
      setPendingVerificationUser(null);

      accountRef.current = loaded.account;
      setAccount(loaded.account);
      if (opts.openSwitcher) {
        setRequiresStartupChoice(true);
        setProfileSwitcherOpen(true);
      }

      firestoreUnsubRef.current = subscribeFirestoreAccount(
        opts.ownerUid,
        (remoteAccount) => {
          accountRef.current = remoteAccount;
          setAccount(remoteAccount);
        },
        () => {
          // Access revoked (e.g., paired device removed or account deleted)
          firestoreUnsubRef.current?.();
          firestoreUnsubRef.current = null;
          ownerUidRef.current = null;
          setFirestoreOwnerUid(null);
          setSavedPairedOwnerUid(null);
          setIsPairedDeviceSession(false);
          setCanApproveQrRequests(false);
          accountRef.current = null;
          setAccount(null);
          pushToast({
            title: 'Device Session Ended',
            description: 'Access for this device was revoked or removed.',
            variant: 'warning',
          });
        }
      );

      if (loaded.migratedFromLocal) {
        pushToast({
          title: 'Local Data Migrated to Cloud',
          description: 'Your existing profiles, My List & Add-ons were synced safely.',
          variant: 'success',
        });
      }

      return { ok: true };
    },
    [pushToast]
  );

  // Firebase Auth Session Listener (Single Source of Truth Across All Devices)
  useEffect(() => {
    const fb = getFirebaseServices();
    if (!fb) {
      setFirebaseConfigured(false);
      setAuthInitializing(false);
      return;
    }

    setFirebaseConfigured(true);
    setAuthInitializing(true);
    let cancelled = false;

    const unsubAuth = subscribeFirebaseAuthState(async (user) => {
      if (cancelled) return;

      if (!user) {
        firestoreUnsubRef.current?.();
        firestoreUnsubRef.current = null;
        ownerUidRef.current = null;
        accountRef.current = null;
        setFirestoreOwnerUid(null);
        setIsPairedDeviceSession(false);
        setCanApproveQrRequests(false);
        setPendingVerificationUser(null);
        setAccount(null);
        setAuthInitializing(false);
        return;
      }

      if (user.isAnonymous) {
        const pairedOwner = getSavedPairedOwnerUid();
        if (!pairedOwner) {
          // Anonymous session is only waiting on QR screen — keep unauthenticated until approved
          setPendingVerificationUser(null);
          setCanApproveQrRequests(false);
          setAuthInitializing(false);
          return;
        }

        const stillAuthorized = await checkDeviceAuthorizationActive(pairedOwner, user.uid);
        if (!stillAuthorized) {
          setSavedPairedOwnerUid(null);
          await firebaseSignOut();
          setAccount(null);
          setAuthInitializing(false);
          return;
        }

        await activateVerifiedFirestoreSession({
          ownerUid: pairedOwner,
          email: '',
          username: '',
          canInitializeMissing: false,
          pairedDevice: true,
        });
        if (!cancelled) setAuthInitializing(false);
        return;
      }

      // Primary Email/Password User — immediate sign-in & Cloud Firestore sync (email verification disabled)
      await activateVerifiedFirestoreSession({
        ownerUid: user.uid,
        email: user.email || '',
        username: user.displayName || '',
        canInitializeMissing: true,
        pairedDevice: false,
      });
      if (!cancelled) setAuthInitializing(false);
    });

    return () => {
      cancelled = true;
      unsubAuth();
      firestoreUnsubRef.current?.();
      firestoreUnsubRef.current = null;
    };
  }, [firebaseConfigEpoch, activateVerifiedFirestoreSession]);

  const configureFirebaseProject = useCallback((rawConfig: unknown) => {
    const res = saveRuntimeFirebaseConfig(rawConfig);
    if (!res.ok) {
      setFirebaseConfigError(res.error || 'Invalid Firebase Web configuration.');
      return res;
    }
    setFirebaseConfigError('');
    setFirebaseConfigured(true);
    setFirebaseConfigEpoch((n) => n + 1);
    return { ok: true };
  }, []);

  const resetFirebaseProject = useCallback(() => {
    clearRuntimeFirebaseConfig();
    setFirebaseConfigError('');
    setFirebaseConfigured(isFirebaseConfigured());
    setFirebaseConfigEpoch((n) => n + 1);
  }, []);

  // Sync appearance reduced-motion, custom primary/secondary CSS theme colors & layout language/RTL
  const appLanguage: AppLanguage = account?.settings.layout.appLanguage || 'en';
  useEffect(() => {
    const reduce = account?.settings.appearance.reduceAnimations ?? false;
    document.documentElement.classList.toggle('reduce-motion', reduce);
  }, [account?.settings.appearance.reduceAnimations]);

  useEffect(() => {
    const hexToRgbTuple = (hex: string | undefined, fallback: string): string => {
      const clean = (hex || '').trim().replace('#', '');
      const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
      if (!/^[0-9a-fA-F]{6}$/.test(full)) return fallback;
      const r = parseInt(full.slice(0, 2), 16);
      const g = parseInt(full.slice(2, 4), 16);
      const b = parseInt(full.slice(4, 6), 16);
      return `${r} ${g} ${b}`;
    };

    const primary = account?.settings.appearance.primaryColor || '#E05268';
    const secondary = account?.settings.appearance.secondaryColor || '#6F1D32';
    const root = document.documentElement.style;
    root.setProperty('--p9-primary', primary);
    root.setProperty('--p9-accent', primary);
    root.setProperty('--p9-primary-rgb', hexToRgbTuple(primary, '224 82 104'));
    root.setProperty('--p9-secondary', secondary);
    root.setProperty('--p9-crimson', secondary);
    root.setProperty('--p9-secondary-rgb', hexToRgbTuple(secondary, '111 29 50'));
  }, [account?.settings.appearance.primaryColor, account?.settings.appearance.secondaryColor]);

  useEffect(() => {
    document.documentElement.lang = appLanguage;
    document.documentElement.dir = isRtlLanguage(appLanguage) ? 'rtl' : 'ltr';
  }, [appLanguage]);

  const t = useCallback(
    (key: TranslationKey) => translate(appLanguage, key),
    [appLanguage]
  );

  const refreshHomeCatalog = useCallback(async () => {
    if (!account) return;
    setHomeLoading(true);
    const data = await fetchHomeCatalog(
      account.settings.content,
      account.settings.account.regionCode,
      account.settings.account.kidsRestricted
    );
    setHomeCatalog(data);
    setHomeLoading(false);
    if (data.error) {
      pushToast({
        title: 'TMDB Connection Notice',
        description: `${data.error} Showing local Demo Catalog.`,
        variant: 'warning',
      });
    }
  }, [
    account?.id,
    account?.settings.content.tmdbApiKey,
    account?.settings.content.includeAdultMetadata,
    account?.settings.content.language,
    account?.settings.account.regionCode,
    account?.settings.account.kidsRestricted,
    pushToast,
  ]);

  useEffect(() => {
    if (account) {
      void refreshHomeCatalog();
    }
  }, [account?.id, refreshHomeCatalog]);

  const checkUpdatesNow = useCallback(
    async (customUrl?: string, quiet = false) => {
      setCheckingUpdate(true);
      const res = await checkForAppUpdate(customUrl);
      setCheckingUpdate(false);
      if (res.updateAvailable && res.remote) {
        setAvailableUpdate(res.remote);
        if (!quiet) {
          pushToast({
            title: `Update Available: v${res.remote.version}`,
            description: res.remote.changelog,
            variant: 'info',
          });
        }
      } else {
        setAvailableUpdate(null);
        if (!quiet && res.error) {
          pushToast({
            title: 'Update Check',
            description: res.error,
            variant: 'warning',
          });
        }
      }
      return {
        updateAvailable: res.updateAvailable,
        error: res.error,
        remote: res.remote,
      };
    },
    [pushToast]
  );

  const applyAvailableUpdate = useCallback(
    async (_serverUrl?: string) => {
      let target = availableUpdate;
      if (!target) {
        const checked = await checkForAppUpdate(_serverUrl);
        if (!checked.remote) {
          return {
            ok: false,
            message: checked.error || 'Unable to fetch the latest GitHub Release right now.',
          };
        }
        target = checked.remote;
      }
      setApplyingUpdate(true);
      setUpdateProgress(5);
      const unsub = subscribeUpdateProgress((pct) => {
        setUpdateProgress(pct);
      });
      try {
        const res = await downloadAndInstallReleaseUpdate(target);
        setApplyingUpdate(false);
        setUpdateProgress(null);
        unsub();
        pushToast({
          title: res.ok ? 'Update Ready' : 'Update Notice',
          description: res.message,
          variant: res.ok ? 'success' : 'warning',
        });
        return res;
      } catch (err) {
        setApplyingUpdate(false);
        setUpdateProgress(null);
        unsub();
        const msg = err instanceof Error ? err.message : 'Update download failed.';
        pushToast({ title: 'Update Error', description: msg, variant: 'error' });
        return { ok: false, message: msg };
      }
    },
    [availableUpdate, pushToast]
  );

  useEffect(() => {
    void checkUpdatesNow(undefined, true);
  }, [checkUpdatesNow]);

  const goToTab = useCallback((tab: MainTab) => {
    setView({ kind: 'tab', tab });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Firebase Authentication & Verification Flows (100% Free Spark Plan)
  const signUp = useCallback(
    async ({
      email,
      username,
      password,
      confirmPassword,
    }: {
      email: string;
      username: string;
      password: string;
      confirmPassword: string;
    }) => {
      const cleanEmail = email.trim().toLowerCase();
      const cleanUsername = username.trim();

      if (!isValidEmail(cleanEmail)) {
        return { ok: false, error: 'Enter a valid email address (e.g., name@gmail.com).' };
      }

      const res = await firebaseRegisterWithEmail({
        email: cleanEmail,
        username: cleanUsername,
        password,
        confirmPassword,
      });
      if (!res.ok || !res.user) {
        return { ok: false, error: res.error || 'Could not create account.' };
      }

      const loaded = await activateVerifiedFirestoreSession({
        ownerUid: res.user.uid,
        email: res.user.email || cleanEmail,
        username: cleanUsername,
        canInitializeMissing: true,
        pairedDevice: false,
        openSwitcher: false,
      });

      if (!loaded.ok) {
        return { ok: false, error: loaded.error || 'Could not initialize Cloud Firestore profile.' };
      }

      setView({ kind: 'tab', tab: 'home' });
      pushToast({
        title: `Welcome to P9TV, ${cleanUsername}`,
        description: 'Your account & profiles are live and synced across devices.',
        variant: 'success',
      });
      return { ok: true, needsVerification: false };
    },
    [activateVerifiedFirestoreSession, pushToast]
  );

  const resendVerificationEmail = useCallback(async () => {
    const res = await firebaseResendVerificationEmail();
    if (res.ok) {
      pushToast({
        title: 'Verification Email Resent',
        description: 'Check your inbox (and spam folder) for the latest link.',
        variant: 'success',
      });
    }
    return res;
  }, [pushToast]);

  const checkEmailVerificationNow = useCallback(async () => {
    const res = await firebaseRefreshVerificationState();
    if (!res.ok) {
      return { ok: false, verified: false, error: res.error };
    }
    if (res.verified && res.user) {
      await activateVerifiedFirestoreSession({
        ownerUid: res.user.uid,
        email: res.user.email || '',
        username: res.user.displayName || '',
        canInitializeMissing: true,
        pairedDevice: false,
        openSwitcher: true,
      });
      setView({ kind: 'tab', tab: 'home' });
      pushToast({
        title: 'Email Verified!',
        description: 'Your cross-device P9TV account is active.',
        variant: 'success',
      });
    }
    return { ok: true, verified: res.verified };
  }, [activateVerifiedFirestoreSession, pushToast]);

  const sendPasswordReset = useCallback(
    async (resetEmail: string) => {
      if (!isValidEmail(resetEmail)) {
        return { ok: false, error: 'Enter a valid email address.' };
      }
      const res = await firebaseSendPasswordReset(resetEmail);
      if (res.ok) {
        pushToast({
          title: 'Password Reset Sent',
          description: `Reset instructions sent to ${resetEmail.trim().toLowerCase()}.`,
          variant: 'success',
        });
      }
      return res;
    },
    [pushToast]
  );

  const updateAccountCredentials = useCallback(
    async ({
      newEmail,
      newUsername,
      password,
    }: {
      newEmail: string;
      newUsername: string;
      password: string;
    }) => {
      if (!account) return { ok: false, error: 'No active account.' };
      const cleanEmail = newEmail.trim().toLowerCase();
      const cleanUsername = newUsername.trim();

      if (!isValidEmail(cleanEmail)) {
        return { ok: false, error: 'Enter a valid email address.' };
      }
      if (cleanUsername.length < 3) {
        return { ok: false, error: 'Username must be at least 3 characters.' };
      }
      if (!password) {
        return { ok: false, error: 'Enter your current password to confirm.' };
      }

      const authRes = await firebaseReauthenticateAndUpdateEmail({
        newEmail: cleanEmail,
        newUsername: cleanUsername,
        password,
      });
      if (!authRes.ok) {
        return { ok: false, error: authRes.error || 'Could not update Firebase credentials.' };
      }

      const cleanHandle = `@${cleanUsername.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'viewer'}`;
      const updated: Account = {
        ...account,
        email: authRes.verificationSentForNewEmail ? account.email : cleanEmail,
        username: cleanUsername,
        settings: {
          ...account.settings,
          account: {
            ...account.settings.account,
            handle: cleanHandle,
          },
        },
      };

      commitAccount(updated);
      pushToast({
        title: authRes.verificationSentForNewEmail
          ? 'Verification Sent to New Email'
          : 'Account Details Updated',
        description: authRes.verificationSentForNewEmail
          ? `Click the verification link sent to ${cleanEmail} to finish switching email.`
          : `Signed in as ${updated.username}`,
        variant: 'success',
      });
      return { ok: true, verificationSentForNewEmail: authRes.verificationSentForNewEmail };
    },
    [account, commitAccount, pushToast]
  );

  const deleteAccount = useCallback(
    async (password: string) => {
      if (!account || !ownerUidRef.current) return { ok: false, error: 'No active account.' };
      if (!password) {
        return { ok: false, error: 'Enter your password to confirm account deletion.' };
      }

      const ownerUid = ownerUidRef.current;
      const authRes = await firebaseReauthenticateAndDeleteUser(password);
      if (!authRes.ok) {
        return { ok: false, error: authRes.error || 'Failed to delete Firebase account.' };
      }

      await deleteAllUserDataFromFirestore(ownerUid).catch(() => undefined);
      await resetFirestoreClient().catch(() => undefined);
      firestoreUnsubRef.current?.();
      firestoreUnsubRef.current = null;
      ownerUidRef.current = null;
      accountRef.current = null;
      setFirestoreOwnerUid(null);
      setSavedPairedOwnerUid(null);
      accountStore.deleteAccount(account.id);
      accountStore.setActiveSessionAccountId(null);
      setAccount(null);
      setSelectedMedia(null);
      setPlaybackSession(null);
      setProfileSwitcherOpen(false);
      setPendingPinProfile(null);
      setView({ kind: 'tab', tab: 'home' });
      pushToast({
        title: 'Account Deleted',
        description: 'Your Firebase account and synced profiles were permanently deleted.',
        variant: 'info',
      });
      return { ok: true };
    },
    [account, pushToast]
  );

  const login = useCallback(
    async (identifier: string, password: string) => {
      const res = await firebaseLoginWithEmail(identifier, password);
      if (!res.ok || !res.user) {
        return { ok: false, error: res.error || 'Sign in failed.' };
      }

      const loaded = await activateVerifiedFirestoreSession({
        ownerUid: res.user.uid,
        email: res.user.email || '',
        username: res.user.displayName || '',
        canInitializeMissing: true,
        pairedDevice: false,
        openSwitcher: true,
      });

      if (!loaded.ok) {
        return { ok: false, error: loaded.error || 'Could not load synchronized profile.' };
      }

      setView({ kind: 'tab', tab: 'home' });
      pushToast({
        title: `Signed in as ${res.user.displayName || res.user.email}`,
        description: 'Synced profiles, watchlist & preferences loaded.',
        variant: 'success',
      });
      return { ok: true, needsVerification: false };
    },
    [activateVerifiedFirestoreSession, pushToast]
  );

  const completeApprovedQrSession = useCallback(
    async (params: { sessionId: string; approvedByUid: string }) => {
      const fb = getFirebaseServices();
      if (!fb?.auth.currentUser) {
        return { ok: false, error: 'Missing requesting device authentication session.' };
      }
      const consumed = await consumeApprovedQrLogin(params.sessionId);
      if (!consumed) {
        return { ok: false, error: 'This QR login session was already consumed or invalidated.' };
      }

      setSavedPairedOwnerUid(params.approvedByUid);
      const loaded = await activateVerifiedFirestoreSession({
        ownerUid: params.approvedByUid,
        email: '',
        username: '',
        canInitializeMissing: false,
        pairedDevice: true,
        openSwitcher: true,
      });

      if (!loaded.ok) {
        setSavedPairedOwnerUid(null);
        return { ok: false, error: loaded.error || 'Unable to unlock paired account.' };
      }

      setView({ kind: 'tab', tab: 'home' });
      pushToast({
        title: 'QR Sign-In Approved',
        description: 'This device is now securely paired and synced.',
        variant: 'success',
      });
      return { ok: true };
    },
    [activateVerifiedFirestoreSession, pushToast]
  );

  const submitQrUriInput = useCallback(async (rawUri: string) => {
    const parsed = parseQrAuthUri(rawUri);
    if (!parsed) {
      return { ok: false, error: 'Invalid P9TV QR code format.' };
    }
    const inspected = await inspectPendingQrRequest(parsed);
    if (!inspected.ok) {
      return { ok: false, error: inspected.error };
    }
    setPendingQrConfirm({ parsed, inspected });
    return { ok: true };
  }, []);

  const openQrScanner = useCallback(() => {
    setQrScannerOpen(true);
  }, []);

  const closeQrScanner = useCallback(() => {
    setQrScannerOpen(false);
  }, []);

  const dismissQrConfirm = useCallback(() => {
    setPendingQrConfirm(null);
  }, []);

  const confirmPendingQrLogin = useCallback(async () => {
    if (!pendingQrConfirm) {
      return { ok: false, error: 'No pending QR login session.' };
    }
    const res = await approveQrLoginRequest(pendingQrConfirm.parsed);
    if (res.ok) {
      pushToast({
        title: 'Device Approved',
        description: `Authorized ${res.deviceName || 'requested device'} cleanly.`,
        variant: 'success',
      });
    }
    return res;
  }, [pendingQrConfirm, pushToast]);

  const rejectPendingQrLogin = useCallback(async () => {
    if (!pendingQrConfirm) {
      return { ok: false, error: 'No pending QR login session.' };
    }
    const res = await rejectQrLoginRequest(pendingQrConfirm.parsed);
    if (res.ok) {
      setPendingQrConfirm(null);
      pushToast({
        title: 'QR Login Rejected',
        description: 'The login request was declined.',
        variant: 'info',
      });
    }
    return res;
  }, [pendingQrConfirm, pushToast]);

  // Listen for incoming p9tv://qr-auth deep links across Android, Electron, and Web
  useEffect(() => {
    const queueOrHandleUri = (raw: string | null | undefined) => {
      if (!raw || !parseQrAuthUri(raw)) return;
      if (authInitializing) {
        pendingDeepLinkRef.current = raw;
        return;
      }
      void submitQrUriInput(raw).then((res) => {
        if (res.ok) {
          setQrScannerOpen(false);
        } else if (res.error) {
          pushToast({
            title: 'QR Sign-In Notice',
            description: res.error,
            variant: 'warning',
          });
        }
      });
    };

    // Process any queued deep link once Firebase Auth session restoration finishes
    if (!authInitializing && pendingDeepLinkRef.current) {
      const queued = pendingDeepLinkRef.current;
      pendingDeepLinkRef.current = null;
      queueOrHandleUri(queued);
    }

    if (typeof window !== 'undefined' && window.location.search) {
      const sp = new URLSearchParams(window.location.search);
      const qrParam = sp.get('qr');
      if (qrParam) queueOrHandleUri(qrParam);
      if (sp.get('s') && sp.get('n')) {
        queueOrHandleUri(window.location.href);
      }
    }

    const onCustomDeepLink = (evt: Event) => {
      const detail = (evt as CustomEvent<string>).detail;
      queueOrHandleUri(detail);
    };
    window.addEventListener('p9tv-deeplink', onCustomDeepLink);

    const capUpdater = (
      Capacitor as unknown as {
        Plugins?: { P9Updater?: { consumePendingDeepLink?: () => Promise<{ url?: string }> } };
      }
    ).Plugins?.P9Updater;
    if (Capacitor.isNativePlatform() && capUpdater?.consumePendingDeepLink) {
      void capUpdater
        .consumePendingDeepLink()
        .then((res) => queueOrHandleUri(res?.url))
        .catch(() => undefined);
    }

    const desktop = (
      window as unknown as {
        p9tvDesktop?: {
          consumeDeepLink?: () => Promise<string>;
          onDeepLink?: (cb: (url: string) => void) => () => void;
        };
      }
    ).p9tvDesktop;
    if (desktop?.consumeDeepLink) {
      void desktop
        .consumeDeepLink()
        .then((url) => queueOrHandleUri(url))
        .catch(() => undefined);
    }
    const offDesktopDeepLink = desktop?.onDeepLink?.((url) => queueOrHandleUri(url));

    return () => {
      window.removeEventListener('p9tv-deeplink', onCustomDeepLink);
      offDesktopDeepLink?.();
    };
  }, [authInitializing, pushToast, submitQrUriInput]);

  const logout = useCallback(async () => {
    firestoreUnsubRef.current?.();
    firestoreUnsubRef.current = null;
    ownerUidRef.current = null;
    accountRef.current = null;
    setFirestoreOwnerUid(null);
    setSavedPairedOwnerUid(null);
    setIsPairedDeviceSession(false);
    setCanApproveQrRequests(false);
    setPendingVerificationUser(null);
    accountStore.setActiveSessionAccountId(null);
    await firebaseSignOut().catch(() => undefined);
    await resetFirestoreClient().catch(() => undefined);
    setAccount(null);
    setSelectedMedia(null);
    setPlaybackSession(null);
    setProfileSwitcherOpen(false);
    setPendingPinProfile(null);
    setView({ kind: 'tab', tab: 'home' });
  }, []);

  // Profiles
  const requestSwitchProfile = useCallback(
    (profileId: string) => {
      if (!account) return;
      const target = account.profiles.find((p) => p.id === profileId);
      if (!target) return;

      if (target.pinEnabled && target.pinHash && (requiresStartupChoice || target.id !== account.activeProfileId)) {
        setPendingPinProfile(target);
        return;
      }

      if (target.id === account.activeProfileId) {
        setRequiresStartupChoice(false);
        setProfileSwitcherOpen(false);
        return;
      }

      setRequiresStartupChoice(false);
      commitAccount({ ...account, activeProfileId: target.id });
      setProfileSwitcherOpen(false);
      pushToast({
        title: `Switched to ${target.name}`,
        description: target.isMain
          ? 'Main Profile • Full add-on management enabled.'
          : 'Add-ons inherited read-only from Main profile.',
        variant: 'info',
      });
    },
    [account, commitAccount, pushToast]
  );

  const submitProfilePin = useCallback(
    async (pin: string) => {
      if (!account || !pendingPinProfile || !pendingPinProfile.pinHash) {
        return { ok: false, error: 'No PIN-locked profile selected.' };
      }
      const valid = await localAuthAdapter.verifySecret(
        pin,
        pendingPinProfile.pinHash,
        pendingPinProfile.id
      );
      if (!valid) {
        return { ok: false, error: 'Incorrect 4-digit PIN.' };
      }
      const target = pendingPinProfile;
      setPendingPinProfile(null);
      setRequiresStartupChoice(false);
      setProfileSwitcherOpen(false);
      commitAccount({ ...account, activeProfileId: target.id });
      pushToast({
        title: `Unlocked ${target.name}`,
        variant: 'success',
      });
      return { ok: true };
    },
    [account, pendingPinProfile, commitAccount, pushToast]
  );

  const cancelPinPrompt = useCallback(() => {
    setPendingPinProfile(null);
  }, []);

  const createProfile = useCallback(
    async (input: {
      name: string;
      avatarType: 'preset' | 'upload';
      avatarValue: string;
      bannerType?: 'preset' | 'upload';
      bannerValue?: string;
      pin?: string;
    }) => {
      if (!account) return { ok: false, error: 'No active account.' };
      const trimmedName = input.name.trim();
      if (trimmedName.length < 1 || trimmedName.length > 24) {
        return { ok: false, error: 'Profile name must be 1–24 characters.' };
      }
      const id = `profile-${Date.now()}`;
      let pinEnabled = false;
      let pinHash: string | null = null;
      if (input.pin && input.pin.trim().length > 0) {
        if (!isValidFourDigitPin(input.pin.trim())) {
          return { ok: false, error: 'PIN must be exactly 4 digits.' };
        }
        const hashed = await localAuthAdapter.hashSecret(input.pin.trim(), id);
        pinEnabled = true;
        pinHash = hashed.hash;
      }

      const newProfile: Profile = {
        id,
        name: trimmedName,
        isMain: false,
        avatarType: input.avatarType,
        avatarValue: input.avatarValue || AVATAR_PRESETS[1].id,
        bannerType: input.bannerType || 'preset',
        bannerValue: input.bannerValue || 'neon-skyline',
        pinEnabled,
        pinHash,
        myList: [],
        continueWatching: [],
        watchHistory: [],
        recentSearches: [],
        preferences: {
          preferredGenres: [],
          maturityFilter: 'all',
        },
        createdAt: Date.now(),
      };

      commitAccount({
        ...account,
        profiles: [...account.profiles, newProfile],
      });
      pushToast({
        title: `Created profile "${newProfile.name}"`,
        description: 'Inherits shared add-ons from Main profile.',
        variant: 'success',
      });
      return { ok: true };
    },
    [account, commitAccount, pushToast]
  );

  const updateProfile = useCallback(
    async (
      profileId: string,
      input: {
        name: string;
        avatarType: 'preset' | 'upload';
        avatarValue: string;
        bannerType?: 'preset' | 'upload';
        bannerValue?: string;
        pinAction: 'keep' | 'set' | 'remove';
        newPin?: string;
      }
    ) => {
      if (!account) return { ok: false, error: 'No active account.' };
      const target = account.profiles.find((p) => p.id === profileId);
      if (!target) return { ok: false, error: 'Profile not found.' };

      const trimmedName = input.name.trim();
      if (trimmedName.length < 1 || trimmedName.length > 24) {
        return { ok: false, error: 'Profile name must be 1–24 characters.' };
      }

      let pinEnabled = target.pinEnabled;
      let pinHash = target.pinHash;

      const trimmedPin = (input.newPin || '').trim();
      const effectivePinAction =
        !target.pinEnabled && trimmedPin.length > 0 ? 'set' : input.pinAction;

      if (effectivePinAction === 'remove') {
        pinEnabled = false;
        pinHash = null;
      } else if (effectivePinAction === 'set') {
        if (!target.pinEnabled && trimmedPin.length === 0) {
          pinEnabled = false;
          pinHash = null;
        } else {
          if (!isValidFourDigitPin(trimmedPin)) {
            return { ok: false, error: 'PIN must be exactly 4 digits.' };
          }
          const hashed = await localAuthAdapter.hashSecret(trimmedPin, target.id);
          pinEnabled = true;
          pinHash = hashed.hash;
        }
      }

      const updatedProfiles = account.profiles.map((p) =>
        p.id === profileId
          ? {
              ...p,
              name: trimmedName,
              avatarType: input.avatarType,
              avatarValue: input.avatarValue,
              bannerType: input.bannerType ?? p.bannerType ?? 'preset',
              bannerValue: input.bannerValue ?? p.bannerValue ?? 'crimson-syndicate',
              pinEnabled,
              pinHash,
            }
          : p
      );

      commitAccount({ ...account, profiles: updatedProfiles });
      pushToast({ title: `Updated profile "${trimmedName}"`, variant: 'success' });
      return { ok: true };
    },
    [account, commitAccount, pushToast]
  );

  const deleteProfile = useCallback(
    (profileId: string) => {
      if (!account) return { ok: false, error: 'No active account.' };
      const target = account.profiles.find((p) => p.id === profileId);
      if (!target) return { ok: false, error: 'Profile not found.' };
      if (target.isMain) {
        return {
          ok: false,
          error: 'The MAIN profile is permanently tied to the account owner and cannot be deleted.',
        };
      }

      const remaining = account.profiles.filter((p) => p.id !== profileId);
      const nextActiveId =
        account.activeProfileId === profileId ? remaining[0].id : account.activeProfileId;

      commitAccount({
        ...account,
        profiles: remaining,
        activeProfileId: nextActiveId,
      });
      pushToast({ title: `Deleted profile "${target.name}"`, variant: 'info' });
      return { ok: true };
    },
    [account, commitAccount, pushToast]
  );

  // Per-profile Lists
  const updateActiveProfile = useCallback(
    (updater: (p: Profile) => Profile) => {
      if (!account || !activeProfile) return;
      const updatedProfiles = account.profiles.map((p) =>
        p.id === activeProfile.id ? updater(p) : p
      );
      commitAccount({ ...account, profiles: updatedProfiles });
    },
    [account, activeProfile, commitAccount]
  );

  const isInMyList = useCallback(
    (mediaId: number, mediaType: MediaItem['mediaType']) => {
      return Boolean(
        activeProfile?.myList.some((m) => m.id === mediaId && m.mediaType === mediaType)
      );
    },
    [activeProfile]
  );

  const isWatched = useCallback(
    (mediaId: number, mediaType: MediaItem['mediaType']) => {
      return Boolean(
        activeProfile?.watchHistory.some(
          (h) => h.mediaId === mediaId && h.mediaType === mediaType && h.completed
        )
      );
    },
    [activeProfile]
  );

  const toggleMyList = useCallback(
    (item: MediaItem) => {
      if (!activeProfile) return;
      const exists = activeProfile.myList.some(
        (m) => m.id === item.id && m.mediaType === item.mediaType
      );
      updateActiveProfile((p) => ({
        ...p,
        myList: exists
          ? p.myList.filter((m) => !(m.id === item.id && m.mediaType === item.mediaType))
          : [item, ...p.myList],
      }));
      pushToast({
        title: exists ? `Removed "${item.title}" from My List` : `Added "${item.title}" to My List`,
        variant: 'info',
      });
    },
    [activeProfile, updateActiveProfile, pushToast]
  );

  const updateContinueWatching = useCallback(
    (entry: ContinueWatchingItem) => {
      updateActiveProfile((p) => {
        const filtered = p.continueWatching.filter(
          (c) => !(c.mediaId === entry.mediaId && c.mediaType === entry.mediaType)
        );
        return {
          ...p,
          continueWatching: [entry, ...filtered].slice(0, 20),
        };
      });
    },
    [updateActiveProfile]
  );

  const removeContinueWatching = useCallback(
    (mediaId: number, mediaType: MediaItem['mediaType']) => {
      updateActiveProfile((p) => ({
        ...p,
        continueWatching: p.continueWatching.filter(
          (c) => !(c.mediaId === mediaId && c.mediaType === mediaType)
        ),
      }));
    },
    [updateActiveProfile]
  );

  const logWatchHistory = useCallback(
    (entry: WatchHistoryItem) => {
      if (!account?.settings.tracking.localWatchHistoryEnabled) return;
      updateActiveProfile((p) => {
        const filtered = p.watchHistory.filter(
          (h) => !(h.mediaId === entry.mediaId && h.mediaType === entry.mediaType)
        );
        return {
          ...p,
          watchHistory: [entry, ...filtered].slice(0, 100),
        };
      });
    },
    [account?.settings.tracking.localWatchHistoryEnabled, updateActiveProfile]
  );

  const markAsWatched = useCallback(
    (entry: {
      mediaId: number;
      mediaType: MediaItem['mediaType'];
      title: string;
      posterPath: string | null;
      backdropPath: string | null;
      posterTheme?: MediaItem['posterTheme'];
      rating?: number;
      releaseYear?: string;
      seasonNumber?: number;
      episodeNumber?: number;
      seasons?: MediaItem['seasons'];
    }) => {
      const allKnown = [
        ...homeCatalog.featured,
        ...homeCatalog.trendingMovies,
        ...homeCatalog.trendingTv,
        ...DEMO_CATALOG,
      ];
      const matched = allKnown.find(
        (m) => m.id === entry.mediaId && m.mediaType === entry.mediaType
      );
      const seasons = entry.seasons || matched?.seasons;

      let nextEpisodeEntry: ContinueWatchingItem | null = null;
      if (entry.mediaType === 'tv') {
        const curSeason = entry.seasonNumber || 1;
        const curEp = entry.episodeNumber || 1;
        const seasonObj = seasons?.find((s) => s.seasonNumber === curSeason);
        const maxEpInSeason = seasonObj?.episodes?.length || seasonObj?.episodeCount || 10;
        if (curEp < maxEpInSeason) {
          const nextEpObj = seasonObj?.episodes?.find((e) => e.episodeNumber === curEp + 1);
          nextEpisodeEntry = {
            mediaId: entry.mediaId,
            mediaType: 'tv',
            title: entry.title,
            backdropPath: entry.backdropPath,
            posterPath: entry.posterPath,
            posterTheme: entry.posterTheme,
            progressPercent: 4,
            positionSeconds: 0,
            durationSeconds: (nextEpObj?.runtimeMinutes || 45) * 60,
            seasonNumber: curSeason,
            episodeNumber: curEp + 1,
            episodeTitle: nextEpObj?.name || `Episode ${curEp + 1}`,
            updatedAt: Date.now(),
          };
        } else {
          const nextSeasonObj = seasons?.find((s) => s.seasonNumber === curSeason + 1);
          if (nextSeasonObj) {
            const firstNextEp = nextSeasonObj.episodes?.[0];
            nextEpisodeEntry = {
              mediaId: entry.mediaId,
              mediaType: 'tv',
              title: entry.title,
              backdropPath: entry.backdropPath,
              posterPath: entry.posterPath,
              posterTheme: entry.posterTheme,
              progressPercent: 4,
              positionSeconds: 0,
              durationSeconds: (firstNextEp?.runtimeMinutes || 45) * 60,
              seasonNumber: nextSeasonObj.seasonNumber,
              episodeNumber: 1,
              episodeTitle: firstNextEp?.name || 'Episode 1',
              updatedAt: Date.now(),
            };
          }
        }
      }

      updateActiveProfile((p) => {
        const remainingCw = p.continueWatching.filter(
          (c) => !(c.mediaId === entry.mediaId && c.mediaType === entry.mediaType)
        );
        const nextCw = nextEpisodeEntry
          ? [nextEpisodeEntry, ...remainingCw].slice(0, 20)
          : remainingCw;

        const historyEntry: WatchHistoryItem = {
          mediaId: entry.mediaId,
          mediaType: entry.mediaType,
          title: entry.title,
          posterPath: entry.posterPath,
          backdropPath: entry.backdropPath,
          posterTheme: entry.posterTheme,
          rating: entry.rating ?? matched?.rating ?? 8.5,
          releaseYear: entry.releaseYear ?? matched?.releaseYear ?? '2026',
          completed: true,
          progressPercent: 100,
          watchedAt: Date.now(),
          seasonNumber: entry.seasonNumber,
          episodeNumber: entry.episodeNumber,
        };
        const filteredHist = p.watchHistory.filter(
          (h) => !(h.mediaId === entry.mediaId && h.mediaType === entry.mediaType)
        );

        return {
          ...p,
          continueWatching: nextCw,
          watchHistory: [historyEntry, ...filteredHist].slice(0, 100),
        };
      });

      pushToast({
        title: nextEpisodeEntry
          ? `Up Next: ${entry.title} • S${nextEpisodeEntry.seasonNumber} E${nextEpisodeEntry.episodeNumber}`
          : `Marked "${entry.title}" as Watched`,
        variant: 'success',
      });
    },
    [homeCatalog, updateActiveProfile, pushToast]
  );

  const clearWatchHistory = useCallback(() => {
    updateActiveProfile((p) => ({ ...p, watchHistory: [] }));
    pushToast({ title: 'Cleared profile watch history', variant: 'info' });
  }, [updateActiveProfile, pushToast]);

  const addRecentSearch = useCallback(
    (term: string) => {
      const clean = term.trim().slice(0, 80);
      if (!clean) return;
      if (
        activeProfile?.recentSearches &&
        activeProfile.recentSearches[0] === clean
      ) {
        return;
      }
      updateActiveProfile((p) => {
        const existing = p.recentSearches || [];
        const deduped = existing.filter(
          (item) => item.toLowerCase() !== clean.toLowerCase()
        );
        return {
          ...p,
          recentSearches: [clean, ...deduped].slice(0, 10),
        };
      });
    },
    [activeProfile?.recentSearches, updateActiveProfile]
  );

  const removeRecentSearch = useCallback(
    (term: string) => {
      const target = term.trim().toLowerCase();
      updateActiveProfile((p) => ({
        ...p,
        recentSearches: (p.recentSearches || []).filter(
          (item) => item.toLowerCase() !== target
        ),
      }));
    },
    [updateActiveProfile]
  );

  const clearRecentSearches = useCallback(() => {
    updateActiveProfile((p) => ({ ...p, recentSearches: [] }));
  }, [updateActiveProfile]);

  // Settings
  const updateSettings = useCallback(
    <K extends keyof AccountAllSettings>(section: K, patch: Partial<AccountAllSettings[K]>) => {
      if (!account) return;
      commitAccount({
        ...account,
        settings: {
          ...account.settings,
          [section]: {
            ...account.settings[section],
            ...patch,
          },
        },
      });
    },
    [account, commitAccount]
  );

  // Security-first Shared Add-ons (MAIN profile ONLY)
  const addValidatedManifest = useCallback(
    (
      manifest: NonNullable<ReturnType<typeof validateAddonManifestInput>['manifest']>,
      warnings: string[]
    ) => {
      if (!account || !activeProfile?.isMain) {
        return {
          ok: false,
          message: 'Managed by Main profile: only the Main profile can install or modify add-ons.',
        };
      }
      const existing = account.settings.integrations.sharedAddons;
      const installation: AddonInstallation = {
        manifest,
        enabled: true,
        grantedPermissions: [...manifest.permissions],
        installedAt: Date.now(),
        installedByProfileId: activeProfile.id,
      };
      const nextAddons = [
        installation,
        ...existing.filter((a) => a.manifest.id !== manifest.id),
      ];
      updateSettings('integrations', { sharedAddons: nextAddons });
      return {
        ok: true,
        message: `Installed "${manifest.name}" v${manifest.version} across all profiles.`,
        warnings,
      };
    },
    [account, activeProfile, updateSettings]
  );

  const installAddonFromUrl = useCallback(
    async (manifestUrl: string, overrideVerifiedOnly?: boolean) => {
      if (!account || !activeProfile?.isMain) {
        return {
          ok: false,
          message: 'Only the Main profile can manage shared add-ons.',
        };
      }
      const verifiedOnly =
        overrideVerifiedOnly !== undefined
          ? overrideVerifiedOnly
          : account.settings.integrations.verifiedPublishersOnly;
      const result = await fetchAndValidateRemoteManifest(manifestUrl, {
        requireHttps: account.settings.integrations.requireHttpsManifests,
        verifiedOnly,
      });
      if (!result.valid || !result.manifest) {
        return {
          ok: false,
          message: result.errors.join(' '),
        };
      }
      return addValidatedManifest(result.manifest, result.warnings);
    },
    [account, activeProfile, addValidatedManifest]
  );

  const installAddonFromJson = useCallback(
    (rawJson: string, manifestUrl: string) => {
      if (!account || !activeProfile?.isMain) {
        return {
          ok: false,
          message: 'Only the Main profile can manage shared add-ons.',
        };
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        return { ok: false, message: 'Invalid JSON syntax in manifest.' };
      }
      const result = validateAddonManifestInput(parsed, manifestUrl, {
        requireHttps: account.settings.integrations.requireHttpsManifests,
        verifiedOnly: account.settings.integrations.verifiedPublishersOnly,
      });
      if (!result.valid || !result.manifest) {
        return { ok: false, message: result.errors.join(' ') };
      }
      return addValidatedManifest(result.manifest, result.warnings);
    },
    [account, activeProfile, addValidatedManifest]
  );

  const toggleAddonEnabled = useCallback(
    (addonId: string) => {
      if (!account || !activeProfile?.isMain) return;
      const next = account.settings.integrations.sharedAddons.map((a) =>
        a.manifest.id === addonId ? { ...a, enabled: !a.enabled } : a
      );
      updateSettings('integrations', { sharedAddons: next });
    },
    [account, activeProfile, updateSettings]
  );

  const toggleAddonPermission = useCallback(
    (addonId: string, permission: AddonPermission) => {
      if (!account || !activeProfile?.isMain) return;
      const next = account.settings.integrations.sharedAddons.map((a) => {
        if (a.manifest.id !== addonId) return a;
        const has = a.grantedPermissions.includes(permission);
        return {
          ...a,
          grantedPermissions: has
            ? a.grantedPermissions.filter((p) => p !== permission)
            : [...a.grantedPermissions, permission],
        };
      });
      updateSettings('integrations', { sharedAddons: next });
    },
    [account, activeProfile, updateSettings]
  );

  const removeAddon = useCallback(
    (addonId: string) => {
      if (!account || !activeProfile?.isMain) return;
      const next = account.settings.integrations.sharedAddons.filter(
        (a) => a.manifest.id !== addonId
      );
      updateSettings('integrations', { sharedAddons: next });
      pushToast({ title: 'Removed shared add-on across all profiles', variant: 'info' });
    },
    [account, activeProfile, updateSettings, pushToast]
  );

  const addPluginRepository = useCallback(
    async (repoUrl: string) => {
      if (!account || !activeProfile?.isMain) {
        const message = 'Only the Main profile can add shared plugin repositories.';
        pushToast({ title: 'Repository Action Blocked', description: message, variant: 'warning' });
        return { ok: false, message };
      }
      const res = await fetchPluginRepository(repoUrl, {
        requireHttps: account.settings.integrations.requireHttpsManifests,
      });
      if (!res.ok || !res.repository) {
        const message = res.error || 'Failed to add plugin repository.';
        pushToast({ title: 'Repository Load Failed', description: message, variant: 'error' });
        return { ok: false, message };
      }
      const existingRepos = account.settings.integrations.repositories || [];
      const priorRepo = existingRepos.find((r) => r.url === res.repository!.url);
      const savedRepo: PluginRepository =
        res.repository.kind === 'nuvio-js'
          ? {
              ...res.repository,
              id: priorRepo?.id || res.repository.id,
              enabled: false,
              consentGranted: false,
              consentGrantedAt: undefined,
            }
          : res.repository;

      const nextRepos: PluginRepository[] = [
        savedRepo,
        ...existingRepos.filter((r) => r.url !== res.repository!.url),
      ];
      updateSettings('integrations', { repositories: nextRepos });
      pushToast({
        title:
          savedRepo.kind === 'nuvio-js'
            ? `Loaded "${savedRepo.name}" (Disabled Pending Consent)`
            : `Added repository "${savedRepo.name}"`,
        description:
          savedRepo.kind === 'nuvio-js'
            ? `${savedRepo.plugins.length} sandboxed Nuvio providers ready. Review & grant consent to enable.`
            : `${savedRepo.plugins.length} plugins synced across all profiles.`,
        variant: savedRepo.kind === 'nuvio-js' ? 'warning' : 'success',
      });
      return {
        ok: true,
        message:
          savedRepo.kind === 'nuvio-js'
            ? `Loaded "${savedRepo.name}" (${savedRepo.plugins.length} Nuvio providers). Disabled until you confirm consent below.`
            : `Loaded "${savedRepo.name}" (${savedRepo.plugins.length} plugin${savedRepo.plugins.length === 1 ? '' : 's'}).`,
        warnings: res.warnings,
      };
    },
    [account, activeProfile, updateSettings, pushToast]
  );

  const refreshPluginRepository = useCallback(
    async (repoId: string) => {
      if (!account || !activeProfile?.isMain) {
        const message = 'Only the Main profile can refresh repositories.';
        pushToast({ title: 'Repository Action Blocked', description: message, variant: 'warning' });
        return { ok: false, message };
      }
      const target = (account.settings.integrations.repositories || []).find(
        (r) => r.id === repoId
      );
      if (!target) {
        const message = 'Repository not found.';
        pushToast({ title: 'Refresh Failed', description: message, variant: 'error' });
        return { ok: false, message };
      }
      const res = await fetchPluginRepository(target.url, {
        requireHttps: account.settings.integrations.requireHttpsManifests,
      });
      if (!res.ok || !res.repository) {
        const message = res.error || 'Could not refresh repository.';
        pushToast({ title: 'Repository Refresh Failed', description: message, variant: 'error' });
        return { ok: false, message };
      }
      const nextRepos = (account.settings.integrations.repositories || []).map((r) => {
        if (r.id !== repoId) return r;
        const priorEnabledMap = new Map(
          r.plugins.map((p) => [p.manifestUrl, p.enabled !== false] as const)
        );
        return {
          ...res.repository!,
          id: target.id,
          addedAt: target.addedAt,
          enabled:
            res.repository!.kind === 'nuvio-js'
              ? Boolean(target.consentGranted && target.enabled)
              : target.enabled ?? true,
          consentGranted:
            res.repository!.kind === 'nuvio-js' ? Boolean(target.consentGranted) : true,
          consentGrantedAt: target.consentGrantedAt,
          plugins: res.repository!.plugins.map((p) => ({
            ...p,
            enabled: priorEnabledMap.has(p.manifestUrl)
              ? priorEnabledMap.get(p.manifestUrl)
              : p.enabled,
          })),
        };
      });
      updateSettings('integrations', { repositories: nextRepos });
      const message = `Refreshed "${target.name}" (${res.repository.plugins.length} plugin${res.repository.plugins.length === 1 ? '' : 's'}).`;
      pushToast({ title: 'Repository Refreshed', description: message, variant: 'success' });
      return {
        ok: true,
        message,
        warnings: res.warnings,
      };
    },
    [account, activeProfile, updateSettings, pushToast]
  );

  const removePluginRepository = useCallback(
    (repoId: string) => {
      if (!account || !activeProfile?.isMain) return;
      const nextRepos = (account.settings.integrations.repositories || []).filter(
        (r) => r.id !== repoId
      );
      updateSettings('integrations', { repositories: nextRepos });
      pushToast({ title: 'Removed plugin repository across all profiles', variant: 'info' });
    },
    [account, activeProfile, updateSettings, pushToast]
  );

  const grantRepositoryConsent = useCallback(
    (repoId: string) => {
      if (!account || !activeProfile?.isMain) return;
      let grantedName = '';
      const nextRepos = (account.settings.integrations.repositories || []).map((r) => {
        if (r.id !== repoId) return r;
        grantedName = r.name;
        return {
          ...r,
          consentGranted: true,
          consentGrantedAt: Date.now(),
          enabled: true,
        };
      });
      updateSettings('integrations', { repositories: nextRepos });
      if (grantedName) {
        pushToast({
          title: `Enabled "${grantedName}" in Sandbox`,
          description: 'Double-isolated QuickJS WASM + SSRF firewall active for on-demand stream scans.',
          variant: 'success',
        });
      }
    },
    [account, activeProfile, updateSettings, pushToast]
  );

  const toggleRepositoryEnabled = useCallback(
    (repoId: string) => {
      if (!account || !activeProfile?.isMain) return;
      const nextRepos = (account.settings.integrations.repositories || []).map((r) => {
        if (r.id !== repoId) return r;
        if (r.kind === 'nuvio-js' && !r.consentGranted) return r;
        return { ...r, enabled: !r.enabled };
      });
      updateSettings('integrations', { repositories: nextRepos });
    },
    [account, activeProfile, updateSettings]
  );

  const toggleRepoPluginEnabled = useCallback(
    (repoId: string, manifestUrl: string) => {
      if (!account || !activeProfile?.isMain) return;
      const nextRepos = (account.settings.integrations.repositories || []).map((r) => {
        if (r.id !== repoId) return r;
        return {
          ...r,
          plugins: r.plugins.map((p) =>
            p.manifestUrl === manifestUrl ? { ...p, enabled: p.enabled === false } : p
          ),
        };
      });
      updateSettings('integrations', { repositories: nextRepos });
    },
    [account, activeProfile, updateSettings]
  );

  const toggleGlobalNuvioPlugins = useCallback(
    (enabled: boolean) => {
      if (!account || !activeProfile?.isMain) return;
      updateSettings('integrations', { nuvioPluginsEnabled: enabled });
      pushToast({
        title: enabled ? 'Sandboxed Nuvio Plugins Enabled' : 'Sandboxed Nuvio Plugins Disabled',
        description: enabled
          ? 'Enabled repositories will contribute on-demand streams across profiles.'
          : 'Global plugin execution paused across all profiles.',
        variant: 'info',
      });
    },
    [account, activeProfile, updateSettings, pushToast]
  );

  const exportSyncBundle = useCallback(() => {
    if (!account) return '';
    return encodeCrossDeviceSyncCode({
      v: 1,
      addons: account.settings.integrations.sharedAddons,
      repositories: account.settings.integrations.repositories || [],
      appLanguage: account.settings.layout.appLanguage,
      tmdbApiKey: account.settings.content.tmdbApiKey,
    });
  }, [account]);

  const importSyncBundle = useCallback(
    (raw: string) => {
      if (!account || !activeProfile?.isMain) {
        return {
          ok: false,
          message: 'Only the Main profile can import cross-device sync bundles.',
        };
      }
      const decoded = decodeCrossDeviceSyncCode(raw);
      if (!decoded.ok || !decoded.payload) {
        return { ok: false, message: decoded.error || 'Invalid sync code.' };
      }
      const { payload } = decoded;
      const mergedAddons = [...account.settings.integrations.sharedAddons];
      for (const a of payload.addons) {
        if (!mergedAddons.some((ex) => ex.manifest.id === a.manifest.id)) {
          mergedAddons.push(a);
        }
      }
      const mergedRepos = [...(account.settings.integrations.repositories || [])];
      for (const r of payload.repositories) {
        if (!mergedRepos.some((ex) => ex.url === r.url)) {
          // Imported JS repositories require explicit consent on this device before running
          mergedRepos.push(
            r.kind === 'nuvio-js'
              ? { ...r, enabled: false, consentGranted: false, consentGrantedAt: undefined }
              : r
          );
        }
      }
      commitAccount({
        ...account,
        settings: {
          ...account.settings,
          layout: {
            ...account.settings.layout,
            appLanguage:
              (payload.appLanguage as AppLanguage) || account.settings.layout.appLanguage,
          },
          content: {
            ...account.settings.content,
            tmdbApiKey: payload.tmdbApiKey || account.settings.content.tmdbApiKey,
          },
          integrations: {
            ...account.settings.integrations,
            sharedAddons: mergedAddons,
            repositories: mergedRepos,
          },
        },
      });
      pushToast({
        title: 'Synced Repositories & Add-ons',
        description: `Imported ${payload.repositories.length} repos and ${payload.addons.length} add-ons across all profiles.`,
        variant: 'success',
      });
      return {
        ok: true,
        message: `Imported ${payload.repositories.length} repositories & ${payload.addons.length} add-ons cleanly.`,
      };
    },
    [account, activeProfile, commitAccount, pushToast]
  );

  // Media Details & Playback
  const openMediaDetails = useCallback((item: MediaItem) => {
    setSelectedActor(null);
    setSelectedMedia(item);
  }, []);

  const closeMediaDetails = useCallback(() => {
    setSelectedMedia(null);
  }, []);

  const openActorProfile = useCallback((actor: SelectedActorProfile) => {
    setSelectedActor(actor);
  }, []);

  const closeActorProfile = useCallback(() => {
    setSelectedActor(null);
  }, []);

  const startPlayback = useCallback(
    (
      item: MediaItem,
      options?: {
        startAtSeconds?: number;
        seasonNumber?: number;
        episodeNumber?: number;
        episodeTitle?: string;
        preferredSourceId?: string;
      }
    ) => {
      if (!account || !activeProfile) return;
      const resolved = resolveAuthorizedStreamsForItem(
        item.title,
        account.settings.integrations.sharedAddons
      );
      const combined = [...(item.authorizedStreams || []), ...resolved];
      const chosen =
        combined.find((s) => s.id === options?.preferredSourceId) ||
        combined.find((s) => s.quality === account.settings.playback.defaultQuality) ||
        combined[0] ||
        null;

      const existingProgress = activeProfile.continueWatching.find(
        (c) => c.mediaId === item.id && c.mediaType === item.mediaType
      );
      const autoResumeStart =
        account.settings.playback.autoResume && existingProgress
          ? existingProgress.positionSeconds
          : 0;

      setPlaybackSession({
        sessionId: Date.now() + Math.floor(Math.random() * 1000),
        media: item,
        source: chosen,
        allSources: combined,
        startAtSeconds: options?.startAtSeconds ?? autoResumeStart,
        seasonNumber: options?.seasonNumber ?? existingProgress?.seasonNumber,
        episodeNumber: options?.episodeNumber ?? existingProgress?.episodeNumber,
        episodeTitle: options?.episodeTitle ?? existingProgress?.episodeTitle,
      });
    },
    [account, activeProfile]
  );

  const closePlayback = useCallback(() => {
    setPlaybackSession((prev) => {
      if (prev) {
        setSelectedMedia((curr) => curr || prev.media);
      }
      return null;
    });
  }, []);

  // Watch Party real-time room actions
  useEffect(() => {
    if (!watchParty?.roomCode) return;
    const roomCode = watchParty.roomCode;
    const selfId = watchParty.participantId;
    const unsubscribe = subscribeWatchPartyRoom(
      roomCode,
      (sig: WatchPartySignal) => {
        setWatchParty((prev) => {
          if (!prev || prev.roomCode !== sig.roomCode) return prev;
          const now = Date.now();
          let participants = [...prev.participants];
          const existingIdx = participants.findIndex((p) => p.id === sig.senderId);
          if (sig.kind === 'leave') {
            participants = participants.filter((p) => p.id !== sig.senderId);
          } else if (existingIdx >= 0) {
            participants[existingIdx] = {
              ...participants[existingIdx],
              name: sig.senderName,
              role: sig.role,
              lastSeen: now,
            };
          } else {
            participants.push({
              id: sig.senderId,
              name: sig.senderName,
              role: sig.role,
              lastSeen: now,
            });
          }

          let nextMessages = prev.messages;
          if (sig.kind === 'chat' && sig.text) {
            nextMessages = [
              ...prev.messages.slice(-49),
              { id: sig.msgId, sender: sig.senderName, text: sig.text, ts: sig.ts },
            ];
          } else if (sig.kind === 'reaction' && sig.reaction) {
            nextMessages = [
              ...prev.messages.slice(-49),
              { id: sig.msgId, sender: sig.senderName, reaction: sig.reaction, ts: sig.ts },
            ];
          } else if (sig.kind === 'join' && sig.senderId !== selfId) {
            nextMessages = [
              ...prev.messages.slice(-49),
              {
                id: sig.msgId,
                sender: sig.senderName,
                text: `${sig.senderName} joined the Watch Party`,
                ts: sig.ts,
                system: true,
              },
            ];
          }

          const shouldApplyMedia = sig.senderId !== selfId && sig.media;
          const shouldApplyPlayback =
            sig.senderId !== selfId && (sig.kind === 'sync' || sig.kind === 'media');

          return {
            ...prev,
            connected: true,
            participants,
            messages: nextMessages,
            media: shouldApplyMedia ? sig.media : prev.media,
            playbackState:
              shouldApplyPlayback && sig.playbackState ? sig.playbackState : prev.playbackState,
            positionSeconds:
              shouldApplyPlayback && typeof sig.positionSeconds === 'number'
                ? sig.positionSeconds
                : prev.positionSeconds,
          };
        });
      },
      (connected) => {
        setWatchParty((prev) => (prev ? { ...prev, connected } : prev));
      }
    );
    return unsubscribe;
  }, [watchParty?.roomCode, watchParty?.participantId]);

  const openWatchPartyModal = useCallback((media?: MediaItem | null) => {
    setWatchPartySeedMedia(media || null);
    setWatchPartyModalOpen(true);
  }, []);

  const closeWatchPartyModal = useCallback(() => {
    setWatchPartyModalOpen(false);
  }, []);

  const hostWatchParty = useCallback(
    (media?: MediaItem | null) => {
      if (!activeProfile) return;
      const roomCode = generateRoomCode();
      const participantId = buildParticipantId();
      const mediaSummary = toPartyMediaSummary(media || playbackSession?.media || null);
      const room: WatchPartyRoom = {
        roomCode,
        role: 'host',
        participantId,
        displayName: activeProfile.name,
        media: mediaSummary,
        playbackState: 'playing',
        positionSeconds: 0,
        participants: [{ id: participantId, name: activeProfile.name, role: 'host', lastSeen: Date.now() }],
        messages: [
          {
            id: `sys-${Date.now()}`,
            sender: 'P9TV',
            text: `Watch Party room ${roomCode} created. Share the code with friends to watch together!`,
            ts: Date.now(),
            system: true,
          },
        ],
        connected: true,
      };
      setWatchParty(room);
      void publishWatchPartySignal(
        {
          msgId: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          roomCode,
          senderId: participantId,
          senderName: activeProfile.name,
          role: 'host',
          kind: mediaSummary ? 'media' : 'join',
          playbackState: 'playing',
          positionSeconds: 0,
          media: mediaSummary,
          ts: Date.now(),
        },
        account?.settings.watchParty.serverUrl
      );
      pushToast({
        title: `Watch Party Started: ${roomCode}`,
        description: 'Share this code so friends can join and sync playback.',
        variant: 'success',
      });
    },
    [activeProfile, playbackSession?.media, account?.settings.watchParty.serverUrl, pushToast]
  );

  const joinWatchParty = useCallback(
    (rawCode: string) => {
      if (!activeProfile) return;
      const roomCode = normalizeRoomCode(rawCode);
      const participantId = buildParticipantId();
      setWatchParty({
        roomCode,
        role: 'guest',
        participantId,
        displayName: activeProfile.name,
        playbackState: 'playing',
        positionSeconds: 0,
        participants: [{ id: participantId, name: activeProfile.name, role: 'guest', lastSeen: Date.now() }],
        messages: [
          {
            id: `sys-${Date.now()}`,
            sender: 'P9TV',
            text: `Joined room ${roomCode}. Waiting for host playback sync...`,
            ts: Date.now(),
            system: true,
          },
        ],
        connected: true,
      });
      void publishWatchPartySignal(
        {
          msgId: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          roomCode,
          senderId: participantId,
          senderName: activeProfile.name,
          role: 'guest',
          kind: 'join',
          ts: Date.now(),
        },
        account?.settings.watchParty.serverUrl
      );
    },
    [activeProfile, account?.settings.watchParty.serverUrl]
  );

  const leaveWatchParty = useCallback(() => {
    if (watchParty) {
      void publishWatchPartySignal(
        {
          msgId: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          roomCode: watchParty.roomCode,
          senderId: watchParty.participantId,
          senderName: watchParty.displayName,
          role: watchParty.role,
          kind: 'leave',
          ts: Date.now(),
        },
        account?.settings.watchParty.serverUrl
      );
    }
    setWatchParty(null);
  }, [watchParty, account?.settings.watchParty.serverUrl]);

  const sendWatchPartyChat = useCallback(
    (text: string) => {
      if (!watchParty || !text.trim()) return;
      const msgId = `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const clean = text.trim();
      setWatchParty((prev) =>
        prev
          ? {
              ...prev,
              messages: [
                ...prev.messages.slice(-49),
                { id: msgId, sender: prev.displayName, text: clean, ts: Date.now() },
              ],
            }
          : prev
      );
      void publishWatchPartySignal(
        {
          msgId,
          roomCode: watchParty.roomCode,
          senderId: watchParty.participantId,
          senderName: watchParty.displayName,
          role: watchParty.role,
          kind: 'chat',
          text: clean,
          ts: Date.now(),
        },
        account?.settings.watchParty.serverUrl
      );
    },
    [watchParty, account?.settings.watchParty.serverUrl]
  );

  const sendWatchPartyReaction = useCallback(
    (emoji: string) => {
      if (!watchParty) return;
      const msgId = `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setWatchParty((prev) =>
        prev
          ? {
              ...prev,
              messages: [
                ...prev.messages.slice(-49),
                { id: msgId, sender: prev.displayName, reaction: emoji, ts: Date.now() },
              ],
            }
          : prev
      );
      void publishWatchPartySignal(
        {
          msgId,
          roomCode: watchParty.roomCode,
          senderId: watchParty.participantId,
          senderName: watchParty.displayName,
          role: watchParty.role,
          kind: 'reaction',
          reaction: emoji,
          ts: Date.now(),
        },
        account?.settings.watchParty.serverUrl
      );
    },
    [watchParty, account?.settings.watchParty.serverUrl]
  );

  const syncWatchPartyPlayback = useCallback(
    (state: 'playing' | 'paused', positionSeconds: number) => {
      if (!watchParty) return;
      const mediaSummary = toPartyMediaSummary(playbackSession?.media || null);
      void publishWatchPartySignal(
        {
          msgId: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          roomCode: watchParty.roomCode,
          senderId: watchParty.participantId,
          senderName: watchParty.displayName,
          role: watchParty.role,
          kind: 'sync',
          playbackState: state,
          positionSeconds,
          media: mediaSummary,
          ts: Date.now(),
        },
        account?.settings.watchParty.serverUrl
      );
    },
    [watchParty, playbackSession?.media, account?.settings.watchParty.serverUrl]
  );

  const value: AppContextValue = {
    account,
    activeProfile,
    view,
    setView,
    goToTab,
    toasts,
    pushToast,
    dismissToast,
    t,
    appLanguage,
    availableUpdate,
    checkingUpdate,
    applyingUpdate,
    updateProgress,
    checkUpdatesNow,
    applyAvailableUpdate,
    firebaseConfigured,
    firebaseConfigError,
    configureFirebaseProject,
    resetFirebaseProject,
    pendingVerificationUser,
    authInitializing,
    isPairedDeviceSession,
    firestoreOwnerUid,
    canApproveQrRequests,
    signUp,
    login,
    resendVerificationEmail,
    checkEmailVerificationNow,
    sendPasswordReset,
    logout,
    updateAccountCredentials,
    deleteAccount,
    completeApprovedQrSession,
    pendingQrConfirm,
    qrScannerOpen,
    openQrScanner,
    closeQrScanner,
    submitQrUriInput,
    confirmPendingQrLogin,
    rejectPendingQrLogin,
    dismissQrConfirm,
    isProfileSwitcherOpen,
    setProfileSwitcherOpen,
    pendingPinProfile,
    requestSwitchProfile,
    submitProfilePin,
    cancelPinPrompt,
    createProfile,
    updateProfile,
    deleteProfile,
    isInMyList,
    isWatched,
    toggleMyList,
    updateContinueWatching,
    removeContinueWatching,
    markAsWatched,
    logWatchHistory,
    clearWatchHistory,
    addRecentSearch,
    removeRecentSearch,
    clearRecentSearches,
    updateSettings,
    installAddonFromUrl,
    installAddonFromJson,
    toggleAddonEnabled,
    toggleAddonPermission,
    removeAddon,
    addPluginRepository,
    refreshPluginRepository,
    removePluginRepository,
    grantRepositoryConsent,
    toggleRepositoryEnabled,
    toggleRepoPluginEnabled,
    toggleGlobalNuvioPlugins,
    lastNuvioDiscoveryReport,
    setLastNuvioDiscoveryReport,
    exportSyncBundle,
    importSyncBundle,
    homeCatalog,
    homeLoading,
    refreshHomeCatalog,
    selectedMedia,
    openMediaDetails,
    closeMediaDetails,
    selectedActor,
    openActorProfile,
    closeActorProfile,
    playbackSession,
    startPlayback,
    closePlayback,
    watchParty,
    watchPartyModalOpen,
    watchPartySeedMedia,
    openWatchPartyModal,
    closeWatchPartyModal,
    hostWatchParty,
    joinWatchParty,
    leaveWatchParty,
    sendWatchPartyChat,
    sendWatchPartyReaction,
    syncWatchPartyPlayback,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}

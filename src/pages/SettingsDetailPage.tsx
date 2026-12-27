import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpCircle,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderGit2,
  Globe,
  KeyRound,
  Lock,
  MessageSquare,
  MonitorSmartphone,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { APP_LANGUAGES } from '../i18n/translations';
import { useApp } from '../context/AppContext';
import { fetchNuvioRepositoryStreams, redactAddonUrl } from '../services/addons';
import {
  listAuthorizedDevices,
  revokeAuthorizedDevice,
  type AuthorizedDeviceRecord,
} from '../services/qrAuth';
import { resolveAvatarSrc } from '../services/storage';
import {
  extractGitHubOwnerRepo,
  getRuntimePlatformLabel,
  getSavedUpdateServerUrl,
  normalizeGitHubReleasesApiUrl,
  setSavedUpdateServerUrl,
} from '../services/updater';
import {
  APP_BUILD_NUMBER,
  APP_CHANGELOG,
  APP_RELEASE_DATE,
  APP_VERSION,
  DISCORD_INVITE_URL,
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_PAGE_URL,
} from '../version';
import type { AddonPermission, RegionCode, SettingsCategoryId } from '../types';
import { SETTINGS_CATEGORIES } from './ProfilePage';

function ToggleSwitch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`tv-focusable relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors disabled:opacity-40 ${
        checked ? 'bg-p9-accent' : 'bg-zinc-700'
      }`}
    >
      <span
        className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

const REGIONS: Array<{ code: RegionCode; label: string }> = [
  { code: 'KW', label: 'KW — Kuwait' },
  { code: 'US', label: 'US — United States' },
  { code: 'GB', label: 'GB — United Kingdom' },
  { code: 'AE', label: 'AE — United Arab Emirates' },
  { code: 'SA', label: 'SA — Saudi Arabia' },
  { code: 'CA', label: 'CA — Canada' },
  { code: 'DE', label: 'DE — Germany' },
  { code: 'JP', label: 'JP — Japan' },
];

export function SettingsDetailPage({ category }: { category: SettingsCategoryId }) {
  const {
    account,
    activeProfile,
    goToTab,
    updateSettings,
    setProfileSwitcherOpen,
    requestSwitchProfile,
    deleteProfile,
    refreshHomeCatalog,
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
    availableUpdate,
    checkingUpdate,
    applyingUpdate,
    updateProgress,
    firestoreOwnerUid,
    isPairedDeviceSession,
    canApproveQrRequests,
    sendPasswordReset,
    updateAccountCredentials,
    deleteAccount,
    openQrScanner,
    checkUpdatesNow,
    applyAvailableUpdate,
    pushToast,
    t,
  } = useApp();

  const [showTmdbKey, setShowTmdbKey] = useState(false);
  const [contentSubTab, setContentSubTab] = useState<'discovery' | 'addons'>('discovery');
  const [addonUrlInput, setAddonUrlInput] = useState('');
  const [addonJsonInput, setAddonJsonInput] = useState('');
  const [addonInstallMode, setAddonInstallMode] = useState<'url' | 'json'>('url');
  const [addonBusy, setAddonBusy] = useState(false);
  const [addonFeedback, setAddonFeedback] = useState<{
    ok: boolean;
    message: string;
    warnings?: string[];
  } | null>(null);
  const [repoUrlInput, setRepoUrlInput] = useState('');
  const [repoBusy, setRepoBusy] = useState(false);
  const [repoFeedback, setRepoFeedback] = useState<{
    ok: boolean;
    message: string;
    warnings?: string[];
  } | null>(null);
  const [repoRefreshingId, setRepoRefreshingId] = useState<string | null>(null);
  const [repoInstallingUrl, setRepoInstallingUrl] = useState<string | null>(null);
  const [consentPromptRepoId, setConsentPromptRepoId] = useState<string | null>(null);
  const [diagTestBusy, setDiagTestBusy] = useState(false);
  const [syncInput, setSyncInput] = useState('');
  const [syncGeneratedCode, setSyncGeneratedCode] = useState('');
  const [updateServerUrl, setUpdateServerUrl] = useState(() => getSavedUpdateServerUrl());
  const [updateFeedback, setUpdateFeedback] = useState<string>('');
  const [linkedDevices, setLinkedDevices] = useState<AuthorizedDeviceRecord[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [editUsername, setEditUsername] = useState(() => account?.username || '');
  const [editEmail, setEditEmail] = useState(() => account?.email || '');
  const [credPassword, setCredPassword] = useState('');
  const [credStatus, setCredStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [credBusy, setCredBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    if (category !== 'account' || !firestoreOwnerUid) return;
    setDevicesLoading(true);
    void listAuthorizedDevices(firestoreOwnerUid)
      .then((list) => setLinkedDevices(list))
      .finally(() => setDevicesLoading(false));
  }, [category, firestoreOwnerUid]);

  const [lastBlockedUrl, setLastBlockedUrl] = useState('');

  if (!account || !activeProfile) return null;

  const meta = SETTINGS_CATEGORIES.find((c) => c.id === category) || SETTINGS_CATEGORIES[0];
  const { settings } = account;
  const isMain = activeProfile.isMain;

  const handleInstallUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddonBusy(true);
    setAddonFeedback(null);
    const res = await installAddonFromUrl(addonUrlInput);
    setAddonBusy(false);
    setAddonFeedback(res);
    if (res.ok) {
      setAddonUrlInput('');
      setLastBlockedUrl('');
    } else if (res.message.includes('Verified Publishers Only')) {
      setLastBlockedUrl(addonUrlInput);
    }
  };

  const handleAllowUnverifiedAndRetry = async () => {
    if (!lastBlockedUrl) return;
    updateSettings('integrations', { verifiedPublishersOnly: false });
    setAddonBusy(true);
    const res = await installAddonFromUrl(lastBlockedUrl, false);
    setAddonBusy(false);
    setAddonFeedback(res);
    if (res.ok) {
      setAddonUrlInput('');
      setLastBlockedUrl('');
    }
  };

  const handleInstallJson = (e: React.FormEvent) => {
    e.preventDefault();
    setAddonFeedback(null);
    const res = installAddonFromJson(
      addonJsonInput,
      addonUrlInput || 'https://custom.p9tv.local/manifest.json'
    );
    setAddonFeedback(res);
    if (res.ok) {
      setAddonJsonInput('');
      setAddonUrlInput('');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => goToTab('profile')}
          className="tv-focusable flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#171116] text-white hover:border-p9-accent"
          aria-label={t('settings.backToProfile')}
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-2xl font-extrabold text-white">{t(meta.titleKey)}</h1>
          <p className="text-xs sm:text-sm text-[#A1A1AA]">{t(meta.subtitleKey)}</p>
        </div>
      </div>

      {/* Category A: Account */}
      {category === 'account' && (
        <div className="glass-panel space-y-5 rounded-3xl p-6">
          {/* Update Username & Email with Password Confirmation */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setCredStatus(null);
              setCredBusy(true);
              const res = await updateAccountCredentials({
                newEmail: editEmail,
                newUsername: editUsername,
                password: credPassword,
              });
              setCredBusy(false);
              if (res.ok) {
                setCredPassword('');
                setCredStatus({ ok: true, msg: 'Username & email updated successfully.' });
              } else {
                setCredStatus({ ok: false, msg: res.error || 'Update failed.' });
              }
            }}
            className="space-y-4 rounded-2xl border border-white/10 bg-[#09090B] p-4"
          >
            <div>
              <h3 className="text-sm font-bold text-white">
                {t('settings.updateCredentialsTitle')}
              </h3>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                {t('settings.updateCredentialsDesc')}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  {t('settings.newUsername')}
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="tv-focusable mt-1.5 w-full rounded-xl border border-white/15 bg-[#171116] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  {t('settings.newEmail')}
                </label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="tv-focusable mt-1.5 w-full rounded-xl border border-white/15 bg-[#171116] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[200px] flex-1">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  {t('settings.confirmPassword')}
                </label>
                <input
                  type="password"
                  required
                  value={credPassword}
                  onChange={(e) => setCredPassword(e.target.value)}
                  placeholder="••••••••"
                  className="tv-focusable mt-1.5 w-full rounded-xl border border-white/15 bg-[#171116] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <button
                type="submit"
                disabled={credBusy}
                className="tv-focusable rounded-xl bg-p9-accent px-4 py-2.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                {credBusy ? 'Saving...' : t('settings.saveCredentials')}
              </button>
            </div>

            {credStatus && (
              <p
                className={`text-xs font-medium ${
                  credStatus.ok ? 'text-emerald-400' : 'text-p9-accent'
                }`}
              >
                {credStatus.msg}
              </p>
            )}
          </form>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              {t('settings.accountHandle')}
            </label>
            <input
              type="text"
              value={settings.account.handle}
              onChange={(e) => updateSettings('account', { handle: e.target.value })}
              className="tv-focusable mt-1.5 w-full rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              {t('settings.regionCode')}
            </label>
            <select
              value={settings.account.regionCode}
              onChange={(e) =>
                updateSettings('account', { regionCode: e.target.value as RegionCode })
              }
              className="tv-focusable mt-1.5 w-full rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-white"
            >
              {REGIONS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#09090B] p-4">
            <div>
              <p className="text-sm font-bold text-white">{t('settings.kidsFilter')}</p>
              <p className="text-xs text-[#A1A1AA]">{t('settings.kidsFilterDesc')}</p>
            </div>
            <ToggleSwitch
              label={t('settings.kidsFilter')}
              checked={settings.account.kidsRestricted}
              onChange={(v) => updateSettings('account', { kidsRestricted: v })}
            />
          </div>

          {/* Firebase Account Verification & Password Recovery */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-[#09090B] p-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <p className="text-sm font-bold text-white">
                  {isPairedDeviceSession
                    ? 'Paired via QR Device Session'
                    : 'Connected Firebase Account (Spark Free Tier)'}
                </p>
              </div>
              <p className="text-xs text-[#A1A1AA]">
                {account.email} • Cross-device Cloud Firestore sync active
              </p>
            </div>
            {!isPairedDeviceSession && (
              <button
                type="button"
                disabled={resetBusy}
                onClick={async () => {
                  setResetBusy(true);
                  const res = await sendPasswordReset(account.email);
                  setResetBusy(false);
                  if (!res.ok) {
                    pushToast({
                      title: 'Password Reset Error',
                      description: res.error || 'Could not send reset email.',
                      variant: 'error',
                    });
                  }
                }}
                className="tv-focusable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#171116] px-3.5 py-2 text-xs font-bold text-white hover:border-p9-accent disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5 text-p9-accent" />
                <span>{resetBusy ? 'Sending...' : 'Send Password Reset Email'}</span>
              </button>
            )}
          </div>

          {/* Secure Single-Use QR Scanner & Paired Device Revocation */}
          <div className="space-y-4 rounded-2xl border border-p9-accent/35 bg-[#09090B] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-white">Approve &amp; Manage QR Devices</p>
                <p className="text-xs text-[#A1A1AA]">
                  Scan the 2-minute QR code on your PC or Android TV sign-in screen to review the requesting device and tap Approve or Reject.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {canApproveQrRequests ? (
                  <button
                    type="button"
                    onClick={openQrScanner}
                    className="tv-focusable inline-flex items-center gap-2 rounded-xl bg-p9-accent px-4 py-2.5 text-xs font-bold text-white hover:brightness-110"
                  >
                    <QrCode className="h-4 w-4" />
                    <span>Scan Login QR</span>
                  </button>
                ) : (
                  <span className="rounded-xl border border-white/10 bg-[#171116] px-3 py-2 text-[11px] text-[#A1A1AA]">
                    Primary Email/Password sign-in required to approve new devices
                  </span>
                )}
              </div>
            </div>

            {/* Linked / Authorized Devices List */}
            {firestoreOwnerUid && (
              <div className="space-y-2 border-t border-white/10 pt-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                    Authorized QR Devices ({linkedDevices.length})
                  </p>
                  <button
                    type="button"
                    disabled={devicesLoading}
                    onClick={async () => {
                      setDevicesLoading(true);
                      const list = await listAuthorizedDevices(firestoreOwnerUid);
                      setLinkedDevices(list);
                      setDevicesLoading(false);
                    }}
                    className="tv-focusable inline-flex items-center gap-1 text-[11px] font-semibold text-p9-accent hover:underline"
                  >
                    <RefreshCw className={`h-3 w-3 ${devicesLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {linkedDevices.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA]">
                    No QR-paired devices active. Sign in on PC/TV via the QR Login tab and approve from this account.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {linkedDevices.map((dev) => (
                      <div
                        key={dev.deviceUid}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#171116] px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MonitorSmartphone className="h-4 w-4 shrink-0 text-p9-accent" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">
                              {dev.deviceName}
                            </p>
                            <p className="text-[11px] text-[#A1A1AA]">
                              Expires {dev.expiresAtMs ? new Date(dev.expiresAtMs).toLocaleDateString() : 'Soon'}
                            </p>
                          </div>
                        </div>
                        {canApproveQrRequests && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await revokeAuthorizedDevice(firestoreOwnerUid, dev.deviceUid);
                              if (res.ok) {
                                setLinkedDevices((prev) =>
                                  prev.filter((d) => d.deviceUid !== dev.deviceUid)
                                );
                                pushToast({
                                  title: 'Device Revoked',
                                  description: `${dev.deviceName} was disconnected immediately.`,
                                  variant: 'info',
                                });
                              }
                            }}
                            className="tv-focusable rounded-lg border border-red-500/35 bg-red-950/30 px-2.5 py-1 text-[11px] font-bold text-red-200 hover:bg-red-900/50"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Delete Account Danger Zone */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setDeleteError('');
              setDeleteBusy(true);
              const res = await deleteAccount(deletePassword);
              setDeleteBusy(false);
              if (!res.ok) {
                setDeleteError(res.error || 'Could not delete account.');
              }
            }}
            className="space-y-3 rounded-2xl border border-red-500/35 bg-red-950/20 p-4"
          >
            <div>
              <h3 className="text-sm font-bold text-red-300">
                {t('settings.deleteAccountTitle')}
              </h3>
              <p className="mt-0.5 text-xs text-red-200/80">
                {t('settings.deleteAccountDesc')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="password"
                required
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder={t('settings.confirmPassword')}
                className="tv-focusable min-w-[200px] flex-1 rounded-xl border border-red-500/30 bg-[#09090B] px-3.5 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={deleteBusy}
                className="tv-focusable inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleteBusy ? 'Deleting...' : t('settings.deleteAccountBtn')}
              </button>
            </div>
            {deleteError && <p className="text-xs font-medium text-red-400">{deleteError}</p>}
          </form>
        </div>
      )}

      {/* Category B: Profiles */}
      {category === 'profiles' && (
        <div className="glass-panel space-y-4 rounded-3xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                {t('settings.connectedProfiles')} ({account.profiles.length})
              </h2>
              <p className="text-xs text-[#A1A1AA]">{t('settings.connectedProfilesDesc')}</p>
            </div>
            <button
              type="button"
              onClick={() => setProfileSwitcherOpen(true)}
              className="tv-focusable inline-flex items-center gap-2 rounded-xl bg-p9-accent px-4 py-2 text-xs font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              {t('settings.manageAddProfiles')}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {account.profiles.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#09090B] p-3.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={resolveAvatarSrc(p)}
                    alt={p.name}
                    className="h-11 w-11 rounded-full object-cover ring-1 ring-p9-accent/60"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-bold text-white">{p.name}</p>
                      {p.isMain && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                      {p.pinEnabled && <Lock className="h-3.5 w-3.5 text-p9-accent" />}
                    </div>
                    <p className="text-[11px] text-[#A1A1AA]">
                      {p.isMain ? 'Permanent Owner Profile' : 'Connected Member Profile'} •{' '}
                      {p.myList.length} saved
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {p.id !== activeProfile.id && (
                    <button
                      type="button"
                      onClick={() => requestSwitchProfile(p.id)}
                      className="tv-focusable rounded-lg bg-p9-crimson/50 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      Switch
                    </button>
                  )}
                  {!p.isMain && (
                    <button
                      type="button"
                      onClick={() => deleteProfile(p.id)}
                      aria-label={`Delete ${p.name}`}
                      className="tv-focusable rounded-lg p-1.5 text-[#A1A1AA] hover:text-p9-accent"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}



      {/* Category D: Appearance (Option 2: Main Default + Dual Primary/Secondary Color Customizer + Live Preview) */}
      {category === 'appearance' && (
        <div className="glass-panel space-y-6 rounded-3xl p-6">
          {/* Header + 1-Click Reset to Main Design */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-white">
                Theme &amp; Custom Colors
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Obsidian Crimson is the Main default design. Pick any Primary &amp; Secondary colors to match your own taste.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                updateSettings('appearance', {
                  themeVariant: 'obsidian-crimson',
                  primaryColor: '#E05268',
                  secondaryColor: '#6F1D32',
                })
              }
              className="tv-focusable inline-flex items-center gap-2 rounded-2xl border border-p9-accent/60 bg-p9-crimson/45 px-4 py-2 text-xs font-extrabold text-white hover:bg-p9-accent"
            >
              <Crown className="h-3.5 w-3.5 text-amber-300" />
              <span>Main Default (Obsidian Crimson)</span>
            </button>
          </div>

          {/* Theme Surface Presets */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              {t('settings.themeVariant')}
            </label>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-4">
              {(
                [
                  { id: 'obsidian-crimson', label: 'Obsidian (Main)' },
                  { id: 'amoled-black', label: 'AMOLED Black' },
                  { id: 'velvet-rose', label: 'Velvet Noir' },
                  { id: 'custom', label: 'Custom Taste' },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() =>
                    updateSettings('appearance', {
                      themeVariant: v.id,
                      ...(v.id === 'obsidian-crimson'
                        ? { primaryColor: '#E05268', secondaryColor: '#6F1D32' }
                        : {}),
                    })
                  }
                  className={`tv-focusable rounded-2xl border px-3.5 py-3 text-left text-xs font-bold ${
                    settings.appearance.themeVariant === v.id
                      ? 'border-p9-accent bg-p9-crimson/45 text-white shadow-crimson-glow'
                      : 'border-white/10 bg-[#09090B] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          {/* Dual Primary + Secondary Color Pickers & Live Preview (Option 2 Style) */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Primary Color Picker */}
            <div className="rounded-2xl border border-white/10 bg-[#09090B]/90 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Primary Color
                </span>
                <span className="font-mono text-xs font-bold text-white">
                  {(settings.appearance.primaryColor || '#E05268').toUpperCase()}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Primary color picker"
                  value={settings.appearance.primaryColor || '#E05268'}
                  onChange={(e) =>
                    updateSettings('appearance', {
                      themeVariant: 'custom',
                      primaryColor: e.target.value.toUpperCase(),
                    })
                  }
                  className="tv-focusable h-14 w-16 cursor-pointer rounded-xl border border-white/20 bg-transparent p-1"
                />
                <input
                  type="text"
                  maxLength={7}
                  value={settings.appearance.primaryColor || '#E05268'}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateSettings('appearance', {
                      themeVariant: 'custom',
                      primaryColor: val,
                    });
                  }}
                  className="tv-focusable w-full rounded-xl border border-white/15 bg-[#171116] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  '#E05268',
                  '#3B82F6',
                  '#A855F7',
                  '#10B981',
                  '#F59E0B',
                  '#06B6D4',
                  '#EC4899',
                  '#EF4444',
                ].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Primary swatch ${hex}`}
                    onClick={() =>
                      updateSettings('appearance', {
                        themeVariant: hex === '#E05268' && (settings.appearance.secondaryColor || '#6F1D32') === '#6F1D32' ? 'obsidian-crimson' : 'custom',
                        primaryColor: hex,
                      })
                    }
                    style={{ backgroundColor: hex }}
                    className={`tv-focusable h-7 w-7 rounded-full border-2 ${
                      (settings.appearance.primaryColor || '#E05268').toUpperCase() === hex
                        ? 'border-white scale-110'
                        : 'border-white/20'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Secondary Color Picker */}
            <div className="rounded-2xl border border-white/10 bg-[#09090B]/90 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Secondary Color
                </span>
                <span className="font-mono text-xs font-bold text-white">
                  {(settings.appearance.secondaryColor || '#6F1D32').toUpperCase()}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Secondary color picker"
                  value={settings.appearance.secondaryColor || '#6F1D32'}
                  onChange={(e) =>
                    updateSettings('appearance', {
                      themeVariant: 'custom',
                      secondaryColor: e.target.value.toUpperCase(),
                    })
                  }
                  className="tv-focusable h-14 w-16 cursor-pointer rounded-xl border border-white/20 bg-transparent p-1"
                />
                <input
                  type="text"
                  maxLength={7}
                  value={settings.appearance.secondaryColor || '#6F1D32'}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateSettings('appearance', {
                      themeVariant: 'custom',
                      secondaryColor: val,
                    });
                  }}
                  className="tv-focusable w-full rounded-xl border border-white/15 bg-[#171116] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  '#6F1D32',
                  '#1E3A8A',
                  '#581C87',
                  '#065F46',
                  '#78350F',
                  '#155E75',
                  '#831843',
                  '#27272A',
                ].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Secondary swatch ${hex}`}
                    onClick={() =>
                      updateSettings('appearance', {
                        themeVariant: hex === '#6F1D32' && (settings.appearance.primaryColor || '#E05268') === '#E05268' ? 'obsidian-crimson' : 'custom',
                        secondaryColor: hex,
                      })
                    }
                    style={{ backgroundColor: hex }}
                    className={`tv-focusable h-7 w-7 rounded-full border-2 ${
                      (settings.appearance.secondaryColor || '#6F1D32').toUpperCase() === hex
                        ? 'border-white scale-110'
                        : 'border-white/20'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Live Preview Card (Option 2) */}
            <div className="rounded-2xl border border-p9-accent/40 bg-p9-crimson/25 p-4 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-white">
                  Live Preview
                </span>
                <span className="rounded-md bg-p9-accent px-2 py-0.5 text-[10px] font-black text-white">
                  4K HDR
                </span>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#09090B]/90 p-3 space-y-2">
                <p className="text-sm font-black text-white">Eclipse of Dawn</p>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div className="h-full w-2/3 rounded-full bg-p9-accent" />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <span className="rounded-xl bg-p9-accent px-3 py-1.5 text-[11px] font-bold text-white shadow-crimson-glow">
                    Watch Now
                  </span>
                  <span className="rounded-xl border border-p9-accent/60 bg-p9-crimson/50 px-3 py-1.5 text-[11px] font-bold text-white">
                    My List
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#09090B] p-4">
            <div>
              <p className="text-sm font-bold text-white">{t('settings.showRatings')}</p>
              <p className="text-xs text-[#A1A1AA]">{t('settings.showRatingsDesc')}</p>
            </div>
            <ToggleSwitch
              label={t('settings.showRatings')}
              checked={settings.appearance.showRatingsOnCards}
              onChange={(v) => updateSettings('appearance', { showRatingsOnCards: v })}
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#09090B] p-4">
            <div>
              <p className="text-sm font-bold text-white">{t('settings.reduceAnimations')}</p>
              <p className="text-xs text-[#A1A1AA]">{t('settings.reduceAnimationsDesc')}</p>
            </div>
            <ToggleSwitch
              label={t('settings.reduceAnimations')}
              checked={settings.appearance.reduceAnimations}
              onChange={(v) => updateSettings('appearance', { reduceAnimations: v })}
            />
          </div>
        </div>
      )}

      {/* Category E: Layout & Language */}
      {category === 'layout' && (
        <div className="glass-panel space-y-6 rounded-3xl p-6">
          {/* App Interface Language (9 Languages) */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-p9-accent" />
              <label className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                {t('settings.appLanguage')}
              </label>
            </div>
            <p className="text-xs text-[#A1A1AA]">{t('settings.appLanguageHint')}</p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {APP_LANGUAGES.map((lang) => {
                const selected = (settings.layout.appLanguage || 'en') === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => updateSettings('layout', { appLanguage: lang.code })}
                    className={`tv-focusable rounded-2xl border px-3.5 py-3 text-left transition-colors ${
                      selected
                        ? 'border-p9-accent bg-p9-crimson/50 text-white shadow-crimson-glow'
                        : 'border-white/10 bg-[#09090B]/70 text-[#A1A1AA] hover:border-p9-accent/50 hover:text-white'
                    }`}
                  >
                    <p className="text-sm font-bold text-white">{lang.nativeName}</p>
                    <p className="text-[11px] text-[#A1A1AA]">
                      {lang.name}
                      {lang.rtl ? ' • RTL' : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              {t('settings.navMode')}
            </label>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
              {(
                [
                  { id: 'auto', label: 'Auto (Mobile Bottom / TV Top)' },
                  { id: 'top-bar', label: 'Force Top Bar' },
                  { id: 'compact', label: 'Force Compact Bottom' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => updateSettings('layout', { navMode: m.id })}
                  className={`tv-focusable rounded-xl border px-3.5 py-3 text-left text-xs font-bold ${
                    settings.layout.navMode === m.id
                      ? 'border-p9-accent bg-p9-crimson/40 text-white'
                      : 'border-white/10 bg-[#09090B]/70 text-[#A1A1AA]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#09090B]/70 p-4">
            <div>
              <p className="text-sm font-bold text-white">{t('settings.showWeeklyRankings')}</p>
              <p className="text-xs text-[#A1A1AA]">{t('settings.showWeeklyRankingsDesc')}</p>
            </div>
            <ToggleSwitch
              label={t('settings.showWeeklyRankings')}
              checked={settings.layout.showWeeklyRankings}
              onChange={(v) => updateSettings('layout', { showWeeklyRankings: v })}
            />
          </div>
        </div>
      )}

      {/* Category: Content & Discovery + Add-ons */}
      {category === 'content' && (
        <div className="space-y-5">
          {/* Sub-tab Switcher: Discovery vs Add-ons */}
          <div className="inline-flex rounded-2xl border border-white/10 bg-[#171116] p-1">
            <button
              type="button"
              onClick={() => setContentSubTab('discovery')}
              className={`tv-focusable rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                contentSubTab === 'discovery'
                  ? 'bg-p9-accent text-white'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {t('settings.tabDiscovery')}
            </button>
            <button
              type="button"
              onClick={() => setContentSubTab('addons')}
              className={`tv-focusable rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                contentSubTab === 'addons'
                  ? 'bg-p9-accent text-white'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {t('settings.tabAddons')} ({settings.integrations.sharedAddons.length})
            </button>
          </div>

          {contentSubTab === 'discovery' ? (
            <div className="glass-panel space-y-4 rounded-3xl p-6">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  {t('settings.tmdbKey')}
                </label>
                <div className="mt-1.5 flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showTmdbKey ? 'text' : 'password'}
                      value={settings.content.tmdbApiKey}
                      onChange={(e) => updateSettings('content', { tmdbApiKey: e.target.value })}
                      placeholder="Enter your TMDB v3 API key for live posters & data"
                      className="tv-focusable w-full rounded-xl border border-white/15 bg-[#09090B] py-2.5 pl-3.5 pr-10 text-sm text-white placeholder:text-zinc-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTmdbKey((s) => !s)}
                      className="tv-focusable absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#A1A1AA] hover:text-white"
                      aria-label="Toggle API key visibility"
                    >
                      {showTmdbKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void refreshHomeCatalog();
                      pushToast({
                        title: settings.content.tmdbApiKey.trim()
                          ? 'Syncing live TMDB catalog...'
                          : 'Switched to Hollywood Showcase Catalog',
                        variant: 'info',
                      });
                    }}
                    className="tv-focusable inline-flex items-center gap-1.5 rounded-xl bg-p9-accent px-4 py-2.5 text-xs font-bold text-white"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Sync
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-[#A1A1AA]">
                  Stored locally on your device. Powers trending, search, weekly rankings, cast, and
                  platform/company discovery.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  {t('settings.metadataLang')}
                </label>
                <select
                  value={settings.content.language}
                  onChange={(e) => updateSettings('content', { language: e.target.value })}
                  className="tv-focusable mt-1.5 w-full rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-white"
                >
                  <option value="en-US">English (en-US)</option>
                  <option value="ar-KW">Arabic — Kuwait (ar-KW)</option>
                  <option value="ar-SA">Arabic — Saudi Arabia (ar-SA)</option>
                  <option value="es-ES">Spanish (es-ES)</option>
                  <option value="fr-FR">French (fr-FR)</option>
                  <option value="ja-JP">Japanese (ja-JP)</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#09090B] p-4">
                <div>
                  <p className="text-sm font-bold text-white">{t('settings.adultFlag')}</p>
                  <p className="text-xs text-[#A1A1AA]">{t('settings.adultFlagDesc')}</p>
                </div>
                <ToggleSwitch
                  label={t('settings.adultFlag')}
                  checked={settings.content.includeAdultMetadata}
                  onChange={(v) => updateSettings('content', { includeAdultMetadata: v })}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {!isMain && (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <p className="font-bold text-white">Managed by Main profile</p>
                    <p className="mt-0.5">
                      Shared add-ons live at the account level and propagate automatically from the
                      Main profile. Switch to the Main profile to install, enable, revoke
                      permissions, or remove add-ons.
                    </p>
                  </div>
                </div>
              )}

              {/* Security Policies */}
              <div className="glass-panel space-y-3 rounded-3xl p-6">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-p9-accent" />
                  <h2 className="text-base font-bold text-white">{t('settings.securityPolicies')}</h2>
                </div>

                <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#09090B] p-4">
                  <div>
                    <p className="text-sm font-bold text-white">{t('settings.requireHttps')}</p>
                    <p className="text-xs text-[#A1A1AA]">{t('settings.requireHttpsDesc')}</p>
                  </div>
                  <ToggleSwitch
                    label={t('settings.requireHttps')}
                    disabled={!isMain}
                    checked={settings.integrations.requireHttpsManifests}
                    onChange={(v) =>
                      updateSettings('integrations', { requireHttpsManifests: v })
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#09090B] p-4">
                  <div>
                    <p className="text-sm font-bold text-white">{t('settings.verifiedOnly')}</p>
                    <p className="text-xs text-[#A1A1AA]">{t('settings.verifiedOnlyDesc')}</p>
                  </div>
                  <ToggleSwitch
                    label={t('settings.verifiedOnly')}
                    disabled={!isMain}
                    checked={settings.integrations.verifiedPublishersOnly}
                    onChange={(v) =>
                      updateSettings('integrations', { verifiedPublishersOnly: v })
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#09090B] p-4">
                  <div>
                    <p className="text-sm font-bold text-white">
                      Enable Sandboxed Nuvio Plugin Repositories (Global)
                    </p>
                    <p className="text-xs text-[#A1A1AA]">
                      Master switch across all profiles for consented Nuvio repositories executing in QuickJS WASM + opaque iframe isolation.
                    </p>
                  </div>
                  <ToggleSwitch
                    label="Enable Sandboxed Nuvio Plugin Repositories (Global)"
                    disabled={!isMain}
                    checked={settings.integrations.nuvioPluginsEnabled !== false}
                    onChange={(v) => toggleGlobalNuvioPlugins(v)}
                  />
                </div>
              </div>

              {/* Install New Add-on (Main Profile Only) */}
              {isMain && (
                <div className="glass-panel rounded-3xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-white">
                        {t('settings.installAddon')}
                      </h2>
                      <p className="text-xs text-[#A1A1AA]">
                        Paste any HTTPS <code className="text-white">manifest.json</code> URL from{' '}
                        <a
                          href="https://stremio-addons.net/"
                          target="_blank"
                          rel="noreferrer"
                          className="text-p9-accent underline"
                        >
                          stremio-addons.net
                        </a>{' '}
                        (validated over HTTPS; no executable JS/APK payloads).
                      </p>
                    </div>
                    <div className="flex rounded-xl border border-white/10 bg-[#09090B] p-1 text-xs">
                      <button
                        type="button"
                        onClick={() => setAddonInstallMode('url')}
                        className={`tv-focusable rounded-lg px-3 py-1 font-semibold ${
                          addonInstallMode === 'url' ? 'bg-p9-accent text-white' : 'text-[#A1A1AA]'
                        }`}
                      >
                        HTTPS URL
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddonInstallMode('json')}
                        className={`tv-focusable rounded-lg px-3 py-1 font-semibold ${
                          addonInstallMode === 'json' ? 'bg-p9-accent text-white' : 'text-[#A1A1AA]'
                        }`}
                      >
                        Validate JSON
                      </button>
                    </div>
                  </div>

                  {addonInstallMode === 'url' ? (
                    <form onSubmit={handleInstallUrl} className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        required
                        value={addonUrlInput}
                        onChange={(e) => setAddonUrlInput(e.target.value)}
                        placeholder="https://... or stremio://.../manifest.json"
                        className="tv-focusable flex-1 rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600"
                      />
                      <button
                        type="submit"
                        disabled={addonBusy}
                        className="tv-focusable rounded-xl bg-p9-accent px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {addonBusy ? 'Validating...' : 'Validate & Install'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleInstallJson} className="space-y-3">
                      <input
                        type="url"
                        value={addonUrlInput}
                        onChange={(e) => setAddonUrlInput(e.target.value)}
                        placeholder="https://publisher.example/manifest.json"
                        className="tv-focusable w-full rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2 text-xs text-white"
                      />
                      <textarea
                        rows={4}
                        required
                        value={addonJsonInput}
                        onChange={(e) => setAddonJsonInput(e.target.value)}
                        placeholder='{"id":"com.example.subs","name":"Community Subs","version":"1.0.0","publisher":"Indie Dev","permissions":["subtitles"],"types":["movie","tv"]}'
                        className="tv-focusable w-full rounded-xl border border-white/15 bg-[#09090B] p-3 font-mono text-xs text-white placeholder:text-zinc-600"
                      />
                      <button
                        type="submit"
                        className="tv-focusable rounded-xl bg-p9-accent px-5 py-2 text-xs font-bold text-white"
                      >
                        Validate &amp; Install JSON Manifest
                      </button>
                    </form>
                  )}

                  {addonFeedback && (
                    <div
                      className={`rounded-xl border p-3 text-xs ${
                        addonFeedback.ok
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                          : 'border-p9-accent bg-p9-crimson/30 text-white'
                      }`}
                    >
                      <p className="font-semibold">{addonFeedback.message}</p>
                      {!addonFeedback.ok &&
                        addonFeedback.message.includes('Verified Publishers Only') &&
                        lastBlockedUrl && (
                          <button
                            type="button"
                            onClick={handleAllowUnverifiedAndRetry}
                            className="tv-focusable mt-2.5 rounded-lg bg-p9-accent px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Disable &quot;Verified Only&quot; (Keep Warning) &amp; Install Now
                          </button>
                        )}
                      {addonFeedback.warnings?.map((w, i) => (
                        <p key={i} className="mt-1 flex items-center gap-1.5 text-amber-300">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          {w}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Universal Plugin Repositories (Stremio / Nuvio HTTPS JSON Repos) */}
              <div className="glass-panel rounded-3xl p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <FolderGit2 className="mt-0.5 h-5 w-5 shrink-0 text-p9-accent" />
                  <div>
                    <h2 className="text-base font-bold text-white">
                      {t('settings.pluginReposTitle')}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">
                      {t('settings.pluginReposDesc')}
                    </p>
                  </div>
                </div>

                {isMain ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!repoUrlInput.trim()) {
                        setRepoFeedback({
                          ok: false,
                          message: 'Enter a valid HTTPS repository JSON or GitHub repository URL.',
                        });
                        return;
                      }
                      setRepoFeedback(null);
                      setRepoBusy(true);
                      try {
                        const res = await addPluginRepository(repoUrlInput);
                        setRepoFeedback(res);
                        if (res.ok) setRepoUrlInput('');
                      } catch (err) {
                        setRepoFeedback({
                          ok: false,
                          message:
                            err instanceof Error
                              ? err.message
                              : 'Unexpected error while loading plugin repository.',
                        });
                      } finally {
                        setRepoBusy(false);
                      }
                    }}
                    className="flex flex-col sm:flex-row gap-2.5"
                  >
                    <input
                      type="text"
                      value={repoUrlInput}
                      onChange={(e) => setRepoUrlInput(e.target.value)}
                      placeholder="https://raw.githubusercontent.com/.../manifest.json or github.com/user/repo"
                      className="tv-focusable flex-1 rounded-xl border border-white/15 bg-[#09090B]/80 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600"
                    />
                    <button
                      type="submit"
                      disabled={repoBusy}
                      className="tv-focusable rounded-xl bg-p9-accent px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {repoBusy ? 'Loading Repo...' : 'Add Repository'}
                    </button>
                  </form>
                ) : (
                  <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                    Switch to your Main profile to add, refresh, or remove shared plugin repositories.
                  </p>
                )}

                {repoFeedback && (
                  <div
                    role="status"
                    className={`rounded-xl border p-3 text-xs ${
                      repoFeedback.ok
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                        : 'border-p9-accent bg-p9-crimson/30 text-white'
                    }`}
                  >
                    <p className="font-semibold">{repoFeedback.message}</p>
                    {!repoFeedback.ok &&
                      repoFeedback.message.includes('Verified Publishers Only') &&
                      lastBlockedUrl && (
                        <button
                          type="button"
                          onClick={handleAllowUnverifiedAndRetry}
                          className="tv-focusable mt-2.5 rounded-lg bg-p9-accent px-3 py-1.5 text-xs font-bold text-white"
                        >
                          Disable &quot;Verified Only&quot; (Keep Warning) &amp; Install Now
                        </button>
                      )}
                    {repoFeedback.warnings?.map((w, i) => (
                      <p key={i} className="mt-1 flex items-center gap-1.5 text-amber-300">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        {w}
                      </p>
                    ))}
                  </div>
                )}

                {(settings.integrations.repositories || []).length > 0 ? (
                  <div className="space-y-3">
                    {(settings.integrations.repositories || []).map((repo) => {
                      const isNuvioRepo = repo.kind === 'nuvio-js';
                      const awaitingConsent = isNuvioRepo && !repo.consentGranted;
                      const showingConsentBox = consentPromptRepoId === repo.id;
                      const enabledProviderCount = repo.plugins.filter((p) => p.enabled !== false).length;

                      return (
                        <div
                          key={repo.id}
                          className="rounded-2xl border border-white/10 bg-[#09090B]/70 p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-bold text-white">{repo.name}</p>
                                {isNuvioRepo ? (
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                      awaitingConsent
                                        ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
                                        : repo.enabled
                                        ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                        : 'border border-white/15 bg-white/5 text-[#A1A1AA]'
                                    }`}
                                  >
                                    {awaitingConsent
                                      ? 'Nuvio Sandbox • Consent Required'
                                      : repo.enabled
                                      ? `Sandboxed Active (${enabledProviderCount}/${repo.plugins.length})`
                                      : 'Nuvio Sandbox • Disabled'}
                                  </span>
                                ) : (
                                  <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                                    Stremio JSON
                                  </span>
                                )}
                              </div>
                              <p className="truncate font-mono text-[11px] text-[#A1A1AA]">
                                {redactAddonUrl(repo.url)}
                              </p>
                            </div>
                            {isMain && (
                              <div className="flex flex-wrap items-center gap-2">
                                {isNuvioRepo && repo.consentGranted && (
                                  <ToggleSwitch
                                    label={`Enable ${repo.name}`}
                                    checked={Boolean(repo.enabled)}
                                    onChange={() => toggleRepositoryEnabled(repo.id)}
                                  />
                                )}
                                <button
                                  type="button"
                                  disabled={repoRefreshingId === repo.id}
                                  onClick={async () => {
                                    setRepoRefreshingId(repo.id);
                                    const res = await refreshPluginRepository(repo.id);
                                    setRepoRefreshingId(null);
                                    setRepoFeedback(res);
                                  }}
                                  className="tv-focusable inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#171116] px-2.5 py-1 text-[11px] font-semibold text-white hover:border-p9-accent disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 ${
                                      repoRefreshingId === repo.id ? 'animate-spin' : ''
                                    }`}
                                  />
                                  {repoRefreshingId === repo.id ? 'Refreshing...' : 'Refresh'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    removePluginRepository(repo.id);
                                    if (consentPromptRepoId === repo.id) {
                                      setConsentPromptRepoId(null);
                                    }
                                    setRepoFeedback({
                                      ok: true,
                                      message: `Removed repository "${repo.name}".`,
                                    });
                                  }}
                                  aria-label={`Remove ${repo.name}`}
                                  className="tv-focusable rounded-lg border border-white/10 bg-[#171116] p-1.5 text-[#A1A1AA] hover:text-p9-accent"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Explicit User Consent Gate for Nuvio JS-Scraper Repositories */}
                          {isNuvioRepo && awaitingConsent && (
                            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs space-y-2.5">
                              <div className="flex items-start gap-2 text-amber-200">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                                <div>
                                  <p className="font-bold text-white">
                                    Explicit Consent Required Before Running Nuvio Providers
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-amber-100/90">
                                    This third-party repository runs CommonJS scrapers inside P9TV&apos;s Double-Isolated QuickJS WASM + opaque iframe sandbox with HTTPS-only SSRF protection. Firebase credentials, localStorage, device APIs, and local networks remain strictly blocked. Providers run only on demand when opening a title — never in the background.
                                  </p>
                                </div>
                              </div>
                              {isMain && !showingConsentBox && (
                                <button
                                  type="button"
                                  onClick={() => setConsentPromptRepoId(repo.id)}
                                  className="tv-focusable rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-black hover:brightness-110"
                                >
                                  Review Security &amp; Enable Repository
                                </button>
                              )}
                              {isMain && showingConsentBox && (
                                <div className="rounded-xl border border-white/15 bg-[#09090B]/90 p-3 space-y-2 text-[11px] text-zinc-200">
                                  <p className="font-bold text-white">
                                    Confirm Nuvio Sandbox Execution for &quot;{repo.name}&quot;:
                                  </p>
                                  <ul className="list-disc pl-4 space-y-1 text-[#A1A1AA]">
                                    <li>32 MiB memory cap &amp; 12s execution interrupt inside QuickJS WASM inside an opaque sandboxed frame.</li>
                                    <li>HTTPS-only requests through P9TV&apos;s SSRF firewall (private IPs, LAN, loopback &amp; Firebase domains blocked).</li>
                                    <li>External source streams are unverified; you can toggle or disable any provider at any time.</li>
                                  </ul>
                                  <div className="flex flex-wrap gap-2 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        grantRepositoryConsent(repo.id);
                                        setConsentPromptRepoId(null);
                                        setRepoFeedback({
                                          ok: true,
                                          message: `Consent confirmed and "${repo.name}" enabled inside P9TV's isolated sandbox.`,
                                        });
                                      }}
                                      className="tv-focusable rounded-lg bg-p9-accent px-3.5 py-1.5 text-xs font-bold text-white hover:brightness-110"
                                    >
                                      I Understand — Enable Safely
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConsentPromptRepoId(null)}
                                      className="tv-focusable rounded-lg border border-white/15 bg-[#171116] px-3 py-1.5 text-xs font-semibold text-[#A1A1AA] hover:text-white"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          <div className="grid gap-2 sm:grid-cols-2">
                            {repo.plugins.map((plug) => {
                              if (isNuvioRepo) {
                                const providerEnabled = plug.enabled !== false;
                                return (
                                  <div
                                    key={`${repo.id}-${plug.manifestUrl}`}
                                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#171116]/80 p-2.5"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate text-xs font-bold text-white">
                                        {plug.name}{' '}
                                        {plug.version && (
                                          <span className="font-mono text-[10px] text-[#A1A1AA]">
                                            v{plug.version}
                                          </span>
                                        )}
                                      </p>
                                      <p className="truncate text-[11px] text-[#A1A1AA]">
                                        {plug.description || plug.publisher || 'Sandboxed Nuvio Provider'}
                                      </p>
                                    </div>
                                    {isMain ? (
                                      <ToggleSwitch
                                        label={`Toggle ${plug.name}`}
                                        disabled={!repo.consentGranted || !repo.enabled}
                                        checked={Boolean(repo.consentGranted && repo.enabled && providerEnabled)}
                                        onChange={() => toggleRepoPluginEnabled(repo.id, plug.manifestUrl)}
                                      />
                                    ) : (
                                      <span className="text-[10px] font-semibold text-[#A1A1AA]">
                                        {repo.consentGranted && repo.enabled && providerEnabled ? 'Active' : 'Off'}
                                      </span>
                                    )}
                                  </div>
                                );
                              }

                              const alreadyInstalled = settings.integrations.sharedAddons.some(
                                (a) =>
                                  a.manifest.manifestUrl === plug.manifestUrl ||
                                  a.manifest.id === plug.id
                              );
                              const isInstalling = repoInstallingUrl === plug.manifestUrl;
                              return (
                                <div
                                  key={`${repo.id}-${plug.manifestUrl}`}
                                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#171116]/80 p-2.5"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-bold text-white">
                                      {plug.name}{' '}
                                      {plug.version && (
                                        <span className="font-mono text-[10px] text-[#A1A1AA]">
                                          v{plug.version}
                                        </span>
                                      )}
                                    </p>
                                    <p className="truncate text-[11px] text-[#A1A1AA]">
                                      {plug.description || plug.publisher || 'HTTPS Plugin'}
                                    </p>
                                  </div>
                                  {isMain && (
                                    <button
                                      type="button"
                                      disabled={alreadyInstalled || isInstalling}
                                      onClick={async () => {
                                        setRepoInstallingUrl(plug.manifestUrl);
                                        const res = await installAddonFromUrl(
                                          plug.manifestUrl,
                                          false
                                        );
                                        setRepoInstallingUrl(null);
                                        if (!res.ok) setLastBlockedUrl(plug.manifestUrl);
                                        setAddonFeedback(res);
                                        setRepoFeedback(res);
                                      }}
                                      className={`tv-focusable shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                                        alreadyInstalled
                                          ? 'bg-emerald-500/20 text-emerald-300'
                                          : 'bg-p9-accent text-white hover:brightness-110 disabled:opacity-50'
                                      }`}
                                    >
                                      {alreadyInstalled
                                        ? 'Installed'
                                        : isInstalling
                                        ? 'Installing...'
                                        : 'Install'}
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[#A1A1AA]">
                    No repositories added yet. Paste any HTTPS repository JSON link above — saved repositories propagate to all connected profiles on this device.
                  </p>
                )}
              </div>

              {/* Plugin Execution Diagnostics & Live Discovery Test */}
              <div className="glass-panel rounded-3xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Activity className="mt-0.5 h-5 w-5 shrink-0 text-p9-accent" />
                    <div>
                      <h2 className="text-base font-bold text-white">
                        Nuvio Plugin Discovery Diagnostics
                      </h2>
                      <p className="text-xs text-[#A1A1AA]">
                        Inspect which providers executed, returned stream counts, latency, HTTP proxy targets, and any sandbox or host errors.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={diagTestBusy}
                    onClick={async () => {
                      setDiagTestBusy(true);
                      const res = await fetchNuvioRepositoryStreams(
                        {
                          id: 550,
                          title: 'Fight Club',
                          imdbId: 'tt0137523',
                          mediaType: 'movie',
                          releaseYear: '1999',
                        },
                        settings.integrations.repositories,
                        undefined,
                        undefined,
                        settings.integrations.requireHttpsManifests,
                        {
                          globalEnabled: settings.integrations.nuvioPluginsEnabled !== false,
                          onProgress: (_streams, partial) => {
                            setLastNuvioDiscoveryReport(partial);
                          },
                        }
                      );
                      setLastNuvioDiscoveryReport(res.report);
                      setDiagTestBusy(false);
                    }}
                    className="tv-focusable inline-flex items-center gap-2 rounded-xl bg-p9-accent px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${diagTestBusy ? 'animate-spin' : ''}`} />
                    <span>{diagTestBusy ? 'Testing Providers...' : 'Test Enabled Providers (Fight Club)'}</span>
                  </button>
                </div>

                {lastNuvioDiscoveryReport ? (
                  <div className="space-y-3 rounded-2xl border border-white/10 bg-[#09090B] p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                      <div>
                        <p className="font-bold text-white">
                          Last Scan: {lastNuvioDiscoveryReport.mediaTitle} ({lastNuvioDiscoveryReport.mediaType.toUpperCase()})
                        </p>
                        <p className="font-mono text-[11px] text-[#A1A1AA]">
                          TMDB #{lastNuvioDiscoveryReport.resolvedTmdbId}
                          {lastNuvioDiscoveryReport.resolvedImdbId ? ` • ${lastNuvioDiscoveryReport.resolvedImdbId}` : ''}
                          {lastNuvioDiscoveryReport.seasonNumber ? ` • S${lastNuvioDiscoveryReport.seasonNumber}E${lastNuvioDiscoveryReport.episodeNumber}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className="rounded-lg border border-white/10 bg-[#171116] px-2.5 py-1 text-white">
                          Global: <strong className={lastNuvioDiscoveryReport.globalEnabled ? 'text-emerald-300' : 'text-amber-300'}>{lastNuvioDiscoveryReport.globalEnabled ? 'ON' : 'OFF'}</strong>
                        </span>
                        <span className="rounded-lg border border-white/10 bg-[#171116] px-2.5 py-1 text-white">
                          Repos: <strong>{lastNuvioDiscoveryReport.activeRepoCount}</strong>
                        </span>
                        <span className="rounded-lg border border-white/10 bg-[#171116] px-2.5 py-1 text-white">
                          Total Streams: <strong className="text-emerald-300">{lastNuvioDiscoveryReport.totalStreamsReturned}</strong>
                        </span>
                      </div>
                    </div>

                    {lastNuvioDiscoveryReport.providers.length === 0 ? (
                      <p className="text-[#A1A1AA]">
                        No enabled providers ran in this scan (ensure Global Nuvio Plugins is ON and at least one repository is consented &amp; enabled).
                      </p>
                    ) : (
                      <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                        {lastNuvioDiscoveryReport.providers.map((diag) => (
                          <div
                            key={`settings-diag-${diag.repositoryId}-${diag.providerId}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#171116] px-3 py-2 text-[11px]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-white">{diag.providerName}</span>
                                <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-[#A1A1AA]">
                                  {diag.repositoryName}
                                </span>
                                {diag.durationMs > 0 && (
                                  <span className="font-mono text-[10px] text-zinc-500">
                                    {diag.durationMs}ms
                                  </span>
                                )}
                              </div>
                              {diag.error && (
                                <p className="mt-0.5 truncate text-[11px] text-amber-300">
                                  {diag.error}
                                </p>
                              )}
                              {diag.httpTrace.length > 0 && (
                                <p className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                                  HTTP:{' '}
                                  {diag.httpTrace
                                    .slice(0, 5)
                                    .map((h) => `${h.host}(${h.status || 'ERR'})`)
                                    .join(' → ')}
                                </p>
                              )}
                            </div>
                            <span
                              className={`shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-bold uppercase ${
                                diag.status === 'success'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : diag.status === 'running'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : diag.status === 'timeout' || diag.status === 'error'
                                  ? 'bg-red-500/20 text-red-300'
                                  : 'bg-white/10 text-[#A1A1AA]'
                              }`}
                            >
                              {diag.status === 'success'
                                ? `${diag.sanitizedCount} stream${diag.sanitizedCount === 1 ? '' : 's'}`
                                : diag.status === 'running'
                                ? 'Running...'
                                : diag.status === 'empty'
                                ? '0 streams'
                                : diag.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#A1A1AA]">
                    Open any movie/TV show or click &ldquo;Test Enabled Providers&rdquo; above to see live execution diagnostics per provider.
                  </p>
                )}
              </div>

              {/* Cross-Device Sync Bundle (Windows • Android Phone • Android TV) */}
              <div className="glass-panel rounded-3xl p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-white">{t('settings.syncTitle')}</h2>
                    <p className="text-xs text-[#A1A1AA]">
                      Since P9TV stores data locally without a central cloud server, export this sync code on one device and import it on Android TV, Android Phone, or Windows to mirror your exact Repositories, Add-ons &amp; Language.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const code = exportSyncBundle();
                      setSyncGeneratedCode(code);
                      if (code && navigator.clipboard?.writeText) {
                        void navigator.clipboard.writeText(code);
                        pushToast({
                          title: 'Copied P9TV Sync Code',
                          description: 'Paste it into Content & Discovery → Add-ons on Android TV, Phone, or Windows.',
                          variant: 'success',
                        });
                      }
                    }}
                    className="tv-focusable inline-flex items-center gap-2 rounded-xl bg-p9-accent px-4 py-2 text-xs font-bold text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export &amp; Copy Sync Code
                  </button>
                  {syncGeneratedCode && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(syncGeneratedCode);
                        pushToast({ title: 'Sync code copied', variant: 'info' });
                      }}
                      className="tv-focusable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#09090B] px-3 py-2 text-xs font-semibold text-white"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy Again
                    </button>
                  )}
                </div>

                {syncGeneratedCode && (
                  <textarea
                    readOnly
                    rows={2}
                    value={syncGeneratedCode}
                    className="w-full rounded-xl border border-white/10 bg-[#09090B]/90 p-2.5 font-mono text-[11px] text-zinc-300"
                  />
                )}

                {isMain && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={syncInput}
                      onChange={(e) => setSyncInput(e.target.value)}
                      placeholder="Paste P9TV-SYNC:... code from another device"
                      className="tv-focusable flex-1 rounded-xl border border-white/15 bg-[#09090B]/80 px-3.5 py-2 text-xs text-white placeholder:text-zinc-600"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const res = importSyncBundle(syncInput);
                        setAddonFeedback(res);
                        if (res.ok) setSyncInput('');
                      }}
                      className="tv-focusable inline-flex items-center justify-center gap-1.5 rounded-xl border border-p9-accent/60 bg-p9-crimson/50 px-4 py-2 text-xs font-bold text-white hover:bg-p9-accent"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Import Sync Code
                    </button>
                  </div>
                )}
              </div>

              {/* Shared Add-ons List */}
              <div className="glass-panel space-y-3 rounded-3xl p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-white">
                    Installed Add-ons ({settings.integrations.sharedAddons.length})
                  </h2>
                  <span className="text-xs text-[#A1A1AA]">
                    Synced to all {account.profiles.length} profiles
                  </span>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#09090B] p-3.5 text-xs leading-relaxed text-[#A1A1AA]">
                  <strong className="text-white">Privacy Protection:</strong> Add-on tokens and host IPs are redacted in P9TV, and requests omit cookies and referrers. Use a system VPN if you want network-level IP masking on external HTTPS requests.
                </div>

                {settings.integrations.sharedAddons.map((addon) => (
                  <div
                    key={addon.manifest.id}
                    className="rounded-2xl border border-white/10 bg-[#09090B] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-white">{addon.manifest.name}</h3>
                          <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
                            v{addon.manifest.version}
                          </span>
                          {addon.manifest.verifiedPublisher ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Verified
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              <ShieldAlert className="h-3 w-3" />
                              Unverified Publisher
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#A1A1AA]">{addon.manifest.description}</p>
                        <p className="mt-1 font-mono text-[11px] text-zinc-500">
                          {redactAddonUrl(addon.manifest.manifestUrl)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <ToggleSwitch
                          label={`Toggle ${addon.manifest.name}`}
                          disabled={!isMain}
                          checked={addon.enabled}
                          onChange={() => toggleAddonEnabled(addon.manifest.id)}
                        />
                        {isMain && (
                          <button
                            type="button"
                            onClick={() => removeAddon(addon.manifest.id)}
                            aria-label={`Remove ${addon.manifest.name}`}
                            className="tv-focusable rounded-xl border border-white/10 bg-[#171116] p-2 text-[#A1A1AA] hover:text-p9-accent"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Permission Isolation / Revocation */}
                    <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                        Permissions:
                      </span>
                      {addon.manifest.permissions.map((perm: AddonPermission) => {
                        const granted = addon.grantedPermissions.includes(perm);
                        return (
                          <button
                            key={perm}
                            type="button"
                            disabled={!isMain}
                            onClick={() => toggleAddonPermission(addon.manifest.id, perm)}
                            className={`tv-focusable rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:opacity-70 ${
                              granted
                                ? 'bg-p9-crimson/60 text-white border border-p9-accent/40'
                                : 'bg-zinc-900 text-zinc-500 line-through border border-white/5'
                            }`}
                            title={
                              isMain
                                ? `Click to ${granted ? 'revoke' : 'grant'} ${perm}`
                                : 'Managed by Main profile'
                            }
                          >
                            {perm}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Category G: Playback */}
      {category === 'playback' && (
        <div className="glass-panel space-y-4 rounded-3xl p-6">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              {t('settings.defaultQuality')}
            </label>
            <div className="mt-2 grid grid-cols-3 gap-2.5">
              {(['Auto', '1080p', '4K HDR'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => updateSettings('playback', { defaultQuality: q })}
                  className={`tv-focusable rounded-xl border py-2.5 text-xs font-bold ${
                    settings.playback.defaultQuality === q
                      ? 'border-p9-accent bg-p9-crimson/40 text-white'
                      : 'border-white/10 bg-[#09090B] text-[#A1A1AA]'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                {t('settings.preferredSubtitles')}
              </label>
              <select
                value={settings.playback.preferredSubtitles}
                onChange={(e) =>
                  updateSettings('playback', { preferredSubtitles: e.target.value })
                }
                className="tv-focusable mt-1.5 w-full rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-white"
              >
                <option value="Off">Off</option>
                <option value="English">English</option>
                <option value="Arabic">Arabic</option>
                <option value="Spanish">Spanish</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                {t('settings.preferredAudio')}
              </label>
              <select
                value={settings.playback.audioLanguage}
                onChange={(e) => updateSettings('playback', { audioLanguage: e.target.value })}
                className="tv-focusable mt-1.5 w-full rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-white"
              >
                <option value="en">English (Original / Dub)</option>
                <option value="ar">Arabic</option>
                <option value="ja">Japanese</option>
                <option value="es">Spanish</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#09090B] p-4">
            <div>
              <p className="text-sm font-bold text-white">{t('settings.autoResume')}</p>
              <p className="text-xs text-[#A1A1AA]">{t('settings.autoResumeDesc')}</p>
            </div>
            <ToggleSwitch
              label={t('settings.autoResume')}
              checked={settings.playback.autoResume}
              onChange={(v) => updateSettings('playback', { autoResume: v })}
            />
          </div>
        </div>
      )}

      {/* Category H: Info, Legal Disclaimer & FAQ */}
      {category === 'info' && (
        <div className="space-y-5">
          <div className="rounded-3xl border border-p9-accent/30 bg-[#171116] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-p9-accent" />
              <h2 className="text-lg font-extrabold text-white">
                Legal Status &amp; Liability Disclaimer
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-zinc-200">
              <strong className="text-white">P9TV is a legal, standalone media discovery interface and local media player.</strong>{' '}
              P9TV does <strong className="text-white">not</strong> host, store, upload, cache, index, or distribute any movies, TV episodes, torrents, video files, or copyrighted streams on any server.
            </p>
            <p className="text-sm leading-relaxed text-[#A1A1AA]">
              All posters, cast profiles, synopses, ratings, and release calendars are fetched purely as metadata from public information services (such as TMDB, Cinemeta, TVMaze, Wikidata, and Wikipedia).
            </p>
          </div>

          <div className="rounded-3xl border border-amber-500/25 bg-[#171116] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="h-5 w-5 text-amber-400" />
              <h2 className="text-base font-extrabold text-white">
                Third-Party Add-ons &amp; User Responsibility
              </h2>
            </div>
            <ul className="space-y-2.5 text-sm leading-relaxed text-[#A1A1AA] list-disc pl-5">
              <li>
                <strong className="text-white">Zero Responsibility for External Sources:</strong> Any remote HTTPS add-on manifest, stream link, or external file you choose to install, open, or download through third-party integrations is controlled solely by independent external operators — not P9TV.
              </li>
              <li>
                <strong className="text-white">No Liability for User Actions:</strong> P9TV and its developers assume no liability, responsibility, or legal exposure for content accessed or downloaded via user-installed third-party add-ons. If a user accesses or downloads unauthorized copyrighted material through an external source, the user bears sole responsibility under their local laws.
              </li>
              <li>
                <strong className="text-white">Authorized Use Policy:</strong> You should only connect licensed, official, or public-domain add-ons and authorized streaming sources that you have the legal right to watch in your region.
              </li>
            </ul>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#171116] p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Lock className="h-5 w-5 text-p9-accent" />
              <h2 className="text-base font-extrabold text-white">
                Privacy, Local Storage &amp; Security Architecture
              </h2>
            </div>
            <ul className="space-y-2 text-sm leading-relaxed text-[#A1A1AA] list-disc pl-5">
              <li>
                <strong className="text-white">100% Local Accounts &amp; Profiles:</strong> Your account credentials, 4-digit profile PINs (stored using salted SHA-256 hashes), Watch History, Continue Watching progress, and My List stay locally on your device. P9TV does not sell personal telemetry or upload your watch habits.
              </li>
              <li>
                <strong className="text-white">No Arbitrary Code Execution:</strong> P9TV validates JSON manifests over HTTPS and strictly blocks arbitrary JavaScript execution or APK payloads inside add-ons. Permissions can be inspected or revoked anytime by the Main profile under Content &amp; Discovery → Add-ons.
              </li>
              <li>
                <strong className="text-white">Windows SmartScreen &amp; Android Play Protect:</strong> Local/direct installer builds without a paid commercial Authenticode certificate or Google Play Store listing naturally show OS verification prompts. That is standard operating system protection — P9TV never bypasses OS security checks.
              </li>
            </ul>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#171116] p-6 space-y-4">
            <h2 className="text-base font-extrabold text-white">Frequently Asked Questions (FAQ)</h2>
            <div className="space-y-3">
              {[
                {
                  q: 'How do New Released Movies stay updated every day without updating the app?',
                  a: 'P9TV fetches live daily catalog feeds directly from TMDB (when you provide an API key) as well as public Cinemeta and Apple iTunes movie feeds whenever you open the app or at daily rollover, so newly released popular titles appear automatically.',
                },
                {
                  q: 'Why does clicking a title show no streams by default?',
                  a: 'P9TV is a clean, legal player and metadata browser out of the box and does not ship with pre-loaded third-party stream providers. The Main profile owner can manage verified HTTPS Stremio/P9TV add-ons in Content & Discovery → Add-ons.',
                },
                {
                  q: 'Why can only the Main profile install or remove add-ons?',
                  a: 'To protect household members and kids profiles from unsafe manifests, add-ons and plugin repositories are managed centrally by the Main profile and connected across unlimited additional profiles.',
                },
                {
                  q: 'Do I need a TMDB API key?',
                  a: 'No — P9TV works out of the box using Cinemeta, TVMaze, Wikidata, and Wikipedia for search, cast portraits, actor filmographies, and daily new releases. Adding your free TMDB key unlocks live TMDB discovery, trailers, and region-specific rankings.',
                },
                {
                  q: 'How do Cast & Actor pages work?',
                  a: 'Open any movie, TV show, or anime, scroll the Cast row, and click any actor card (or search under Search → Actors & Creators) to view every movie, series, anime, and guest/supporting role they appeared in.',
                },
              ].map((faq) => (
                <div
                  key={faq.q}
                  className="rounded-2xl border border-white/10 bg-[#09090B] p-4 space-y-1.5"
                >
                  <p className="text-sm font-bold text-white">{faq.q}</p>
                  <p className="text-xs leading-relaxed text-[#A1A1AA]">{faq.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Category I: About, In-App Live Updater, Account Identity & Discord */}
      {category === 'about' && (
        <div className="space-y-5">
          {/* App Identity Card */}
          <div className="glass-panel rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-p9-accent/40 bg-p9-crimson/40">
                  <Sparkles className="h-6 w-6 text-p9-accent" />
                </span>
                <div>
                  <h2 className="text-lg font-extrabold text-white">P9TV Media Platform</h2>
                  <p className="text-xs text-[#A1A1AA]">
                    {APP_RELEASE_DATE} • {APP_CHANGELOG}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-[#09090B]/80 p-3.5">
                <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                  {t('about.appVersion')}
                </p>
                <p className="mt-1 text-base font-extrabold text-white">v{APP_VERSION}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#09090B]/80 p-3.5">
                <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                  {t('about.buildNumber')}
                </p>
                <p className="mt-1 font-mono text-base font-extrabold text-p9-accent">
                  #{APP_BUILD_NUMBER}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#09090B]/80 p-3.5">
                <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                  {t('about.platform')}
                </p>
                <p className="mt-1 text-base font-extrabold text-white">
                  {getRuntimePlatformLabel()}
                </p>
              </div>
            </div>
          </div>

          {/* Account Identity (Moved from Profile Overview) */}
          <div className="glass-panel rounded-3xl p-6 space-y-3">
            <h2 className="text-base font-bold text-white">{t('about.accountIdentity')}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#09090B]/80 p-3.5">
                <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                  {t('settings.accountHandle')}
                </p>
                <p className="mt-1 text-sm font-bold text-white">
                  {settings.account.handle} ({account.username})
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#09090B]/80 p-3.5">
                <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                  {t('settings.accountEmail')}
                </p>
                <p className="mt-1 text-sm font-bold text-white">{account.email}</p>
              </div>
            </div>
          </div>

          {/* GitHub 24/7 Releases Updater */}
          <div className="glass-panel rounded-3xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-start gap-3">
                <ArrowUpCircle className="mt-0.5 h-5 w-5 shrink-0 text-p9-accent" />
                <div>
                  <h2 className="text-base font-bold text-white">{t('about.updateTitle')}</h2>
                  <p className="mt-0.5 text-xs text-[#A1A1AA]">
                    Checks GitHub Releases 24/7 (works even when your PC is off) and picks the right APK or Windows .exe for your device.
                  </p>
                </div>
              </div>
              {(() => {
                const ownerRepo = extractGitHubOwnerRepo(
                  normalizeGitHubReleasesApiUrl(updateServerUrl)
                );
                const safeReleaseHref =
                  availableUpdate?.releasePageUrl ||
                  (ownerRepo
                    ? `https://github.com/${ownerRepo.owner}/${ownerRepo.repo}/releases`
                    : GITHUB_RELEASES_PAGE_URL);
                return (
                  <a
                    href={safeReleaseHref}
                    target="_blank"
                    rel="noreferrer"
                    className="tv-focusable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#09090B]/80 px-3 py-2 text-xs font-semibold text-white hover:border-p9-accent"
                  >
                    <span>
                      {availableUpdate ? 'Open GitHub Release' : 'GitHub Repo / Releases'}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                GitHub Repo or Releases API URL
              </label>
              <div className="mt-1.5 flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={updateServerUrl}
                  onChange={(e) => {
                    setUpdateServerUrl(e.target.value);
                  }}
                  onBlur={() => {
                    const normalized = normalizeGitHubReleasesApiUrl(updateServerUrl);
                    setUpdateServerUrl(normalized);
                    setSavedUpdateServerUrl(normalized);
                  }}
                  placeholder={GITHUB_RELEASES_API_URL}
                  className="tv-focusable flex-1 rounded-xl border border-white/15 bg-[#09090B]/80 px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-zinc-600"
                />
                <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={async () => {
                    const normalized = normalizeGitHubReleasesApiUrl(updateServerUrl);
                    setUpdateServerUrl(normalized);
                    setSavedUpdateServerUrl(normalized);
                    setUpdateFeedback('Checking GitHub Releases...');
                    const res = await checkUpdatesNow(normalized);
                    if (res.updateAvailable && res.remote) {
                      setUpdateFeedback(
                        `${t('about.updateReady')} v${res.remote.version} (${res.remote.assetName || 'Release asset'}) — ${res.remote.changelog}`
                      );
                    } else if (res.error) {
                      setUpdateFeedback(res.error);
                    } else {
                      setUpdateFeedback(
                        `${t('about.upToDate')} (Installed v${APP_VERSION}${res.remote ? ` • Latest GitHub ${res.remote.tagName}` : ''})`
                      );
                    }
                  }}
                  className="tv-focusable inline-flex items-center justify-center gap-2 rounded-xl border border-p9-accent/60 bg-p9-crimson/50 px-4 py-2.5 text-xs font-bold text-white hover:bg-p9-accent disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
                  <span>{checkingUpdate ? 'Checking...' : t('about.checkUpdates')}</span>
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-[#A1A1AA]">
                You can paste <span className="font-mono text-white">owner/repo</span>,{' '}
                <span className="font-mono text-white">https://github.com/owner/repo</span>, or the
                API URL. Make sure the GitHub repo is <strong className="text-white">Public</strong>{' '}
                with at least one published <strong className="text-white">Release</strong>.
              </p>
            </div>

            {availableUpdate && (
              <div className="space-y-3 rounded-2xl border border-p9-accent bg-p9-crimson/35 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-extrabold text-white">
                      {t('about.updateReady')} v{availableUpdate.version}
                      {availableUpdate.assetName ? ` • ${availableUpdate.assetName}` : ''}
                    </p>
                    <p className="mt-0.5 text-xs whitespace-pre-line text-zinc-200">
                      {availableUpdate.changelog}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={applyingUpdate}
                    onClick={async () => {
                      const res = await applyAvailableUpdate();
                      setUpdateFeedback(res.message);
                    }}
                    className="tv-focusable inline-flex items-center gap-2 rounded-xl bg-p9-accent px-4 py-2.5 text-xs font-bold text-white shadow-crimson-glow disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {applyingUpdate
                        ? updateProgress !== null
                          ? `Updating ${updateProgress}%...`
                          : 'Updating Inside App...'
                        : t('about.updateNow')}
                    </span>
                  </button>
                </div>

                {availableUpdate.allAssets.length > 0 && (
                  <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
                    {availableUpdate.allAssets.map((asset) => (
                      <a
                        key={asset.name}
                        href={asset.browser_download_url}
                        target="_blank"
                        rel="noreferrer"
                        className="tv-focusable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#09090B]/80 px-3 py-1.5 text-[11px] font-semibold text-white hover:border-p9-accent"
                      >
                        <Download className="h-3 w-3 text-p9-accent" />
                        <span>{asset.name}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {updateFeedback && (
              <div className="rounded-2xl border border-p9-accent/40 bg-[#09090B]/90 px-4 py-3 text-xs leading-relaxed text-zinc-200 space-y-2">
                <p>{updateFeedback}</p>
                {updateFeedback.includes('404') && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href="https://github.com/new"
                      target="_blank"
                      rel="noreferrer"
                      className="tv-focusable inline-flex items-center gap-1.5 rounded-xl bg-p9-accent px-3 py-1.5 text-[11px] font-bold text-white"
                    >
                      <span>Create GitHub Repo</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    {(() => {
                      const ownerRepo = extractGitHubOwnerRepo(
                        normalizeGitHubReleasesApiUrl(updateServerUrl)
                      );
                      if (!ownerRepo) return null;
                      return (
                        <a
                          href={`https://github.com/${ownerRepo.owner}/${ownerRepo.repo}/releases/new`}
                          target="_blank"
                          rel="noreferrer"
                          className="tv-focusable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#171116] px-3 py-1.5 text-[11px] font-bold text-white hover:border-p9-accent"
                        >
                          <span>Publish First Release</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Discord Community Card */}
          <div className="glass-panel rounded-3xl p-6 space-y-3">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-indigo-400/30 bg-indigo-500/15 text-indigo-300">
                  <MessageSquare className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-white">{t('about.discordTitle')}</h2>
                  <p className="mt-0.5 text-xs text-[#A1A1AA]">{t('about.discordDesc')}</p>
                </div>
              </div>

              {DISCORD_INVITE_URL ? (
                <a
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="tv-focusable inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-400"
                >
                  <span>{t('about.discordJoin')}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-3.5 py-2 text-xs font-semibold text-indigo-200">
                  {t('about.discordComingSoon')}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

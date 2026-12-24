import {
  ChevronRight,
  Crown,
  Film,
  Info,
  LayoutGrid,
  LogOut,
  Palette,
  Play,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { TranslationKey } from '../i18n/translations';
import { resolveAvatarSrc, resolveBannerSrc } from '../services/storage';
import type { SettingsCategoryId } from '../types';

export const SETTINGS_CATEGORIES: Array<{
  id: SettingsCategoryId;
  titleKey: TranslationKey;
  subtitleKey: TranslationKey;
  icon: typeof Shield;
}> = [
  {
    id: 'account',
    titleKey: 'cat.account.title',
    subtitleKey: 'cat.account.subtitle',
    icon: Shield,
  },
  {
    id: 'profiles',
    titleKey: 'cat.profiles.title',
    subtitleKey: 'cat.profiles.subtitle',
    icon: Users,
  },
  {
    id: 'appearance',
    titleKey: 'cat.appearance.title',
    subtitleKey: 'cat.appearance.subtitle',
    icon: Palette,
  },
  {
    id: 'layout',
    titleKey: 'cat.layout.title',
    subtitleKey: 'cat.layout.subtitle',
    icon: LayoutGrid,
  },
  {
    id: 'content',
    titleKey: 'cat.content.title',
    subtitleKey: 'cat.content.subtitle',
    icon: Film,
  },
  {
    id: 'playback',
    titleKey: 'cat.playback.title',
    subtitleKey: 'cat.playback.subtitle',
    icon: Play,
  },
  {
    id: 'info',
    titleKey: 'cat.info.title',
    subtitleKey: 'cat.info.subtitle',
    icon: Info,
  },
  {
    id: 'about',
    titleKey: 'cat.about.title',
    subtitleKey: 'cat.about.subtitle',
    icon: Sparkles,
  },
];

export function ProfilePage() {
  const {
    account,
    activeProfile,
    setProfileSwitcherOpen,
    setView,
    logout,
    watchParty,
    openWatchPartyModal,
    t,
  } = useApp();

  if (!account || !activeProfile) return null;

  return (
    <div className="space-y-8">
      {/* Active Profile Summary Card with Banner (Frosted Glass) */}
      <section className="glass-panel overflow-hidden rounded-3xl">
        <div className="relative h-32 sm:h-40 w-full overflow-hidden">
          <img
            src={resolveBannerSrc(activeProfile)}
            alt={`${activeProfile.name} banner`}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#171116] via-[#171116]/30 to-transparent" />
        </div>

        <div className="relative -mt-12 flex flex-col gap-5 px-5 pb-6 sm:px-7 sm:pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <img
              src={resolveAvatarSrc(activeProfile)}
              alt={activeProfile.name}
              className="h-24 w-24 rounded-full object-cover ring-4 ring-[#171116] shadow-2xl"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold text-white">{activeProfile.name}</h1>
                {activeProfile.isMain ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                    <Crown className="h-3 w-3" />
                    {t('profile.mainBadge')}
                  </span>
                ) : (
                  <span className="rounded-full border border-white/15 bg-[#09090B] px-2.5 py-0.5 text-[11px] font-medium text-[#A1A1AA]">
                    {t('profile.memberProfile')}
                  </span>
                )}
              </div>
              {/* Username/email intentionally hidden on overview card; visible inside Account & About */}
              <div className="mt-3 flex flex-wrap gap-3 text-xs">
                <span className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-1.5 text-white">
                  <strong className="text-p9-accent">{activeProfile.myList.length}</strong>{' '}
                  {t('profile.myListCount')}
                </span>
                <span className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-1.5 text-white">
                  <strong className="text-p9-accent">{activeProfile.continueWatching.length}</strong>{' '}
                  {t('profile.continueCount')}
                </span>
                <span className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-1.5 text-white">
                  <strong className="text-p9-accent">{activeProfile.watchHistory.length}</strong>{' '}
                  {t('profile.historyCount')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setProfileSwitcherOpen(true)}
              className="tv-focusable inline-flex items-center gap-2 rounded-xl bg-p9-accent px-4 py-2.5 text-sm font-bold text-white shadow-crimson-glow hover:brightness-110"
            >
              <Users className="h-4 w-4" />
              {t('profile.switch')}
            </button>

            <button
              type="button"
              onClick={logout}
              className="tv-focusable inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#09090B] px-4 py-2.5 text-sm font-semibold text-[#A1A1AA] hover:border-p9-accent hover:text-white"
            >
              <LogOut className="h-4 w-4" />
              {t('profile.signOut')}
            </button>
          </div>
        </div>
      </section>

      {/* Watch Party Room Card (Moved off main page into Profile) */}
      <section>
        <button
          type="button"
          onClick={() => openWatchPartyModal(null)}
          className="tv-focusable glass-card group flex w-full items-center justify-between gap-4 rounded-2xl border border-p9-accent/35 p-4 sm:p-5 text-left hover:border-p9-accent"
        >
          <div className="flex items-center gap-4 min-w-0">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-p9-accent/40 bg-p9-crimson/40 text-p9-accent">
              <Users className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-base font-bold text-white group-hover:text-p9-accent">
                {watchParty ? `Active Watch Party • ${watchParty.roomCode}` : 'Watch Party'}
              </p>
              <p className="mt-0.5 truncate text-xs text-[#A1A1AA]">
                {watchParty
                  ? 'Tap to view room code, invite friends, or sync playback'
                  : 'Create or join a live synced Watch Party room with friends'}
              </p>
            </div>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-[#A1A1AA] group-hover:text-white" />
        </button>
      </section>

      {/* 2-Column Grid of Settings Categories */}
      <section>
        <h2 className="mb-4 text-lg sm:text-xl font-bold text-white">{t('profile.settingsHeading')}</h2>
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {SETTINGS_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setView({ kind: 'settings', category: cat.id })}
                className="tv-focusable glass-card group flex items-center justify-between gap-4 rounded-2xl p-4 sm:p-5 text-left hover:border-p9-accent/60"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-p9-accent/30 bg-p9-crimson/30 text-p9-accent">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-base font-bold text-white group-hover:text-p9-accent">
                      {t(cat.titleKey)}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[#A1A1AA]">{t(cat.subtitleKey)}</p>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-[#A1A1AA] group-hover:text-white" />
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

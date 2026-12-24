import { useEffect, useState } from 'react';
import { Crown, Home, Library, Search, User } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { resolveAvatarSrc } from '../services/storage';
import type { TranslationKey } from '../i18n/translations';
import type { MainTab } from '../types';

const NAV_ITEMS: Array<{ id: MainTab; labelKey: TranslationKey; icon: typeof Home }> = [
  { id: 'home', labelKey: 'nav.home', icon: Home },
  { id: 'search', labelKey: 'nav.search', icon: Search },
  { id: 'library', labelKey: 'nav.library', icon: Library },
  { id: 'profile', labelKey: 'nav.profile', icon: User },
];

export function Navbar() {
  const {
    account,
    activeProfile,
    view,
    goToTab,
    setProfileSwitcherOpen,
    t,
  } = useApp();
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  if (!account || !activeProfile) return null;

  const activeTab: MainTab | null = view.kind === 'tab' ? view.tab : null;
  const navMode = account.settings.layout.navMode;
  const avatarSrc = resolveAvatarSrc(activeProfile);

  const desktopBarClass =
    navMode === 'top-bar'
      ? 'flex'
      : navMode === 'compact'
      ? 'hidden'
      : 'hidden md:flex';

  const mobileBarClass =
    navMode === 'top-bar'
      ? 'hidden'
      : navMode === 'compact'
      ? 'flex'
      : 'flex md:hidden';

  return (
    <>
      {/* Windows & Android TV Option 2 Velvet Floating Top Dock */}
      <header
        className={`${desktopBarClass} fixed top-3 inset-x-4 lg:inset-x-8 z-40 mx-auto max-w-[1440px] h-16 items-center justify-between rounded-3xl glass-panel px-5 lg:px-7`}
      >
        <button
          type="button"
          onClick={() => goToTab('home')}
          className="tv-focusable flex items-center gap-2 rounded-2xl px-2 py-1 text-left"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-p9-accent/45 bg-p9-crimson/45">
            <span className="h-3 w-3 rotate-45 rounded-[2px] bg-p9-accent" />
          </span>
          <span className="text-xl font-black tracking-tight text-white">P9TV</span>
          <span className="h-2 w-2 rounded-full bg-p9-accent" />
        </button>

        <nav
          aria-label="Primary Navigation"
          className="flex items-center gap-1 rounded-2xl bg-[#09090B]/60 border border-white/10 p-1"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => goToTab(item.id)}
                className={`tv-focusable relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                  isActive
                    ? 'bg-p9-accent text-white shadow-crimson-glow'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t(item.labelKey)}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          <span className="text-sm font-medium tabular-nums text-[#A1A1AA]">{clock}</span>
          <button
            type="button"
            onClick={() => setProfileSwitcherOpen(true)}
            className="tv-focusable glass-pill flex items-center gap-2.5 rounded-full py-1 pl-1.5 pr-3 hover:border-p9-accent/60"
            title={t('nav.switchProfile')}
          >
            <img
              src={avatarSrc}
              alt={activeProfile.name}
              className="h-7 w-7 rounded-full object-cover ring-2 ring-p9-accent/60"
            />
            <span className="max-w-[110px] truncate text-xs font-semibold text-white">
              {activeProfile.name}
            </span>
            {activeProfile.isMain && <Crown className="h-3.5 w-3.5 text-amber-400" />}
          </button>
        </div>
      </header>

      {/* Mobile Floating Top Brand Header */}
      <header
        className={`${mobileBarClass} fixed top-0 inset-x-0 z-40 items-center justify-between bg-gradient-to-b from-[#09090B] via-[#09090B]/90 to-transparent px-4 pt-safe pb-3`}
      >
        <button
          type="button"
          onClick={() => goToTab('home')}
          className="tv-focusable flex items-center gap-1.5 rounded-xl px-1.5 py-1"
        >
          <span className="text-lg font-black tracking-tight text-white">P9TV</span>
          <span className="h-2 w-2 rounded-full bg-p9-accent" />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setProfileSwitcherOpen(true)}
            className="tv-focusable flex items-center gap-2 rounded-full border border-white/10 bg-[#171116]/90 py-1 pl-1 pr-2.5"
            aria-label="Quick switch profile"
          >
            <img
              src={avatarSrc}
              alt={activeProfile.name}
              className="h-7 w-7 rounded-full object-cover ring-2 ring-p9-accent/70"
            />
            <span className="max-w-[80px] truncate text-xs font-medium text-white">
              {activeProfile.name}
            </span>
          </button>
        </div>
      </header>

      {/* Mobile Velvet Dock Bottom Bar */}
      <nav
        aria-label="Mobile Navigation"
        className={`${mobileBarClass} fixed bottom-2 inset-x-3 z-40 items-center justify-around rounded-3xl glass-panel px-2 pt-2 pb-safe`}
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => goToTab(item.id)}
              className={`tv-focusable relative flex flex-1 flex-col items-center gap-1 rounded-2xl py-2 text-[11px] font-bold ${
                isActive ? 'bg-p9-crimson/55 text-white' : 'text-[#A1A1AA]'
              }`}
            >
              <Icon className={`h-5 w-5 ${isActive ? 'text-p9-accent' : ''}`} />
              <span>{t(item.labelKey)}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

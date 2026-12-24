import { useEffect } from 'react';
import { ActorFilmographyModal } from './components/ActorFilmographyModal';
import { MediaDetailModal } from './components/MediaDetailModal';
import { Navbar } from './components/Navbar';
import { ProfileSwitcherModal } from './components/ProfileSwitcherModal';
import { QrConfirmModal } from './components/QrConfirmModal';
import { ToastContainer } from './components/ToastContainer';
import { UpdateBanner } from './components/UpdateBanner';
import { VideoPlayer } from './components/VideoPlayer';
import { WatchPartyModal } from './components/WatchPartyModal';
import { AppProvider, useApp } from './context/AppContext';
import { AuthPage } from './pages/AuthPage';
import { CompanyCatalogPage } from './pages/CompanyCatalogPage';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { PlatformHubPage } from './pages/PlatformHubPage';
import { ProfilePage } from './pages/ProfilePage';
import { SearchPage } from './pages/SearchPage';
import { SettingsDetailPage } from './pages/SettingsDetailPage';

function AppShell() {
  const {
    account,
    view,
    selectedMedia,
    playbackSession,
    watchPartyModalOpen,
    watchPartySeedMedia,
    closeWatchPartyModal,
  } = useApp();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [view]);

  if (!account) {
    return (
      <>
        <AuthPage />
        <QrConfirmModal />
        <ToastContainer />
      </>
    );
  }

  const themeVariant = account.settings.appearance.themeVariant;
  const bgClass =
    themeVariant === 'amoled-black'
      ? 'bg-black'
      : themeVariant === 'velvet-rose'
      ? 'bg-[#0E080C]'
      : 'bg-[#09090B]';

  const navMode = account.settings.layout.navMode;
  const mainPaddingClass =
    navMode === 'top-bar'
      ? 'pt-24 pb-12'
      : navMode === 'compact'
      ? 'pt-16 pb-28'
      : 'pt-16 pb-28 md:pt-24 md:pb-12';

  return (
    <div className={`relative min-h-screen overflow-x-hidden ${bgClass} text-white`}>
      {/* Ambient Liquid Crimson Glass Glow Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div className="absolute -top-40 -left-24 h-[460px] w-[460px] rounded-full bg-p9-crimson/28 blur-[130px]" />
        <div className="absolute top-1/3 -right-28 h-[420px] w-[420px] rounded-full bg-p9-accent/16 blur-[140px]" />
        <div className="absolute -bottom-32 left-1/3 h-[380px] w-[520px] rounded-full bg-p9-crimson/22 blur-[150px]" />
      </div>

      <Navbar />

      <main className={`relative z-10 mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 ${mainPaddingClass}`}>
        <UpdateBanner />
        {view.kind === 'tab' && view.tab === 'home' && <HomePage />}
        {view.kind === 'tab' && view.tab === 'search' && <SearchPage />}
        {view.kind === 'tab' && view.tab === 'library' && <LibraryPage />}
        {view.kind === 'tab' && view.tab === 'profile' && <ProfilePage />}
        {view.kind === 'platform' && <PlatformHubPage platformId={view.platformId} />}
        {view.kind === 'company' && <CompanyCatalogPage companyId={view.companyId} />}
        {view.kind === 'settings' && <SettingsDetailPage category={view.category} />}
      </main>

      <ProfileSwitcherModal />
      <MediaDetailModal
        key={selectedMedia ? `${selectedMedia.mediaType}-${selectedMedia.id}` : 'closed-detail'}
      />
      <ActorFilmographyModal />
      <VideoPlayer
        key={playbackSession ? `player-${playbackSession.sessionId}` : 'closed-player'}
      />
      <WatchPartyModal
        open={watchPartyModalOpen}
        onClose={closeWatchPartyModal}
        initialMedia={watchPartySeedMedia}
      />
      <QrConfirmModal />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}

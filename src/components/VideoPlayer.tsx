import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import Hls from 'hls.js';
import {
  AlertTriangle,
  ArrowLeft,
  Captions,
  Check,
  Copy,
  Layers,
  Maximize,
  Minimize,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  Users,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  fetchAndParseSubtitleCues,
  fetchNuvioRepositoryStreams,
  fetchStremioAddonStreams,
  fetchStremioAddonSubtitles,
} from '../services/addons';
import type { StreamSource, SubtitleTrack } from '../types';

interface DesktopBridge {
  toggleFullscreen?: () => Promise<boolean>;
  setFullscreen?: (flag: boolean) => Promise<boolean>;
  isFullscreen?: () => Promise<boolean>;
}

function getDesktopBridge(): DesktopBridge | undefined {
  return (window as unknown as { p9tvDesktop?: DesktopBridge }).p9tvDesktop;
}

interface NativeFullscreenPlugin {
  enterFullscreenLandscape?: () => Promise<{ ok?: boolean }>;
  exitFullscreenPortrait?: () => Promise<{ ok?: boolean }>;
}

function getNativeFullscreenBridge(): NativeFullscreenPlugin | undefined {
  if (!Capacitor.isNativePlatform()) return undefined;
  return (Capacitor as unknown as { Plugins?: { P9Updater?: NativeFullscreenPlugin } }).Plugins
    ?.P9Updater;
}

type ScreenFitMode = 'fit' | 'fill';
type BottomPanel = 'audio' | 'subtitles' | 'screen' | 'source' | 'party' | null;

const QUICK_REACTIONS = ['❤️', '🔥', '😂', '👏', '🍿'];

const LANGUAGE_ALIASES: Array<{ match: RegExp; name: string }> = [
  { match: /^(en|eng|english)\b|\benglish\b/i, name: 'English' },
  { match: /^(ar|ara|arabic|arb)\b|\barabic\b|العربية/i, name: 'Arabic' },
  { match: /^(es|spa|spanish|esp|lat)\b|\bspanish\b|español/i, name: 'Spanish' },
  { match: /^(fr|fre|fra|french)\b|\bfrench\b|français/i, name: 'French' },
  { match: /^(ja|jpn|japanese)\b|\bjapanese\b|日本語/i, name: 'Japanese' },
  { match: /^(de|ger|deu|german)\b|\bgerman\b|deutsch/i, name: 'German' },
  { match: /^(pt|por|portuguese|pob)\b|\bportuguese\b|português/i, name: 'Portuguese' },
  { match: /^(ko|kor|korean)\b|\bkorean\b|한국어/i, name: 'Korean' },
  { match: /^(tr|tur|turkish)\b|\bturkish\b|türkçe/i, name: 'Turkish' },
  { match: /^(it|ita|italian)\b|\bitalian\b/i, name: 'Italian' },
  { match: /^(ru|rus|russian)\b|\brussian\b/i, name: 'Russian' },
  { match: /^(hi|hin|hindi)\b|\bhindi\b/i, name: 'Hindi' },
  { match: /^(zh|chi|zho|chinese)\b|\bchinese\b/i, name: 'Chinese' },
  { match: /^(nl|dut|nld|dutch)\b|\bdutch\b/i, name: 'Dutch' },
  { match: /^(pl|pol|polish)\b|\bpolish\b/i, name: 'Polish' },
];

function detectSubtitleLanguage(sub: SubtitleTrack): string {
  const combined = `${sub.language || ''} ${sub.label || ''}`.trim();
  for (const entry of LANGUAGE_ALIASES) {
    if (entry.match.test(combined)) return entry.name;
  }
  const cleanCode = (sub.language || '').trim();
  if (cleanCode && cleanCode.toLowerCase() !== 'und') {
    return cleanCode.slice(0, 1).toUpperCase() + cleanCode.slice(1).toLowerCase();
  }
  return 'Other';
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VideoPlayer() {
  const {
    account,
    playbackSession,
    closePlayback,
    updateContinueWatching,
    markAsWatched,
    setView,
    pushToast,
    watchParty,
    hostWatchParty,
    joinWatchParty,
    sendWatchPartyChat,
    sendWatchPartyReaction,
    syncWatchPartyPlayback,
    setLastNuvioDiscoveryReport,
  } = useApp();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const resumeOffsetRef = useRef<number>(0);
  const lastSavedWallMsRef = useRef<number>(0);
  const fetchedCueIdsRef = useRef<Set<string>>(new Set());
  const sessionAccountRef = useRef(account);
  const sessionPayloadRef = useRef(playbackSession);
  sessionAccountRef.current = account;
  sessionPayloadRef.current = playbackSession;

  // Touch & Mouse HUD stability guards (prevents Android synthetic mousemove & Windows micro-jitter flicker)
  const lastTouchMsRef = useRef<number>(0);
  const lastManualHideMsRef = useRef<number>(0);
  const lastMousePosRef = useRef<{ x: number; y: number } | null>(null);

  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [extraAddonSources, setExtraAddonSources] = useState<StreamSource[]>([]);
  const [addonSubtitles, setAddonSubtitles] = useState<SubtitleTrack[]>([]);
  const [hlsEmbeddedSubs, setHlsEmbeddedSubs] = useState<SubtitleTrack[]>([]);
  const [loadingAddonSubs, setLoadingAddonSubs] = useState<boolean>(false);
  const [subtitleCuesMap, setSubtitleCuesMap] = useState<
    Record<string, Array<{ start: number; end: number; text: string }>>
  >({});
  const [loadingSubId, setLoadingSubId] = useState<string | null>(null);
  const [subLoadError, setSubLoadError] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [subtitleId, setSubtitleId] = useState<string>('off');
  const [selectedSubLanguage, setSelectedSubLanguage] = useState<string>('');
  const [audioTrackId, setAudioTrackId] = useState<string>('');
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loggedCompletion, setLoggedCompletion] = useState(false);

  // Velvet Dock UI State
  const [hudVisible, setHudVisible] = useState(true);
  const [openPanel, setOpenPanel] = useState<BottomPanel>(null);
  const [fitMode, setFitMode] = useState<ScreenFitMode>('fill');
  const [screenScale, setScreenScale] = useState<number>(1);
  const [partyRoomInput, setPartyRoomInput] = useState('');
  const [partyChatInput, setPartyChatInput] = useState('');
  const [partyCopied, setPartyCopied] = useState(false);

  // Per-Movie Subtitle Settings
  const [subtitlePanelTab, setSubtitlePanelTab] = useState<'tracks' | 'settings'>('tracks');
  const [subtitleFontSize, setSubtitleFontSize] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('p9tv_sub_font_size'));
      return saved >= 14 && saved <= 56 ? saved : 24;
    } catch {
      return 24;
    }
  });
  const [subtitleDelay, setSubtitleDelay] = useState<number>(0);
  const [subtitleColor, setSubtitleColor] = useState<string>(() => {
    try {
      return localStorage.getItem('p9tv_sub_color') || '#FFFFFF';
    } catch {
      return '#FFFFFF';
    }
  });
  const [subtitleBgOpacity, setSubtitleBgOpacity] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('p9tv_sub_bg_opacity');
      if (saved !== null) {
        const parsed = Number(saved);
        if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 1) return parsed;
      }
      return 0.78;
    } catch {
      return 0.78;
    }
  });
  const [subtitleBold, setSubtitleBold] = useState<boolean>(() => {
    try {
      return localStorage.getItem('p9tv_sub_bold') !== 'false';
    } catch {
      return true;
    }
  });
  const [subtitleBottomOffset, setSubtitleBottomOffset] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('p9tv_sub_offset'));
      return saved >= 24 && saved <= 200 ? saved : 76;
    } catch {
      return 76;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('p9tv_sub_font_size', String(subtitleFontSize));
      localStorage.setItem('p9tv_sub_color', subtitleColor);
      localStorage.setItem('p9tv_sub_bg_opacity', String(subtitleBgOpacity));
      localStorage.setItem('p9tv_sub_bold', String(subtitleBold));
      localStorage.setItem('p9tv_sub_offset', String(subtitleBottomOffset));
    } catch {
      // ignore storage errors
    }
  }, [subtitleFontSize, subtitleColor, subtitleBgOpacity, subtitleBold, subtitleBottomOffset]);

  const allAvailableSources = useMemo(() => {
    if (!playbackSession) return [];
    const seen = new Set<string>();
    const list: StreamSource[] = [];
    for (const s of [...playbackSession.allSources, ...extraAddonSources]) {
      const k = s.url || s.externalUrl || s.id;
      if (!seen.has(k)) {
        seen.add(k);
        list.push(s);
      }
    }
    return list;
  }, [playbackSession, extraAddonSources]);

  const activeSource = useMemo(() => {
    if (!playbackSession) return null;
    return (
      allAvailableSources.find((s) => s.id === selectedSourceId) ||
      playbackSession.source ||
      allAvailableSources[0] ||
      null
    );
  }, [playbackSession, allAvailableSources, selectedSourceId]);

  const availableSubtitles = useMemo(() => {
    const map = new Map<string, SubtitleTrack>();
    for (const sub of [
      ...(activeSource?.subtitles || []),
      ...hlsEmbeddedSubs,
      ...addonSubtitles,
    ]) {
      const key = sub.src || sub.id;
      if (!map.has(key)) {
        map.set(key, sub);
      }
    }
    return Array.from(map.values());
  }, [activeSource?.subtitles, hlsEmbeddedSubs, addonSubtitles]);

  const subtitleGroups = useMemo(() => {
    const map = new Map<string, SubtitleTrack[]>();
    for (const sub of availableSubtitles) {
      const lang = detectSubtitleLanguage(sub);
      const bucket = map.get(lang) || [];
      bucket.push(sub);
      map.set(lang, bucket);
    }
    const entries = Array.from(map.entries()).sort((a, b) => {
      if (a[0] === 'English') return -1;
      if (b[0] === 'English') return 1;
      if (a[0] === 'Arabic') return -1;
      if (b[0] === 'Arabic') return 1;
      return b[1].length - a[1].length;
    });
    return entries.map(([language, tracks]) => ({ language, tracks }));
  }, [availableSubtitles]);

  useEffect(() => {
    if (subtitleGroups.length === 0) return;
    if (!selectedSubLanguage || !subtitleGroups.some((g) => g.language === selectedSubLanguage)) {
      setSelectedSubLanguage(subtitleGroups[0].language);
    }
  }, [subtitleGroups, selectedSubLanguage]);

  const loadSubtitlesForSession = useCallback(async () => {
    const sess = sessionPayloadRef.current;
    const acc = sessionAccountRef.current;
    if (!sess || !acc) return;
    setLoadingAddonSubs(true);
    try {
      const subs = await fetchStremioAddonSubtitles(
        sess.media,
        acc.settings.integrations.sharedAddons,
        sess.seasonNumber,
        sess.episodeNumber
      );
      setAddonSubtitles(subs);
      if (subs.length > 0) {
        const prefSub = acc.settings.playback.preferredSubtitles || 'Off';
        if (prefSub !== 'Off') {
          const match = subs.find((sub) =>
            sub.label.toLowerCase().includes(prefSub.toLowerCase())
          );
          if (match) {
            setSubtitleId((curr) => (curr === 'off' ? match.id : curr));
            setSelectedSubLanguage(detectSubtitleLanguage(match));
          }
        }
      }
    } finally {
      setLoadingAddonSubs(false);
    }
  }, []);

  // Keyed strictly on sessionId so saving Watch Progress never resets subtitles or HUD!
  const sessionId = playbackSession?.sessionId;
  useEffect(() => {
    const sess = sessionPayloadRef.current;
    const acc = sessionAccountRef.current;
    if (!sess || !acc || !sessionId) return;

    fetchedCueIdsRef.current.clear();
    lastSavedWallMsRef.current = 0;
    setSelectedSourceId(sess.source?.id || '');
    setExtraAddonSources([]);
    setAddonSubtitles([]);
    setHlsEmbeddedSubs([]);
    setSubtitleCuesMap({});
    setSubLoadError('');
    setPlaybackError(null);
    setLoggedCompletion(false);
    setOpenPanel(null);
    setHudVisible(true);
    resumeOffsetRef.current = sess.startAtSeconds || 0;

    setSubtitleId('off');
    setSubtitleDelay(0);
    setAudioTrackId(sess.source?.audioTracks?.[0]?.id || 'default');

    let cancelled = false;

    Promise.all([
      fetchStremioAddonStreams(
        sess.media,
        acc.settings.integrations.sharedAddons,
        sess.seasonNumber,
        sess.episodeNumber
      ),
      fetchNuvioRepositoryStreams(
        sess.media,
        acc.settings.integrations.repositories,
        sess.seasonNumber,
        sess.episodeNumber,
        acc.settings.integrations.requireHttpsManifests,
        {
          globalEnabled: acc.settings.integrations.nuvioPluginsEnabled !== false,
          onProgress: (partialStreams, partialReport) => {
            if (cancelled) return;
            setLastNuvioDiscoveryReport(partialReport);
            if (partialStreams.length > 0) {
              setExtraAddonSources((prev) => {
                const keptStremio = prev.filter((s) => s.sourceCategory !== 'nuvio-plugin');
                return [...keptStremio, ...partialStreams.filter((s) => Boolean(s.url || s.externalUrl))];
              });
            }
          },
        }
      ),
    ]).then(([res, nuvioRes]) => {
      if (!cancelled) {
        setLastNuvioDiscoveryReport(nuvioRes.report);
      }
      const merged = [...res.streams, ...nuvioRes.streams].filter((s) =>
        Boolean(s.url || s.externalUrl)
      );
      if (!cancelled && merged.length > 0) {
        setExtraAddonSources(merged);
      }
    });

    void loadSubtitlesForSession();

    return () => {
      cancelled = true;
    };
  }, [sessionId, loadSubtitlesForSession]);

  // Fetch & parse remote SRT/VTT/ASS cues cleanly whenever subtitle track changes
  useEffect(() => {
    setSubLoadError('');
    if (subtitleId === 'off') {
      if (hlsRef.current) hlsRef.current.subtitleTrack = -1;
      return;
    }

    if (subtitleId.startsWith('hls-sub-')) {
      const idx = Number(subtitleId.replace('hls-sub-', ''));
      if (hlsRef.current && !Number.isNaN(idx)) {
        hlsRef.current.subtitleTrack = idx;
        hlsRef.current.subtitleDisplay = true;
      }
      return;
    }

    if (hlsRef.current) {
      hlsRef.current.subtitleTrack = -1;
    }

    const track = availableSubtitles.find((s) => s.id === subtitleId);
    if (!track || track.cues || !track.src) return;
    if (fetchedCueIdsRef.current.has(track.id) && subtitleCuesMap[track.id]) return;

    fetchedCueIdsRef.current.add(track.id);
    let cancelled = false;
    setLoadingSubId(track.id);
    fetchAndParseSubtitleCues(track.src)
      .then((cues) => {
        if (cancelled) return;
        setSubtitleCuesMap((prev) => ({ ...prev, [track.id]: cues }));
        if (cues.length === 0) {
          setSubLoadError('Could not load lines from this track — try the next track in this language.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSubId(null);
      });

    return () => {
      cancelled = true;
    };
  }, [subtitleId, availableSubtitles, subtitleCuesMap]);

  // Sync Watch Party incoming playback for guests
  useEffect(() => {
    if (!watchParty || watchParty.role !== 'guest' || !videoRef.current) return;
    const vid = videoRef.current;
    const diff = Math.abs((vid.currentTime || 0) - watchParty.positionSeconds);
    if (diff > 2.5 && Number.isFinite(watchParty.positionSeconds)) {
      vid.currentTime = watchParty.positionSeconds;
    }
    if (watchParty.playbackState === 'paused' && !vid.paused) {
      vid.pause();
    } else if (watchParty.playbackState === 'playing' && vid.paused) {
      void vid.play().catch(() => undefined);
    }
  }, [watchParty?.playbackState, watchParty?.positionSeconds, watchParty?.role]);

  const scheduleAutoHide = useCallback(() => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (isPlaying && !openPanel && !playbackError) {
      hideTimerRef.current = window.setTimeout(() => {
        setHudVisible(false);
      }, 4000);
    }
  }, [isPlaying, openPanel, playbackError]);

  const showHudAndSchedule = useCallback(() => {
    setHudVisible(true);
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  const hideHudImmediately = useCallback(() => {
    lastManualHideMsRef.current = Date.now();
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setOpenPanel(null);
    setHudVisible(false);
  }, []);

  useEffect(() => {
    if (hudVisible) {
      scheduleAutoHide();
    }
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [hudVisible, scheduleAutoHide]);

  // Desktop mouse-move wakes HUD ONLY if moved meaningfully (>14px) and NOT right after touch or manual hide
  const handleContainerMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const now = Date.now();
      if (now - lastTouchMsRef.current < 900) return; // ignore Android/touch-synthesized mousemove
      if (now - lastManualHideMsRef.current < 500) {
        lastMousePosRef.current = { x: e.clientX, y: e.clientY };
        return;
      }
      const prev = lastMousePosRef.current;
      lastMousePosRef.current = { x: e.clientX, y: e.clientY };
      if (prev) {
        const dx = Math.abs(e.clientX - prev.x);
        const dy = Math.abs(e.clientY - prev.y);
        if (dx + dy < 14) return;
      }
      if (!hudVisible) {
        showHudAndSchedule();
      } else {
        scheduleAutoHide();
      }
    },
    [hudVisible, showHudAndSchedule, scheduleAutoHide]
  );

  // Attach HLS (.m3u8) with mobile-friendly buffering + recovery, or direct MP4/WebM
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !activeSource?.url) return;

    const url = activeSource.url;
    const isHls = activeSource.streamKind === 'hls' || /\.m3u8(\?|$)/i.test(url);

    if (isHls && Hls.isSupported()) {
      let mediaRecoveryAttempts = 0;
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 24,
        maxMaxBufferLength: 48,
        backBufferLength: 24,
        startLevel: -1,
      });
      hlsRef.current = hls;
      hls.loadSource(url);
      hls.attachMedia(vid);
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_evt, data) => {
        const tracks: SubtitleTrack[] = (data.subtitleTracks || []).map((t, idx) => ({
          id: `hls-sub-${idx}`,
          label: `${t.name || t.lang || `Track ${idx + 1}`} (Embedded HLS)`,
          language: t.lang || 'und',
        }));
        setHlsEmbeddedSubs(tracks);
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveryAttempts < 2) {
            mediaRecoveryAttempts++;
            hls.recoverMediaError();
            return;
          }
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && mediaRecoveryAttempts < 1) {
            mediaRecoveryAttempts++;
            hls.startLoad();
            return;
          }
          setPlaybackError(
            `Unable to play HLS stream from ${activeSource.providerName}. Pick another stream in Source.`
          );
        }
      });
      return () => {
        hlsRef.current = null;
        setHlsEmbeddedSubs([]);
        hls.destroy();
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      };
    }

    vid.src = url;
    return () => {
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
    };
  }, [sessionId, activeSource?.url, activeSource?.streamKind, activeSource?.providerName]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = muted;
    }
  }, [volume, muted]);

  useEffect(() => {
    const syncFs = async () => {
      const domFs = Boolean(document.fullscreenElement);
      const desktopFs = await getDesktopBridge()?.isFullscreen?.().catch(() => false);
      setIsFullscreen(domFs || Boolean(desktopFs));
    };
    void syncFs();
    const onFsChange = () => {
      void syncFs();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [sessionId]);

  const exitFullscreenIfActive = useCallback(async (): Promise<boolean> => {
    let exited = false;
    const nativeBridge = getNativeFullscreenBridge();
    if (nativeBridge && isFullscreen) {
      await nativeBridge.exitFullscreenPortrait?.().catch(() => undefined);
      try {
        (screen.orientation as unknown as { unlock?: () => void })?.unlock?.();
      } catch {
        // ignore
      }
      exited = true;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
      exited = true;
    }
    const desktop = getDesktopBridge();
    if (desktop?.isFullscreen && desktop?.setFullscreen) {
      const isDeskFs = await desktop.isFullscreen().catch(() => false);
      if (isDeskFs) {
        await desktop.setFullscreen(false).catch(() => undefined);
        exited = true;
      }
    }
    if (exited || isFullscreen) {
      setIsFullscreen(false);
      exited = true;
    }
    return exited;
  }, [isFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    showHudAndSchedule();
    const exited = await exitFullscreenIfActive();
    if (exited) return;

    const nativeBridge = getNativeFullscreenBridge();
    if (nativeBridge?.enterFullscreenLandscape) {
      await nativeBridge.enterFullscreenLandscape().catch(() => undefined);
      try {
        await (
          screen.orientation as unknown as { lock?: (mode: string) => Promise<void> }
        )?.lock?.('landscape');
      } catch {
        // native setRequestedOrientation already handles rotation
      }
      setIsFullscreen(true);
      return;
    }

    const desktop = getDesktopBridge();
    try {
      if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (desktop?.setFullscreen) {
        const fs = await desktop.setFullscreen(true);
        setIsFullscreen(Boolean(fs));
      }
    } catch {
      if (desktop?.toggleFullscreen) {
        const fs = await desktop.toggleFullscreen();
        setIsFullscreen(Boolean(fs));
      }
    }
  }, [exitFullscreenIfActive, showHudAndSchedule]);

  // Restore system bars & orientation whenever the player unmounts or exits
  useEffect(() => {
    return () => {
      const nativeBridge = getNativeFullscreenBridge();
      void nativeBridge?.exitFullscreenPortrait?.().catch(() => undefined);
      try {
        (screen.orientation as unknown as { unlock?: () => void })?.unlock?.();
      } catch {
        // ignore
      }
    };
  }, [sessionId]);

  useEffect(() => {
    if (!playbackSession) return;
    const onKeyDown = (e: KeyboardEvent) => {
      showHudAndSchedule();
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        if (openPanel) {
          setOpenPanel(null);
          return;
        }
        void exitFullscreenIfActive().then((wasFullscreen) => {
          if (!wasFullscreen) {
            closePlayback();
          }
        });
      } else if (e.key === ' ' || e.key === 'MediaPlayPause') {
        e.preventDefault();
        const vid = videoRef.current;
        if (!vid) return;
        if (vid.paused) {
          void vid.play();
        } else {
          vid.pause();
        }
      } else if (e.key === 'ArrowRight') {
        if (videoRef.current) {
          videoRef.current.currentTime = Math.min(
            videoRef.current.duration || 0,
            videoRef.current.currentTime + 10
          );
        }
      } else if (e.key === 'ArrowLeft') {
        if (videoRef.current) {
          videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playbackSession, closePlayback, openPanel, showHudAndSchedule, toggleFullscreen, exitFullscreenIfActive]);

  if (!playbackSession || !account) return null;

  const { media, seasonNumber, episodeNumber, episodeTitle } = playbackSession;
  const threshold = account.settings.tracking.completionThreshold;

  const syncProgress = (pos: number, dur: number, force = false) => {
    if (!dur || dur <= 0) return;
    const nowMs = Date.now();
    if (!force && nowMs - lastSavedWallMsRef.current < 10_000) {
      return;
    }
    lastSavedWallMsRef.current = nowMs;

    const pct = Math.min(100, Math.max(0, (pos / dur) * 100));
    const remainingSeconds = Math.max(0, dur - pos);
    const isNearEnd = (dur > 240 && remainingSeconds <= 120) || pct >= 96 || pct >= threshold;

    if (isNearEnd) {
      if (!loggedCompletion) {
        setLoggedCompletion(true);
        markAsWatched({
          mediaId: media.id,
          mediaType: media.mediaType,
          title: media.title,
          posterPath: media.posterPath,
          backdropPath: media.backdropPath,
          posterTheme: media.posterTheme,
          rating: media.rating,
          releaseYear: media.releaseYear,
          seasonNumber,
          episodeNumber,
          seasons: media.seasons,
        });
      }
      if ((dur > 240 && remainingSeconds <= 120) || pct >= 96) {
        return;
      }
    }

    if (pos > 3) {
      updateContinueWatching({
        mediaId: media.id,
        mediaType: media.mediaType,
        title: media.title,
        backdropPath: media.backdropPath,
        posterPath: media.posterPath,
        posterTheme: media.posterTheme,
        progressPercent: pct,
        positionSeconds: pos,
        durationSeconds: dur,
        seasonNumber,
        episodeNumber,
        episodeTitle,
        updatedAt: Date.now(),
      });
    }
  };

  const activeSubtitleTrack = availableSubtitles.find((s) => s.id === subtitleId);
  const resolvedCues =
    activeSubtitleTrack?.cues ||
    (activeSubtitleTrack ? subtitleCuesMap[activeSubtitleTrack.id] : undefined);
  const effectiveSubTime = currentTime - subtitleDelay;
  const activeCueText =
    resolvedCues?.find(
      (c) => effectiveSubTime >= c.start && effectiveSubTime <= c.end
    )?.text || null;

  const togglePlay = () => {
    showHudAndSchedule();
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play();
      if (watchParty?.role === 'host') {
        syncWatchPartyPlayback('playing', vid.currentTime || 0);
      }
    } else {
      vid.pause();
      if (watchParty?.role === 'host') {
        syncWatchPartyPlayback('paused', vid.currentTime || 0);
      }
    }
  };

  const seekBy = (delta: number) => {
    showHudAndSchedule();
    const vid = videoRef.current;
    if (!vid) return;
    const nextPos = Math.max(0, Math.min(vid.duration || 0, vid.currentTime + delta));
    vid.currentTime = nextPos;
    setCurrentTime(nextPos);
    if (watchParty?.role === 'host') {
      syncWatchPartyPlayback(vid.paused ? 'paused' : 'playing', nextPos);
    }
  };

  const handleSelectSource = (src: StreamSource) => {
    if (src.externalUrl && !src.url) {
      window.open(src.externalUrl, '_blank', 'noopener,noreferrer');
      setOpenPanel(null);
      return;
    }
    if (!src.url) {
      pushToast({
        title: 'Stream Has No Direct HTTPS Video URL',
        description: 'Choose another stream source with a direct MP4/HLS URL.',
        variant: 'warning',
      });
      return;
    }
    resumeOffsetRef.current = videoRef.current?.currentTime || currentTime || 0;
    setPlaybackError(null);
    setSelectedSourceId(src.id);
    setOpenPanel(null);
    showHudAndSchedule();
  };

  const handleClose = () => {
    if (videoRef.current) {
      syncProgress(videoRef.current.currentTime, videoRef.current.duration, true);
    }
    void exitFullscreenIfActive();
    closePlayback();
  };

  const handleBackdropTap = () => {
    if (openPanel) {
      setOpenPanel(null);
      showHudAndSchedule();
      return;
    }
    if (hudVisible) {
      hideHudImmediately();
    } else {
      showHudAndSchedule();
    }
  };

  const activeAudioLabel =
    activeSource?.audioTracks?.find((t) => t.id === audioTrackId)?.label || 'Default';
  const activeSubLabel =
    subtitleId === 'off'
      ? `Off${availableSubtitles.length > 0 ? ` (${availableSubtitles.length})` : ''}`
      : detectSubtitleLanguage(activeSubtitleTrack || { id: '', label: '', language: '' });

  const activeGroupTracks =
    subtitleGroups.find((g) => g.language === selectedSubLanguage)?.tracks || [];

  return (
    <div
      ref={containerRef}
      onTouchStart={() => {
        lastTouchMsRef.current = Date.now();
      }}
      onMouseMove={handleContainerMouseMove}
      className="fixed inset-0 z-[70] overflow-hidden bg-black text-white select-none"
    >
      {/* Full-Bleed Hardware-Composited Video Canvas */}
      <div
        onClick={handleBackdropTap}
        className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black"
      >
        {!activeSource || playbackError ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="player-dock-surface max-w-lg rounded-3xl border-p9-crimson p-6 sm:p-8 text-center mx-4"
          >
            <AlertTriangle className="mx-auto h-11 w-11 text-p9-accent" />
            <h3 className="mt-4 text-lg font-bold text-white">
              {playbackError ? 'Stream Playback Error' : 'No Authorized Stream Available'}
            </h3>
            <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">
              {playbackError ||
                'Add an HTTPS Stremio add-on manifest in Content & Discovery → Add-ons, or switch stream source below.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {allAvailableSources.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    showHudAndSchedule();
                    setOpenPanel('source');
                  }}
                  className="tv-focusable rounded-2xl bg-p9-crimson px-5 py-3 text-sm font-bold text-white"
                >
                  Switch Stream Source ({allAvailableSources.length})
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="tv-focusable rounded-2xl border border-white/15 bg-[#09090B] px-5 py-3 text-sm font-semibold text-white"
              >
                Close Player
              </button>
              <button
                type="button"
                onClick={() => {
                  closePlayback();
                  setView({ kind: 'settings', category: 'content' });
                }}
                className="tv-focusable rounded-2xl bg-p9-accent px-5 py-3 text-sm font-bold text-white"
              >
                Open Content &amp; Add-ons
              </button>
            </div>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              key={`${playbackSession.sessionId}-${activeSource.id}`}
              autoPlay
              playsInline
              preload="auto"
              style={{ transform: `scale(${screenScale}) translateZ(0)` }}
              onLoadedMetadata={(e) => {
                const vid = e.currentTarget;
                setDuration(vid.duration || 0);
                setIsBuffering(false);
                const seekTarget = resumeOffsetRef.current;
                if (seekTarget > 0 && seekTarget < (vid.duration || 0) - 5) {
                  vid.currentTime = seekTarget;
                }
              }}
              onWaiting={() => setIsBuffering(true)}
              onCanPlay={() => setIsBuffering(false)}
              onPlaying={() => {
                setIsBuffering(false);
                setIsPlaying(true);
              }}
              onTimeUpdate={(e) => {
                const vid = e.currentTarget;
                setCurrentTime(vid.currentTime);
                syncProgress(vid.currentTime, vid.duration, false);
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => {
                setIsPlaying(false);
                setHudVisible(true);
                if (videoRef.current) {
                  syncProgress(videoRef.current.currentTime, videoRef.current.duration, true);
                }
              }}
              onEnded={() => {
                if (videoRef.current) {
                  syncProgress(videoRef.current.duration, videoRef.current.duration, true);
                }
              }}
              onError={() =>
                setPlaybackError(
                  `Failed to read stream from ${activeSource.providerName}. Try choosing another stream in Source.`
                )
              }
              className={`h-full w-full transition-transform duration-150 ${
                fitMode === 'fill' ? 'object-cover' : 'object-contain'
              }`}
            />

            {/* Subtle buffering indicator */}
            {isBuffering && (
              <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
                <div className="h-12 w-12 animate-spin rounded-full border-4 border-white/20 border-t-p9-accent" />
              </div>
            )}

            {/* Rendered Subtitles Overlay */}
            {activeCueText && (
              <div
                style={{ bottom: `${subtitleBottomOffset}px` }}
                className="pointer-events-none fixed inset-x-4 z-20 flex justify-center"
              >
                <span
                  style={{
                    fontSize: `${subtitleFontSize}px`,
                    lineHeight: 1.35,
                    color: subtitleColor,
                    fontWeight: subtitleBold ? 700 : 500,
                    backgroundColor: `rgba(0, 0, 0, ${subtitleBgOpacity})`,
                    textShadow:
                      subtitleBgOpacity <= 0.2
                        ? '0 2px 6px rgba(0,0,0,0.98), 0 0 12px rgba(0,0,0,0.95), -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
                        : '0 1px 3px rgba(0,0,0,0.75)',
                  }}
                  className={`whitespace-pre-line rounded-xl px-4 py-2 text-center ${
                    subtitleBgOpacity > 0 ? 'shadow-lg' : ''
                  }`}
                >
                  {activeCueText}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Independent Scrollable Drawer Sheet (Guaranteed Scrollable on Phone Portrait & Landscape!) */}
      {hudVisible && openPanel && (
        <div
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          style={{ WebkitOverflowScrolling: 'touch' }}
          className="player-dock-surface fixed inset-x-3 top-16 bottom-[76px] sm:top-auto sm:bottom-24 sm:left-7 sm:right-auto sm:w-[480px] sm:max-h-[calc(100dvh-168px)] z-40 overflow-y-auto overscroll-contain touch-pan-y rounded-3xl p-4 sm:p-5"
        >
          {openPanel === 'audio' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Audio &amp; Volume
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className="tv-focusable inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2 text-xs font-bold text-white"
                  >
                    {muted ? (
                      <VolumeX className="h-4 w-4 text-p9-accent" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-p9-accent" />
                    )}
                    <span>{muted ? 'Unmute' : 'Mute'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenPanel(null)}
                    aria-label="Close audio drawer"
                    className="tv-focusable rounded-xl border border-white/10 bg-[#09090B] p-2 text-[#A1A1AA] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  if (v > 0 && muted) setMuted(false);
                }}
                aria-label="Volume"
                className="tv-focusable h-2.5 w-full cursor-pointer accent-p9-accent"
              />

              <div className="space-y-2">
                {(
                  activeSource?.audioTracks || [
                    { id: 'default', label: 'Original Stream Audio', language: 'en' },
                  ]
                ).map((trk) => (
                  <button
                    key={trk.id}
                    type="button"
                    onClick={() => {
                      setAudioTrackId(trk.id);
                      setOpenPanel(null);
                    }}
                    className={`tv-focusable w-full rounded-2xl px-4 py-3 text-left text-sm font-bold ${
                      audioTrackId === trk.id
                        ? 'bg-p9-accent text-white'
                        : 'bg-[#09090B] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {trk.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {openPanel === 'subtitles' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex rounded-2xl border border-white/10 bg-[#09090B] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setSubtitlePanelTab('tracks')}
                    className={`tv-focusable rounded-xl px-4 py-2 font-bold transition-colors ${
                      subtitlePanelTab === 'tracks'
                        ? 'bg-p9-accent text-white'
                        : 'text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    Languages ({subtitleGroups.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubtitlePanelTab('settings')}
                    className={`tv-focusable rounded-xl px-4 py-2 font-bold transition-colors ${
                      subtitlePanelTab === 'settings'
                        ? 'bg-p9-accent text-white'
                        : 'text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    Size &amp; Sync
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={loadingAddonSubs}
                    onClick={() => void loadSubtitlesForSession()}
                    aria-label="Reload subtitle tracks"
                    className="tv-focusable rounded-xl border border-white/10 bg-[#09090B] p-2 text-[#A1A1AA] hover:text-white disabled:opacity-40"
                  >
                    <RefreshCw className={`h-4 w-4 ${loadingAddonSubs ? 'animate-spin text-p9-accent' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenPanel(null)}
                    aria-label="Close subtitles"
                    className="tv-focusable rounded-xl border border-white/10 bg-[#09090B] p-2 text-[#A1A1AA] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {(loadingSubId || loadingAddonSubs || subLoadError || (subtitleId !== 'off' && resolvedCues)) && (
                <div className="rounded-xl border border-white/10 bg-[#09090B]/90 px-3 py-2 text-[11px] font-semibold">
                  {loadingAddonSubs ? (
                    <span className="text-p9-accent">Fetching subtitle add-ons...</span>
                  ) : loadingSubId ? (
                    <span className="text-p9-accent">Downloading subtitle cues...</span>
                  ) : subLoadError ? (
                    <span className="text-amber-300">{subLoadError}</span>
                  ) : subtitleId !== 'off' && resolvedCues ? (
                    <span className="text-emerald-300">
                      Active: {activeSubLabel} ({resolvedCues.length} lines loaded)
                    </span>
                  ) : null}
                </div>
              )}

              {subtitlePanelTab === 'tracks' ? (
                <div className="space-y-3">
                  {/* Language Section Pills: tapping any language switches & activates first track automatically */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSubtitleId('off')}
                      className={`tv-focusable rounded-2xl px-4 py-2 text-xs font-extrabold transition-colors ${
                        subtitleId === 'off'
                          ? 'bg-p9-accent text-white shadow-crimson-glow'
                          : 'border border-white/15 bg-[#09090B] text-zinc-200 hover:border-p9-accent'
                      }`}
                    >
                      Off
                    </button>
                    {subtitleGroups.map((group) => {
                      const isSelectedLang = selectedSubLanguage === group.language;
                      const activeInThisGroup = group.tracks.some((tr) => tr.id === subtitleId);
                      return (
                        <button
                          key={group.language}
                          type="button"
                          onClick={() => {
                            setSelectedSubLanguage(group.language);
                            if (!activeInThisGroup && group.tracks.length > 0) {
                              setSubtitleId(group.tracks[0].id);
                            }
                          }}
                          className={`tv-focusable rounded-2xl px-4 py-2 text-xs font-extrabold transition-colors ${
                            isSelectedLang || activeInThisGroup
                              ? 'bg-p9-crimson border border-p9-accent text-white'
                              : 'border border-white/15 bg-[#09090B] text-[#A1A1AA] hover:text-white'
                          }`}
                        >
                          {group.language} ({group.tracks.length})
                        </button>
                      );
                    })}
                  </div>

                  {/* Tracks for Selected Language */}
                  <div className="space-y-2">
                    {activeGroupTracks.map((sub) => {
                      const active = subtitleId === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setSubtitleId(sub.id)}
                          className={`tv-focusable flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left text-xs sm:text-sm font-semibold ${
                            active
                              ? 'border-p9-accent bg-p9-crimson/45 text-white'
                              : 'border-white/10 bg-[#09090B] text-zinc-200 hover:border-p9-accent/60'
                          }`}
                        >
                          <span className="truncate">{sub.label}</span>
                          {active && <Check className="h-4 w-4 shrink-0 text-p9-accent" />}
                        </button>
                      );
                    })}

                    {availableSubtitles.length === 0 && !loadingAddonSubs && (
                      <p className="rounded-2xl border border-white/10 bg-[#09090B] p-4 text-xs text-[#A1A1AA]">
                        No subtitle add-on returned tracks for this title. Tap the refresh icon above
                        or install a subtitle add-on in Content &amp; Discovery → Add-ons.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                        Font Size ({subtitleFontSize}px)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSubtitleFontSize((s) => Math.max(14, s - 2))}
                          className="tv-focusable rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2 text-xs font-extrabold text-white hover:border-p9-accent"
                        >
                          A−
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubtitleFontSize((s) => Math.min(56, s + 2))}
                          className="tv-focusable rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2 text-xs font-extrabold text-white hover:border-p9-accent"
                        >
                          A+
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={56}
                      step={2}
                      value={subtitleFontSize}
                      onChange={(e) => setSubtitleFontSize(Number(e.target.value))}
                      aria-label="Subtitle size"
                      className="tv-focusable h-2 w-full cursor-pointer accent-p9-accent"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                        Sync Delay ({subtitleDelay > 0 ? `+${subtitleDelay.toFixed(1)}` : subtitleDelay.toFixed(1)}s)
                      </span>
                      <button
                        type="button"
                        onClick={() => setSubtitleDelay(0)}
                        className="tv-focusable rounded-xl border border-white/10 bg-[#09090B] px-3 py-1 text-xs font-semibold text-p9-accent"
                      >
                        Reset 0.0s
                      </button>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {[-1.0, -0.5, -0.1, 0.1, 0.5, 1.0].map((delta) => (
                        <button
                          key={delta}
                          type="button"
                          onClick={() =>
                            setSubtitleDelay((d) =>
                              Math.max(-30, Math.min(30, Number((d + delta).toFixed(1))))
                            )
                          }
                          className="tv-focusable rounded-xl border border-white/15 bg-[#09090B] py-2.5 text-xs font-bold text-white hover:border-p9-accent"
                        >
                          {delta > 0 ? `+${delta}` : `${delta}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                        Color
                      </span>
                      {['#FFFFFF', '#FDE047', '#22D3EE', '#86EFAC', '#FB7185'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setSubtitleColor(hex)}
                          style={{ backgroundColor: hex }}
                          className={`tv-focusable h-7 w-7 rounded-full border-2 ${
                            subtitleColor === hex
                              ? 'border-p9-accent scale-110'
                              : 'border-white/25'
                          }`}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setSubtitleBold((b) => !b)}
                      className={`tv-focusable rounded-xl border px-3 py-1.5 text-xs font-bold ${
                        subtitleBold
                          ? 'border-p9-accent bg-p9-crimson/50 text-white'
                          : 'border-white/15 bg-[#09090B] text-[#A1A1AA]'
                      }`}
                    >
                      {subtitleBold ? 'Bold: On' : 'Bold: Off'}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { val: 0, label: 'Box Off' },
                      { val: 0.45, label: 'Soft' },
                      { val: 0.8, label: 'Dark' },
                      { val: 1, label: 'Solid' },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setSubtitleBgOpacity(opt.val)}
                        className={`tv-focusable rounded-xl border py-2 text-xs font-bold ${
                          Math.abs(subtitleBgOpacity - opt.val) < 0.06
                            ? 'border-p9-accent bg-p9-crimson/50 text-white'
                            : 'border-white/15 bg-[#09090B] text-[#A1A1AA]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#A1A1AA]">
                      Height ({subtitleBottomOffset}px)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setSubtitleBottomOffset((h) => Math.max(24, h - 16))}
                        className="tv-focusable rounded-xl border border-white/15 bg-[#09090B] px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Lower
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubtitleBottomOffset((h) => Math.min(200, h + 16))}
                        className="tv-focusable rounded-xl border border-white/15 bg-[#09090B] px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Higher
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {openPanel === 'screen' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Screen Size &amp; Aspect ({Math.round(screenScale * 100)}%)
                </p>
                <button
                  type="button"
                  onClick={() => setOpenPanel(null)}
                  aria-label="Close screen settings"
                  className="tv-focusable rounded-xl border border-white/10 bg-[#09090B] p-2 text-[#A1A1AA] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setFitMode('fit');
                    setScreenScale(1);
                  }}
                  className={`tv-focusable rounded-2xl border py-3 text-xs font-extrabold ${
                    fitMode === 'fit' && screenScale === 1
                      ? 'border-p9-accent bg-p9-crimson/55 text-white'
                      : 'border-white/10 bg-[#09090B] text-[#A1A1AA]'
                  }`}
                >
                  Original Fit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFitMode('fill');
                    setScreenScale(1);
                  }}
                  className={`tv-focusable rounded-2xl border py-3 text-xs font-extrabold ${
                    fitMode === 'fill' && screenScale === 1
                      ? 'border-p9-accent bg-p9-crimson/55 text-white'
                      : 'border-white/10 bg-[#09090B] text-[#A1A1AA]'
                  }`}
                >
                  Fill Screen
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setScreenScale((s) => Math.max(0.7, Number((s - 0.1).toFixed(2))))
                  }
                  className="tv-focusable flex flex-1 items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#09090B] py-3 text-xs font-bold text-white hover:border-p9-accent"
                >
                  <ZoomOut className="h-4 w-4 text-p9-accent" />
                  Smaller
                </button>
                <button
                  type="button"
                  onClick={() => setScreenScale(1)}
                  className="tv-focusable rounded-2xl border border-white/10 bg-[#09090B] px-4 py-3 text-xs font-bold text-[#A1A1AA]"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setScreenScale((s) => Math.min(1.45, Number((s + 0.1).toFixed(2))))
                  }
                  className="tv-focusable flex flex-1 items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#09090B] py-3 text-xs font-bold text-white hover:border-p9-accent"
                >
                  <ZoomIn className="h-4 w-4 text-p9-accent" />
                  Bigger
                </button>
              </div>
            </div>
          )}

          {openPanel === 'source' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Switch Stream Source ({allAvailableSources.length})
                </p>
                <button
                  type="button"
                  onClick={() => setOpenPanel(null)}
                  aria-label="Close sources"
                  className="tv-focusable rounded-xl border border-white/10 bg-[#09090B] p-2 text-[#A1A1AA] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3">
                {(() => {
                  const stremioList = allAvailableSources.filter(
                    (s) => s.sourceCategory !== 'nuvio-plugin'
                  );
                  const nuvioList = allAvailableSources.filter(
                    (s) => s.sourceCategory === 'nuvio-plugin'
                  );
                  const renderBtn = (src: StreamSource) => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => handleSelectSource(src)}
                      className={`tv-focusable flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left text-xs sm:text-sm ${
                        activeSource?.id === src.id
                          ? 'bg-p9-accent text-white font-bold'
                          : 'bg-[#09090B] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <p className="truncate">{src.label}</p>
                        <p className="truncate text-[11px] opacity-80">
                          {src.pluginName || src.providerName}
                          {src.repositoryName ? ` • ${src.repositoryName}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-lg bg-black/35 px-2.5 py-1 text-[11px] font-bold">
                        {src.quality}
                      </span>
                    </button>
                  );
                  return (
                    <>
                      {stremioList.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                            Stremio JSON Add-ons ({stremioList.length})
                          </p>
                          <div className="space-y-1.5">{stremioList.map(renderBtn)}</div>
                        </div>
                      )}
                      {nuvioList.length > 0 && (
                        <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                            Sandboxed Nuvio Plugins ({nuvioList.length})
                          </p>
                          <div className="space-y-1.5">{nuvioList.map(renderBtn)}</div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {openPanel === 'party' && (
            <div className="space-y-3">
              {!watchParty ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                      Watch Party Theatre
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenPanel(null)}
                      className="rounded-lg p-1 text-[#A1A1AA] hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => hostWatchParty(media)}
                    className="tv-focusable w-full rounded-2xl bg-p9-accent py-3 text-sm font-bold text-white shadow-crimson-glow"
                  >
                    Host Watch Party for &ldquo;{media.title}&rdquo;
                  </button>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!partyRoomInput.trim()) return;
                      joinWatchParty(partyRoomInput.trim());
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={partyRoomInput}
                      onChange={(e) => setPartyRoomInput(e.target.value.toUpperCase())}
                      placeholder="Room code (e.g. P9-8421)"
                      className="tv-focusable flex-1 rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2.5 font-mono text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="tv-focusable rounded-xl border border-p9-accent bg-p9-crimson/60 px-4 py-2.5 text-xs font-bold text-white"
                    >
                      Join Room
                    </button>
                  </form>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-p9-accent px-2.5 py-0.5 text-[11px] font-black text-white">
                        {watchParty.roomCode}
                      </span>
                      <span className="text-xs font-semibold text-zinc-200">
                        {Math.max(1, watchParty.participants.length)} Watching
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(watchParty.roomCode).catch(() => undefined);
                          setPartyCopied(true);
                          setTimeout(() => setPartyCopied(false), 1800);
                        }}
                        className="tv-focusable inline-flex items-center gap-1 rounded-xl border border-white/15 bg-[#09090B] px-3 py-1.5 text-xs font-bold text-white"
                      >
                        {partyCopied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-p9-accent" />
                        )}
                        <span>{partyCopied ? 'Copied' : 'Copy Code'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenPanel(null)}
                        className="rounded-lg border border-white/10 bg-[#09090B] p-1.5 text-[#A1A1AA] hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-2xl border border-white/10 bg-[#09090B] p-3">
                    {watchParty.messages.map((m) => (
                      <div key={m.id} className="text-xs">
                        {m.system ? (
                          <span className="italic text-[#A1A1AA]">{m.text}</span>
                        ) : (
                          <>
                            <span className="font-bold text-p9-accent">{m.sender}: </span>
                            <span className="text-white">{m.reaction || m.text}</span>
                          </>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => sendWatchPartyReaction(emoji)}
                        className="tv-focusable flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#09090B] text-base"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!partyChatInput.trim()) return;
                      sendWatchPartyChat(partyChatInput.trim());
                      setPartyChatInput('');
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={partyChatInput}
                      onChange={(e) => setPartyChatInput(e.target.value)}
                      placeholder="Chat with party..."
                      className="tv-focusable flex-1 rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="tv-focusable inline-flex items-center gap-1.5 rounded-xl bg-p9-accent px-4 py-2 text-xs font-bold text-white"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* OPTION 2: Velvet Floating Theatre HUD (wrappers are pointer-events-none so empty taps pass cleanly to video!) */}
      <div
        className={`pointer-events-none fixed inset-0 z-30 flex flex-col justify-between transition-opacity duration-200 ${
          hudVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Top Bar */}
        <div className="pointer-events-none flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-black/85 via-black/35 to-transparent px-4 sm:px-7 pt-3 pb-6">
          <div
            onClick={(e) => e.stopPropagation()}
            className={`flex items-center gap-3 min-w-0 ${
              hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <button
              type="button"
              onClick={handleClose}
              className="tv-focusable player-dock-surface flex h-11 w-11 items-center justify-center rounded-2xl text-white hover:border-p9-accent"
              aria-label="Back from player"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h2 className="truncate text-sm sm:text-xl font-black tracking-tight text-white drop-shadow">
                {media.title}
                {seasonNumber && episodeNumber ? ` • S${seasonNumber}:E${episodeNumber}` : ''}
                {episodeTitle ? ` — ${episodeTitle}` : ''}
              </h2>
              <p className="text-[11px] font-semibold text-zinc-300">
                {activeSource?.providerName || 'Stream'} • {activeSource?.quality || 'Auto'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              showHudAndSchedule();
              setOpenPanel((p) => (p === 'party' ? null : 'party'));
            }}
            className={`tv-focusable inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs sm:text-sm font-bold ${
              hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
            } ${
              watchParty
                ? 'border-p9-accent bg-p9-crimson/85 text-white shadow-crimson-glow'
                : 'player-dock-surface text-white hover:border-p9-accent'
            }`}
          >
            <Users className="h-4 w-4 text-p9-accent" />
            <span>
              {watchParty
                ? `${watchParty.roomCode} • ${Math.max(1, watchParty.participants.length)} Watching`
                : 'Watch Party'}
            </span>
          </button>
        </div>

        {/* Center Transport Controls (automatically hidden while a drawer is open so mobile stays roomy!) */}
        {activeSource && !playbackError && !openPanel && (
          <div className="pointer-events-none flex items-center justify-center">
            <div
              onClick={(e) => e.stopPropagation()}
              className={`flex items-center justify-center gap-5 sm:gap-10 ${
                hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              <button
                type="button"
                onClick={() => seekBy(-10)}
                aria-label="Rewind 10 seconds"
                className="tv-focusable player-dock-surface flex h-16 w-20 sm:h-20 sm:w-24 flex-col items-center justify-center rounded-2xl text-white hover:border-p9-accent active:scale-95"
              >
                <RotateCcw className="h-6 w-6" />
                <span className="text-xs font-extrabold leading-none mt-1">-10s</span>
              </button>

              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="tv-focusable flex h-20 w-28 sm:h-24 sm:w-32 items-center justify-center rounded-3xl bg-p9-accent text-white shadow-crimson-glow hover:brightness-110 active:scale-95"
              >
                {isPlaying ? (
                  <Pause className="h-10 w-10 sm:h-11 sm:w-11 fill-current" />
                ) : (
                  <Play className="ml-1 h-10 w-10 sm:h-11 sm:w-11 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => seekBy(10)}
                aria-label="Forward 10 seconds"
                className="tv-focusable player-dock-surface flex h-16 w-20 sm:h-20 sm:w-24 flex-col items-center justify-center rounded-2xl text-white hover:border-p9-accent active:scale-95"
              >
                <RotateCw className="h-6 w-6" />
                <span className="text-xs font-extrabold leading-none mt-1">+10s</span>
              </button>
            </div>
          </div>
        )}

        {/* Bottom Seek Bar + Option 2 Velvet Floating Dock */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`bg-gradient-to-t from-black/95 via-black/70 to-transparent px-3 sm:px-7 pt-6 pb-3 sm:pb-5 space-y-2.5 ${
            hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          {activeSource && !playbackError && (
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={duration || 100}
                value={currentTime}
                onChange={(e) => {
                  showHudAndSchedule();
                  const next = Number(e.target.value);
                  setCurrentTime(next);
                  if (videoRef.current) videoRef.current.currentTime = next;
                  if (watchParty?.role === 'host') {
                    syncWatchPartyPlayback(isPlaying ? 'playing' : 'paused', next);
                  }
                }}
                aria-label="Seek timeline"
                className="tv-focusable h-2.5 flex-1 cursor-pointer accent-p9-accent"
              />
              <span className="shrink-0 text-xs sm:text-sm font-bold tabular-nums text-zinc-200">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>
          )}

          <div className="player-dock-surface flex items-center justify-between gap-2 rounded-3xl px-2.5 py-2 sm:px-4">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  showHudAndSchedule();
                  setOpenPanel((p) => (p === 'audio' ? null : 'audio'));
                }}
                className={`tv-focusable inline-flex shrink-0 min-h-[40px] items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs sm:text-sm font-bold ${
                  openPanel === 'audio'
                    ? 'border-p9-accent bg-p9-crimson/70 text-white'
                    : 'border-white/15 bg-[#09090B]/90 text-white hover:border-p9-accent/60'
                }`}
              >
                {muted ? (
                  <VolumeX className="h-4 w-4 text-p9-accent" />
                ) : (
                  <Volume2 className="h-4 w-4 text-p9-accent" />
                )}
                <span>Audio: {activeAudioLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  showHudAndSchedule();
                  setOpenPanel((p) => (p === 'subtitles' ? null : 'subtitles'));
                }}
                className={`tv-focusable inline-flex shrink-0 min-h-[40px] items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs sm:text-sm font-bold ${
                  openPanel === 'subtitles'
                    ? 'border-p9-accent bg-p9-crimson/70 text-white'
                    : 'border-white/15 bg-[#09090B]/90 text-white hover:border-p9-accent/60'
                }`}
              >
                <Captions className="h-4 w-4 text-p9-accent" />
                <span>Subtitles: {activeSubLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  showHudAndSchedule();
                  setOpenPanel((p) => (p === 'screen' ? null : 'screen'));
                }}
                className={`tv-focusable inline-flex shrink-0 min-h-[40px] items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs sm:text-sm font-bold ${
                  openPanel === 'screen'
                    ? 'border-p9-accent bg-p9-crimson/70 text-white'
                    : 'border-white/15 bg-[#09090B]/90 text-white hover:border-p9-accent/60'
                }`}
              >
                <Monitor className="h-4 w-4 text-p9-accent" />
                <span>
                  Screen: {fitMode === 'fill' ? 'Fill' : 'Fit'}
                  {screenScale !== 1 ? ` (${Math.round(screenScale * 100)}%)` : ''}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  showHudAndSchedule();
                  setOpenPanel((p) => (p === 'source' ? null : 'source'));
                }}
                className={`tv-focusable inline-flex shrink-0 min-h-[40px] items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs sm:text-sm font-bold ${
                  openPanel === 'source'
                    ? 'border-p9-accent bg-p9-crimson/70 text-white'
                    : 'border-white/15 bg-[#09090B]/90 text-white hover:border-p9-accent/60'
                }`}
              >
                <Layers className="h-4 w-4 text-p9-accent" />
                <span>
                  Source: {activeSource?.quality || 'Switch'} ({allAvailableSources.length})
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Toggle fullscreen"
              className="tv-focusable flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-[#09090B]/90 text-white hover:border-p9-accent"
            >
              {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

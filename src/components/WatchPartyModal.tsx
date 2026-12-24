import { useState } from 'react';
import {
  Check,
  Copy,
  LogOut,
  Radio,
  Send,
  Sparkles,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { MediaItem } from '../types';

interface WatchPartyModalProps {
  open: boolean;
  onClose: () => void;
  initialMedia?: MediaItem | null;
}

const QUICK_REACTIONS = ['❤️', '🔥', '😂', '👏', '🍿'];

export function WatchPartyModal({ open, onClose, initialMedia }: WatchPartyModalProps) {
  const {
    watchParty,
    hostWatchParty,
    joinWatchParty,
    leaveWatchParty,
    sendWatchPartyChat,
    sendWatchPartyReaction,
    openMediaDetails,
    pushToast,
  } = useApp();

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopyInvite = () => {
    if (!watchParty) return;
    const text = `Join my P9TV Watch Party!\nRoom Code: ${watchParty.roomCode}${
      watchParty.media ? `\nWatching: ${watchParty.media.title}` : ''
    }`;
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    pushToast({
      title: 'Watch Party Invite Copied',
      description: `Share room code ${watchParty.roomCode} with your friends.`,
      variant: 'success',
    });
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Watch Party Theatre"
    >
      <div className="glass-panel relative w-full max-w-2xl overflow-hidden rounded-3xl p-6 sm:p-7 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-p9-accent/40 bg-p9-crimson/40">
              <Users className="h-5 w-5 text-p9-accent" />
            </span>
            <div>
              <h2 className="text-xl font-black text-white">P9TV Watch Party</h2>
              <p className="text-xs text-[#A1A1AA]">
                Watch movies &amp; shows in real-time sync with live chat and reactions.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Watch Party"
            className="tv-focusable flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#09090B]/80 text-white hover:border-p9-accent"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!watchParty ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Host a Party Card */}
            <div className="glass-card rounded-2xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-p9-crimson/55 border border-p9-accent/40 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  <Sparkles className="h-3 w-3 text-p9-accent" />
                  Host Party
                </span>
                <h3 className="text-base font-extrabold text-white">
                  {initialMedia ? `Host "${initialMedia.title}"` : 'Start a Watch Party Room'}
                </h3>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  Creates a private room code you can share with friends across Android, Android TV,
                  and Windows. Your Play, Pause, and Seek sync to everyone.
                </p>
              </div>
              <button
                type="button"
                onClick={() => hostWatchParty(initialMedia || null)}
                className="tv-focusable flex w-full items-center justify-center gap-2 rounded-2xl bg-p9-accent py-3 text-sm font-bold text-white shadow-crimson-glow hover:brightness-110"
              >
                <Radio className="h-4 w-4" />
                <span>Create Watch Party</span>
              </button>
            </div>

            {/* Join a Room Card */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!joinCodeInput.trim()) return;
                joinWatchParty(joinCodeInput.trim());
              }}
              className="glass-card rounded-2xl p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#09090B]/70 px-2.5 py-0.5 text-[11px] font-bold text-[#A1A1AA]">
                  Join Friends
                </span>
                <h3 className="text-base font-extrabold text-white">Enter Room Code</h3>
                <p className="text-xs text-[#A1A1AA]">
                  Type your friend&apos;s room code (example: <span className="font-mono text-white">P9-8421</span>).
                </p>
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="P9-8421"
                  className="tv-focusable mt-2 w-full rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2.5 font-mono text-sm font-bold tracking-wider text-white placeholder:text-zinc-600"
                />
              </div>
              <button
                type="submit"
                disabled={!joinCodeInput.trim()}
                className="tv-focusable flex w-full items-center justify-center gap-2 rounded-2xl border border-p9-accent/60 bg-p9-crimson/60 py-3 text-sm font-bold text-white hover:bg-p9-accent disabled:opacity-40"
              >
                <Users className="h-4 w-4" />
                <span>Join Room</span>
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Active Room Status Header (Option 2 Theatre Pill Bar) */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-p9-accent/40 bg-p9-crimson/25 p-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-p9-accent px-2.5 py-0.5 text-[11px] font-black text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                    {watchParty.role === 'host' ? 'HOST PARTY' : 'LIVE VIEWER'}
                  </span>
                  <span className="font-mono text-base font-black tracking-wider text-white">
                    {watchParty.roomCode}
                  </span>
                  <span className="rounded-full border border-white/15 bg-[#09090B]/70 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-200">
                    {Math.max(1, watchParty.participants.length)} Watching
                  </span>
                </div>
                {watchParty.media ? (
                  <p className="text-xs text-zinc-200">
                    Synced Title: <strong className="text-white">{watchParty.media.title}</strong>
                  </p>
                ) : (
                  <p className="text-xs text-[#A1A1AA]">
                    Open any movie/show and press Watch to broadcast it to the room.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="tv-focusable inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#09090B]/80 px-3.5 py-2 text-xs font-bold text-white hover:border-p9-accent"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-p9-accent" />}
                  <span>{copied ? 'Copied Invite' : 'Copy Invite Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={leaveWatchParty}
                  className="tv-focusable inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-bold text-red-200 hover:bg-red-500/30"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Leave</span>
                </button>
              </div>
            </div>

            {watchParty.media && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#09090B]/80 px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-zinc-200">
                  <Video className="h-4 w-4 text-p9-accent" />
                  <span>
                    Synced to <strong>{watchParty.media.title}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openMediaDetails({
                      id: watchParty.media!.id,
                      mediaType: watchParty.media!.mediaType,
                      title: watchParty.media!.title,
                      overview: 'Synced Watch Party title.',
                      genres: [],
                      releaseYear: '2026',
                      rating: 8.5,
                      posterPath: watchParty.media!.posterPath,
                      backdropPath: watchParty.media!.backdropPath,
                    });
                  }}
                  className="tv-focusable rounded-xl bg-p9-accent px-3.5 py-1.5 text-xs font-bold text-white"
                >
                  Open &amp; Watch Together
                </button>
              </div>
            )}

            {/* Live Chat + Quick Reactions */}
            <div className="rounded-2xl border border-white/10 bg-[#09090B]/90 p-4 space-y-3">
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {watchParty.messages.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA]">
                    Party room ready. Say hello or drop a reaction while watching!
                  </p>
                ) : (
                  watchParty.messages.map((m) => (
                    <div key={m.id} className="text-xs">
                      {m.system ? (
                        <span className="text-[#A1A1AA] italic">{m.text}</span>
                      ) : (
                        <div className="flex items-baseline gap-2">
                          <span className="font-bold text-p9-accent">{m.sender}:</span>
                          <span className="text-white">{m.reaction || m.text}</span>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="flex items-center gap-2 border-t border-white/10 pt-3">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => sendWatchPartyReaction(emoji)}
                    className="tv-focusable flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#171116] text-base hover:border-p9-accent hover:scale-110"
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatInput.trim()) return;
                  sendWatchPartyChat(chatInput.trim());
                  setChatInput('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Send a message to the Watch Party..."
                  className="tv-focusable flex-1 rounded-xl border border-white/15 bg-[#171116] px-3.5 py-2 text-xs text-white placeholder:text-zinc-500"
                />
                <button
                  type="submit"
                  className="tv-focusable inline-flex items-center gap-1.5 rounded-xl bg-p9-accent px-4 py-2 text-xs font-bold text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

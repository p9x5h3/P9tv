import type { MediaItem, MediaType } from '../types';

export interface WatchPartyParticipant {
  id: string;
  name: string;
  role: 'host' | 'guest';
  lastSeen: number;
}

export interface WatchPartyChatMessage {
  id: string;
  sender: string;
  text?: string;
  reaction?: string;
  ts: number;
  system?: boolean;
}

export interface WatchPartyRoom {
  roomCode: string;
  role: 'host' | 'guest';
  participantId: string;
  displayName: string;
  media?: {
    id: number;
    mediaType: MediaType;
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
  };
  playbackState: 'playing' | 'paused';
  positionSeconds: number;
  participants: WatchPartyParticipant[];
  messages: WatchPartyChatMessage[];
  connected: boolean;
}

export interface WatchPartySignal {
  msgId: string;
  roomCode: string;
  senderId: string;
  senderName: string;
  role: 'host' | 'guest';
  kind: 'join' | 'sync' | 'chat' | 'reaction' | 'leave' | 'media';
  playbackState?: 'playing' | 'paused';
  positionSeconds?: number;
  text?: string;
  reaction?: string;
  media?: {
    id: number;
    mediaType: MediaType;
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
  };
  ts: number;
}

const PUBLIC_NTFY_BASE = 'https://ntfy.sh';

export function normalizeRoomCode(raw: string): string {
  const clean = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (!clean) return generateRoomCode();
  return clean.startsWith('P9-') ? clean : clean.length <= 4 ? `P9-${clean}` : clean;
}

export function generateRoomCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `P9-${num}`;
}

export function buildParticipantId(): string {
  return `wp-${Math.random().toString(36).slice(2, 10)}`;
}

export function getTopicName(roomCode: string): string {
  const safe = roomCode.replace(/[^A-Z0-9-]/gi, '').toLowerCase();
  return `p9tv-watchparty-v1-${safe}`;
}

export function toPartyMediaSummary(media?: MediaItem | null) {
  if (!media) return undefined;
  return {
    id: media.id,
    mediaType: media.mediaType,
    title: media.title,
    posterPath: media.posterPath,
    backdropPath: media.backdropPath,
  };
}

export async function publishWatchPartySignal(
  signal: WatchPartySignal,
  customServerUrl?: string
): Promise<void> {
  const payload = JSON.stringify(signal);

  // 1. Instant same-machine BroadcastChannel
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('p9tv-watchparty');
      bc.postMessage(signal);
      bc.close();
    }
  } catch {
    // ignore
  }

  // 2. Optional self-hosted server relay if user provided one
  const cleanCustom = (customServerUrl || '').trim().replace(/\/+$/, '');
  if (cleanCustom.startsWith('http://') || cleanCustom.startsWith('https://')) {
    fetch(`${cleanCustom}/api/party/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    }).catch(() => undefined);
  }

  // 3. Always-on HTTPS Public PubSub Relay (ntfy.sh) so friends across Android/TV/PC sync 24/7
  try {
    const topic = getTopicName(signal.roomCode);
    await fetch(`${PUBLIC_NTFY_BASE}/${topic}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: payload,
    });
  } catch {
    // silent fallback if user is completely offline
  }
}

export function subscribeWatchPartyRoom(
  roomCode: string,
  onSignal: (signal: WatchPartySignal) => void,
  onConnectionChange?: (connected: boolean) => void
): () => void {
  const seenMsgIds = new Set<string>();
  const deliver = (raw: unknown) => {
    try {
      const parsed =
        typeof raw === 'string' ? (JSON.parse(raw) as WatchPartySignal) : (raw as WatchPartySignal);
      if (!parsed || !parsed.msgId || parsed.roomCode !== roomCode) return;
      if (seenMsgIds.has(parsed.msgId)) return;
      seenMsgIds.add(parsed.msgId);
      if (seenMsgIds.size > 200) {
        const first = seenMsgIds.values().next().value;
        if (first) seenMsgIds.delete(first);
      }
      onSignal(parsed);
    } catch {
      // ignore malformed signal
    }
  };

  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('p9tv-watchparty');
      bc.onmessage = (evt) => deliver(evt.data);
    }
  } catch {
    bc = null;
  }

  let es: EventSource | null = null;
  try {
    const topic = getTopicName(roomCode);
    es = new EventSource(`${PUBLIC_NTFY_BASE}/${topic}/sse?since=5m`);
    es.onopen = () => {
      onConnectionChange?.(true);
    };
    es.onmessage = (evt) => {
      onConnectionChange?.(true);
      try {
        const envelope = JSON.parse(evt.data) as { event?: string; message?: string };
        if (envelope.event === 'message' && envelope.message) {
          deliver(envelope.message);
        }
      } catch {
        // ignore ping frames
      }
    };
    es.onerror = () => {
      onConnectionChange?.(false);
    };
  } catch {
    onConnectionChange?.(false);
  }

  return () => {
    if (bc) {
      try {
        bc.close();
      } catch {
        // ignore
      }
    }
    if (es) {
      try {
        es.close();
      } catch {
        // ignore
      }
    }
  };
}

import { Capacitor } from '@capacitor/core';
import type { Account } from '../types';

interface DesktopHttpBridge {
  httpRequest?: (opts: {
    url: string;
    method: string;
    body?: string;
  }) => Promise<{ status: number; body: string }>;
}

interface CapacitorHttpBridge {
  httpRequest?: (opts: {
    url: string;
    method: string;
    body?: string;
  }) => Promise<{ status: number; body: string }>;
}

const SYNC_SERVER_STORAGE_KEY = 'p9tv_sync_server_url';

export function getSavedSyncServerUrl(): string {
  try {
    const saved = localStorage.getItem(SYNC_SERVER_STORAGE_KEY)?.trim();
    if (saved) return saved.replace(/\/+$/, '');
  } catch {
    // ignore
  }
  return '';
}

export function setSavedSyncServerUrl(url: string): void {
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (clean) {
      localStorage.setItem(SYNC_SERVER_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(SYNC_SERVER_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

function getSyncCandidates(customUrl?: string): string[] {
  const configured = (customUrl || getSavedSyncServerUrl()).trim().replace(/\/+$/, '');
  if (!configured) return [];
  return [configured];
}

async function rawHttpJson<T>(
  url: string,
  method: 'GET' | 'POST' | 'PUT',
  payload?: unknown
): Promise<{ status: number; data: T | null }> {
  const body = payload !== undefined ? JSON.stringify(payload) : undefined;

  const desktop = (window as unknown as { p9tvDesktop?: DesktopHttpBridge }).p9tvDesktop;
  if (desktop?.httpRequest) {
    const res = await desktop.httpRequest({ url, method, body });
    return {
      status: res.status,
      data: res.body ? (JSON.parse(res.body) as T) : null,
    };
  }

  const capPlugin = (Capacitor as unknown as { Plugins?: { P9Updater?: CapacitorHttpBridge } })
    .Plugins?.P9Updater;
  if (Capacitor.isNativePlatform() && capPlugin?.httpRequest) {
    const res = await capPlugin.httpRequest({ url, method, body });
    return {
      status: res.status,
      data: res.body ? (JSON.parse(res.body) as T) : null,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body,
      signal: controller.signal,
    });
    const text = await res.text();
    return {
      status: res.status,
      data: text ? (JSON.parse(text) as T) : null,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function requestWithFallback<T extends { ok?: boolean; error?: string }>(
  path: string,
  method: 'GET' | 'POST' | 'PUT',
  payload?: unknown,
  customServerUrl?: string
): Promise<{ reachable: boolean; serverUrl?: string; status: number; data: T | null }> {
  const candidates = getSyncCandidates(customServerUrl);
  for (const base of candidates) {
    try {
      const res = await rawHttpJson<T>(`${base}${path}`, method, payload);
      return {
        reachable: true,
        serverUrl: base,
        status: res.status,
        data: res.data,
      };
    } catch {
      // ignore unreachable sync endpoint
    }
  }
  return { reachable: false, status: 0, data: null };
}

export async function syncSignUpOnServer(
  account: Account,
  allowMigrate = false,
  customServerUrl?: string
): Promise<{
  ok: boolean;
  reachable: boolean;
  serverUrl?: string;
  account?: Account;
  error?: string;
}> {
  const res = await requestWithFallback<{ ok: boolean; account?: Account; error?: string }>(
    '/api/auth/signup',
    'POST',
    { account, allowMigrate },
    customServerUrl
  );
  if (!res.reachable) {
    return { ok: false, reachable: false, error: 'Sync server not configured or offline.' };
  }
  if (res.data?.ok && res.data.account) {
    setSavedSyncServerUrl(res.serverUrl || '');
    return { ok: true, reachable: true, serverUrl: res.serverUrl, account: res.data.account };
  }
  return {
    ok: false,
    reachable: true,
    serverUrl: res.serverUrl,
    error: res.data?.error || `Server error (${res.status})`,
  };
}

export async function syncLoginOnServer(
  identifier: string,
  password: string,
  customServerUrl?: string
): Promise<{
  ok: boolean;
  reachable: boolean;
  status: number;
  serverUrl?: string;
  account?: Account;
  error?: string;
}> {
  const res = await requestWithFallback<{ ok: boolean; account?: Account; error?: string }>(
    '/api/auth/login',
    'POST',
    { identifier, password },
    customServerUrl
  );
  if (!res.reachable) {
    return { ok: false, reachable: false, status: 0, error: 'Sync server not configured or offline.' };
  }
  if (res.data?.ok && res.data.account) {
    setSavedSyncServerUrl(res.serverUrl || '');
    return {
      ok: true,
      reachable: true,
      status: res.status,
      serverUrl: res.serverUrl,
      account: res.data.account,
    };
  }
  return {
    ok: false,
    reachable: true,
    status: res.status,
    serverUrl: res.serverUrl,
    error: res.data?.error || 'Sign in failed on sync server.',
  };
}

export async function pushAccountToServer(
  account: Account,
  customServerUrl?: string
): Promise<{ ok: boolean; reachable: boolean; serverUrl?: string; error?: string }> {
  const res = await requestWithFallback<{ ok: boolean; account?: Account; error?: string }>(
    '/api/account/sync',
    'PUT',
    { account },
    customServerUrl
  );
  if (!res.reachable) {
    return { ok: false, reachable: false, error: 'Sync server not configured or offline.' };
  }
  if (res.data?.ok) {
    return { ok: true, reachable: true, serverUrl: res.serverUrl };
  }
  return {
    ok: false,
    reachable: true,
    serverUrl: res.serverUrl,
    error: res.data?.error || `Sync failed (${res.status})`,
  };
}

export async function pullAccountFromServer(
  account: Account,
  customServerUrl?: string
): Promise<{
  ok: boolean;
  reachable: boolean;
  serverUrl?: string;
  account?: Account;
  error?: string;
}> {
  const res = await requestWithFallback<{ ok: boolean; account?: Account; error?: string }>(
    '/api/account/pull',
    'POST',
    { email: account.email, passwordHash: account.passwordHash },
    customServerUrl
  );
  if (!res.reachable) {
    return { ok: false, reachable: false, error: 'Sync server not configured or offline.' };
  }
  if (res.data?.ok && res.data.account) {
    return { ok: true, reachable: true, serverUrl: res.serverUrl, account: res.data.account };
  }
  return {
    ok: false,
    reachable: true,
    serverUrl: res.serverUrl,
    error: res.data?.error || `Pull failed (${res.status})`,
  };
}

export async function syncUpdateCredentialsOnServer(
  payload: {
    accountId: string;
    currentEmail: string;
    newEmail: string;
    newUsername: string;
    newHandle?: string;
    password: string;
  },
  customServerUrl?: string
): Promise<{
  ok: boolean;
  reachable: boolean;
  status: number;
  serverUrl?: string;
  account?: Account;
  error?: string;
}> {
  const res = await requestWithFallback<{ ok: boolean; account?: Account; error?: string }>(
    '/api/account/update-credentials',
    'POST',
    payload,
    customServerUrl
  );
  if (!res.reachable) {
    return { ok: false, reachable: false, status: 0, error: 'Sync server not configured or offline.' };
  }
  if (res.data?.ok && res.data.account) {
    return {
      ok: true,
      reachable: true,
      status: res.status,
      serverUrl: res.serverUrl,
      account: res.data.account,
    };
  }
  return {
    ok: false,
    reachable: true,
    status: res.status,
    serverUrl: res.serverUrl,
    error: res.data?.error || `Update failed (${res.status})`,
  };
}

export async function syncDeleteAccountOnServer(
  payload: { accountId: string; email: string; password: string },
  customServerUrl?: string
): Promise<{
  ok: boolean;
  reachable: boolean;
  status: number;
  error?: string;
}> {
  const res = await requestWithFallback<{ ok: boolean; error?: string }>(
    '/api/account/delete',
    'POST',
    payload,
    customServerUrl
  );
  if (!res.reachable) {
    return { ok: false, reachable: false, status: 0, error: 'Sync server not configured or offline.' };
  }
  if (res.data?.ok) {
    return { ok: true, reachable: true, status: res.status };
  }
  return {
    ok: false,
    reachable: true,
    status: res.status,
    error: res.data?.error || `Delete failed (${res.status})`,
  };
}

import { FRAME_BOOTSTRAP_CODE, GUEST_SHIMS_CODE } from './generated/guestAssets';
import type { SandboxHttpRequest } from './quickjsGuestEngine';
import {
  PLUGIN_EXEC_TIMEOUT_MS,
  PLUGIN_MAX_REQUESTS_PER_CALL,
  PLUGIN_MAX_SCRIPT_BYTES,
  PLUGIN_MEMORY_LIMIT_BYTES,
} from '../services/pluginProxyPolicy';
import { executeHardenedPluginHttp } from '../services/pluginProxy';

let cachedWasmBytes: ArrayBuffer | null = null;

async function loadQuickJsWasmBytes(): Promise<ArrayBuffer> {
  if (cachedWasmBytes) return cachedWasmBytes;

  if (typeof window !== 'undefined') {
    const desktop = (
      window as unknown as {
        p9tvDesktop?: { getSandboxWasm?: () => Promise<Uint8Array | ArrayBuffer> };
      }
    ).p9tvDesktop;
    if (desktop?.getSandboxWasm) {
      const raw = await desktop.getSandboxWasm();
      const copy = new Uint8Array(raw instanceof ArrayBuffer ? new Uint8Array(raw) : raw);
      cachedWasmBytes = copy.buffer;
      return cachedWasmBytes;
    }
  }

  const res = await fetch('./sandbox/quickjs.wasm', { credentials: 'omit' });
  if (!res.ok) {
    throw new Error(`Failed to load QuickJS sandbox WASM (${res.status}).`);
  }
  cachedWasmBytes = await res.arrayBuffer();
  return cachedWasmBytes;
}

/**
 * Verifies that an opaque-origin `<iframe sandbox="allow-scripts">` boundary is valid
 * and fails closed if `allow-same-origin` is ever present or DOM is unavailable.
 */
export function buildOpaqueSandboxHtml(frameCode: string): string {
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'wasm-unsafe-eval\'; connect-src \'none\'; img-src \'none\'; style-src \'none\'; frame-src \'none\'; object-src \'none\';" />',
    '</head><body><script>',
    frameCode.replace(/<\/script/gi, '<\\/script'),
    '</script></body></html>',
  ].join('');
}

export interface RunNuvioSandboxParams {
  code: string;
  tmdbId: string;
  mediaType: 'movie' | 'tv';
  season?: number | null;
  episode?: number | null;
  maxRequests?: number;
  execTimeoutMs?: number;
  memoryLimitBytes?: number;
}

/**
 * Runs a single CommonJS Nuvio provider inside a fresh Double-Isolated sandbox:
 * Layer 1: Opaque-origin `<iframe sandbox="allow-scripts">` (NO `allow-same-origin`, `connect-src 'none'`)
 * Layer 2: QuickJS WASM VM with memory cap (32 MiB), stack limit (512 KiB), CPU interrupt deadline,
 *          and HTTPS-only SSRF-hardened host proxy bridge.
 */
export async function runNuvioProviderInSandbox(
  params: RunNuvioSandboxParams
): Promise<{ streams: Array<Record<string, unknown>>; error?: string }> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    // Fail closed if opaque browser iframe isolation cannot be established
    return {
      streams: [],
      error: 'Sandbox blocked: Opaque iframe boundary unavailable in this environment.',
    };
  }

  if (!params.code || params.code.length > PLUGIN_MAX_SCRIPT_BYTES) {
    return {
      streams: [],
      error: `Blocked: Provider script exceeds ${Math.round(PLUGIN_MAX_SCRIPT_BYTES / 1024)} KiB limit.`,
    };
  }

  const wasmBytes = await loadQuickJsWasmBytes();
  const timeoutMs = params.execTimeoutMs ?? PLUGIN_EXEC_TIMEOUT_MS;
  const maxRequests = params.maxRequests ?? PLUGIN_MAX_REQUESTS_PER_CALL;
  const memoryLimitBytes = params.memoryLimitBytes ?? PLUGIN_MEMORY_LIMIT_BYTES;
  const requestId = `p9qjs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  iframe.style.display = 'none';
  iframe.setAttribute('aria-hidden', 'true');

  // Strict invariant: fail closed if allow-same-origin ever appears on sandbox token list
  if (!iframe.sandbox.contains('allow-scripts') || iframe.sandbox.contains('allow-same-origin')) {
    return {
      streams: [],
      error: 'Security invariant failed: Opaque iframe sandbox misconfigured.',
    };
  }

  iframe.srcdoc = buildOpaqueSandboxHtml(FRAME_BOOTSTRAP_CODE);

  return new Promise<{ streams: Array<Record<string, unknown>>; error?: string }>((resolve) => {
    let settled = false;
    let started = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(hardTimer);
      iframe.remove();
    };

    const finish = (res: { streams: Array<Record<string, unknown>>; error?: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(res);
    };

    const hardTimer = window.setTimeout(() => {
      finish({ streams: [], error: `Sandbox timed out after ${timeoutMs}ms.` });
    }, timeoutMs + 2500);

    const onMessage = (event: MessageEvent<unknown>) => {
      if (settled) return;
      if (event.source !== iframe.contentWindow) return;

      const data = event.data as {
        type?: string;
        requestId?: string;
        httpId?: string;
        req?: SandboxHttpRequest;
        streams?: Array<Record<string, unknown>>;
        error?: string;
      } | null;

      if (!data || typeof data !== 'object') return;

      if (data.type === 'sandbox-ready' && !started) {
        started = true;
        // Clone ArrayBuffer so cachedWasmBytes remains usable across invocations
        const wasmCopy = wasmBytes.slice(0);
        iframe.contentWindow?.postMessage(
          {
            type: 'run-provider',
            requestId,
            wasmBytes: wasmCopy,
            shimsCode: GUEST_SHIMS_CODE,
            code: params.code,
            tmdbId: params.tmdbId,
            mediaType: params.mediaType,
            season: params.season ?? null,
            episode: params.episode ?? null,
            maxRequests,
            execTimeoutMs: timeoutMs,
            memoryLimitBytes,
          },
          '*',
          [wasmCopy]
        );
        return;
      }

      if (data.requestId !== requestId) return;

      if (data.type === 'http-request' && data.httpId && data.req) {
        const httpId = data.httpId;
        void executeHardenedPluginHttp(data.req).then((response) => {
          if (settled || !iframe.contentWindow) return;
          iframe.contentWindow.postMessage(
            {
              type: 'http-response',
              httpId,
              response,
            },
            '*'
          );
        });
        return;
      }

      if (data.type === 'provider-result') {
        const rows = Array.isArray(data.streams) ? data.streams : [];
        finish({ streams: rows, error: data.error });
      }
    };

    window.addEventListener('message', onMessage);
    document.body.appendChild(iframe);
  });
}

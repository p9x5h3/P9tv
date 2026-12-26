import { Capacitor } from '@capacitor/core';
import type { SandboxHttpRequest, SandboxHttpResponse } from '../sandbox/quickjsGuestEngine';
import {
  PLUGIN_HTTP_TIMEOUT_MS,
  PLUGIN_MAX_RESPONSE_BYTES,
  sanitizePluginRequestHeaders,
  validatePluginProxyUrl,
} from './pluginProxyPolicy';

/**
 * Executes an outbound HTTP request on behalf of a sandboxed Nuvio plugin.
 * Enforces HTTPS-only, SSRF IP/DNS blocking (native on Electron & Android), auth host protection,
 * header sanitization, timeouts, and 2 MiB max response size.
 */
export async function executeHardenedPluginHttp(
  req: SandboxHttpRequest
): Promise<SandboxHttpResponse> {
  const checkedUrl = validatePluginProxyUrl(req.url);
  if (!checkedUrl.ok) {
    return {
      ok: false,
      status: 0,
      statusText: '',
      url: String(req.url || ''),
      headers: {},
      body: '',
      error: checkedUrl.error,
    };
  }

  const rawMethod = String(req.method || 'GET').toUpperCase();
  const method = rawMethod === 'POST' || rawMethod === 'HEAD' ? rawMethod : 'GET';
  const cleanHeaders = sanitizePluginRequestHeaders(req.headers);
  const bodyStr = method === 'POST' && typeof req.body === 'string' ? req.body.slice(0, 65_536) : undefined;

  if (typeof window !== 'undefined') {
    const desktop = (
      window as unknown as {
        p9tvDesktop?: {
          pluginHttpRequest?: (opts: {
            url: string;
            method: string;
            headers: Record<string, string>;
            body?: string;
          }) => Promise<SandboxHttpResponse>;
        };
      }
    ).p9tvDesktop;

    if (desktop?.pluginHttpRequest) {
      try {
        const res = await desktop.pluginHttpRequest({
          url: checkedUrl.url,
          method,
          headers: cleanHeaders,
          body: bodyStr,
        });
        if (res.body && res.body.length > PLUGIN_MAX_RESPONSE_BYTES) {
          return {
            ok: false,
            status: 0,
            statusText: '',
            url: checkedUrl.url,
            headers: {},
            body: '',
            error: 'Blocked: Response exceeded 2 MiB safety limit.',
          };
        }
        return res;
      } catch (err) {
        return {
          ok: false,
          status: 0,
          statusText: '',
          url: checkedUrl.url,
          headers: {},
          body: '',
          error: err instanceof Error ? err.message : 'Desktop SSRF proxy rejected request.',
        };
      }
    }

    const capPlugin = (
      Capacitor as unknown as {
        Plugins?: {
          P9Updater?: {
            pluginHttpRequest?: (opts: {
              url: string;
              method: string;
              headers: Record<string, string>;
              body?: string;
            }) => Promise<SandboxHttpResponse>;
          };
        };
      }
    ).Plugins?.P9Updater;

    if (Capacitor.isNativePlatform() && capPlugin?.pluginHttpRequest) {
      try {
        const res = await capPlugin.pluginHttpRequest({
          url: checkedUrl.url,
          method,
          headers: cleanHeaders,
          body: bodyStr,
        });
        if (res.body && res.body.length > PLUGIN_MAX_RESPONSE_BYTES) {
          return {
            ok: false,
            status: 0,
            statusText: '',
            url: checkedUrl.url,
            headers: {},
            body: '',
            error: 'Blocked: Response exceeded 2 MiB safety limit.',
          };
        }
        return res;
      } catch (err) {
        return {
          ok: false,
          status: 0,
          statusText: '',
          url: checkedUrl.url,
          headers: {},
          body: '',
          error: err instanceof Error ? err.message : 'Android SSRF proxy rejected request.',
        };
      }
    }
  }

  // Browser / PWA fallback: fail closed on unvalidated redirects, strip credentials & referrer
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PLUGIN_HTTP_TIMEOUT_MS);
    const res = await fetch(checkedUrl.url, {
      method,
      headers: cleanHeaders,
      body: bodyStr,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: controller.signal,
    });
    clearTimeout(timer);

    const contentLen = Number(res.headers.get('content-length') || 0);
    if (contentLen > PLUGIN_MAX_RESPONSE_BYTES) {
      return {
        ok: false,
        status: 0,
        statusText: '',
        url: checkedUrl.url,
        headers: {},
        body: '',
        error: `Blocked: Content-Length ${contentLen} exceeds 2 MiB limit.`,
      };
    }

    if (res.url) {
      const finalCheck = validatePluginProxyUrl(res.url);
      if (!finalCheck.ok) {
        return {
          ok: false,
          status: 0,
          statusText: '',
          url: checkedUrl.url,
          headers: {},
          body: '',
          error: finalCheck.error,
        };
      }
    }

    const rawText = await res.text();
    if (rawText.length > PLUGIN_MAX_RESPONSE_BYTES) {
      return {
        ok: false,
        status: 0,
        statusText: '',
        url: checkedUrl.url,
        headers: {},
        body: '',
        error: 'Blocked: Response body exceeded 2 MiB limit.',
      };
    }

    const headersOut: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      if (k.toLowerCase() !== 'set-cookie') {
        headersOut[k.toLowerCase()] = v;
      }
    });

    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      url: res.url || checkedUrl.url,
      headers: headersOut,
      body: rawText,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      statusText: '',
      url: checkedUrl.url,
      headers: {},
      body: '',
      error: err instanceof Error ? err.message : 'Browser plugin fetch failed.',
    };
  }
}

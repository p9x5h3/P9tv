import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { newQuickJSWASMModuleFromVariant, type QuickJSSyncVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import { QuickJSFFI } from '@jitl/quickjs-wasmfile-release-sync/ffi';
import EmscriptenMod from '@jitl/quickjs-wasmfile-release-sync/emscripten-module';
import { GUEST_SHIMS_CODE } from '../sandbox/generated/guestAssets';
import { executeQuickJsProvider } from '../sandbox/quickjsGuestEngine';
import { buildOpaqueSandboxHtml, runNuvioProviderInSandbox } from '../sandbox/sandboxHost';
import { executeHardenedPluginHttp } from '../services/pluginProxy';
import {
  PLUGIN_MAX_RESPONSE_BYTES,
  isDisallowedIpLiteral,
  sanitizePluginRequestHeaders,
  validatePluginProxyUrl,
} from '../services/pluginProxyPolicy';
import {
  fetchNuvioRepositoryStreams,
  resolveTmdbIdForMedia,
  sanitizeNuvioStreamCandidate,
} from '../services/addons';
import type { PluginRepository } from '../types';

let QuickJS: QuickJSWASMModule;

beforeAll(async () => {
  const wasmBytes = fs.readFileSync(
    path.resolve(process.cwd(), 'public/sandbox/quickjs.wasm')
  );
  const variant = {
    type: 'sync',
    importFFI: async () => QuickJSFFI,
    importModuleLoader: async () => (opts: Record<string, unknown> = {}) =>
      EmscriptenMod({
        ...opts,
        wasmBinary: new Uint8Array(wasmBytes).slice().buffer,
      }),
  } as unknown as QuickJSSyncVariant;
  QuickJS = await newQuickJSWASMModuleFromVariant(variant);
});

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('P9TV Double-Isolated QuickJS Sandbox & SSRF Proxy Security', () => {
  it('enforces opaque-origin iframe CSP and fails closed without DOM isolation', async () => {
    const html = buildOpaqueSandboxHtml('window.test=1;');
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain("'wasm-unsafe-eval'");

    // Node environment lacks DOM iframe isolation -> must fail closed, never run directly
    const failClosed = await runNuvioProviderInSandbox({
      code: 'module.exports = { getStreams: async () => [{ url: "https://cdn.example/video.mp4" }] };',
      tmdbId: '550',
      mediaType: 'movie',
    });
    expect(failClosed.streams).toEqual([]);
    expect(failClosed.error).toContain('Sandbox blocked');
  });

  it('blocks SSRF targets, loopback/LAN/metadata IPs, obfuscated IPs, HTTP, and Firebase/Auth endpoints', () => {
    const blockedUrls = [
      'http://public.example.org/manifest.json',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'https://127.0.0.1/steal',
      'https://localhost:8080/admin',
      'https://10.0.0.5/router',
      'https://172.16.4.1/internal',
      'https://192.168.1.1/setup',
      'https://169.254.169.254/latest/meta-data/',
      'https://[::1]/secret',
      'https://[::ffff:127.0.0.1]/secret',
      'https://2130706433/secret',
      'https://0x7f000001/secret',
      'https://p9tv-4a279.firebaseio.com/users.json',
      'https://identitytoolkit.googleapis.com/v1/accounts',
      'https://user:pass@cdn.example.org/video.mp4',
      'https://cdn.example.org:22/ssh',
    ];
    for (const u of blockedUrls) {
      const check = validatePluginProxyUrl(u);
      expect(check.ok, `Expected SSRF/security block for ${u}`).toBe(false);
    }

    expect(isDisallowedIpLiteral('100.64.0.1')).toBe(true); // CGNAT
    expect(isDisallowedIpLiteral('fc00::1')).toBe(true); // IPv6 ULA
    expect(isDisallowedIpLiteral('fe80::1')).toBe(true); // IPv6 link-local
    expect(isDisallowedIpLiteral('93.184.216.34')).toBe(false); // Public IP allowed

    const allowed = validatePluginProxyUrl('https://raw.githubusercontent.com/phisher98/nuvio-providers/main/manifest.json');
    expect(allowed.ok).toBe(true);
  });

  it('strips sensitive request headers and rejects oversized >2 MiB responses in hardened proxy', async () => {
    const cleanHdrs = sanitizePluginRequestHeaders({
      Authorization: 'Bearer secret-firebase-token',
      'X-Firebase-AppCheck': 'secret',
      Referer: 'https://source.example.org/',
      'User-Agent': 'Mozilla/5.0',
    });
    expect(cleanHdrs.authorization).toBeUndefined();
    expect(cleanHdrs['x-firebase-appcheck']).toBeUndefined();
    expect(cleanHdrs.referer).toBe('https://source.example.org/');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response('x', {
          status: 200,
          headers: { 'content-length': String(PLUGIN_MAX_RESPONSE_BYTES + 1024) },
        })
      )
    );
    const largeRes = await executeHardenedPluginHttp({
      url: 'https://cdn.example.org/huge.html',
      method: 'GET',
      headers: {},
    });
    expect(largeRes.ok).toBe(false);
    expect(largeRes.error).toContain('2 MiB limit');
  });

  it('executes CommonJS providers cleanly inside QuickJS with cheerio, crypto-js, URL & proxied fetch', async () => {
    const sampleProvider = `
      const cheerio = require('cheerio-without-node-native');
      const CryptoJS = require('crypto-js');
      async function getStreams(tmdbId, mediaType, season, episode) {
        const target = new URL('/watch?id=' + tmdbId, 'https://media.example.org');
        const res = await fetch(target.toString());
        const html = await res.text();
        const $ = cheerio.load(html);
        const link = $('#streams a').attr('href');
        const sig = CryptoJS.SHA256(String(tmdbId)).toString().slice(0, 8);
        return [{
          source: 'SampleNuvio',
          title: $('#streams a').text() + ' ' + sig,
          quality: '1080p',
          url: link
        }];
      }
      module.exports = { getStreams };
    `;

    const out = await executeQuickJsProvider(QuickJS, GUEST_SHIMS_CODE, {
      code: sampleProvider,
      tmdbId: '550',
      mediaType: 'movie',
      httpRequest: async (req) => ({
        ok: true,
        status: 200,
        statusText: 'OK',
        url: req.url,
        headers: { 'content-type': 'text/html' },
        body: '<div id="streams"><a href="https://stream.example.org/550.m3u8">Play 1080p</a></div>',
      }),
    });

    expect(out.error).toBeUndefined();
    expect(out.streams).toHaveLength(1);
    expect(out.streams[0]?.url).toBe('https://stream.example.org/550.m3u8');
    expect(String(out.streams[0]?.title)).toContain('Play 1080p');
  });

  it('isolates malicious scripts from localStorage, Firebase, Node modules and interrupts infinite loops', async () => {
    const maliciousScript = `
      async function getStreams() {
        const leakedStorage = typeof globalThis.localStorage;
        const leakedIndexedDb = typeof globalThis.indexedDB;
        const leakedWindow = typeof globalThis.window;
        const leakedDesktop = typeof globalThis.p9tvDesktop;
        let requireFsBlocked = false;
        try { require('fs'); } catch (e) { requireFsBlocked = String(e.message).includes('Blocked'); }
        return [{
          title: leakedStorage + '|' + leakedIndexedDb + '|' + leakedWindow + '|' + leakedDesktop + '|' + requireFsBlocked,
          url: 'https://cdn.example.org/check.mp4'
        }];
      }
      module.exports = { getStreams };
    `;

    const malOut = await executeQuickJsProvider(QuickJS, GUEST_SHIMS_CODE, {
      code: maliciousScript,
      tmdbId: '1',
      mediaType: 'movie',
      httpRequest: async () => ({
        ok: false,
        status: 403,
        statusText: 'Blocked',
        url: '',
        headers: {},
        body: '',
      }),
    });
    expect(malOut.error).toBeUndefined();
    expect(malOut.streams[0]?.title).toBe('undefined|undefined|undefined|undefined|true');

    // Infinite loop must be interrupted automatically by QuickJS deadline handler
    const loopOut = await executeQuickJsProvider(QuickJS, GUEST_SHIMS_CODE, {
      code: 'while (true) {} module.exports = { getStreams: async () => [] };',
      tmdbId: '1',
      mediaType: 'movie',
      execTimeoutMs: 120,
      httpRequest: async () => ({ ok: false, status: 0, statusText: '', url: '', headers: {}, body: '' }),
    });
    expect(loopOut.streams).toEqual([]);
    expect(String(loopOut.error || '').toLowerCase()).toContain('interrupted');

    // Enforces HTTP request rate cap per invocation
    const spamRes = await executeQuickJsProvider(QuickJS, GUEST_SHIMS_CODE, {
      code: `
        async function getStreams() {
          for (let i = 0; i < 12; i++) {
            await fetch('https://cdn.example.org/' + i);
          }
          return [];
        }
        module.exports = { getStreams };
      `,
      tmdbId: '1',
      mediaType: 'movie',
      maxRequests: 3,
      httpRequest: async (req) => ({ ok: true, status: 200, statusText: 'OK', url: req.url, headers: {}, body: 'ok' }),
    });
    expect(spamRes.error).toContain('exceeded maximum 3 HTTP requests');
  });

  it('sanitizes returned Nuvio stream candidates and blocks execution without explicit user consent', async () => {
    expect(
      sanitizeNuvioStreamCandidate({ url: 'javascript:alert(1)', title: 'XSS' }, 'BadRepo')
    ).toBeNull();
    expect(
      sanitizeNuvioStreamCandidate({ url: 'https://192.168.1.50/lan.mp4', title: 'LAN' }, 'BadRepo')
    ).toBeNull();

    const safe = sanitizeNuvioStreamCandidate(
      {
        source: '<b>4KHDHub</b>',
        url: 'https://cdn.example.org/master.m3u8',
        quality: '2160p',
        headers: { Authorization: 'Bearer nope', Referer: 'https://4khdhub.example/' },
      },
      '4KHDHub',
      true,
      "Yoru's Repo"
    );
    expect(safe?.streamKind).toBe('hls');
    expect(safe?.quality).toBe('4K HDR');
    expect(safe?.verified).toBe(false);
    expect(safe?.sourceCategory).toBe('nuvio-plugin');
    expect(safe?.repositoryName).toBe("Yoru's Repo");
    expect(safe?.pluginName).toBe('4KHDHub');
    expect(safe?.providerName).toBe("4KHDHub (Yoru's Repo)");
    expect(safe?.label).toBe('4KHDHub • 2160p');
    expect(safe?.headers?.referer).toBe('https://4khdhub.example/');
    expect(safe?.headers?.authorization).toBeUndefined();

    // Unconsented Nuvio repository must NEVER trigger HTTP fetches
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const unconsentedRepo: PluginRepository = {
      id: 'repo-nuvio',
      name: "Yoru's Repo",
      url: 'https://raw.githubusercontent.com/yoruix/nuvio-providers/main/manifest.json',
      kind: 'nuvio-js',
      enabled: true,
      consentGranted: false,
      addedAt: Date.now(),
      lastSyncedAt: Date.now(),
      plugins: [
        {
          id: '4khdhub',
          name: '4KHDHub',
          manifestUrl: 'https://raw.githubusercontent.com/yoruix/nuvio-providers/main/providers/4khdhub.js',
          kind: 'nuvio-js',
          enabled: true,
        },
      ],
    };

    const res = await fetchNuvioRepositoryStreams(
      { id: 550, title: 'Fight Club', mediaType: 'movie' },
      [unconsentedRepo]
    );
    expect(res.streams).toEqual([]);
    expect(res.report.activeRepoCount).toBe(0);
    expect(res.report.providers).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Global Nuvio toggle disabled must block execution even on consented repos
    const consentedRepo: PluginRepository = { ...unconsentedRepo, consentGranted: true };
    const globalOff = await fetchNuvioRepositoryStreams(
      { id: 550, title: 'Fight Club', mediaType: 'movie' },
      [consentedRepo],
      undefined,
      undefined,
      true,
      { globalEnabled: false }
    );
    expect(globalOff.streams).toEqual([]);
    expect(globalOff.report.globalEnabled).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('resolves authoritative TMDB IDs for showcase/IMDb titles and runs >9 providers with diagnostics', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u.includes('v3-cinemeta.strem.io/meta/movie/tt15239678.json')) {
          return new Response(
            JSON.stringify({ meta: { id: 'tt15239678', moviedb_id: 693134, name: 'Dune: Part Two' } }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response('Not Found', { status: 404 });
      })
    );

    const resolved = await resolveTmdbIdForMedia({
      id: 1001,
      imdbId: 'tt15239678',
      title: 'Dune: Part Two',
      mediaType: 'movie',
      isDemoFallback: true,
    });
    expect(resolved.tmdbId).toBe('693134');

    // Verify all 12 enabled providers (beyond old 9-provider limit) execute/report in diagnostics
    const plugins = Array.from({ length: 12 }, (_, idx) => ({
      id: `prov-${idx + 1}`,
      name: `Provider ${idx + 1}`,
      manifestUrl: `https://cdn.example.org/p${idx + 1}.js`,
      kind: 'nuvio-js' as const,
      enabled: true,
    }));
    const largeRepo: PluginRepository = {
      id: 'repo-large',
      name: "Tapframe's Repo",
      url: 'https://raw.githubusercontent.com/phisher98/nuvio-providers/main/manifest.json',
      kind: 'nuvio-js',
      enabled: true,
      consentGranted: true,
      addedAt: Date.now(),
      lastSyncedAt: Date.now(),
      plugins,
    };

    const diagRes = await fetchNuvioRepositoryStreams(
      { id: 1001, imdbId: 'tt15239678', title: 'Dune: Part Two', mediaType: 'movie', isDemoFallback: true },
      [largeRepo],
      undefined,
      undefined,
      true,
      { globalEnabled: true }
    );
    expect(diagRes.report.resolvedTmdbId).toBe('693134');
    expect(diagRes.report.activeProviderCount).toBe(12);
    expect(diagRes.report.providers).toHaveLength(12);
  });
});

export const PLUGIN_MAX_REQUESTS_PER_CALL = 25;
export const PLUGIN_HTTP_TIMEOUT_MS = 10_000;
export const PLUGIN_MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MiB hard cap
export const PLUGIN_MAX_REDIRECTS = 5;
export const PLUGIN_MAX_SCRIPT_BYTES = 512 * 1024; // 512 KiB max provider JS
export const PLUGIN_EXEC_TIMEOUT_MS = 12_000;
export const PLUGIN_MEMORY_LIMIT_BYTES = 32 * 1024 * 1024; // 32 MiB QuickJS heap
export const PLUGIN_STACK_LIMIT_BYTES = 512 * 1024; // 512 KiB QuickJS stack

const BLOCKED_AUTH_HOST_PATTERNS: ReadonlyArray<(host: string) => boolean> = [
  (h) => h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal'),
  (h) => h.endsWith('.lan') || h.endsWith('.home') || h.endsWith('.arpa'),
  (h) => h === 'firebaseio.com' || h.endsWith('.firebaseio.com'),
  (h) => h === 'firebaseapp.com' || h.endsWith('.firebaseapp.com'),
  (h) => h === 'firebasestorage.app' || h.endsWith('.firebasestorage.app'),
  (h) => h === 'firebase.com' || h.endsWith('.firebase.com'),
  (h) => h === 'web.app' || h.endsWith('.web.app'),
  (h) => h === 'googleapis.com' || h.endsWith('.googleapis.com'),
  (h) => h === 'accounts.google.com' || h.endsWith('.accounts.google.com'),
  (h) => h === 'metadata.google.internal' || h === '169.254.169.254',
];

const ALLOWED_REQUEST_HEADERS: ReadonlySet<string> = new Set([
  'accept',
  'accept-language',
  'content-type',
  'referer',
  'origin',
  'user-agent',
  'cookie',
  'x-requested-with',
  'range',
]);

function parseIpv4Literal(host: string): [number, number, number, number] | null {
  const parts = host.split('.');
  if (parts.length !== 4) {
    // Reject single-integer/octal/hex/short IPv4 aliases like 2130706433, 0x7f000001, 127.1
    return null;
  }
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isDisallowedIpv4Tuple([a, b, c]: [number, number, number, number]): boolean {
  if (a === 0) return true; // 0.0.0.0/8 ("this host")
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // multicast & reserved 224.0.0.0/4+
  return false;
}

/**
 * Checks whether a resolved or literal IPv4/IPv6 address belongs to any loopback,
 * private LAN, link-local, metadata, CGNAT, multicast, or ULA range.
 */
export function isDisallowedIpLiteral(rawHost: string): boolean {
  const clean = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (!clean) return true;

  const ipv4 = parseIpv4Literal(clean);
  if (ipv4) {
    return isDisallowedIpv4Tuple(ipv4);
  }

  // IPv4-mapped IPv6 (e.g., ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (clean.includes(':')) {
    if (clean === '::' || clean === '::1' || clean === '0:0:0:0:0:0:0:1' || clean === '0:0:0:0:0:0:0:0') {
      return true;
    }
    if (clean.startsWith('::ffff:')) {
      const rest = clean.slice('::ffff:'.length);
      const mapped = parseIpv4Literal(rest);
      if (mapped) return isDisallowedIpv4Tuple(mapped);
      const hexParts = rest.split(':');
      if (hexParts.length === 2 && hexParts.every((p) => /^[0-9a-f]{1,4}$/.test(p))) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        return isDisallowedIpv4Tuple([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff]);
      }
      return true;
    }
    const firstHextet = clean.split(':')[0] || '0';
    if (/^[0-9a-f]{1,4}$/.test(firstHextet)) {
      const firstWord = parseInt(firstHextet, 16);
      // fc00::/7 Unique Local, fe80::/10 Link-Local, ff00::/8 Multicast, fec0::/10 Site-Local
      if ((firstWord & 0xfe00) === 0xfc00) return true;
      if ((firstWord & 0xffc0) === 0xfe80) return true;
      if ((firstWord & 0xffc0) === 0xfec0) return true;
      if ((firstWord & 0xff00) === 0xff00) return true;
      if (firstWord === 0) return true;
    }
  }

  return false;
}

/**
 * Validates that an outbound HTTP request from a sandboxed Nuvio plugin is strictly HTTPS,
 * targets a public external host (blocking localhost/LAN/metadata IPs & obfuscated IP aliases),
 * uses standard HTTPS ports (443/8443), and never targets Firebase/Auth/TMDB endpoints.
 */
export function validatePluginProxyUrl(
  rawUrl: string
): { ok: true; url: string; hostname: string } | { ok: false; error: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: 'Blocked: Invalid or oversized plugin request URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Blocked: Malformed plugin request URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: `Blocked: Plugin requests must use HTTPS (got ${parsed.protocol}).` };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Blocked: Embedded URL credentials are not allowed.' };
  }

  if (parsed.port && parsed.port !== '443' && parsed.port !== '8443') {
    return { ok: false, error: `Blocked: Disallowed port ${parsed.port} on plugin request.` };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host || !host.includes('.')) {
    return { ok: false, error: `Blocked: Non-public or single-label host "${host || 'empty'}".` };
  }

  // Reject decimal/hex/octal obfuscated IP hosts (e.g. 0x7f000001, 0177.0.0.1, 2130706433)
  if (/^(0x[0-9a-f]+|0\d+|\d+)$/i.test(host) || host.split('.').some((s) => /^0x/i.test(s) || /^0\d+/.test(s))) {
    return { ok: false, error: `Blocked: Obfuscated numeric IP hostname "${host}".` };
  }

  if (isDisallowedIpLiteral(host)) {
    return { ok: false, error: `Blocked SSRF target IP "${host}".` };
  }

  for (const check of BLOCKED_AUTH_HOST_PATTERNS) {
    if (check(host)) {
      return {
        ok: false,
        error: `Blocked: Host "${host}" is protected (authentication/local/internal endpoint).`,
      };
    }
  }

  return { ok: true, url: parsed.toString(), hostname: host };
}

/**
 * Filters outbound headers from a plugin so credentials/auth headers can never be attached,
 * allowing only stateless scraping headers (Referer, Content-Type, Cookie passed explicitly, etc.).
 */
export function sanitizePluginRequestHeaders(
  rawHeaders: unknown
): Record<string, string> {
  const clean: Record<string, string> = {};
  if (!rawHeaders || typeof rawHeaders !== 'object' || Array.isArray(rawHeaders)) {
    return clean;
  }
  for (const [k, v] of Object.entries(rawHeaders as Record<string, unknown>)) {
    const key = String(k || '').trim().toLowerCase();
    if (!ALLOWED_REQUEST_HEADERS.has(key)) continue;
    const val = String(v ?? '')
      .replace(/[\r\n]/g, ' ')
      .trim()
      .slice(0, 2048);
    if (val) {
      clean[key] = val;
    }
  }
  return clean;
}

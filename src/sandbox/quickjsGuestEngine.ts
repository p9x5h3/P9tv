import {
  shouldInterruptAfterDeadline,
  type QuickJSContext,
  type QuickJSRuntime,
  type QuickJSWASMModule,
} from 'quickjs-emscripten-core';
import {
  PLUGIN_EXEC_TIMEOUT_MS,
  PLUGIN_MAX_REQUESTS_PER_CALL,
  PLUGIN_MEMORY_LIMIT_BYTES,
  PLUGIN_STACK_LIMIT_BYTES,
} from '../services/pluginProxyPolicy';

export interface SandboxHttpResponse {
  ok: boolean;
  status: number;
  statusText: string;
  url: string;
  headers: Record<string, string>;
  body: string;
  error?: string;
}

export interface SandboxHttpRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

export interface RunQuickJsProviderParams {
  code: string;
  tmdbId: string;
  mediaType: 'movie' | 'tv';
  season?: number | null;
  episode?: number | null;
  httpRequest: (req: SandboxHttpRequest) => Promise<SandboxHttpResponse>;
  maxRequests?: number;
  execTimeoutMs?: number;
  memoryLimitBytes?: number;
}

const GUEST_PRELUDE_JS = `
(function() {
  var g = globalThis;
  g.global = g;
  g.process = {
    env: {},
    version: '',
    platform: 'sandbox',
    nextTick: function(fn) {
      if (typeof fn === 'function') Promise.resolve().then(fn);
    }
  };
  var moduleObj = { exports: {} };
  g.module = moduleObj;
  g.exports = moduleObj.exports;

  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  g.atob = function(input) {
    var str = String(input || '').replace(/[\\t\\n\\f\\r ]+/g, '').replace(/=+$/, '');
    if (str.length % 4 === 1) throw new Error('Invalid base64 input');
    var output = '';
    for (var bc = 0, bs = 0, buffer, idx = 0; (buffer = str.charAt(idx++)); ) {
      buffer = B64.indexOf(buffer);
      if (buffer === -1) continue;
      bs = bc % 4 ? bs * 64 + buffer : buffer;
      if (bc++ % 4) output += String.fromCharCode(255 & (bs >> ((-2 * bc) & 6)));
    }
    return output;
  };
  g.btoa = function(input) {
    var str = String(input || '');
    var output = '';
    for (var block = 0, charCode, idx = 0, map = B64; str.charAt(idx | 0) || ((map = '='), idx % 1); output += map.charAt(63 & (block >> (8 - (idx % 1) * 8)))) {
      charCode = str.charCodeAt((idx += 3 / 4));
      if (charCode > 0xff) throw new Error('btoa failed: non-Latin1 character');
      block = (block << 8) | charCode;
    }
    return output;
  };

  function HeadersPoly(init) {
    this._map = Object.create(null);
    if (init && typeof init === 'object') {
      if (typeof init.forEach === 'function') {
        var self = this;
        init.forEach(function(v, k) { self.set(k, v); });
      } else {
        var keys = Object.keys(init);
        for (var i = 0; i < keys.length; i++) this.set(keys[i], init[keys[i]]);
      }
    }
  }
  HeadersPoly.prototype.set = function(k, v) { this._map[String(k).toLowerCase()] = String(v); };
  HeadersPoly.prototype.get = function(k) { var v = this._map[String(k).toLowerCase()]; return v === undefined ? null : v; };
  HeadersPoly.prototype.has = function(k) { return Object.prototype.hasOwnProperty.call(this._map, String(k).toLowerCase()); };
  HeadersPoly.prototype.entries = function() {
    var out = [], ks = Object.keys(this._map);
    for (var i = 0; i < ks.length; i++) out.push([ks[i], this._map[ks[i]]]);
    return out;
  };
  HeadersPoly.prototype.forEach = function(cb) {
    var ks = Object.keys(this._map);
    for (var i = 0; i < ks.length; i++) cb(this._map[ks[i]], ks[i], this);
  };
  g.Headers = HeadersPoly;

  function URLSearchParamsPoly(init) {
    this._pairs = [];
    if (typeof init === 'string') {
      var q = init.charAt(0) === '?' ? init.slice(1) : init;
      if (q) {
        var parts = q.split('&');
        for (var i = 0; i < parts.length; i++) {
          if (!parts[i]) continue;
          var eq = parts[i].indexOf('=');
          var k = eq >= 0 ? parts[i].slice(0, eq) : parts[i];
          var v = eq >= 0 ? parts[i].slice(eq + 1) : '';
          this._pairs.push([decodeURIComponent(k.replace(/\\+/g, ' ')), decodeURIComponent(v.replace(/\\+/g, ' '))]);
        }
      }
    } else if (init && typeof init === 'object') {
      var keys = Object.keys(init);
      for (var j = 0; j < keys.length; j++) this._pairs.push([keys[j], String(init[keys[j]])]);
    }
  }
  URLSearchParamsPoly.prototype.append = function(k, v) { this._pairs.push([String(k), String(v)]); };
  URLSearchParamsPoly.prototype.set = function(k, v) {
    k = String(k);
    this._pairs = this._pairs.filter(function(p) { return p[0] !== k; });
    this._pairs.push([k, String(v)]);
  };
  URLSearchParamsPoly.prototype.get = function(k) {
    for (var i = 0; i < this._pairs.length; i++) if (this._pairs[i][0] === k) return this._pairs[i][1];
    return null;
  };
  URLSearchParamsPoly.prototype.has = function(k) {
    return this._pairs.some(function(p) { return p[0] === k; });
  };
  URLSearchParamsPoly.prototype.toString = function() {
    return this._pairs.map(function(p) { return encodeURIComponent(p[0]) + '=' + encodeURIComponent(p[1]); }).join('&');
  };
  g.URLSearchParams = URLSearchParamsPoly;

  function FormDataPoly() { this._pairs = []; }
  FormDataPoly.prototype.append = function(k, v) { this._pairs.push([String(k), String(v)]); };
  FormDataPoly.prototype.entries = function() { return this._pairs.slice(); };
  g.FormData = FormDataPoly;

  function URLPoly(raw, base) {
    var s = String(raw || '').trim();
    if (base && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) {
      var b = new URLPoly(base);
      if (s.indexOf('//') === 0) {
        s = b.protocol + s;
      } else if (s.charAt(0) === '/') {
        s = b.origin + s;
      } else {
        var dir = b.pathname.replace(/\\/[^/]*$/, '/');
        s = b.origin + dir + s;
      }
    }
    var m = s.match(/^([a-zA-Z][a-zA-Z0-9+.-]*:)\\/\\/([^/?#]+)(\\/[^?#]*)?(\\?[^#]*)?(#.*)?$/);
    if (!m) throw new TypeError('Invalid URL: ' + s);
    this.protocol = m[1].toLowerCase();
    this.host = m[2];
    var colon = this.host.lastIndexOf(':');
    this.hostname = colon > 0 && this.host.charAt(0) !== '[' ? this.host.slice(0, colon) : this.host;
    this.port = colon > 0 && this.host.charAt(0) !== '[' ? this.host.slice(colon + 1) : '';
    this.pathname = m[3] || '/';
    this.search = m[4] || '';
    this.hash = m[5] || '';
    this.origin = this.protocol + '//' + this.host;
    this.href = this.origin + this.pathname + this.search + this.hash;
    this.searchParams = new URLSearchParamsPoly(this.search);
  }
  URLPoly.prototype.toString = function() {
    var q = this.searchParams.toString();
    return this.origin + this.pathname + (q ? '?' + q : '') + this.hash;
  };
  g.URL = URLPoly;

  var logs = [];
  var pushLog = function(level, args) {
    if (logs.length >= 20) return;
    logs.push('[' + level + '] ' + Array.prototype.slice.call(args).map(function(x) { return String(x); }).join(' ').slice(0, 180));
  };
  g.console = {
    log: function() { pushLog('log', arguments); },
    info: function() { pushLog('info', arguments); },
    warn: function() { pushLog('warn', arguments); },
    error: function() { pushLog('error', arguments); },
    debug: function() { pushLog('debug', arguments); }
  };
  g.__p9GetLogs = function() { return logs; };

  function AbortControllerPoly() {
    this.signal = { aborted: false, addEventListener: function() {}, removeEventListener: function() {} };
  }
  AbortControllerPoly.prototype.abort = function() { this.signal.aborted = true; };
  g.AbortController = AbortControllerPoly;

  function TextEncoderPoly() {}
  TextEncoderPoly.prototype.encode = function(str) {
    var s = unescape(encodeURIComponent(String(str || '')));
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  };
  g.TextEncoder = TextEncoderPoly;

  function TextDecoderPoly() {}
  TextDecoderPoly.prototype.decode = function(buf) {
    if (!buf) return '';
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    var s = '';
    for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
  };
  g.TextDecoder = TextDecoderPoly;

  g.require = function(id) {
    if (id === 'cheerio-without-node-native' || id === 'cheerio') {
      return g.__p9Shims.cheerio;
    }
    if (id === 'crypto-js') {
      return g.__p9Shims.CryptoJS;
    }
    throw new Error('Blocked unsupported module require(\"' + id + '\") inside P9TV sandbox.');
  };

  var fetchCallbacks = Object.create(null);
  var fetchSeq = 0;
  g.__p9ResolveFetch = function(id, jsonPayload) {
    var cb = fetchCallbacks[id];
    if (!cb) return;
    delete fetchCallbacks[id];
    var res = JSON.parse(jsonPayload);
    if (res.error) {
      cb.reject(new Error(res.error));
      return;
    }
    var hdrs = new HeadersPoly(res.headers || {});
    var bodyText = String(res.body || '');
    cb.resolve({
      ok: Boolean(res.ok),
      status: Number(res.status || 0),
      statusText: String(res.statusText || ''),
      url: String(res.url || ''),
      headers: hdrs,
      text: function() { return Promise.resolve(bodyText); },
      json: function() { return Promise.resolve(JSON.parse(bodyText)); }
    });
  };

  g.fetch = function(url, init) {
    init = init || {};
    var method = String(init.method || 'GET').toUpperCase();
    var headersObj = {};
    if (init.headers) {
      if (typeof init.headers.forEach === 'function') {
        init.headers.forEach(function(v, k) { headersObj[String(k)] = String(v); });
      } else if (typeof init.headers === 'object') {
        var keys = Object.keys(init.headers);
        for (var i = 0; i < keys.length; i++) headersObj[keys[i]] = String(init.headers[keys[i]]);
      }
    }
    var bodyStr;
    if (init.body !== undefined && init.body !== null) {
      if (init.body instanceof URLSearchParamsPoly) {
        bodyStr = init.body.toString();
        if (!headersObj['Content-Type'] && !headersObj['content-type']) {
          headersObj['Content-Type'] = 'application/x-www-form-urlencoded';
        }
      } else if (init.body instanceof FormDataPoly || typeof init.body.entries === 'function') {
        var pairs = Array.isArray(init.body._pairs) ? init.body._pairs : Array.from(init.body.entries());
        bodyStr = pairs.map(function(p) { return encodeURIComponent(p[0]) + '=' + encodeURIComponent(p[1]); }).join('&');
        if (!headersObj['Content-Type'] && !headersObj['content-type']) {
          headersObj['Content-Type'] = 'application/x-www-form-urlencoded';
        }
      } else {
        bodyStr = String(init.body);
      }
    }
    var id = String(++fetchSeq);
    return new Promise(function(resolve, reject) {
      fetchCallbacks[id] = { resolve: resolve, reject: reject };
      g.__p9HostFetch(id, String(url || ''), method, JSON.stringify(headersObj), bodyStr === undefined ? '' : bodyStr);
    });
  };

  var timerCallbacks = Object.create(null);
  var timerSeq = 0;
  g.__p9FireTimer = function(id) {
    var fn = timerCallbacks[id];
    if (!fn) return;
    delete timerCallbacks[id];
    fn();
  };
  g.setTimeout = function(fn, ms) {
    if (typeof fn !== 'function') return 0;
    var id = String(++timerSeq);
    timerCallbacks[id] = fn;
    g.__p9HostTimer(id, Math.min(5000, Math.max(0, Number(ms) || 0)));
    return Number(id);
  };
  g.clearTimeout = function(id) {
    delete timerCallbacks[String(id)];
  };
})();
`;

function evalOrThrow(vm: QuickJSContext, code: string, filename: string): void {
  const res = vm.evalCode(code, filename);
  if (res.error) {
    const dumped = vm.dump(res.error) as { message?: string } | string;
    res.error.dispose();
    const msg =
      typeof dumped === 'object' && dumped && dumped.message
        ? dumped.message
        : String(dumped || 'QuickJS execution error');
    throw new Error(msg);
  }
  res.value.dispose();
}

function getGlobalPropString(vm: QuickJSContext, key: string): string | null {
  const handle = vm.getProp(vm.global, key);
  const val = vm.dump(handle);
  handle.dispose();
  if (val === undefined || val === null) return null;
  return String(val);
}

function getGlobalPropBool(vm: QuickJSContext, key: string): boolean {
  const handle = vm.getProp(vm.global, key);
  const val = Boolean(vm.dump(handle));
  handle.dispose();
  return val;
}

/**
 * Executes an untrusted CommonJS Nuvio provider inside a resource-bounded QuickJS WASM VM.
 * Never exposes host DOM, Firebase credentials, localStorage, filesystem, or unrestricted HTTP.
 */
export async function executeQuickJsProvider(
  QuickJS: QuickJSWASMModule,
  shimsCode: string,
  params: RunQuickJsProviderParams
): Promise<{ streams: Array<Record<string, unknown>>; error?: string }> {
  const maxRequests = params.maxRequests ?? PLUGIN_MAX_REQUESTS_PER_CALL;
  const timeoutMs = params.execTimeoutMs ?? PLUGIN_EXEC_TIMEOUT_MS;
  const memoryLimit = params.memoryLimitBytes ?? PLUGIN_MEMORY_LIMIT_BYTES;
  const deadline = Date.now() + timeoutMs;

  let runtime: QuickJSRuntime | null = null;
  let vm: QuickJSContext | null = null;
  let aborted = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  try {
    runtime = QuickJS.newRuntime();
    runtime.setMemoryLimit(memoryLimit);
    runtime.setMaxStackSize(PLUGIN_STACK_LIMIT_BYTES);
    runtime.setInterruptHandler(shouldInterruptAfterDeadline(deadline));

    vm = runtime.newContext();
    evalOrThrow(vm, shimsCode, 'p9tv-shims.js');
    evalOrThrow(vm, GUEST_PRELUDE_JS, 'p9tv-prelude.js');

    let requestCount = 0;
    const pendingHostTasks = new Set<Promise<void>>();
    let wakeWaiter: (() => void) | null = null;
    const signalWake = () => {
      const fn = wakeWaiter;
      wakeWaiter = null;
      fn?.();
    };

    const resolveFetchInVm = (reqId: string, payload: SandboxHttpResponse) => {
      if (aborted || !vm || !runtime) return;
      runtime.setInterruptHandler(shouldInterruptAfterDeadline(deadline));
      const fnHandle = vm.getProp(vm.global, '__p9ResolveFetch');
      const idHandle = vm.newString(reqId);
      const payloadHandle = vm.newString(JSON.stringify(payload));
      const callRes = vm.callFunction(fnHandle, vm.undefined, idHandle, payloadHandle);
      idHandle.dispose();
      payloadHandle.dispose();
      fnHandle.dispose();
      if (callRes.error) {
        callRes.error.dispose();
      } else {
        callRes.value.dispose();
      }
      signalWake();
    };

    const ctxVm = vm;
    const hostFetchFn = ctxVm.newFunction(
      '__p9HostFetch',
      (idHandle, urlHandle, methodHandle, headersJsonHandle, bodyHandle) => {
        const reqId = ctxVm.getString(idHandle);
        const url = ctxVm.getString(urlHandle);
        const method = ctxVm.getString(methodHandle);
        const headersJson = ctxVm.getString(headersJsonHandle);
        const body = ctxVm.getString(bodyHandle);

        requestCount += 1;
        if (requestCount > maxRequests) {
          resolveFetchInVm(reqId, {
            ok: false,
            status: 0,
            statusText: '',
            url,
            headers: {},
            body: '',
            error: `Blocked: Plugin exceeded maximum ${maxRequests} HTTP requests per lookup.`,
          });
          return;
        }

        let headers: Record<string, string> = {};
        try {
          headers = JSON.parse(headersJson) as Record<string, string>;
        } catch {
          headers = {};
        }

        const task = params
          .httpRequest({
            url,
            method,
            headers,
            body: body ? body : undefined,
          })
          .then((res) => {
            resolveFetchInVm(reqId, res);
          })
          .catch((err) => {
            resolveFetchInVm(reqId, {
              ok: false,
              status: 0,
              statusText: '',
              url,
              headers: {},
              body: '',
              error: err instanceof Error ? err.message : 'Plugin fetch failed',
            });
          })
          .finally(() => {
            pendingHostTasks.delete(task);
            signalWake();
          });

        pendingHostTasks.add(task);
      }
    );
    vm.setProp(vm.global, '__p9HostFetch', hostFetchFn);
    hostFetchFn.dispose();

    const hostTimerFn = ctxVm.newFunction('__p9HostTimer', (idHandle, msHandle) => {
      const timerId = ctxVm.getString(idHandle);
      const ms = Math.min(5000, Math.max(0, Math.floor(ctxVm.getNumber(msHandle))));
      let resolveTask!: () => void;
      const task = new Promise<void>((r) => {
        resolveTask = r;
      });
      pendingHostTasks.add(task);
      const handle = setTimeout(() => {
        timers.delete(handle);
        if (!aborted && vm && runtime) {
          runtime.setInterruptHandler(shouldInterruptAfterDeadline(deadline));
          const fnHandle = vm.getProp(vm.global, '__p9FireTimer');
          const tIdHandle = vm.newString(timerId);
          const callRes = vm.callFunction(fnHandle, vm.undefined, tIdHandle);
          tIdHandle.dispose();
          fnHandle.dispose();
          if (callRes.error) callRes.error.dispose();
          else callRes.value.dispose();
        }
        pendingHostTasks.delete(task);
        resolveTask();
        signalWake();
      }, ms);
      timers.add(handle);
    });
    vm.setProp(vm.global, '__p9HostTimer', hostTimerFn);
    hostTimerFn.dispose();

    // Evaluate third-party Nuvio provider CommonJS module
    evalOrThrow(vm, params.code, 'nuvio-provider.js');

    const invokeSnippet = `
      globalThis.__p9Done = false;
      globalThis.__p9Err = null;
      globalThis.__p9Out = '[]';
      (function() {
        var entry = (globalThis.module && globalThis.module.exports && typeof globalThis.module.exports.getStreams === 'function')
          ? globalThis.module.exports.getStreams
          : (typeof globalThis.getStreams === 'function' ? globalThis.getStreams : null);
        if (!entry) {
          globalThis.__p9Err = 'Provider does not export a getStreams() function.';
          globalThis.__p9Done = true;
          return;
        }
        try {
          Promise.resolve(entry(${JSON.stringify(params.tmdbId)}, ${JSON.stringify(
            params.mediaType
          )}, ${JSON.stringify(params.season ?? null)}, ${JSON.stringify(
            params.episode ?? null
          )})).then(
            function(streams) {
              globalThis.__p9Out = JSON.stringify(Array.isArray(streams) ? streams : []);
              globalThis.__p9Done = true;
            },
            function(err) {
              globalThis.__p9Err = String(err && err.message ? err.message : err || 'Provider execution failed');
              globalThis.__p9Done = true;
            }
          );
        } catch (err) {
          globalThis.__p9Err = String(err && err.message ? err.message : err || 'Provider threw error');
          globalThis.__p9Done = true;
        }
      })();
    `;
    evalOrThrow(vm, invokeSnippet, 'p9tv-invoke.js');

    while (!getGlobalPropBool(vm, '__p9Done')) {
      if (Date.now() >= deadline) {
        throw new Error(`Provider timed out after ${timeoutMs}ms.`);
      }
      runtime.setInterruptHandler(shouldInterruptAfterDeadline(deadline));
      while (runtime.hasPendingJob()) {
        const jobRes = runtime.executePendingJobs(32);
        if (jobRes.error) {
          const dumped = vm.dump(jobRes.error) as { message?: string } | string;
          jobRes.error.dispose();
          throw new Error(
            typeof dumped === 'object' && dumped && dumped.message ? dumped.message : String(dumped)
          );
        }
      }
      if (getGlobalPropBool(vm, '__p9Done')) break;
      if (pendingHostTasks.size === 0) {
        // Unresolved non-host promise deadlock
        throw new Error('Provider promise never settled.');
      }
      const remainingMs = Math.max(1, deadline - Date.now());
      await new Promise<void>((resolve) => {
        const t = setTimeout(() => {
          timers.delete(t);
          wakeWaiter = null;
          resolve();
        }, Math.min(remainingMs, 100));
        timers.add(t);
        wakeWaiter = () => {
          clearTimeout(t);
          timers.delete(t);
          resolve();
        };
      });
    }

    const guestErr = getGlobalPropString(vm, '__p9Err');
    if (guestErr) {
      return { streams: [], error: guestErr };
    }

    const outJson = getGlobalPropString(vm, '__p9Out') || '[]';
    const parsed = JSON.parse(outJson) as unknown;
    const rows = Array.isArray(parsed)
      ? parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      : [];
    return { streams: rows };
  } catch (err) {
    return {
      streams: [],
      error: err instanceof Error ? err.message : 'QuickJS sandbox execution failed.',
    };
  } finally {
    aborted = true;
    for (const h of timers) clearTimeout(h);
    timers.clear();
    if (vm) vm.dispose();
    if (runtime) runtime.dispose();
  }
}

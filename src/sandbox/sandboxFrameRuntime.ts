import {
  newQuickJSWASMModuleFromVariant,
  type QuickJSSyncVariant,
  type QuickJSWASMModule,
} from 'quickjs-emscripten-core';
import { QuickJSFFI } from '@jitl/quickjs-wasmfile-release-sync/ffi';
import EmscriptenMod from '@jitl/quickjs-wasmfile-release-sync/emscripten-module';
import { executeQuickJsProvider, type SandboxHttpRequest, type SandboxHttpResponse } from './quickjsGuestEngine';

interface FrameBootMessage {
  type: 'run-provider';
  requestId: string;
  wasmBytes: ArrayBuffer;
  shimsCode: string;
  code: string;
  tmdbId: string;
  mediaType: 'movie' | 'tv';
  season?: number | null;
  episode?: number | null;
  maxRequests?: number;
  execTimeoutMs?: number;
  memoryLimitBytes?: number;
}

interface HostHttpResultMessage {
  type: 'http-response';
  httpId: string;
  response: SandboxHttpResponse;
}

let cachedModule: QuickJSWASMModule | null = null;
const pendingHttpResolvers = new Map<string, (res: SandboxHttpResponse) => void>();
let httpSeq = 0;

async function ensureQuickJsModule(wasmBytes: ArrayBuffer): Promise<QuickJSWASMModule> {
  if (cachedModule) return cachedModule;
  const copiedBytes = new Uint8Array(wasmBytes).slice();
  const variant = {
    type: 'sync',
    importFFI: async () => QuickJSFFI,
    importModuleLoader: async () => (opts: Record<string, unknown> = {}) =>
      EmscriptenMod({
        ...opts,
        locateFile: (file: string) => file,
        wasmBinary: copiedBytes.buffer,
        instantiateWasm: (
          imports: WebAssembly.Imports,
          successCallback: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void
        ) => {
          void WebAssembly.instantiate(copiedBytes.buffer, imports).then((result) => {
            successCallback(result.instance, result.module);
          });
          return {};
        },
      }),
  } as unknown as QuickJSSyncVariant;
  cachedModule = await newQuickJSWASMModuleFromVariant(variant);
  return cachedModule;
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  // Accept messages strictly from parent window
  if (event.source !== window.parent) return;
  const msg = event.data as Partial<FrameBootMessage | HostHttpResultMessage> | null;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'http-response' && msg.httpId && msg.response) {
    const resolve = pendingHttpResolvers.get(msg.httpId);
    if (resolve) {
      pendingHttpResolvers.delete(msg.httpId);
      resolve(msg.response);
    }
    return;
  }

  if (msg.type === 'run-provider' && msg.requestId && msg.wasmBytes && msg.code) {
    const runMsg = msg as FrameBootMessage;
    const httpBridge = (req: SandboxHttpRequest) =>
      new Promise<SandboxHttpResponse>((resolve) => {
        const httpId = `h-${++httpSeq}`;
        pendingHttpResolvers.set(httpId, resolve);
        window.parent.postMessage(
          {
            type: 'http-request',
            requestId: runMsg.requestId,
            httpId,
            req,
          },
          '*'
        );
      });

    void ensureQuickJsModule(runMsg.wasmBytes)
      .then((QuickJS) =>
        executeQuickJsProvider(QuickJS, runMsg.shimsCode, {
          code: runMsg.code,
          tmdbId: runMsg.tmdbId,
          mediaType: runMsg.mediaType,
          season: runMsg.season,
          episode: runMsg.episode,
          maxRequests: runMsg.maxRequests,
          execTimeoutMs: runMsg.execTimeoutMs,
          memoryLimitBytes: runMsg.memoryLimitBytes,
          httpRequest: httpBridge,
        })
      )
      .then(
        (result) => {
          window.parent.postMessage(
            {
              type: 'provider-result',
              requestId: runMsg.requestId,
              streams: result.streams,
              error: result.error,
            },
            '*'
          );
        },
        (err) => {
          window.parent.postMessage(
            {
              type: 'provider-result',
              requestId: runMsg.requestId,
              streams: [],
              error: err instanceof Error ? err.message : 'QuickJS iframe failure',
            },
            '*'
          );
        }
      );
  }
});

window.parent.postMessage({ type: 'sandbox-ready' }, '*');

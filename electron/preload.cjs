const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('p9tvDesktop', {
  toggleFullscreen: () => ipcRenderer.invoke('p9tv:toggle-fullscreen'),
  setFullscreen: (flag) => ipcRenderer.invoke('p9tv:set-fullscreen', flag),
  isFullscreen: () => ipcRenderer.invoke('p9tv:is-fullscreen'),
  getPlatformInfo: () => ipcRenderer.invoke('p9tv:get-platform-info'),
  fetchVersionJson: (endpointUrl) => ipcRenderer.invoke('p9tv:fetch-version-json', endpointUrl),
  applyOtaUpdate: (serverUrl) => ipcRenderer.invoke('p9tv:apply-ota-update', serverUrl),
  applyOtaFromAssetUrl: (assetUrl) => ipcRenderer.invoke('p9tv:apply-ota-from-asset-url', assetUrl),
  downloadAndOpenAsset: (opts) => ipcRenderer.invoke('p9tv:download-and-open-asset', opts),
  onUpdateProgress: (cb) => {
    const listener = (_evt, payload) => cb(payload);
    ipcRenderer.on('p9tv:update-progress', listener);
    return () => ipcRenderer.removeListener('p9tv:update-progress', listener);
  },
  httpRequest: (opts) => ipcRenderer.invoke('p9tv:http-request', opts),
  pluginHttpRequest: (opts) => ipcRenderer.invoke('p9tv:plugin-http-request', opts),
  getSandboxWasm: () => ipcRenderer.invoke('p9tv:get-sandbox-wasm'),
  consumeDeepLink: () => ipcRenderer.invoke('p9tv:consume-deep-link'),
  onDeepLink: (cb) => {
    const listener = (_evt, url) => cb(url);
    ipcRenderer.on('p9tv:deep-link', listener);
    return () => ipcRenderer.removeListener('p9tv:deep-link', listener);
  },
});

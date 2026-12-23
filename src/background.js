/**
 * Service worker: injects Mermaid on demand, and registers the content
 * scripts for any extra Atlassian hosts the user added in settings.
 */

const api = globalThis.browser ?? globalThis.chrome;
const CUSTOM_SCRIPT_ID = 'custom-hosts';
const CONTENT_SCRIPT = {
  js: ['content/detect.js', 'content/live.js', 'content/viewer.js', 'content/main.js'],
  css: ['content/style.css'],
  runAt: 'document_idle',
};

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'load-mermaid' || !sender.tab) return false;
  const target =
    typeof sender.frameId === 'number'
      ? { tabId: sender.tab.id, frameIds: [sender.frameId] }
      : { tabId: sender.tab.id };
  api.scripting
    .executeScript({
      target,
      files: ['vendor/mermaid.min.js'],
    })
    .then(
      () => sendResponse({ ok: true }),
      (err) => sendResponse({ ok: false, error: String(err?.message ?? err) }),
    );
  return true;
});

async function syncCustomHosts() {
  const { customHosts = [] } = await api.storage.sync.get('customHosts');
  const granted = [];
  for (const origin of customHosts) {
    if (await api.permissions.contains({ origins: [origin] })) granted.push(origin);
  }
  const registered = await api.scripting.getRegisteredContentScripts({ ids: [CUSTOM_SCRIPT_ID] });
  if (registered.length) await api.scripting.unregisterContentScripts({ ids: [CUSTOM_SCRIPT_ID] });
  if (granted.length) {
    await api.scripting.registerContentScripts([
      { id: CUSTOM_SCRIPT_ID, matches: granted, persistAcrossSessions: true, ...CONTENT_SCRIPT },
    ]);
  }
}

let syncQueue = Promise.resolve();
function queueSync() {
  syncQueue = syncQueue.then(syncCustomHosts, syncCustomHosts);
}

api.runtime.onInstalled.addListener(queueSync);
api.runtime.onStartup.addListener(queueSync);
api.permissions.onAdded.addListener(queueSync);
api.permissions.onRemoved.addListener(queueSync);
api.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.customHosts) queueSync();
});

api.action.onClicked.addListener(() => api.runtime.openOptionsPage());

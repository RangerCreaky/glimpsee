const CACHE_NAMESPACE = "babelview.translation-cache";
const MAX_CACHE_ENTRIES = 20;

export async function readTranslationFromCache(imageHash, targetLanguage, mode) {
  if (!imageHash) {
    return null;
  }
  const key = buildKey(imageHash, targetLanguage, mode);
  const store = await chrome.storage.local.get(key);
  const entry = store[key];
  if (!entry) {
    return null;
  }
  return entry.payload;
}

export async function writeTranslationToCache(imageHash, targetLanguage, mode, payload) {
  const key = buildKey(imageHash, targetLanguage, mode);
  const record = {
    updatedAt: Date.now(),
    payload
  };
  await chrome.storage.local.set({ [key]: record });
  await enforceCacheLimit();
}

async function enforceCacheLimit() {
  const all = await chrome.storage.local.get(null);
  const entries = Object.entries(all)
    .filter(([key]) => key.startsWith(CACHE_NAMESPACE))
    .map(([key, value]) => ({ key, updatedAt: value.updatedAt || 0 }));

  if (entries.length <= MAX_CACHE_ENTRIES) {
    return;
  }

  entries.sort((a, b) => a.updatedAt - b.updatedAt);
  const toRemove = entries.slice(0, entries.length - MAX_CACHE_ENTRIES).map((entry) => entry.key);
  if (toRemove.length) {
    await chrome.storage.local.remove(toRemove);
  }
}

function buildKey(hash, language, mode) {
  return `${CACHE_NAMESPACE}:${hash}:${language}:${mode}`;
}

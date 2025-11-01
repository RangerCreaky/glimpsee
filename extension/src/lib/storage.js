const STORAGE_KEY = "babelview.preferences";

export const DEFAULT_PREFERENCES = Object.freeze({
  targetLanguage: "en",
  preferLiteral: false,
  autoSummarize: false,
  autoProofread: true,
  hybridMode: false,
  typography: {
    fontFamily: "Inter, 'Noto Sans', sans-serif",
    minFontSize: 10,
    maxFontSize: 42,
    lineHeight: 1.2
  }
});

export async function getPreferences() {
  const { [STORAGE_KEY]: stored } = await chrome.storage.local.get(STORAGE_KEY);
  if (!stored) {
    return { ...DEFAULT_PREFERENCES };
  }
  return {
    ...DEFAULT_PREFERENCES,
    ...stored,
    typography: {
      ...DEFAULT_PREFERENCES.typography,
      ...(stored.typography || {})
    }
  };
}

export async function savePreferences(next) {
  await chrome.storage.local.set({ [STORAGE_KEY]: next });
}

export function observePreferences(callback) {
  const listener = (changes, areaName) => {
    if (areaName !== "local" || !changes[STORAGE_KEY]) {
      return;
    }
    callback(changes[STORAGE_KEY].newValue);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

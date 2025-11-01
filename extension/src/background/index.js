import { MessageType } from "../lib/messages.js";
import { getPreferences, savePreferences, DEFAULT_PREFERENCES } from "../lib/storage.js";
import { registerContextMenus, handleContextMenuClick } from "./contextMenus.js";
import { createTranslationPipeline } from "./pipeline.js";

const pipeline = createTranslationPipeline();

chrome.runtime.onInstalled.addListener(() => {
  try {
    registerContextMenus();
  } catch (error) {
    console.error("Failed to register context menus", error);
  }
});

chrome.runtime.onStartup.addListener(() => {
  try {
    registerContextMenus();
  } catch (error) {
    console.error("Failed to register context menus on startup", error);
  }
});

chrome.contextMenus.onClicked.addListener(handleContextMenuClick);

chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(tab.id, {
      type: MessageType.OPEN_SIDEBAR
    });
  } catch (error) {
    console.warn("Failed to open sidebar", error);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== "object") {
    return;
  }

  switch (message.type) {
    case MessageType.OPEN_OPTIONS_PAGE: {
      chrome.runtime.openOptionsPage();
      sendResponse({ ok: true });
      return false;
    }
    case MessageType.TRANSLATE_IMAGE: {
      pipeline
        .handleTranslationRequest(message.payload, sender)
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error) => sendResponse({ ok: false, error: serializeError(error) }));
      return true;
    }
    case MessageType.CANCEL_TRANSLATION: {
      const cancelled = pipeline.cancel(message.payload?.jobId);
      sendResponse({ ok: cancelled });
      return false;
    }
    case MessageType.GET_PREFERENCES: {
      getPreferences()
        .then((preferences) => sendResponse({ ok: true, preferences }))
        .catch((error) => sendResponse({ ok: false, error: serializeError(error) }));
      return true;
    }
    case MessageType.SAVE_PREFERENCES: {
      getPreferences()
        .then((existing) => mergePreferences({ ...existing, ...message.payload }))
        .then((nextPrefs) =>
          savePreferences(nextPrefs).then(() => {
            sendResponse({ ok: true });
            chrome.runtime.sendMessage(
              {
                type: MessageType.PREFS_UPDATED,
                payload: nextPrefs
              },
              () => {
                if (chrome.runtime.lastError) {
                  if (!/Receiving end does not exist/i.test(chrome.runtime.lastError.message)) {
                    console.warn("Failed to broadcast preference update", chrome.runtime.lastError);
                  }
                }
              }
            );
          })
        )
        .catch((error) => sendResponse({ ok: false, error: serializeError(error) }));
      return true;
    }
    default:
      return undefined;
  }
});

function serializeError(error) {
  if (!error) {
    return { message: "Unknown error" };
  }
  if (typeof error === "string") {
    return { message: error };
  }
  return {
    name: error.name || "Error",
    message: error.message || "Unexpected error",
    stack: error.stack
  };
}

function mergePreferences(partial = {}) {
  const merged = {
    ...DEFAULT_PREFERENCES,
    ...partial
  };
  merged.typography = {
    ...DEFAULT_PREFERENCES.typography,
    ...(partial.typography || {})
  };
  return merged;
}

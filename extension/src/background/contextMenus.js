import { MessageType } from "../lib/messages.js";

const MENU_ID_TRANSLATE = "babelview-context-translate";

export function registerContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create(
      {
        id: MENU_ID_TRANSLATE,
        title: "Translate image text with Glimpse",
        contexts: ["image"]
      },
      () => chrome.runtime.lastError
    );
  });
}

export function handleContextMenuClick(info, tab) {
  if (info.menuItemId !== MENU_ID_TRANSLATE || !tab?.id) {
    return;
  }

  chrome.tabs.sendMessage(tab.id, {
    type: MessageType.PREPARE_TRANSLATION,
    payload: {
      imageUrl: info.srcUrl
    },
    meta: {
      trigger: "context-menu"
    }
  });
}

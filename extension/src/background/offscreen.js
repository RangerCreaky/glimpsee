import { MessageType } from "../lib/messages.js";

const OFFSCREEN_DOCUMENT_URL = "src/offscreen/index.html";
const OFFSCREEN_JUSTIFICATION =
  "Render translated text off-thread to compute typography before overlaying on the page.";

export async function ensureOffscreenDocument() {
  if (!chrome.offscreen?.createDocument) {
    return;
  }
  if (await hasOffscreenDocument()) {
    return;
  }

  await chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_URL,
    reasons: ["BLOBS"],
    justification: OFFSCREEN_JUSTIFICATION
  });
}

export async function generateLayout(spans, imageMeta, typography) {
  if (!chrome.offscreen?.createDocument) {
    return null;
  }
  await ensureOffscreenDocument();

  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Offscreen renderer timed out."));
    }, 10_000);

    const listener = (message) => {
      if (message?.type !== MessageType.OFFSCREEN_LAYOUT_RESULT) {
        return;
      }
      const payload = message.payload || {};
      if (payload.requestId !== requestId) {
        return;
      }
      cleanup();
      if (payload.error) {
        reject(new Error(payload.error.message || "Offscreen renderer error"));
      } else {
        resolve(payload.layout);
      }
    };

    const cleanup = () => {
      clearTimeout(timeout);
      chrome.runtime.onMessage.removeListener(listener);
    };

    chrome.runtime.onMessage.addListener(listener);

    chrome.runtime
      .sendMessage({
        type: MessageType.OFFSCREEN_LAYOUT_REQUEST,
        payload: {
          requestId,
          spans,
          imageMeta,
          typography
        }
      })
      .catch((error) => {
        cleanup();
        reject(error);
      });
  });
}

async function hasOffscreenDocument() {
  if (typeof chrome.offscreen?.hasDocument === "function") {
    return chrome.offscreen.hasDocument();
  }
  return false;
}

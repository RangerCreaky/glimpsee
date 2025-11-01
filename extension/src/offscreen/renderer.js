import { MessageType } from "../lib/messages.js";
import { computeTypesetLayout } from "../lib/layout.js";

chrome.runtime.onMessage.addListener((message) => {
  if (!message || typeof message !== "object") {
    return;
  }

  if (message.type === MessageType.OFFSCREEN_LAYOUT_REQUEST) {
    const { requestId, spans, imageMeta, typography } = message.payload || {};

    try {
      const layout = computeTypesetLayout(spans, imageMeta, typography);
      chrome.runtime.sendMessage({
        type: MessageType.OFFSCREEN_LAYOUT_RESULT,
        payload: {
          requestId,
          layout
        }
      });
    } catch (error) {
      chrome.runtime.sendMessage({
        type: MessageType.OFFSCREEN_LAYOUT_RESULT,
        payload: {
          requestId,
          error: serializeError(error)
        }
      });
    }
  }
});

function serializeError(error) {
  if (typeof error === "string") {
    return { message: error };
  }
  return {
    name: error?.name || "Error",
    message: error?.message || "Renderer failure",
    stack: error?.stack
  };
}

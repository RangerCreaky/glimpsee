export const MessageType = Object.freeze({
  PREPARE_TRANSLATION: "babelview.prepare-translation",
  TRANSLATE_IMAGE: "babelview.translate-image",
  CANCEL_TRANSLATION: "babelview.cancel-translation",
  TRANSLATION_RESULT: "babelview.translation-result",
  TRANSLATION_ERROR: "babelview.translation-error",
  OFFSCREEN_LAYOUT_REQUEST: "babelview.offscreen.layout-request",
  OFFSCREEN_LAYOUT_RESULT: "babelview.offscreen.layout-result",
  GET_PREFERENCES: "babelview.get-preferences",
  SAVE_PREFERENCES: "babelview.save-preferences",
  PREFS_UPDATED: "babelview.preferences-updated",
  OPEN_SIDEBAR: "babelview.open-sidebar",
  OPEN_OPTIONS_PAGE: "babelview.open-options-page"
});

export const PortName = Object.freeze({
  TRANSLATION_STREAM: "babelview.translation-stream"
});

export const TranslationMode = Object.freeze({
  LITERAL: "literal",
  LOCALIZED: "localized",
  BOTH: "both"
});

export const ProcessingMode = Object.freeze({
  TRANSLATE: "translate",
  INSIGHTS: "insights",
  TABLE: "table",
  MEME: "meme",
  RECIPE: "recipe",
  PRODUCT: "product"
});

export function isMessageOfType(message, type) {
  return Boolean(message && typeof message === "object" && message.type === type);
}

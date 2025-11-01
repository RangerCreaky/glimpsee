import { TranslationMode } from "../messages.js";

export async function buildRewrites(translatedResponse, { mode = TranslationMode.BOTH, signal } = {}) {
  if (mode === TranslationMode.LITERAL) {
    return translatedResponse;
  }

  const translatedText = translatedResponse?.translatedText;
  if (!translatedText) {
    return translatedResponse;
  }

  if (typeof Rewriter?.create !== "function") {
    console.warn("Rewriter API is not available; falling back to literal translation.");
    return {
      ...translatedResponse,
      localizedText: translatedText
    };
  }

  const rewriter = await Rewriter.create({
    signal,
    tone: "more-casual",
    strategy: "meaning-preserving",
    audience: "general"
  });

  try {
    const localized = await rewriter.rewrite(translatedText, {
      instructions: "Adapt humor, idioms, and cultural references for the target audience while preserving meaning."
    });
    console.debug("[Glimpse] Rewriter output", {
      original: translatedText,
      localized
    });

    return {
      ...translatedResponse,
      localizedText: localized || translatedText
    };
  } catch (error) {
    console.warn("Rewriter failed", error);
    return {
      ...translatedResponse,
      localizedText: translatedText
    };
  } finally {
    rewriter.destroy?.();
  }
}

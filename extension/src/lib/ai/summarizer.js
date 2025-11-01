export async function summarizeFromRegions(response, { targetLanguage, signal } = {}) {
  const text = response?.localizedText || response?.translatedText;

  if (!text?.trim()) {
    return null;
  }

  if (typeof Summarizer?.create !== "function") {
    console.warn("[Glimpse] Summarizer API not available, skipping");
    return null;
  }

  try {
    const summarizer = await Summarizer.create({
      signal,
      type: "key-points",
      length: "short",
      format: "markdown",
      expectedInputLanguages: [targetLanguage],
      outputLanguage: targetLanguage,
      sharedContext: "Summarize the translated text from the image."
    });

    try {
      const summary = await summarizer.summarize(text);
      console.debug("[Glimpse] Summarizer output", { text, summary });
      return summary?.trim() || null;
    } catch (error) {
      console.warn("[Glimpse] Summarizer failed, skipping:", error.message);
      return null;
    } finally {
      summarizer.destroy?.();
    }
  } catch (error) {
    console.warn("[Glimpse] Summarizer creation failed, skipping:", error.message);
    return null;
  }
}

export async function proofreadBatch(response, { signal } = {}) {
  if (typeof Proofreader?.create !== "function") {
    console.warn("[Glimpse] Proofreader API not available, skipping");
    return response;
  }

  const targetLanguage = response?.targetLanguage;
  if (!targetLanguage) {
    return response;
  }

  try {
    const proofreader = await Proofreader.create({
      signal,
      includeCorrectionTypes: false,
      includeCorrectionExplanations: false,
      expectedInputLanguages: [targetLanguage]
    });

    try {
      const result = { ...response };

      if (response.translatedText) {
        result.translatedText = await normalizeText(proofreader, response.translatedText);
      }
      if (response.localizedText) {
        result.localizedText = await normalizeText(proofreader, response.localizedText);
      }

      return result;
    } finally {
      proofreader.destroy?.();
    }
  } catch (error) {
    console.warn("[Glimpse] Proofreader failed, skipping:", error.message);
    return response;
  }
}

async function normalizeText(proofreader, text) {
  if (!text?.trim()) {
    return text;
  }
  try {
    const output = await proofreader.proofread(text);
    console.debug('[Glimpse] Proofreader output', { original: text, corrected: output?.correctedInput });
    return output?.correctedInput || text;
  } catch (error) {
    console.warn("Proofreader failed for text", error);
    return text;
  }
}

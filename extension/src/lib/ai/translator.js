import { TranslationMode } from "../messages.js";

export async function translateTextSpans(extraction_response, { targetLanguage, sourceLanguage, mode = TranslationMode.BOTH, signal } = {}) {

  if (typeof Translator?.availability !== "function") {
    throw new Error("Translator API is not available.");
  }

  // Extract text from dynamic response structure
  const extractedText = extractTextFromResponse(extraction_response);

  if (!extractedText) {
    console.warn("[Glimpse] No text found to translate");
    return {
      originalResponse: extraction_response,
      originalText: "",
      translatedText: "",
      targetLanguage
    };
  }

  console.log("[Glimpse] Extracted text:", extractedText);
  console.log("[Glimpse] Target language:", targetLanguage);

  // Always detect source language from the extracted text
  let detectedSource = null;

  if (typeof LanguageDetector?.create === "function") {
    let detector;
    try {
      detector = await LanguageDetector.create({ signal });
      const [best] = await detector.detect(extractedText);
      console.log("[Glimpse] Language detection result:", best);

      if (best?.detectedLanguage) {
        detectedSource = best.detectedLanguage;
        console.log("[Glimpse] Detected source language:", detectedSource);
      }
    } catch (error) {
      console.warn("[Glimpse] Language detection failed:", error);
    } finally {
      detector?.destroy?.();
    }
  }

  // If detection failed and sourceLanguage was provided as hint, use it
  if (!detectedSource && sourceLanguage) {
    detectedSource = sourceLanguage;
    console.log("[Glimpse] Using provided source language hint:", detectedSource);
  }

  const canonicalTarget = canonicalizeLanguage(targetLanguage);
  const canonicalSource = canonicalizeLanguage(detectedSource);

  // Check if source and target are the same
  if (canonicalTarget && canonicalSource && canonicalTarget === canonicalSource) {
    console.log("[Glimpse] Translator skipped: source and target language are identical");
    return {
      originalResponse: extraction_response,
      originalText: extractedText,
      translatedText: extractedText,
      sourceLanguage: detectedSource,
      targetLanguage
    };
  }

  // Check translator availability
  const availabilityOptions = {
    targetLanguage
  };
  if (detectedSource) {
    availabilityOptions.sourceLanguage = detectedSource;
  }

  let availability = await Translator.availability(availabilityOptions).catch(() => "unavailable");
  console.debug("[Glimpse] Translator availability:", availabilityOptions, availability);

  if (availability === "unavailable") {
    throw new Error(`No translator available for ${(detectedSource || "auto").toUpperCase()} -> ${targetLanguage.toUpperCase()}.`);
  }

  // Create translator
  const createOptions = {
    signal,
    targetLanguage
  };
  if (detectedSource) {
    createOptions.sourceLanguage = detectedSource;
  }

  const translator = await Translator.create(createOptions);

  try {
    const translatedText = await translator.translate(extractedText);
    console.log('[Glimpse] Translation complete:', {
      source: createOptions.sourceLanguage || 'auto',
      target: targetLanguage,
      original: extractedText,
      translated: translatedText
    });

    return {
      originalResponse: extraction_response,
      originalText: extractedText,
      translatedText,
      sourceLanguage: detectedSource || createOptions.sourceLanguage,
      targetLanguage
    };
  } finally {
    translator.destroy?.();
  }
}

function extractTextFromResponse(response) {
  if (!response || typeof response !== 'object') {
    return "";
  }

  const textParts = [];

  // Strategy 1: Look for text/caption fields that contain actual extracted text
  const primaryTextFields = ['text', 'caption', 'extracted_text', 'ocr_text'];
  for (const field of primaryTextFields) {
    if (response[field] && typeof response[field] === 'string') {
      const text = response[field].trim();
      // Only return if it looks like actual text content (not a description)
      if (text && !text.toLowerCase().startsWith('the image') && !text.toLowerCase().startsWith('the text')) {
        return text;
      }
    }
  }

  // Strategy 2: Extract text from visual_elements array looking for Text Overlay
  if (Array.isArray(response.visual_elements)) {
    response.visual_elements.forEach(element => {
      if (element.element && typeof element.element === 'string') {
        if (element.element === 'Text Overlay' || element.element.toLowerCase().includes('text')) {
          if (element.text && typeof element.text === 'string') {
            textParts.push(element.text);
          } else if (element.content && typeof element.content === 'string') {
            textParts.push(element.content);
          }
        }
      }
    });
  }

  if (textParts.length > 0) {
    return textParts.join("\n\n");
  }

  // Strategy 3: Check if spans array exists
  if (Array.isArray(response.spans) && response.spans.length > 0) {
    return response.spans.map(s => s.originalText || s.text || "").filter(Boolean).join("\n");
  }

  // Strategy 4: Try other common text fields
  const secondaryTextFields = ['content', 'originalText', 'value', 'message'];
  for (const field of secondaryTextFields) {
    if (response[field] && typeof response[field] === 'string') {
      return response[field];
    }
  }

  // Strategy 5: Check for nested text in output
  if (response.output && typeof response.output === 'string') {
    return response.output;
  }

  // Strategy 6: Last resort - use image_description if it contains the actual text
  if (response.image_description && typeof response.image_description === 'string') {
    const desc = response.image_description;
    // Try to extract quoted text from description
    const quoteMatch = desc.match(/"([^"]+)"/g);
    if (quoteMatch && quoteMatch.length > 0) {
      return quoteMatch.map(q => q.replace(/"/g, '')).join('\n');
    }
    // Try to extract text after "reads:" or "says:"
    const readsMatch = desc.match(/(?:reads|says|text):\s*["']?([^"'.]+)["']?/i);
    if (readsMatch && readsMatch[1]) {
      return readsMatch[1].trim();
    }
  }

  return "";
}

function canonicalizeLanguage(language) {
  return language ? String(language).toLowerCase().split("-")[0] : "";
}

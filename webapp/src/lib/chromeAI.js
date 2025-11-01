// Chrome Built-in AI API utilities
// These APIs are available in Chrome 128+ with flags enabled
// Updated to support both new global LanguageModel API and legacy window.ai API

/**
 * Clean LLM response by removing markdown code blocks and ensuring valid JSON
 */
function cleanLLMResponse(response) {
  // Trim whitespace first
  let cleaned = response.trim();

  // Check if it has markdown code blocks
  if (cleaned.includes('```')) {
    // Remove markdown code blocks (```json, ```javascript, etc.)
    cleaned = cleaned.replace(/```(?:json|javascript|js|python|html|css|xml|yaml|yml|sql|bash|sh|markdown|md|text|tsx|jsx)?\s*\n?/gi, '');
    // Also remove closing ```
    cleaned = cleaned.replace(/```/g, '');
    cleaned = cleaned.trim();
  }

  // Try to parse as JSON
  try {
    JSON.parse(cleaned);
    // If successful, it's already valid JSON, return as is
    return cleaned;
  } catch (e) {
    // Not valid JSON, wrap it as a simple string object
    return JSON.stringify({ text: cleaned });
  }
}

/**
 * Ensure code extraction responses are well-formed markdown with fenced blocks.
 * Handles unstable Prompt API responses that may add explanations or omit fences.
 */
function sanitizeCodeMarkdown(raw) {
  if (!raw) return "";

  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";

  const lines = normalized.split("\n");
  const sections = [];
  let pendingHeading = null;
  let insideBlock = false;
  let blockLanguage = "";
  let blockLines = [];

  const flushBlock = () => {
    if (!blockLines.length) {
      pendingHeading = null;
      blockLanguage = "";
      return;
    }

    const language = (blockLanguage || "plaintext").toLowerCase();
    const code = blockLines.join("\n").replace(/\s*$/, "");
    let headingLine = pendingHeading ? pendingHeading.trim() : "";

    if (headingLine && !/^#{1,6}\s/.test(headingLine)) {
      headingLine = headingLine.replace(/[:：]\s*$/, "");
      if (headingLine) {
        headingLine = `## ${headingLine}`;
      }
    }

    sections.push({
      heading: headingLine || null,
      language: language || "plaintext",
      code,
    });

    pendingHeading = null;
    blockLanguage = "";
    blockLines = [];
  };

  lines.forEach((line) => {
    const trimmed = line.trimEnd();

    if (insideBlock) {
      if (trimmed.startsWith("```")) {
        flushBlock();
        insideBlock = false;
      } else {
        blockLines.push(line);
      }
      return;
    }

    const trimmedStart = trimmed.trimStart();
    if (!trimmedStart) {
      return;
    }

    if (trimmedStart.startsWith("```")) {
      insideBlock = true;
      blockLanguage = trimmedStart.slice(3).trim();
      blockLines = [];
      return;
    }

    if (/^#{1,6}\s/.test(trimmedStart)) {
      pendingHeading = trimmedStart;
      return;
    }

    if (/[.:]\s*$/.test(trimmedStart) && trimmedStart.length <= 80) {
      pendingHeading = trimmedStart;
    }
  });

  if (insideBlock) {
    flushBlock();
  }

  if (!sections.length) {
    const fallback = normalized.replace(/```/g, "").trim();
    if (!fallback) return "";
    return `\`\`\`plaintext\n${fallback}\n\`\`\``;
  }

  return sections
    .map((section) => {
      const heading = section.heading ? `${section.heading}\n` : "";
      return `${heading}\`\`\`${section.language || "plaintext"}\n${section.code}\n\`\`\``;
    })
    .join("\n\n");
}

/**
 * Check if Chrome AI APIs are available
 */
export async function checkAIAvailability() {
  const availability = {
    prompt: false,
    translator: false,
    summarizer: false,
    writer: false,
    rewriter: false,
  };

  // Guard SSR / prerender
  if (typeof window === "undefined") return availability;

  // ---- Prompt / Language Model ----
  try {
    // Prefer the new global API
    if (typeof window.LanguageModel?.availability === "function") {
      const a = await window.LanguageModel.availability({
        expectedInputs: [{ type: "text" }, { type: "image" }],
      }).catch(() => "unavailable");
      availability.prompt = /^(readily|available|after-download)$/i.test(String(a));
    } else if (window.ai?.languageModel?.capabilities) {
      // Fallback to older window.ai shape
      const caps = await window.ai.languageModel.capabilities();
      availability.prompt = /^(readily|available|after-download)$/i.test(String(caps?.available));
    } else if (window.ai?.canCreateTextSession) {
      const a = await window.ai.canCreateTextSession();
      availability.prompt = /^(readily|available|after-download)$/i.test(String(a));
    }
  } catch (e) {
    console.warn("Prompt API check failed:", e);
  }

  // ---- Translator ----
  try {
    if (window.Translator?.availability) {
      const t = await window.Translator.availability({
        sourceLanguage: "en",
        targetLanguage: "es",
      });
      availability.translator = /^(readily|available|after-download)$/i.test(String(t));
    } else if (window.translation?.canTranslate) {
      const t = await window.translation.canTranslate({
        sourceLanguage: "en",
        targetLanguage: "es",
      });
      availability.translator = /^(readily|available|after-download)$/i.test(String(t));
    }
  } catch (e) {
    console.warn("Translator API check failed:", e);
  }

  // ---- Summarizer ----
  try {
    if (window.ai?.summarizer?.capabilities) {
      const caps = await window.ai.summarizer.capabilities();
      availability.summarizer = /^(readily|available|after-download)$/i.test(String(caps?.available));
    }
  } catch (e) {
    console.warn("Summarizer API check failed:", e);
  }

  // ---- Writer ----
  try {
    if (window.ai?.writer?.capabilities) {
      const caps = await window.ai.writer.capabilities();
      availability.writer = /^(readily|available|after-download)$/i.test(String(caps?.available));
    }
  } catch (e) {
    console.warn("Writer API check failed:", e);
  }

  // ---- Rewriter ----
  try {
    if (window.ai?.rewriter?.capabilities) {
      const caps = await window.ai.rewriter.capabilities();
      availability.rewriter = /^(readily|available|after-download)$/i.test(String(caps?.available));
    }
  } catch (e) {
    console.warn("Rewriter API check failed:", e);
  }

  return availability;
}

/**
 * Create a Prompt API session for image analysis
 * Supports both new global LanguageModel and legacy window.ai API
 */
export async function createPromptSession(systemPrompt, expectedInputs = [{ type: "text" }, { type: "image" }], outputLanguage = 'en') {
  // Try new global API first
  if (typeof window.LanguageModel?.create === "function") {
    try {
      const session = await window.LanguageModel.create({
        systemPrompt,
        expectedInputs,
        outputLanguage
      });
      return session;
    } catch (e) {
      console.warn("Failed to create session with global LanguageModel:", e);
    }
  }

  // Fallback to legacy window.ai API
  if (window.ai?.languageModel?.create) {
    try {
      const session = await window.ai.languageModel.create({
        systemPrompt,
        expectedInputs,
        outputLanguage
      });
      return session;
    } catch (e) {
      console.warn("Failed to create session with window.ai:", e);
    }
  }

  throw new Error('Prompt API not available');
}

/**
 * Extract text from an image using Prompt API
 */
export async function extractTextFromImage(imageBlob, outputLanguage = 'en') {
  const EXTRACTION_PROMPT = `Extract all visible text from the provided image exactly as it appears.
- Return the text in its ORIGINAL language (do NOT translate)
- Preserve exact spelling, punctuation, and formatting
- If no text is found, return: {"text": ""}
- Return JSON only, no markdown or commentary

Response format:
{
  "text": "the exact text from the image"
}`;

  const expectedInputs = [{ type: "text" }, { type: "image" }];

  if (typeof window.LanguageModel?.availability !== "function") {
    throw new Error("Prompt API is not available in this environment.");
  }

  const availability = await window.LanguageModel.availability({ expectedInputs }).catch(() => "unavailable");
  if (availability === "unavailable") {
    throw new Error("Prompt API is unavailable or not yet downloaded.");
  }

  const session = await createPromptSession(EXTRACTION_PROMPT.trim(), expectedInputs, outputLanguage);

  try {
    const imageBytes = await imageBlob.arrayBuffer();
    const promptText = "Extract all text from this image in its original language.";

    const response = await session.prompt([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: promptText,
            value: promptText
          },
          {
            type: "image",
            data: imageBytes,
            value: imageBytes,
            mimeType: imageBlob.type || "image/png"
          }
        ]
      }
    ]);

    console.debug("[Glimpse] Prompt API raw response", response);
    const cleaned = cleanLLMResponse(response);
    return JSON.parse(cleaned);
  } finally {
    session.destroy?.();
  }
}

/**
 * Extract text from response - handles various response formats
 */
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

  // Strategy 3: Check if texts array exists
  if (Array.isArray(response.texts) && response.texts.length > 0) {
    return response.texts.map(t => t.content || t.text || "").filter(Boolean).join("\n");
  }

  // Strategy 4: Try other common text fields
  const secondaryTextFields = ['content', 'originalText', 'value', 'message'];
  for (const field of secondaryTextFields) {
    if (response[field] && typeof response[field] === 'string') {
      return response[field];
    }
  }

  return "";
}

function buildDownloadMonitor(onDownloadProgress, availability) {
  if (typeof onDownloadProgress !== "function") {
    return undefined;
  }

  return (monitor) => {
    const handler = (event) => {
      try {
        const percentage = typeof event.loaded === "number"
          ? Math.min(100, Math.max(0, Math.round(event.loaded * 100)))
          : null;

        onDownloadProgress({
          availability,
          percentage,
          loaded: typeof event.loaded === "number" ? event.loaded : null,
          total: typeof event.total === "number" ? event.total : null
        });
      } catch (progressError) {
        console.warn("[Glimpse] Translator download progress handler failed:", progressError);
      }
    };

    monitor.addEventListener("downloadprogress", handler);
  };
}

/**
 * Prepare a Translator instance ahead of time (requires a user gesture).
 * Note: If sourceLanguage is not provided, it will be auto-detected from the text.
 * This function is primarily for pre-warming the translator. For actual translation,
 * use translateText() which handles language detection automatically.
 * 
 * IMPORTANT: You must provide either 'text' OR 'sourceLanguage' parameter.
 * If you provide 'text', the source language will be auto-detected.
 */
export async function createTranslatorInstance({
  text,  // Text to detect language from (required if sourceLanguage not provided)
  sourceLanguage,
  targetLanguage,
  onDownloadProgress
} = {}) {
  if (!targetLanguage) {
    throw new Error("Target language is required to initialize the Translator.");
  }

  if (typeof window.Translator?.availability !== "function") {
    throw new Error("Translator API is not available.");
  }

  // Detect source language if not provided
  let detectedSource = sourceLanguage;
  
  if (!detectedSource && text) {
    if (typeof window.LanguageDetector?.create === "function") {
      try {
        const detector = await window.LanguageDetector.create();
        const [best] = await detector.detect(text);
        if (best?.detectedLanguage) {
          detectedSource = best.detectedLanguage;
          console.log("[Glimpse] Auto-detected source language:", detectedSource);
        }
        detector.destroy?.();
      } catch (error) {
        console.warn("[Glimpse] Language detection failed:", error);
      }
    }
  }

  // If still no source language, throw error instead of defaulting
  if (!detectedSource) {
    throw new Error(
      "Cannot create translator: Source language could not be determined. " +
      "Please provide 'sourceLanguage' parameter or 'text' for auto-detection. " +
      "Tip: Extract text from image FIRST using extractTextFromImage(), then translate."
    );
  }

  // Check if source and target are the same
  const canonicalSource = detectedSource.toLowerCase().split('-')[0];
  const canonicalTarget = targetLanguage.toLowerCase().split('-')[0];

  if (canonicalSource === canonicalTarget) {
    throw new Error(
      `Cannot create translator: Source and target languages are the same (${canonicalSource.toUpperCase()}). ` +
      "No translation needed."
    );
  }

  // Chrome Translator API requires both sourceLanguage and targetLanguage
  const availabilityOptions = {
    sourceLanguage: detectedSource,
    targetLanguage
  };

  // Check availability before creating translator
  let availability = "unavailable";
  try {
    availability = await window.Translator.availability(availabilityOptions);
  } catch (error) {
    console.warn("[Glimpse] Translator availability check failed:", error);
  }

  console.debug("[Glimpse] Translator availability:", availabilityOptions, availability);

  if (availability === "unavailable") {
    throw new Error(`No translator available for ${detectedSource.toUpperCase()} -> ${targetLanguage.toUpperCase()}.`);
  }

  // Create translator with monitor for download progress
  const createOptions = {
    sourceLanguage: detectedSource,
    targetLanguage
  };

  if (availability === "downloadable" || availability === "downloading") {
    createOptions.monitor = buildDownloadMonitor(onDownloadProgress, availability);
  }

  const translator = await window.Translator.create(createOptions);

  return {
    translator,
    availability,
    sourceLanguage: detectedSource
  };
}

/**
 * Translate text using Translator API with explicit sequential flow
 * 
 * SEQUENTIAL FLOW:
 * 1. Detect source language from text
 * 2. Validate source ≠ target
 * 3. Create translator with detected pair
 * 4. Translate
 * 
 * @param {string} text - Text to translate (required)
 * @param {string} sourceLanguage - Source language code (if null, will be detected)
 * @param {string} targetLanguage - Target language code from dropdown (required)
 * @param {Object} options - Additional options
 */
export async function translateText(text, sourceLanguage, targetLanguage, options = {}) {
  const {
    existingTranslator = null,
    availabilityOverride = null,
    onDownloadProgress = null
  } = options || {};

  if (!text || !text.trim()) {
    return {
      originalText: "",
      translatedText: "",
      sourceLanguage: null,
      targetLanguage
    };
  }

  if (!targetLanguage) {
    throw new Error("Target language is required for translation.");
  }

  // ========================================
  // STEP 1: DETECT SOURCE LANGUAGE
  // ========================================
  let detectedSource = sourceLanguage;

  if (!detectedSource) {
    if (typeof window.LanguageDetector?.create !== "function") {
      throw new Error("Language Detector API is not available. Cannot auto-detect source language.");
    }

    try {
      console.log("[Glimpse] Step 1: Detecting source language from text...");
      const detector = await window.LanguageDetector.create();
      const results = await detector.detect(text);
      
      if (results && results.length > 0 && results[0]?.detectedLanguage) {
        detectedSource = results[0].detectedLanguage;
        const confidence = results[0].confidence || 'unknown';
        console.log(`[Glimpse] ✓ Detected source language: ${detectedSource.toUpperCase()} (confidence: ${confidence})`);
      }
      
      detector.destroy?.();
    } catch (error) {
      console.error("[Glimpse] ✗ Language detection failed:", error);
      throw new Error(`Failed to detect source language: ${error.message}`);
    }
  }

  if (!detectedSource) {
    throw new Error("Could not detect source language from the provided text.");
  }

  // ========================================
  // STEP 2: VALIDATE LANGUAGE PAIR
  // ========================================
  console.log(`[Glimpse] Step 2: Validating language pair (${detectedSource.toUpperCase()} → ${targetLanguage.toUpperCase()})...`);
  
  const canonicalTarget = targetLanguage.toLowerCase().split("-")[0];
  const canonicalSource = detectedSource.toLowerCase().split("-")[0];

  if (canonicalTarget === canonicalSource) {
    console.log(`[Glimpse] ⚠ Source and target languages are identical (${canonicalSource.toUpperCase()}). No translation needed.`);
    return {
      originalText: text,
      translatedText: text,
      sourceLanguage: detectedSource,
      targetLanguage,
      skipped: true,
      reason: "Source and target languages are the same"
    };
  }

  // ========================================
  // STEP 3: CREATE TRANSLATOR
  // ========================================
  let translator = existingTranslator;
  let translatorAvailability = availabilityOverride;
  let destroyAfterUse = false;

  if (!translator) {
    if (typeof window.Translator?.create !== "function") {
      throw new Error("Translator API is not available.");
    }

    console.log(`[Glimpse] Step 3: Creating translator for ${detectedSource.toUpperCase()} → ${targetLanguage.toUpperCase()}...`);

    const availabilityOptions = { 
      sourceLanguage: detectedSource,
      targetLanguage 
    };

    translatorAvailability = await window.Translator.availability(availabilityOptions).catch(() => "unavailable");
    console.log(`[Glimpse] Translator availability: ${translatorAvailability}`);

    if (translatorAvailability === "unavailable") {
      throw new Error(
        `No translator available for ${detectedSource.toUpperCase()} → ${targetLanguage.toUpperCase()}. ` +
        `This language pair may not be supported.`
      );
    }

    const createOptions = { 
      sourceLanguage: detectedSource,
      targetLanguage 
    };

    if ((translatorAvailability === "after-download" || translatorAvailability === "downloading") && typeof onDownloadProgress === "function") {
      createOptions.monitor = buildDownloadMonitor(onDownloadProgress, translatorAvailability);
    }

    translator = await window.Translator.create(createOptions);
    console.log(`[Glimpse] ✓ Translator created successfully`);
    destroyAfterUse = true;
  }

  // ========================================
  // STEP 4: TRANSLATE
  // ========================================
  try {
    console.log(`[Glimpse] Step 4: Translating text...`);
    const translatedText = await translator.translate(text);
    
    console.log('[Glimpse] ✓ Translation complete:', {
      source: detectedSource,
      target: targetLanguage,
      originalLength: text.length,
      translatedLength: translatedText.length
    });

    return {
      originalText: text,
      translatedText,
      sourceLanguage: detectedSource,
      targetLanguage,
      skipped: false
    };
  } finally {
    if (destroyAfterUse && translator) {
      translator.destroy?.();
      console.log('[Glimpse] ✓ Translator cleaned up');
    }
  }
}

/**
 * Extract insights from an image (charts, infographics)
 */
export async function extractInsights(imageBlob, targetLanguage = 'en') {
  const languageInstruction = targetLanguage && targetLanguage !== 'en'
    ? `\n\nIMPORTANT: Provide all text content (title, insights, trends, conclusion) in ${targetLanguage.toUpperCase()} language.`
    : '';

  const INSIGHTS_PROMPT = `Analyze this image and extract insights. Return a JSON object with this structure:
{
  "visualizationType": "type of visualization (chart, infographic, diagram, etc.)",
  "title": "main title or heading",
  "keyInsights": ["insight 1", "insight 2", "..."],
  "dataPoints": [
    { "label": "data label", "value": "data value" }
  ],
  "trends": "description of trends or patterns",
  "conclusion": "main takeaway or conclusion"
}${languageInstruction}
Only return valid JSON, no markdown or commentary.`;

  const expectedInputs = [{ type: "text" }, { type: "image" }];
  const session = await createPromptSession(INSIGHTS_PROMPT.trim(), expectedInputs, targetLanguage);

  try {
    const imageBytes = await imageBlob.arrayBuffer();

    const response = await session.prompt([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Analyze this image and extract insights.",
            value: "Analyze this image and extract insights."
          },
          {
            type: "image",
            data: imageBytes,
            value: imageBytes,
            mimeType: imageBlob.type || "image/png"
          }
        ]
      }
    ]);

    const cleaned = cleanLLMResponse(response);
    return JSON.parse(cleaned);
  } finally {
    session.destroy?.();
  }
}

/**
 * Extract structured content (tables, recipes, products, memes)
 */
export async function extractContent(imageBlob, contentType, targetLanguage = 'en') {
  const languageInstruction = targetLanguage && targetLanguage !== 'en'
    ? `\n\nIMPORTANT: Provide all text content in ${targetLanguage.toUpperCase()} language.`
    : '';

  const prompts = {
    table: `Extract table data from this image. Return a JSON object with:
{
  "tables": [
    {
      "title": "table title",
      "headers": ["column 1", "column 2", "..."],
      "rows": [["cell 1", "cell 2"], ["cell 3", "cell 4"]],
      "notes": "any footnotes or additional notes"
    }
  ]
}${languageInstruction}`,
    meme: `Analyze this meme. Return a JSON object with:
{
  "template": "meme template name",
  "text": {
    "top": "top text",
    "bottom": "bottom text",
    "other": ["any other text"]
  },
  "context": "cultural or situational context",
  "meaning": "what the meme conveys",
  "humor": "explanation of the humor"
}${languageInstruction}`,
    recipe: `Extract recipe information from this image. Return a JSON object with:
{
  "dishName": "name of the dish",
  "cuisine": "cuisine type",
  "servings": "number of servings",
  "prepTime": "preparation time",
  "cookTime": "cooking time",
  "difficulty": "difficulty level",
  "ingredients": [
    { "item": "ingredient name", "quantity": "amount", "unit": "unit" }
  ],
  "instructions": ["step 1", "step 2", "..."],
  "notes": "additional notes or tips"
}${languageInstruction}`,
    product: `Extract product information from this image. Return a JSON object with:
{
  "productName": "product name",
  "brand": "brand name",
  "category": "product category",
  "price": "price with currency",
  "description": "product description",
  "features": ["feature 1", "feature 2", "..."],
  "specifications": [
    { "label": "spec name", "value": "spec value" }
  ],
  "size": "size or variant",
  "packaging": "packaging details"
}${languageInstruction}`
  };

  const systemPrompt = prompts[contentType] + '\nOnly return valid JSON, no markdown or commentary.';
  const expectedInputs = [{ type: "text" }, { type: "image" }];
  const session = await createPromptSession(systemPrompt, expectedInputs, targetLanguage);

  try {
    const imageBytes = await imageBlob.arrayBuffer();

    const response = await session.prompt([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Extract ${contentType} information from this image.`,
            value: `Extract ${contentType} information from this image.`
          },
          {
            type: "image",
            data: imageBytes,
            value: imageBytes,
            mimeType: imageBlob.type || "image/png"
          }
        ]
      }
    ]);

    const cleaned = cleanLLMResponse(response);
    return JSON.parse(cleaned);
  } finally {
    session.destroy?.();
  }
}

/**
 * Extract math equations from an image in markdown format
 */
export async function extractMathEquations(imageBlob, outputLanguage = 'en') {
  const MATH_PROMPT = `Extract all mathematical equations and formulas from this image in clean markdown format with LaTeX syntax.

CRITICAL RULES:
- Use ONLY LaTeX delimiters directly: $$equation$$ for display equations
- DO NOT use code blocks (no \`\`\`latex or \`\`\`)
- DO NOT wrap equations in any code formatting
- Use markdown headings (##) for equation labels/names
- Preserve the exact mathematical notation
- Keep output clean and readable

CORRECT format:
## Identity I
$$(a + b)^2 = a^2 + 2ab + b^2$$

## Identity II
$$(a - b)^2 = a^2 - 2ab + b^2$$

WRONG format (DO NOT USE):
\`\`\`latex
(a + b)^2 = a^2 + 2ab + b^2
\`\`\`

Return ONLY the clean markdown with LaTeX, no code blocks, no commentary.`;

  const expectedInputs = [{ type: "text" }, { type: "image" }];
  const session = await createPromptSession(MATH_PROMPT.trim(), expectedInputs, outputLanguage);

  try {
    const imageBytes = await imageBlob.arrayBuffer();

    const response = await session.prompt([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Extract all math equations from this image. Use clean markdown headings and LaTeX delimiters ($$equation$$). Do NOT use code blocks.",
            value: "Extract all math equations from this image. Use clean markdown headings and LaTeX delimiters ($$equation$$). Do NOT use code blocks."
          },
          {
            type: "image",
            data: imageBytes,
            value: imageBytes,
            mimeType: imageBlob.type || "image/png"
          }
        ]
      }
    ]);

    // Robust post-processing: Parse and restructure the response
    let cleaned = response.trim();

    // Step 1: Extract all equations and their labels/titles
    const equations = [];
    let currentLabel = null;

    // Split by lines and process
    const lines = cleaned.split('\n');
    let i = 0;

    while (i < lines.length) {
      const line = lines[i].trim();

      // Check if it's a heading (label/title)
      if (line.match(/^#{1,6}\s+(.+)$/) || line.match(/^(Identity|Equation|Formula|Expression)\s*[IVX\d]+:?/i)) {
        // Extract the label
        currentLabel = line.replace(/^#{1,6}\s+/, '').replace(/:\s*$/, '').trim();
        i++;
        continue;
      }

      // Check if it's a code block start
      if (line.match(/^```(?:latex|math|tex)?$/i)) {
        i++; // Skip the opening ```
        const equationLines = [];

        // Collect lines until closing ```
        while (i < lines.length && !lines[i].trim().match(/^```$/)) {
          equationLines.push(lines[i].trim());
          i++;
        }

        if (equationLines.length > 0) {
          const equation = equationLines.join(' ').trim();
          if (equation) {
            equations.push({
              label: currentLabel || `Equation ${equations.length + 1}`,
              equation: equation
            });
            currentLabel = null;
          }
        }
        i++; // Skip the closing ```
        continue;
      }

      // Check if line contains an equation (has math symbols or equals sign)
      if (line && (line.includes('=') || line.match(/[\+\-\*\/\^\\()]/)) && !line.startsWith('#')) {
        // Remove any backticks
        const equation = line.replace(/`/g, '').trim();

        if (equation && !equation.match(/^(Identity|Equation|Formula|Expression)/i)) {
          equations.push({
            label: currentLabel || `Equation ${equations.length + 1}`,
            equation: equation
          });
          currentLabel = null;
        }
      }

      i++;
    }

    // Step 2: Reconstruct as clean markdown with LaTeX
    if (equations.length === 0) {
      // Fallback: just clean the original response
      return cleaned
        .replace(/```(?:latex|math|tex)?\s*\n?/gi, '')
        .replace(/```/g, '')
        .replace(/`([^`]+)`/g, '$1')
        .trim();
    }

    // Build clean output
    const output = equations.map(({ label, equation }) => {
      // Ensure equation doesn't already have $$ delimiters
      const cleanEq = equation.replace(/^\$\$|\$\$$/g, '').trim();

      return `## ${label}\n$$${cleanEq}$$`;
    }).join('\n\n');

    return output;
  } finally {
    session.destroy?.();
  }
}

/**
 * Extract code from an image in markdown format
 */
export async function extractCodeFromImage(imageBlob, outputLanguage = 'en') {
  const CODE_PROMPT = `Extract all code from this image in clean markdown format with proper syntax highlighting.

CRITICAL RULES:
- Identify the programming language(s) in the image
- Use markdown code blocks with language specifiers: \`\`\`language
- Extract ALL code exactly as it appears
- Preserve indentation, spacing, and formatting
- Include comments if present
- If multiple code blocks, separate them clearly
- Add a heading for each code section if there are labels

CORRECT format:
## Function Name (if labeled)
\`\`\`python
def hello_world():
    print("Hello, World!")
\`\`\`

Return ONLY the formatted markdown with code blocks, no additional commentary.`;

  const expectedInputs = [{ type: "text" }, { type: "image" }];
  const session = await createPromptSession(CODE_PROMPT.trim(), expectedInputs, outputLanguage);

  try {
    const imageBytes = await imageBlob.arrayBuffer();

    const response = await session.prompt([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Extract all code from this image. Use clean markdown code blocks with language specifiers.",
            value: "Extract all code from this image. Use clean markdown code blocks with language specifiers."
          },
          {
            type: "image",
            data: imageBytes,
            value: imageBytes,
            mimeType: imageBlob.type || "image/png"
          }
        ]
      }
    ]);

    // Post-process to ensure proper code block formatting
    let cleaned = response.trim();

    // Ensure the string only contains headings + fenced code blocks
    cleaned = sanitizeCodeMarkdown(cleaned);

    return cleaned;
  } finally {
    session.destroy?.();
  }
}

/**
 * Explain code using Prompt API
 */
export async function explainCode(code, outputLanguage = 'en') {
  const EXPLAIN_PROMPT = `You are a programming instructor. Explain the given code in clear, understandable terms.

For the code:
- Explain what the code does overall
- Break down each important section/function
- Describe key variables and their purpose
- Explain any algorithms or logic used
- Mention any best practices or potential improvements
- Use simple language that a beginner can understand

Return your explanation in well-formatted markdown with clear sections and headings.`;

  const expectedInputs = [{ type: "text" }];
  const session = await createPromptSession(EXPLAIN_PROMPT.trim(), expectedInputs, outputLanguage);

  try {
    const response = await session.prompt([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Please explain this code:\n\n${code}`,
            value: `Please explain this code:\n\n${code}`
          }
        ]
      }
    ]);

    return response.trim();
  } finally {
    session.destroy?.();
  }
}

/**
 * Explain math equations using Prompt API
 */
export async function explainMathEquations(equations, outputLanguage = 'en') {
  const EXPLAIN_PROMPT = `You are a mathematics teacher. Explain the given mathematical equations in clear, understandable terms.

For each equation:
- Explain what the equation represents
- Describe each variable and its meaning
- Explain the mathematical concepts involved
- Provide real-world context or applications if applicable
- Use simple language that a student can understand

Return your explanation in well-formatted markdown with clear sections and headings.`;

  const expectedInputs = [{ type: "text" }];
  const session = await createPromptSession(EXPLAIN_PROMPT.trim(), expectedInputs, outputLanguage);

  try {
    const response = await session.prompt([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Please explain these equations:\n\n${equations}`,
            value: `Please explain these equations:\n\n${equations}`
          }
        ]
      }
    ]);

    return response.trim();
  } finally {
    session.destroy?.();
  }
}

/**
 * Smart analysis (prices, measurements, addresses, events, math)
 */
export async function analyzeImageSmart(imageBlob, focusMode = 'prices', targetLanguage = 'en') {
  const languageInstruction = targetLanguage && targetLanguage !== 'en'
    ? `\n\nIMPORTANT: Provide all text content (context, descriptions, event names, locations) in ${targetLanguage.toUpperCase()} language.`
    : '';

  const prompts = {
    prices: `Analyze this image for prices, currencies, and measurements. Return a JSON object with:
{
  "currencies": [
    { "amount": number, "currency": "USD", "context": "what it's for" }
  ],
  "measurements": [
    { "value": number, "unit": "kg", "type": "weight", "context": "what it measures" }
  ]
}${languageInstruction}`,
    locations: `Analyze this image for addresses and events. Return a JSON object with:
{
  "addresses": [
    { "fullAddress": "complete address", "street": "", "city": "", "state": "", "zip": "" }
  ],
  "events": [
    { "name": "event name", "date": "date", "time": "time", "location": "location", "description": "details" }
  ]
}${languageInstruction}`
  };

  const systemPrompt = prompts[focusMode] + '\nOnly return valid JSON, no markdown or commentary.';
  const expectedInputs = [{ type: "text" }, { type: "image" }];
  const session = await createPromptSession(systemPrompt, expectedInputs, targetLanguage);

  try {
    const imageBytes = await imageBlob.arrayBuffer();

    const response = await session.prompt([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Analyze this image for ${focusMode}.`,
            value: `Analyze this image for ${focusMode}.`
          },
          {
            type: "image",
            data: imageBytes,
            value: imageBytes,
            mimeType: imageBlob.type || "image/png"
          }
        ]
      }
    ]);

    console.debug("[Glimpse] Smart analysis raw response:", response);
    const cleaned = cleanLLMResponse(response);
    console.debug("[Glimpse] Smart analysis cleaned response:", cleaned);
    const parsed = JSON.parse(cleaned);
    console.debug("[Glimpse] Smart analysis parsed response:", parsed);
    return parsed;
  } finally {
    session.destroy?.();
  }
}

/**
 * Detect language
 */
export async function detectLanguage(text) {
  if (!window.LanguageDetector?.create) {
    throw new Error('Language Detector API not available');
  }

  const detector = await window.LanguageDetector.create();

  try {
    const results = await detector.detect(text);
    detector.destroy?.();
    return results[0]; // Return most likely language
  } catch (error) {
    detector.destroy?.();
    throw error;
  }
}

/**
 * Format text as markdown for better presentation
 */
export async function formatAsMarkdown(text, sourceLanguage, targetLanguage) {
  const MARKDOWN_PROMPT = `You are a formatting assistant. Convert the provided text into well-structured markdown format.

Rules:
- Use headings (##, ###) for main topics or sections
- Use **bold** for important terms or emphasis
- Use bullet points (-) for lists
- Use blockquotes (>) for quotes or important notices
- Add line breaks for better readability
- Keep the EXACT same language as the input text
- Do NOT translate or change the meaning
- Only improve the formatting and structure

Return ONLY the formatted markdown text, no explanations or additional comments.`;

  const expectedInputs = [{ type: "text" }];
  const outputLanguage = targetLanguage || sourceLanguage || 'en';
  const session = await createPromptSession(MARKDOWN_PROMPT.trim(), expectedInputs, outputLanguage);

  try {
    const response = await session.prompt([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: text,
            value: text
          }
        ]
      }
    ]);

    return response.trim();
  } finally {
    session.destroy?.();
  }
}

/**
 * Convert blob to base64 for serialization
 */
export async function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Convert base64 to blob
 */
export async function base64ToBlob(base64) {
  const response = await fetch(base64);
  return await response.blob();
}

/**
 * Currency conversion (simplified - in production, use real rates)
 */
export function convertCurrency(amount, fromCurrency, toCurrency) {
  // Simplified conversion rates (should be fetched from an API in production)
  const rates = {
    USD: 1,
    EUR: 0.85,
    GBP: 0.73,
    JPY: 110,
    INR: 74,
  };

  if (!rates[fromCurrency] || !rates[toCurrency]) {
    return null;
  }

  const usdAmount = amount / rates[fromCurrency];
  return (usdAmount * rates[toCurrency]).toFixed(2);
}

/**
 * Unit conversion
 */
export function convertUnit(value, fromUnit, toUnit, type) {
  const conversions = {
    length: {
      m: 1,
      km: 0.001,
      ft: 3.28084,
      mi: 0.000621371
    },
    weight: {
      kg: 1,
      g: 1000,
      lb: 2.20462,
      oz: 35.274
    },
    volume: {
      l: 1,
      ml: 1000,
      gal: 0.264172
    },
    temperature: {
      c: (v) => v,
      f: (v) => (v * 9/5) + 32,
      k: (v) => v + 273.15
    }
  };

  if (!conversions[type]) return null;

  const conversion = conversions[type];

  if (type === 'temperature') {
    // Temperature needs special handling
    return conversion[toUnit](value).toFixed(2);
  }

  if (!conversion[fromUnit] || !conversion[toUnit]) {
    return null;
  }

  const baseValue = value / conversion[fromUnit];
  return (baseValue * conversion[toUnit]).toFixed(2);
}

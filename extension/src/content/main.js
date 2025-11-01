(async () => {
  const { MessageType, TranslationMode, ProcessingMode } = await import(chrome.runtime.getURL("src/lib/messages.js"));
  const { SUPPORTED_LANGUAGES } = await import(chrome.runtime.getURL("src/lib/languages.js"));
  const { extractInsights } = await import(chrome.runtime.getURL("src/lib/ai/insights.js"));
  const { extractContent } = await import(chrome.runtime.getURL("src/lib/ai/content-extractor.js"));
  const { analyzeImageSmart, convertCurrency, convertUnit } = await import(chrome.runtime.getURL("src/lib/ai/smart-analyzer.js"));

  const state = {
    preferences: null,
    jobSources: new Map(),
    imageCounter: 0
  };

  let sidebar;

  init().catch((error) => console.error("Glimpse content script failed to initialize", error));

  async function init() {
    state.preferences = await requestPreferences().catch(() => null);
    sidebar = new TranslationSidebar({
      languages: SUPPORTED_LANGUAGES,
      onSelectJob: (jobId) => focusJobImage(jobId),
      onProcess: (jobId) => processJob(jobId)
    });
    sidebar.updatePreferences(state.preferences);

    observeImages();

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      switch (message.type) {
        case MessageType.OPEN_SIDEBAR:
          sidebar.open();
          break;
        case MessageType.PREPARE_TRANSLATION:
          handlePrepareTranslation(message.payload);
          break;
        case MessageType.TRANSLATION_RESULT:
          handleTranslationResult(message.payload);
          break;
        case MessageType.TRANSLATION_ERROR:
          handleTranslationError(message.payload);
          break;
        case MessageType.PREFS_UPDATED:
          state.preferences = message.payload;
          sidebar.updatePreferences(message.payload);
          break;
        default:
          break;
      }
      sendResponse?.();
    });
  }

  async function requestPreferences() {
    const response = await chrome.runtime.sendMessage({ type: MessageType.GET_PREFERENCES }).catch(() => null);
    if (response?.ok) {
      return response.preferences;
    }
    return null;
  }

  function observeImages() {
    const seen = new WeakSet();

    const processImage = (img) => {
      if (seen.has(img) || !isEligibleImage(img)) {
        return;
      }
      seen.add(img);
      setupImageControls(img);
    };

    document.querySelectorAll("img").forEach(processImage);

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        mutation.addedNodes?.forEach((node) => {
          if (node instanceof HTMLImageElement) {
            processImage(node);
          } else if (node instanceof HTMLElement) {
            node.querySelectorAll?.("img")?.forEach(processImage);
          }
        });
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  function isEligibleImage(img) {
    if (!(img instanceof HTMLImageElement)) {
      return false;
    }
    if (!img.src || img.width === 0 || img.height === 0) {
      return false;
    }
    return true;
  }

  function setupImageControls(image) {
    const id = `bv-img-${++state.imageCounter}`;
    image.dataset.babelviewId = id;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "babelview-hover-button";
    button.textContent = "Analyze";
    button.title = "Analyze this image with Glimpse";

    const anchor = new FloatingElement(image, button, {
      align: "top-right",
      offsetX: -4,
      offsetY: 4
    });

    button.addEventListener("click", async (event) => {
      event.preventDefault();
      try {
        // Capture image and prepare it for processing
        await prepareImageForProcessing(image, { trigger: "hover-button" });
      } catch (error) {
        console.error("Failed to prepare image", error);
      }
    });

    button.addEventListener("mouseenter", () => button.classList.add("visible"));
    button.addEventListener("mouseleave", () => button.classList.remove("visible"));
    image.addEventListener("mouseenter", () => button.classList.add("visible"));
    image.addEventListener("mouseleave", () => {
      if (!button.matches(":hover")) {
        button.classList.remove("visible");
      }
    });

    state.jobSources.set(id, { image });
  }

  async function handlePrepareTranslation(payload) {
    if (payload?.imageUrl) {
      const image = findImageByUrl(payload.imageUrl);
      if (image) {
        await prepareImageForProcessing(image, { trigger: payload.trigger || "context-menu" });
      } else {
        console.warn("Glimpse could not locate image for URL", payload.imageUrl);
      }
    }
  }

  async function prepareImageForProcessing(image, meta = {}) {
    try {
      const jobId = crypto.randomUUID();
      const description = describeImage(image);

      // Capture the image
      const capture = await captureImage(image);

      // Store the captured image and metadata
      state.jobSources.set(jobId, {
        image,
        description,
        capture,
        meta
      });

      // Show in sidebar as ready to process
      sidebar.showReadyToProcess(jobId, {
        description,
        sourceUrl: image.currentSrc || image.src,
        capture
      });
    } catch (error) {
      console.error("Failed to prepare image", error);
      throw error;
    }
  }

  function findImageByUrl(url) {
    const absolute = new URL(url, document.baseURI).href;
    const candidate = Array.from(document.images).find(
      (img) => img.currentSrc === absolute || img.src === absolute
    );
    return candidate || null;
  }

  async function processJob(jobId) {
    const source = state.jobSources.get(jobId);
    if (!source) {
      console.error("No source data found for job", jobId);
      return;
    }

    const settings = sidebar.getCurrentSettings();
    const processingMode = settings.processingMode || "translate";
    const contentType = settings.contentType || "table";
    const smartType = settings.smartType || "prices";
    const targetLanguage = settings.targetLanguage || state.preferences?.targetLanguage || navigator.language?.split("-")[0] || "en";
    const translationMode = settings.translationMode || (state.preferences?.preferLiteral ? TranslationMode.LITERAL : TranslationMode.BOTH);

    // Determine the actual processing mode
    const actualMode = processingMode === "insights" ? contentType : processingMode;

    sidebar.showPending(jobId, {
      description: source.description,
      sourceUrl: source.image.currentSrc || source.image.src,
      targetLanguage,
      translationMode,
      processingMode: actualMode,
      enableProofread: settings.enableProofread ?? state.preferences?.autoProofread,
      enableSummary: settings.enableSummary ?? state.preferences?.autoSummarize
    });

    try {
      if (processingMode === "insights") {
        // Handle content extraction based on selected content type
        if (contentType === "chart") {
          // Use the original insights extraction for charts/infographics
          await processInsights(source.capture, jobId, targetLanguage);
        } else {
          // Use content extraction for other types
          await processContentExtraction(source.capture, jobId, contentType, targetLanguage);
        }
      } else if (processingMode === "smart") {
        // Handle smart analysis with selected type
        await processSmartAnalysis(source.capture, jobId, targetLanguage, smartType);
      } else {
        // Handle translation through background script
        const payload = await buildTranslationPayload(source.image, jobId, {
          targetLanguage,
          translationMode,
          enableProofread: settings.enableProofread,
          enableSummary: settings.enableSummary
        });
        const response = await chrome.runtime.sendMessage({
          type: MessageType.TRANSLATE_IMAGE,
          payload
        });
        if (response?.ok === false) {
          throw new Error(response?.error?.message || "Translation request failed.");
        }
      }
    } catch (error) {
      sidebar.showError(jobId, error instanceof Error ? error.message : String(error));
    }
  }

  async function processInsights(capture, jobId, targetLanguage) {
    try {
      const blob = new Blob([capture.bytes], { type: capture.type || "image/png" });

      // Extract insights using Prompt API (in English first for better accuracy)
      const rawResponse = await extractInsights(blob, { targetLanguage: "en" });

      // Clean and parse response
      let cleaned = rawResponse.trim();
      if (cleaned.includes('```')) {
        cleaned = cleaned.replace(/```(?:json|javascript|js)?\\s*\\n?/gi, '');
        cleaned = cleaned.replace(/```/g, '');
        cleaned = cleaned.trim();
      }

      let insightsData;
      try {
        insightsData = JSON.parse(cleaned);
      } catch (e) {
        // If parsing fails, treat the whole response as an insight
        insightsData = {
          visualizationType: "unknown",
          keyInsights: [cleaned],
          conclusion: cleaned
        };
      }

      console.log("[Glimpse] Insights extracted:", insightsData);

      // Translate insights to target language if not English
      if (targetLanguage && targetLanguage !== "en") {
        insightsData = await translateInsightsToLanguage(insightsData, targetLanguage);
      }

      // Format insights for display
      const result = {
        jobId,
        targetLanguage,
        insights: insightsData,
        processingMode: "insights"
      };

      sidebar.updateResult(jobId, result);
    } catch (error) {
      console.error("[Glimpse] Insights extraction failed:", error);
      throw error;
    }
  }

  async function translateInsightsToLanguage(insights, targetLanguage) {
    try {
      if (typeof Translator?.create !== "function") {
        console.warn("Translator API not available, returning English insights");
        return insights;
      }

      const translator = await Translator.create({
        sourceLanguage: "en",
        targetLanguage: targetLanguage
      });

      const translated = { ...insights };

      // Translate title
      if (insights.title) {
        translated.title = await translator.translate(insights.title);
      }

      // Translate key insights
      if (insights.keyInsights && insights.keyInsights.length > 0) {
        translated.keyInsights = await Promise.all(
          insights.keyInsights.map(insight => translator.translate(insight))
        );
      }

      // Translate trends
      if (insights.trends) {
        translated.trends = await translator.translate(insights.trends);
      }

      // Translate conclusion
      if (insights.conclusion) {
        translated.conclusion = await translator.translate(insights.conclusion);
      }

      // Data points labels only (keep values as-is)
      if (insights.dataPoints && insights.dataPoints.length > 0) {
        translated.dataPoints = await Promise.all(
          insights.dataPoints.map(async (dp) => ({
            label: await translator.translate(dp.label),
            value: dp.value
          }))
        );
      }

      translator.destroy?.();
      return translated;
    } catch (error) {
      console.error("Failed to translate insights:", error);
      return insights; // Return original if translation fails
    }
  }

  async function processContentExtraction(capture, jobId, contentType, targetLanguage) {
    try {
      const blob = new Blob([capture.bytes], { type: capture.type || "image/png" });

      // Extract content using Prompt API
      const rawResponse = await extractContent(blob, contentType, { targetLanguage });

      console.log(`[Glimpse] Raw response from ${contentType} extraction:`, rawResponse);

      // For now, just render the raw response as markdown
      const result = {
        jobId,
        targetLanguage,
        rawMarkdown: rawResponse,
        contentType,
        processingMode: contentType
      };

      sidebar.updateContentResult(jobId, result);
    } catch (error) {
      console.error(`[Glimpse] Content extraction (${contentType}) failed:`, error);
      throw error;
    }
  }

  async function processSmartAnalysis(capture, jobId, targetLanguage, smartType = "prices") {
    try {
      const blob = new Blob([capture.bytes], { type: capture.type || "image/png" });

      // Analyze image based on selected type
      const focusMode = smartType === "prices" ? "currencies and measurements" : "addresses and events";
      const rawResponse = await analyzeImageSmart(blob, { targetLanguage, focusMode });

      console.log("[Glimpse] Smart analysis raw response:", rawResponse);

      // Try to parse JSON
      let cleaned = rawResponse.trim();
      if (cleaned.includes('```')) {
        cleaned = cleaned.replace(/```(?:json|javascript|js)?\s*\n?/gi, '');
        cleaned = cleaned.replace(/```/g, '');
        cleaned = cleaned.trim();
      }

      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        cleaned = jsonMatch[0];
      }

      let analysisData;
      try {
        analysisData = JSON.parse(cleaned);
      } catch (e) {
        console.error("[Glimpse] Smart analysis JSON parse error:", e);
        // Fallback to markdown rendering
        const result = {
          jobId,
          targetLanguage,
          rawMarkdown: rawResponse,
          processingMode: "smart"
        };
        sidebar.updateSmartResult(jobId, result);
        return;
      }

      console.log("[Glimpse] Smart analysis parsed:", analysisData);

      // Perform conversions
      const conversions = performConversions(analysisData);

      const result = {
        jobId,
        targetLanguage,
        analysis: analysisData,
        conversions,
        processingMode: "smart"
      };

      sidebar.updateSmartResult(jobId, result);
    } catch (error) {
      console.error("[Glimpse] Smart analysis failed:", error);
      throw error;
    }
  }

  function performConversions(analysisData) {
    const conversions = {
      currencies: [],
      measurements: []
    };

    // Convert currencies to common currencies
    if (analysisData.currencies && analysisData.currencies.length > 0) {
      const targetCurrencies = ['USD', 'EUR', 'GBP', 'JPY', 'INR'];

      analysisData.currencies.forEach(curr => {
        const converted = {};
        targetCurrencies.forEach(targetCurr => {
          if (targetCurr !== curr.currency) {
            const result = convertCurrency(curr.amount, curr.currency, targetCurr);
            if (result) {
              converted[targetCurr] = result;
            }
          }
        });

        conversions.currencies.push({
          original: curr,
          converted
        });
      });
    }

    // Convert measurements to common units
    if (analysisData.measurements && analysisData.measurements.length > 0) {
      analysisData.measurements.forEach(measurement => {
        const type = measurement.type;
        let targetUnits = [];

        if (type === 'length') {
          targetUnits = ['m', 'km', 'ft', 'mi'];
        } else if (type === 'weight') {
          targetUnits = ['kg', 'g', 'lb', 'oz'];
        } else if (type === 'volume') {
          targetUnits = ['l', 'ml', 'gal'];
        } else if (type === 'temperature') {
          targetUnits = ['c', 'f', 'k'];
        }

        const converted = {};
        targetUnits.forEach(targetUnit => {
          if (targetUnit !== measurement.unit) {
            const result = convertUnit(measurement.value, measurement.unit, targetUnit, type);
            if (result) {
              converted[targetUnit] = result;
            }
          }
        });

        conversions.measurements.push({
          original: measurement,
          converted
        });
      });
    }

    return conversions;
  }

  async function translateContentToLanguage(content, contentType, targetLanguage) {
    try {
      if (typeof Translator?.create !== "function") {
        console.warn("Translator API not available, returning English content");
        return content;
      }

      const translator = await Translator.create({
        sourceLanguage: "en",
        targetLanguage: targetLanguage
      });

      const translated = { ...content };

      // Translate based on content type
      switch (contentType) {
        case "table":
          if (content.tables && content.tables.length > 0) {
            translated.tables = await Promise.all(
              content.tables.map(async (table) => ({
                title: await translator.translate(table.title),
                headers: await Promise.all(table.headers.map(h => translator.translate(h))),
                rows: await Promise.all(
                  table.rows.map(row =>
                    Promise.all(row.map(cell => translator.translate(cell)))
                  )
                ),
                notes: table.notes ? await translator.translate(table.notes) : ""
              }))
            );
          }
          break;

        case "meme":
          if (content.template) translated.template = await translator.translate(content.template);
          if (content.description) translated.description = await translator.translate(content.description);
          if (content.text) {
            translated.text = {
              top: content.text.top ? await translator.translate(content.text.top) : "",
              bottom: content.text.bottom ? await translator.translate(content.text.bottom) : "",
              other: content.text.other ? await Promise.all(content.text.other.map(t => translator.translate(t))) : []
            };
          }
          if (content.context) translated.context = await translator.translate(content.context);
          if (content.meaning) translated.meaning = await translator.translate(content.meaning);
          if (content.humor) translated.humor = await translator.translate(content.humor);
          break;

        case "recipe":
          if (content.dishName) translated.dishName = await translator.translate(content.dishName);
          if (content.cuisine) translated.cuisine = await translator.translate(content.cuisine);
          if (content.ingredients && content.ingredients.length > 0) {
            translated.ingredients = await Promise.all(
              content.ingredients.map(async (ing) => ({
                item: await translator.translate(ing.item),
                quantity: ing.quantity,
                unit: await translator.translate(ing.unit)
              }))
            );
          }
          if (content.instructions && content.instructions.length > 0) {
            translated.instructions = await Promise.all(
              content.instructions.map(step => translator.translate(step))
            );
          }
          if (content.notes) translated.notes = await translator.translate(content.notes);
          break;

        case "product":
          if (content.productName) translated.productName = await translator.translate(content.productName);
          if (content.brand) translated.brand = await translator.translate(content.brand);
          if (content.category) translated.category = await translator.translate(content.category);
          if (content.description) translated.description = await translator.translate(content.description);
          if (content.features && content.features.length > 0) {
            translated.features = await Promise.all(
              content.features.map(f => translator.translate(f))
            );
          }
          if (content.specifications && content.specifications.length > 0) {
            translated.specifications = await Promise.all(
              content.specifications.map(async (spec) => ({
                label: await translator.translate(spec.label),
                value: await translator.translate(spec.value)
              }))
            );
          }
          if (content.packaging) translated.packaging = await translator.translate(content.packaging);
          break;
      }

      translator.destroy?.();
      return translated;
    } catch (error) {
      console.error(`Failed to translate ${contentType} content:`, error);
      return content;
    }
  }

  async function buildTranslationPayload(image, jobId, overrides = {}) {
    const targetLanguage = overrides.targetLanguage || state.preferences?.targetLanguage || navigator.language?.split("-")[0] || "en";
    const preferLiteral = overrides.translationMode
      ? overrides.translationMode === TranslationMode.LITERAL
      : Boolean(state.preferences?.preferLiteral);
    const translationMode = overrides.translationMode || (preferLiteral ? TranslationMode.LITERAL : TranslationMode.BOTH);

    const capture = await captureImage(image);

    return {
      jobId,
      image: {
        ...(capture.bytes ? { bytes: capture.bytes } : {}),
        ...(capture.url ? { url: capture.url } : {}),
        type: capture.type,
        meta: {
          naturalWidth: capture.naturalWidth,
          naturalHeight: capture.naturalHeight,
          renderedWidth: capture.renderedWidth,
          renderedHeight: capture.renderedHeight,
          devicePixelRatio: window.devicePixelRatio,
          sourceUrl: capture.sourceUrl
        }
      },
      hints: {
        targetLanguage,
        contextDescription: describeImageContext(image)
      },
      targetLanguage,
      translationMode,
      enableProofread: overrides.enableProofread ?? state.preferences?.autoProofread,
      enableSummary: overrides.enableSummary ?? state.preferences?.autoSummarize
    };
  }

  async function captureImage(image) {
    const sourceUrl = image.currentSrc || image.src;
    const renderedWidth = image.getBoundingClientRect().width;
    const renderedHeight = image.getBoundingClientRect().height;

    const fetched = await fetchImageAsBlob(sourceUrl).catch(() => null);
    if (fetched) {
      const arrayBuffer = await fetched.blob.arrayBuffer();
      return {
        bytes: arrayBuffer,
        url: sourceUrl,
        type: fetched.blob.type || "image/png",
        naturalWidth: fetched.bitmap.width,
        naturalHeight: fetched.bitmap.height,
        renderedWidth,
        renderedHeight,
        sourceUrl
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    try {
      const blob = await new Promise((resolve, reject) =>
        canvas.toBlob(
          (result) => (result ? resolve(result) : reject(new Error("Unable to serialize image."))),
          "image/png"
        )
      );
      const arrayBuffer = await blob.arrayBuffer();
      return {
        bytes: arrayBuffer,
        url: sourceUrl,
        type: blob.type || "image/png",
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
        renderedWidth,
        renderedHeight,
        sourceUrl
      };
    } catch (error) {
      console.warn("Glimpse could not serialize canvas", error);
      return {
        bytes: null,
        url: sourceUrl,
        type: image.currentSrc?.endsWith(".png") ? "image/png" : undefined,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
        renderedWidth,
        renderedHeight,
        sourceUrl
      };
    }
  }

  async function fetchImageAsBlob(url) {
    try {
      const response = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!response.ok) {
        throw new Error(`Failed to fetch image: ${response.status}`);
      }
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);
      return { blob, bitmap };
    } catch (error) {
      console.warn("Glimpse could not fetch image directly", error);
      return null;
    }
  }

  function describeImageContext(image) {
    const paragraph = image.closest("figure, article, section, div");
    if (!paragraph) {
      return document.title || "web page";
    }
    const textContent = paragraph.textContent?.trim();
    return textContent ? textContent.slice(0, 160) : document.title || "web page";
  }

  function describeImage(image) {
    const textCandidates = [
      image.alt,
      image.getAttribute("aria-label"),
      image.getAttribute("title")
    ].filter(Boolean);
    if (textCandidates.length) {
      const candidate = textCandidates.find((text) => text.trim().length > 0);
      if (candidate) {
        return candidate.trim();
      }
    }
    try {
      const url = new URL(image.currentSrc || image.src, document.baseURI);
      const segments = url.pathname.split("/").filter(Boolean);
      if (segments.length) {
        return decodeURIComponent(segments[segments.length - 1]);
      }
    } catch (error) {
      // ignore URL parsing issues
    }
    return image.dataset.babelviewId || "Image";
  }

  function handleTranslationResult(payload) {
    sidebar.updateResult(payload.jobId, {
      segments: payload.segments,
      summary: payload.summary,
      category: payload.category,
      targetLanguage: payload.targetLanguage,
      sourceLanguage: payload.sourceLanguage,
      metadata: payload.metadata
    });
  }

  function handleTranslationError(payload) {
    sidebar.showError(payload.jobId, payload.error?.message || "Translation failed.");
  }

  function focusJobImage(jobId) {
    const source = state.jobSources.get(jobId);
    if (source?.image?.scrollIntoView) {
      source.image.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }


  class FloatingElement {
    constructor(image, element, options = {}) {
      this.image = image;
      this.element = element;
      this.options = {
        align: "top-right",
        offsetX: 0,
        offsetY: 0,
        ...options
      };
      this.update = this.update.bind(this);

      element.style.position = "fixed";
      element.style.zIndex = "2147483646";
      document.body.appendChild(element);

      this.resizeObserver = new ResizeObserver(this.update);
      this.resizeObserver.observe(image);

      window.addEventListener("scroll", this.update, true);
      window.addEventListener("resize", this.update);

      this.update();
    }

    update() {
      const rect = this.image.getBoundingClientRect();

      let left = rect.left;
      let top = rect.top;

      if (this.options.align.includes("right")) {
        left += rect.width - this.element.offsetWidth;
      }
      if (this.options.align.includes("bottom")) {
        top += rect.height - this.element.offsetHeight;
      }

      left += this.options.offsetX || 0;
      top += this.options.offsetY || 0;

      this.element.style.left = `${Math.round(left)}px`;
      this.element.style.top = `${Math.round(top)}px`;
    }

    dispose() {
      this.resizeObserver.disconnect();
      window.removeEventListener("scroll", this.update, true);
      window.removeEventListener("resize", this.update);
      this.element.remove();
    }
  }

  class TranslationSidebar {
    constructor(options = {}) {
      this.options = options;
      this.languages = options.languages || [];
      this.jobs = new Map();
      this.jobOrder = [];
      this.activeJobId = null;

      this.root = document.createElement("aside");
      this.root.className = "babelview-sidebar";
      this.sidebarPosition = localStorage.getItem('babelview-sidebar-position') || 'right';
      this.isDarkMode = localStorage.getItem('babelview-dark-mode') === 'true';

      this.root.innerHTML = `
        <div class="babelview-sidebar__resize-handle" data-role="resize-handle"></div>
        <div class="babelview-sidebar__header">
          <div class="babelview-sidebar__title">
            <div class="babelview-sidebar__logo-container">
              <svg class="babelview-sidebar__logo-icon" width="24" height="24" viewBox="0 0 489 473" fill="none">
                <circle cx="244.5" cy="236.5" r="200" stroke="currentColor" stroke-width="40" fill="none"/>
                <circle cx="244.5" cy="236.5" r="170" stroke="currentColor" stroke-width="15" fill="none"/>
                <path d="M244.5 66.5 L344.5 236.5 L244.5 406.5 L144.5 236.5 Z" fill="currentColor"/>
                <path d="M244.5 66.5 L424.5 236.5 L244.5 406.5 Z" stroke="currentColor" stroke-width="25" fill="none"/>
                <path d="M244.5 66.5 L64.5 236.5 L244.5 406.5 Z" stroke="currentColor" stroke-width="25" fill="none"/>
                <path d="M64.5 236.5 L244.5 66.5 L424.5 236.5" stroke="currentColor" stroke-width="25" fill="none"/>
                <path d="M64.5 236.5 L244.5 406.5 L424.5 236.5" stroke="currentColor" stroke-width="25" fill="none"/>
              </svg>
              <span class="babelview-sidebar__logo">Glimpse</span>
            </div>
            <span class="babelview-sidebar__subtitle">LENS FOR IMAGES</span>
          </div>
          <div class="babelview-sidebar__header-actions">
            <div class="babelview-sidebar__position-group">
              <button type="button" class="babelview-sidebar__position-btn" data-position="left" aria-label="Dock left" title="Dock to left">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <rect x="1" y="1" width="4" height="12" rx="1" fill="currentColor"/>
                  <rect x="6" y="1" width="7" height="12" rx="1" stroke="currentColor" stroke-width="1.5" fill="none"/>
                </svg>
              </button>
              <button type="button" class="babelview-sidebar__position-btn" data-position="bottom" aria-label="Dock bottom" title="Dock to bottom">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <rect x="1" y="1" width="12" height="7" rx="1" stroke="currentColor" stroke-width="1.5" fill="none"/>
                  <rect x="1" y="9" width="12" height="4" rx="1" fill="currentColor"/>
                </svg>
              </button>
              <button type="button" class="babelview-sidebar__position-btn" data-position="right" aria-label="Dock right" title="Dock to right">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <rect x="1" y="1" width="7" height="12" rx="1" stroke="currentColor" stroke-width="1.5" fill="none"/>
                  <rect x="9" y="1" width="4" height="12" rx="1" fill="currentColor"/>
                </svg>
              </button>
            </div>
            <button type="button" class="babelview-sidebar__preferences-icon" data-role="open-preferences" aria-label="Open preferences" title="Open preferences">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <rect x="2" y="2" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.5" fill="none"/>
                <rect x="9" y="2" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.5" fill="none"/>
                <rect x="2" y="9" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.5" fill="none"/>
                <rect x="9" y="9" width="5" height="5" rx="1" stroke="currentColor" stroke-width="1.5" fill="none"/>
              </svg>
            </button>
            <button type="button" class="babelview-sidebar__theme-toggle" aria-label="Toggle dark mode" title="Toggle dark mode">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M8 0.5v2M8 13.5v2M15.5 8h-2M4.5 8h-2M13.3 2.7l-1.4 1.4M4.1 11.9L2.7 13.3M13.3 13.3l-1.4-1.4M4.1 4.1L2.7 2.7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                <circle cx="8" cy="8" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/>
              </svg>
            </button>
            <button type="button" class="babelview-sidebar__close" aria-label="Close sidebar">✕</button>
          </div>
        </div>
        <div class="babelview-sidebar__jobs" data-role="job-list"></div>
        <div class="babelview-sidebar__panel">
          <div class="babelview-sidebar__preview" data-role="preview">
            <div class="babelview-sidebar__preview-image-wrapper">
              <img alt="Translation preview" class="babelview-sidebar__preview-image" />
              <button type="button" class="babelview-sidebar__preview-translate" data-role="preview-translate">
                Translate
              </button>
            </div>
            <p class="babelview-sidebar__preview-caption" data-role="preview-caption"></p>
          </div>
          <div class="babelview-sidebar__status" data-role="status">Select an image to translate.</div>
          <div class="babelview-sidebar__controls">
            <div class="babelview-sidebar__control">
              <span>Processing Mode</span>
              <div class="babelview-sidebar__processing-mode" data-role="processing-mode">
                <button type="button" data-processing-mode="translate" class="active">Translate</button>
                <button type="button" data-processing-mode="insights">Insights</button>
                <button type="button" data-processing-mode="smart">Smart Analysis</button>
              </div>
            </div>
            <div class="babelview-sidebar__control" data-control="smart-type">
              <span>Analysis Type</span>
              <select data-role="smart-type">
                <option value="prices">Prices & Measurements</option>
                <option value="locations">Addresses & Events</option>
              </select>
            </div>
            <div class="babelview-sidebar__control" data-control="content-type">
              <span>Content Type</span>
              <select data-role="content-type">
                <option value="chart">Chart/Infographic</option>
                <option value="table">Table/Data</option>
                <option value="meme">Meme</option>
                <option value="recipe">Recipe</option>
                <option value="product">Product</option>
              </select>
            </div>
            <label class="babelview-sidebar__control" data-control="language">
              <span>Target Language</span>
              <select data-role="language"></select>
            </label>
            <div class="babelview-sidebar__control" data-control="translation-style">
              <span>Translation Style</span>
              <div class="babelview-sidebar__mode" data-role="mode">
                <button type="button" data-mode="localized" class="active">Localized</button>
                <button type="button" data-mode="literal">Literal</button>
              </div>
            </div>
            <label class="babelview-sidebar__control babelview-sidebar__checkbox">
              <input type="checkbox" data-role="proofread" />
              <span>Proofread translation</span>
            </label>
            <label class="babelview-sidebar__control babelview-sidebar__checkbox">
              <input type="checkbox" data-role="summary" />
              <span>Generate summary</span>
            </label>
          </div>
          <div class="babelview-sidebar__summary" data-role="summary"></div>
          <div class="babelview-sidebar__segments" data-role="segments"></div>
          <div class="babelview-sidebar__process-section">
            <button type="button" class="babelview-sidebar__process-btn" data-role="process">
              Process Image
            </button>
            <button type="button" class="babelview-sidebar__open-web-btn" data-role="open-web">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M14 9v4a1 1 0 01-1 1H3a1 1 0 01-1-1V3a1 1 0 011-1h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                <path d="M10 2h4v4M7 9l7-7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
              Open in Web
            </button>
          </div>
        </div>
      `;

      document.body.appendChild(this.root);

      this.jobListEl = this.root.querySelector("[data-role='job-list']");
      this.statusEl = this.root.querySelector("[data-role='status']");
      this.summaryEl = this.root.querySelector("[data-role='summary']");
      this.segmentsEl = this.root.querySelector("[data-role='segments']");
      this.previewImg = this.root.querySelector(".babelview-sidebar__preview-image");
      this.previewCaption = this.root.querySelector("[data-role='preview-caption']");
      this.languageSelect = this.root.querySelector("[data-role='language']");
      this.contentTypeSelect = this.root.querySelector("[data-role='content-type']");
      this.smartTypeSelect = this.root.querySelector("[data-role='smart-type']");
      this.modeButtons = Array.from(this.root.querySelectorAll("[data-role='mode'] [data-mode]"));
      this.processingModeButtons = Array.from(this.root.querySelectorAll("[data-role='processing-mode'] [data-processing-mode]"));
      this.proofToggle = this.root.querySelector("[data-role='proofread']");
      this.summaryToggle = this.root.querySelector("[data-role='summary']");
      this.processBtn = this.root.querySelector("[data-role='process']");
      this.openWebBtn = this.root.querySelector("[data-role='open-web']");
      this.positionBtns = Array.from(this.root.querySelectorAll(".babelview-sidebar__position-btn"));
      this.themeToggleBtn = this.root.querySelector(".babelview-sidebar__theme-toggle");
      this.closeBtn = this.root.querySelector(".babelview-sidebar__close");
      this.preferencesBtn = this.root.querySelector("[data-role='open-preferences']");

      // Controls that should be hidden based on mode
      this.translationOnlyControls = this.root.querySelectorAll("[data-control='translation-style']");
      this.contentTypeControl = this.root.querySelector("[data-control='content-type']");
      this.smartTypeControl = this.root.querySelector("[data-control='smart-type']");

      this.populateLanguageOptions();
      this.attachEventListeners();
      this.setupResizeHandle();
      this.setSidebarPosition(this.sidebarPosition);
      this.initializeDarkMode();
      // Sidebar starts closed - opens when extension icon is clicked or image is translated
    }

    initializeDarkMode() {
      if (this.isDarkMode) {
        this.root.classList.add('dark-mode');
      }
    }

    toggleDarkMode() {
      this.isDarkMode = !this.isDarkMode;
      this.root.classList.toggle('dark-mode', this.isDarkMode);
      localStorage.setItem('babelview-dark-mode', this.isDarkMode);
    }

    async serializeImageForWeb(capture) {
      try {
        if (capture.bytes) {
          // Convert bytes to base64
          const blob = new Blob([capture.bytes], { type: capture.type || 'image/png' });
          return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.readAsDataURL(blob);
          });
        }
        return null;
      } catch (error) {
        console.error("Failed to serialize image:", error);
        return null;
      }
    }

    setSidebarPosition(position) {
      this.sidebarPosition = position;
      localStorage.setItem('babelview-sidebar-position', position);

      // Remove all position classes
      this.root.classList.remove('babelview-sidebar--left', 'babelview-sidebar--right', 'babelview-sidebar--bottom');

      // Add the current position class
      this.root.classList.add(`babelview-sidebar--${position}`);

      // Update active state on position buttons
      this.positionBtns.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.position === position);
      });

    }

    setupResizeHandle() {
      const resizeHandle = this.root.querySelector("[data-role='resize-handle']");
      if (!resizeHandle) return;

      let isResizing = false;
      let startX = 0;
      let startY = 0;
      let startWidth = 0;
      let startHeight = 0;

      const startResize = (e) => {
        isResizing = true;
        startX = e.clientX;
        startY = e.clientY;
        startWidth = this.root.offsetWidth;
        startHeight = this.root.offsetHeight;

        if (this.sidebarPosition === 'bottom') {
          document.body.style.cursor = 'ns-resize';
        } else {
          document.body.style.cursor = 'ew-resize';
        }
        document.body.style.userSelect = 'none';
        e.preventDefault();
      };

      const resize = (e) => {
        if (!isResizing) return;

        if (this.sidebarPosition === 'bottom') {
          // Resize height for bottom position
          const diff = startY - e.clientY;
          const newHeight = Math.max(300, Math.min(startHeight + diff, window.innerHeight * 0.8));
          this.root.style.height = `${newHeight}px`;
        } else {
          // Resize width for left/right positions
          let diff;
          if (this.sidebarPosition === 'left') {
            diff = e.clientX - startX;
          } else {
            diff = startX - e.clientX;
          }
          const newWidth = Math.max(320, Math.min(startWidth + diff, window.innerWidth * 0.9));
          this.root.style.width = `${newWidth}px`;
        }
      };

      const stopResize = () => {
        if (!isResizing) return;
        isResizing = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };

      resizeHandle.addEventListener('mousedown', startResize);
      document.addEventListener('mousemove', resize);
      document.addEventListener('mouseup', stopResize);
    }

    populateLanguageOptions() {
      const fragment = document.createDocumentFragment();
      this.languages.forEach(({ code, label }) => {
        const option = document.createElement("option");
        option.value = code;
        option.textContent = label;
        fragment.appendChild(option);
      });
      this.languageSelect.append(fragment);
    }

    attachEventListeners() {
      this.positionBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          const position = btn.dataset.position;
          this.setSidebarPosition(position);
        });
      });

      this.themeToggleBtn.addEventListener("click", () => {
        this.toggleDarkMode();
      });

      this.jobListEl.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-job]");
        if (!button) {
          return;
        }
        const jobId = button.dataset.job;
        this.setActiveJob(jobId);
        this.options.onSelectJob?.(jobId);
      });

      this.modeButtons.forEach((button) => {
        button.addEventListener("click", () => {
          const jobId = this.activeJobId;
          if (!jobId) {
            return;
          }
          const mode = button.dataset.mode;
          this.setMode(jobId, mode === "literal" ? TranslationMode.LITERAL : TranslationMode.LOCALIZED);
        });
      });

      this.processingModeButtons.forEach((button) => {
        button.addEventListener("click", () => {
          const mode = button.dataset.processingMode;
          this.setProcessingMode(mode);
        });
      });

      this.processBtn.addEventListener("click", () => {
        const jobId = this.activeJobId;
        if (!jobId) {
          return;
        }
        this.options.onProcess?.(jobId);
      });

      this.closeBtn.addEventListener("click", () => {
        this.close();
      });

      this.preferencesBtn.addEventListener("click", () => {
        chrome.runtime.sendMessage({ type: MessageType.OPEN_OPTIONS_PAGE });
      });

      this.openWebBtn.addEventListener("click", async () => {
        const jobId = this.activeJobId;
        if (!jobId) {
          alert("Please select an image first");
          return;
        }

        const job = this.jobs.get(jobId);
        if (!job) {
          alert("Job not found");
          return;
        }

        if (!job.sourceUrl) {
          alert("No image URL available");
          return;
        }

        // Open web app with image URL instead of base64 data
        const webAppUrl = "https://fluffy-pithivier-dcefba.netlify.app"; // TODO: Update with production URL
        const settings = this.getCurrentSettings();
        const params = new URLSearchParams({
          imageUrl: job.sourceUrl,
          mode: settings.processingMode || 'translate',
          language: settings.targetLanguage || job.targetLanguage || 'en'
        });

        console.log("Opening webapp with image URL:", {
          url: job.sourceUrl,
          mode: settings.processingMode,
          language: settings.targetLanguage
        });

        window.open(`${webAppUrl}?${params.toString()}`, '_blank');
      });

      // Click outside to close
      document.addEventListener("click", (event) => {
        if (this.root.classList.contains("babelview-sidebar--open")) {
          if (!this.root.contains(event.target)) {
            this.close();
          }
        }
      }, true);
    }

    close() {
      this.root.classList.remove("babelview-sidebar--open");
    }

    open() {
      this.root.classList.add("babelview-sidebar--open");
      // Always open on right side
      this.setSidebarPosition('right');
    }

    updatePreferences(preferences) {
      if (!preferences) {
        return;
      }

      // Only update language select if:
      // 1. No active job (fresh state), OR
      // 2. Active job's language matches the preference (they're in sync)
      const activeJob = this.activeJobId ? this.jobs.get(this.activeJobId) : null;
      const shouldUpdateLanguage = !activeJob || (activeJob.targetLanguage === preferences.targetLanguage);

      if (shouldUpdateLanguage && preferences.targetLanguage && this.languageSelect.querySelector(`option[value="${preferences.targetLanguage}"]`)) {
        this.languageSelect.value = preferences.targetLanguage;
      }

      this.proofToggle.checked = Boolean(preferences?.autoProofread);
      this.summaryToggle.checked = Boolean(preferences?.autoSummarize);

      // Apply typography preferences
      if (preferences.typography) {
        const typography = preferences.typography;

        // Apply font family
        if (typography.fontFamily) {
          this.root.style.setProperty('--babelview-font-family', typography.fontFamily);
        }

        // Apply font size range
        if (typography.minFontSize) {
          this.root.style.setProperty('--babelview-min-font-size', `${typography.minFontSize}px`);
        }
        if (typography.maxFontSize) {
          this.root.style.setProperty('--babelview-max-font-size', `${typography.maxFontSize}px`);
        }

        // Apply line height
        if (typography.lineHeight) {
          this.root.style.setProperty('--babelview-line-height', typography.lineHeight);
        }
      }
    }

    showReadyToProcess(jobId, info) {
      this.root.classList.add("babelview-sidebar--open");
      if (!this.jobOrder.includes(jobId)) {
        this.jobOrder.unshift(jobId);
      }
      this.jobs.set(jobId, {
        jobId,
        status: "ready-to-process",
        description: info.description,
        sourceUrl: info.sourceUrl,
        capture: info.capture
      });
      this.setActiveJob(jobId);
      this.renderJobList();
      this.renderActiveJob();
    }

    showPending(jobId, info) {
      const job = this.jobs.get(jobId);
      if (!job) return;

      job.status = "pending";
      job.targetLanguage = info.targetLanguage;
      job.translationMode = info.translationMode;
      job.processingMode = info.processingMode || "translate";
      job.enableProofread = Boolean(info.enableProofread);
      job.enableSummary = Boolean(info.enableSummary);

      this.jobs.set(jobId, job);
      this.renderJobList();
      this.renderActiveJob();
    }

    updateResult(jobId, result) {
      const job = this.jobs.get(jobId);
      if (!job) {
        return;
      }
      job.status = "ready";

      // Handle insights mode results
      if (result.processingMode === "insights") {
        job.insights = result.insights;
        job.processingMode = "insights";
      } else {
        // Handle translation mode results
        job.segments = result.segments || [];
        job.summary = result.summary || "";
        job.category = result.category;
        job.sourceLanguage = result.sourceLanguage || job.sourceLanguage;
        job.metadata = result.metadata;
      }

      job.targetLanguage = result.targetLanguage || job.targetLanguage;
      this.jobs.set(jobId, job);
      this.renderJobList();
      if (this.activeJobId === jobId) {
        this.renderActiveJob();
      }
    }

    updateContentResult(jobId, result) {
      const job = this.jobs.get(jobId);
      if (!job) {
        return;
      }
      job.status = "ready";
      job.content = result.content;
      job.rawMarkdown = result.rawMarkdown;
      job.contentType = result.contentType;
      job.processingMode = result.contentType;
      job.targetLanguage = result.targetLanguage || job.targetLanguage;

      this.jobs.set(jobId, job);
      this.renderJobList();
      if (this.activeJobId === jobId) {
        this.renderActiveJob();
      }
    }

    updateSmartResult(jobId, result) {
      const job = this.jobs.get(jobId);
      if (!job) {
        return;
      }
      job.status = "ready";
      job.analysis = result.analysis;
      job.conversions = result.conversions;
      job.rawMarkdown = result.rawMarkdown;
      job.processingMode = "smart";
      job.targetLanguage = result.targetLanguage || job.targetLanguage;

      this.jobs.set(jobId, job);
      this.renderJobList();
      if (this.activeJobId === jobId) {
        this.renderActiveJob();
      }
    }

    showError(jobId, message) {
      const job = this.jobs.get(jobId) || { jobId };
      job.status = "error";
      job.error = message;
      this.jobs.set(jobId, job);
      this.renderJobList();
      if (this.activeJobId === jobId) {
        this.renderActiveJob();
      }
    }

    setActiveJob(jobId) {
      if (!this.jobs.has(jobId)) {
        return;
      }
      this.activeJobId = jobId;
      this.renderJobList();
      this.renderActiveJob();
    }

    renderJobList() {
      this.jobListEl.innerHTML = "";
      if (!this.jobOrder.length) {
        const empty = document.createElement("p");
        empty.className = "babelview-sidebar__jobs-empty";
        empty.textContent = "Translations will appear here.";
        this.jobListEl.appendChild(empty);
        return;
      }

      const fragment = document.createDocumentFragment();
      this.jobOrder.forEach((jobId) => {
        const job = this.jobs.get(jobId);
        if (!job) {
          return;
        }
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.job = jobId;
        button.className = "babelview-sidebar__job";
        if (this.activeJobId === jobId) {
          button.classList.add("active");
        }
        const status = job.status === "ready" ? "Ready" : job.status === "error" ? "Error" : "Pending";
        button.innerHTML = `
          <span class="babelview-sidebar__job-title">${escapeHtml(job.description || "Image")}</span>
          <span class="babelview-sidebar__job-status">${status}</span>
        `;
        fragment.appendChild(button);
      });
      this.jobListEl.appendChild(fragment);
    }

    renderActiveJob() {
      if (!this.activeJobId) {
        this.statusEl.textContent = "Select an image to translate.";
        this.summaryEl.innerHTML = "";
        this.segmentsEl.innerHTML = "";
        this.previewImg.src = "";
        this.previewCaption.textContent = "";
        return;
      }

      const job = this.jobs.get(this.activeJobId);
      if (!job) {
        return;
      }

      this.previewImg.src = job.sourceUrl || "";
      this.previewCaption.textContent = job.description || "Image";

      // Only update language select if it's different from current value
      // This preserves user's manual selection in the sidebar
      if (job.targetLanguage && this.languageSelect.value !== job.targetLanguage) {
        this.languageSelect.value = job.targetLanguage;
      }

      this.proofToggle.checked = Boolean(job.enableProofread);
      this.summaryToggle.checked = Boolean(job.enableSummary);
      this.modeButtons.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.mode === (job.translationMode === TranslationMode.LITERAL ? "literal" : "localized"));
      });

      if (job.status === "ready-to-process") {
        this.statusEl.textContent = "Image captured. Configure your settings and click Process Image.";
        this.summaryEl.innerHTML = "";
        this.segmentsEl.innerHTML = "";
        return;
      }

      if (job.status === "pending") {
        const statusText = job.processingMode === "insights" ? "Extracting insights…" : "Translating…";
        this.statusEl.textContent = statusText;
        this.summaryEl.innerHTML = "";
        this.segmentsEl.innerHTML = "";
        return;
      }

      if (job.status === "error") {
        const errorText = job.processingMode === "insights" ? "Insights extraction failed." : "Translation failed.";
        this.statusEl.textContent = job.error || errorText;
        this.summaryEl.innerHTML = "";
        this.segmentsEl.innerHTML = "";
        return;
      }

      // Render based on processing mode
      if (job.processingMode === "insights" || job.processingMode === "chart") {
        this.statusEl.textContent = `Insights extracted in ${job.targetLanguage?.toUpperCase() || "target language"}`;
        this.renderInsights(job.insights);
      } else if (job.processingMode === "smart") {
        this.statusEl.textContent = `Smart analysis completed in ${job.targetLanguage?.toUpperCase() || "target language"}`;
        this.renderSmartAnalysis(job.analysis, job.conversions, job.rawMarkdown);
      } else if (["table", "meme", "recipe", "product"].includes(job.processingMode)) {
        const contentTypeLabel = {
          table: "Table Data",
          meme: "Meme",
          recipe: "Recipe",
          product: "Product Info"
        }[job.processingMode] || "Content";
        this.statusEl.textContent = `${contentTypeLabel} extracted in ${job.targetLanguage?.toUpperCase() || "target language"}`;
        this.renderContent(job.content, job.contentType, job.rawMarkdown);
      } else {
        this.statusEl.textContent = `Translated to ${job.targetLanguage?.toUpperCase() || "target language"}`;
        this.renderSummary(job.summary);
        this.renderSegments(job);
      }
    }

    renderInsights(insights) {
      this.summaryEl.innerHTML = "";
      this.segmentsEl.innerHTML = "";

      if (!insights) {
        this.segmentsEl.innerHTML = "<p>No insights available.</p>";
        return;
      }

      const container = document.createElement("div");
      container.className = "babelview-sidebar__insights";

      // Visualization Type
      if (insights.visualizationType && insights.visualizationType !== "none") {
        const typeEl = document.createElement("div");
        typeEl.className = "babelview-sidebar__insight-section";
        typeEl.innerHTML = `<h3>Visualization Type</h3>${renderMarkdown(insights.visualizationType)}`;
        container.appendChild(typeEl);
      }

      // Title
      if (insights.title) {
        const titleEl = document.createElement("div");
        titleEl.className = "babelview-sidebar__insight-section";
        titleEl.innerHTML = `<h3>Title</h3>${renderMarkdown(insights.title)}`;
        container.appendChild(titleEl);
      }

      // Key Insights
      if (insights.keyInsights && insights.keyInsights.length > 0) {
        const insightsEl = document.createElement("div");
        insightsEl.className = "babelview-sidebar__insight-section";
        insightsEl.innerHTML = `<h3>Key Insights</h3>`;
        const list = document.createElement("ul");
        insights.keyInsights.forEach((insight) => {
          const item = document.createElement("li");
          item.innerHTML = renderMarkdown(insight);
          list.appendChild(item);
        });
        insightsEl.appendChild(list);
        container.appendChild(insightsEl);
      }

      // Data Points
      if (insights.dataPoints && insights.dataPoints.length > 0) {
        const dataEl = document.createElement("div");
        dataEl.className = "babelview-sidebar__insight-section";
        dataEl.innerHTML = `<h3>Key Data Points</h3>`;
        const list = document.createElement("ul");
        insights.dataPoints.forEach((dp) => {
          const item = document.createElement("li");
          item.innerHTML = `${renderMarkdown(dp.label)}: ${renderMarkdown(dp.value)}`;
          list.appendChild(item);
        });
        dataEl.appendChild(list);
        container.appendChild(dataEl);
      }

      // Trends
      if (insights.trends) {
        const trendsEl = document.createElement("div");
        trendsEl.className = "babelview-sidebar__insight-section";
        trendsEl.innerHTML = `<h3>Trends & Patterns</h3>${renderMarkdown(insights.trends)}`;
        container.appendChild(trendsEl);
      }

      // Conclusion
      if (insights.conclusion) {
        const conclusionEl = document.createElement("div");
        conclusionEl.className = "babelview-sidebar__insight-section";
        conclusionEl.innerHTML = `<h3>Conclusion</h3>${renderMarkdown(insights.conclusion)}`;
        container.appendChild(conclusionEl);
      }

      // Error message if no visualization detected
      if (insights.error) {
        const errorEl = document.createElement("div");
        errorEl.className = "babelview-sidebar__insight-error";
        errorEl.textContent = insights.error;
        container.appendChild(errorEl);
      }

      this.segmentsEl.appendChild(container);
    }

    renderContent(content, contentType, rawMarkdown) {
      this.summaryEl.innerHTML = "";
      this.segmentsEl.innerHTML = "";

      // If we have raw markdown, just render that
      if (rawMarkdown) {
        const container = document.createElement("div");
        container.className = `babelview-sidebar__content babelview-sidebar__content--${contentType}`;
        container.innerHTML = renderMarkdown(rawMarkdown);
        this.segmentsEl.appendChild(container);
        return;
      }

      if (!content) {
        this.segmentsEl.innerHTML = "<p>No content available.</p>";
        return;
      }

      if (content.error) {
        const errorEl = document.createElement("div");
        errorEl.className = "babelview-sidebar__content-error";

        let errorHtml = `<strong>Error:</strong> ${renderMarkdown(content.error)}`;

        if (content.parseError) {
          errorHtml += `<br><br><strong>Parse Error:</strong> ${escapeHtml(content.parseError)}`;
        }

        if (content.raw) {
          errorHtml += `<br><br><strong>Raw Response (first 500 chars):</strong><br><pre style="white-space: pre-wrap; font-size: 11px; opacity: 0.8; margin-top: 8px;">${escapeHtml(content.raw)}</pre>`;
        }

        errorEl.innerHTML = errorHtml;
        this.segmentsEl.appendChild(errorEl);
        return;
      }

      const container = document.createElement("div");
      container.className = `babelview-sidebar__content babelview-sidebar__content--${contentType}`;

      switch (contentType) {
        case "table":
          this.renderTableContent(container, content);
          break;
        case "meme":
          this.renderMemeContent(container, content);
          break;
        case "recipe":
          this.renderRecipeContent(container, content);
          break;
        case "product":
          this.renderProductContent(container, content);
          break;
        default:
          container.innerHTML = "<p>Unknown content type</p>";
      }

      this.segmentsEl.appendChild(container);
    }

    renderSmartAnalysis(analysis, conversions, rawMarkdown) {
      this.summaryEl.innerHTML = "";
      this.segmentsEl.innerHTML = "";

      // Fallback to markdown if parsing failed
      if (rawMarkdown && !analysis) {
        const container = document.createElement("div");
        container.className = "babelview-sidebar__content babelview-sidebar__content--smart";
        container.innerHTML = renderMarkdown(rawMarkdown);
        this.segmentsEl.appendChild(container);
        return;
      }

      if (!analysis) {
        this.segmentsEl.innerHTML = "<p>No analysis available.</p>";
        return;
      }

      const container = document.createElement("div");
      container.className = "babelview-sidebar__smart-analysis";

      let hasData = false;

      // Currency conversions
      if (conversions && conversions.currencies && conversions.currencies.length > 0) {
        hasData = true;
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>💰 Currencies & Prices</h3>`;

        conversions.currencies.forEach(curr => {
          const currDiv = document.createElement("div");
          currDiv.className = "babelview-sidebar__smart-item";

          let html = `<div class="babelview-sidebar__smart-original">`;
          html += `<strong>${curr.original.amount} ${curr.original.currency}</strong>`;
          if (curr.original.context) {
            html += ` <span class="babelview-sidebar__smart-context">(${curr.original.context})</span>`;
          }
          html += `</div>`;

          if (Object.keys(curr.converted).length > 0) {
            html += `<div class="babelview-sidebar__smart-conversions">`;
            for (const [currency, value] of Object.entries(curr.converted)) {
              html += `<div class="babelview-sidebar__smart-conversion">${value} ${currency}</div>`;
            }
            html += `</div>`;
          }

          currDiv.innerHTML = html;
          section.appendChild(currDiv);
        });

        container.appendChild(section);
      }

      // Measurement conversions
      if (conversions && conversions.measurements && conversions.measurements.length > 0) {
        hasData = true;
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>📏 Measurements & Units</h3>`;

        conversions.measurements.forEach(meas => {
          const measDiv = document.createElement("div");
          measDiv.className = "babelview-sidebar__smart-item";

          let html = `<div class="babelview-sidebar__smart-original">`;
          html += `<strong>${meas.original.value} ${meas.original.unit}</strong>`;
          if (meas.original.context) {
            html += ` <span class="babelview-sidebar__smart-context">(${meas.original.context})</span>`;
          }
          html += `</div>`;

          if (Object.keys(meas.converted).length > 0) {
            html += `<div class="babelview-sidebar__smart-conversions">`;
            for (const [unit, value] of Object.entries(meas.converted)) {
              html += `<div class="babelview-sidebar__smart-conversion">${value} ${unit}</div>`;
            }
            html += `</div>`;
          }

          measDiv.innerHTML = html;
          section.appendChild(measDiv);
        });

        container.appendChild(section);
      }

      // Addresses (only show if present)
      if (analysis.addresses && analysis.addresses.length > 0) {
        hasData = true;
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>📍 Addresses</h3>`;

        const list = document.createElement("ul");
        analysis.addresses.forEach(addr => {
          const li = document.createElement("li");
          li.innerHTML = renderMarkdown(addr.fullAddress || `${addr.street}, ${addr.city}, ${addr.state} ${addr.zip}`);
          list.appendChild(li);
        });
        section.appendChild(list);
        container.appendChild(section);
      }

      // Events (only show if present)
      if (analysis.events && analysis.events.length > 0) {
        hasData = true;
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>📅 Events</h3>`;

        analysis.events.forEach(event => {
          const eventDiv = document.createElement("div");
          eventDiv.className = "babelview-sidebar__smart-event";

          let html = `<div class="babelview-sidebar__smart-event-name"><strong>${escapeHtml(event.name)}</strong></div>`;
          if (event.date) html += `<div>📅 ${escapeHtml(event.date)}</div>`;
          if (event.time) html += `<div>🕐 ${escapeHtml(event.time)}</div>`;
          if (event.location) html += `<div>📍 ${escapeHtml(event.location)}</div>`;
          if (event.description) html += `<div class="babelview-sidebar__smart-event-desc">${renderMarkdown(event.description)}</div>`;

          eventDiv.innerHTML = html;
          section.appendChild(eventDiv);
        });

        container.appendChild(section);
      }

      // Show message only if no data was detected
      if (!hasData) {
        const msg = document.createElement("p");
        msg.innerHTML = "No prices, measurements, addresses, or events detected in this image.";
        msg.style.opacity = "0.7";
        container.appendChild(msg);
      }

      this.segmentsEl.appendChild(container);
    }

    renderTableContent(container, content) {
      if (content.tables && content.tables.length > 0) {
        content.tables.forEach((table) => {
          const tableSection = document.createElement("div");
          tableSection.className = "babelview-sidebar__table-section";

          if (table.title) {
            const title = document.createElement("h3");
            title.innerHTML = renderMarkdown(table.title);
            tableSection.appendChild(title);
          }

          const tableEl = document.createElement("table");
          tableEl.className = "babelview-sidebar__table";

          // Headers
          if (table.headers && table.headers.length > 0) {
            const thead = document.createElement("thead");
            const headerRow = document.createElement("tr");
            table.headers.forEach((header) => {
              const th = document.createElement("th");
              th.innerHTML = renderMarkdown(header);
              headerRow.appendChild(th);
            });
            thead.appendChild(headerRow);
            tableEl.appendChild(thead);
          }

          // Rows
          if (table.rows && table.rows.length > 0) {
            const tbody = document.createElement("tbody");
            table.rows.forEach((row) => {
              const tr = document.createElement("tr");
              row.forEach((cell) => {
                const td = document.createElement("td");
                td.innerHTML = renderMarkdown(cell);
                tr.appendChild(td);
              });
              tbody.appendChild(tr);
            });
            tableEl.appendChild(tbody);
          }

          tableSection.appendChild(tableEl);

          if (table.notes) {
            const notes = document.createElement("div");
            notes.className = "babelview-sidebar__table-notes";
            notes.innerHTML = renderMarkdown(table.notes);
            tableSection.appendChild(notes);
          }

          container.appendChild(tableSection);
        });
      } else {
        container.innerHTML = "<p>No table data found.</p>";
      }
    }

    renderMemeContent(container, content) {
      if (content.template) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Meme Template</h3>${renderMarkdown(content.template)}`;
        container.appendChild(section);
      }

      if (content.description) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Description</h3>${renderMarkdown(content.description)}`;
        container.appendChild(section);
      }

      if (content.text && (content.text.top || content.text.bottom || (content.text.other && content.text.other.length > 0))) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Text Content</h3>`;
        const list = document.createElement("ul");
        if (content.text.top) {
          const li = document.createElement("li");
          li.innerHTML = `<strong>Top:</strong> ${renderMarkdown(content.text.top)}`;
          list.appendChild(li);
        }
        if (content.text.bottom) {
          const li = document.createElement("li");
          li.innerHTML = `<strong>Bottom:</strong> ${renderMarkdown(content.text.bottom)}`;
          list.appendChild(li);
        }
        if (content.text.other && content.text.other.length > 0) {
          content.text.other.forEach((text) => {
            const li = document.createElement("li");
            li.innerHTML = renderMarkdown(text);
            list.appendChild(li);
          });
        }
        section.appendChild(list);
        container.appendChild(section);
      }

      if (content.context) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Context</h3>${renderMarkdown(content.context)}`;
        container.appendChild(section);
      }

      if (content.meaning) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Meaning</h3>${renderMarkdown(content.meaning)}`;
        container.appendChild(section);
      }

      if (content.humor) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Humor</h3>${renderMarkdown(content.humor)}`;
        container.appendChild(section);
      }
    }

    renderRecipeContent(container, content) {
      if (content.dishName) {
        const title = document.createElement("h2");
        title.innerHTML = renderMarkdown(content.dishName);
        title.className = "babelview-sidebar__recipe-title";
        container.appendChild(title);
      }

      const metaSection = document.createElement("div");
      metaSection.className = "babelview-sidebar__recipe-meta";
      const metaItems = [];
      if (content.cuisine) metaItems.push(`<strong>Cuisine:</strong> ${renderMarkdown(content.cuisine)}`);
      if (content.servings) metaItems.push(`<strong>Servings:</strong> ${renderMarkdown(content.servings)}`);
      if (content.prepTime) metaItems.push(`<strong>Prep:</strong> ${renderMarkdown(content.prepTime)}`);
      if (content.cookTime) metaItems.push(`<strong>Cook:</strong> ${renderMarkdown(content.cookTime)}`);
      if (content.difficulty) metaItems.push(`<strong>Difficulty:</strong> ${renderMarkdown(content.difficulty)}`);
      if (metaItems.length > 0) {
        metaSection.innerHTML = metaItems.join(" • ");
        container.appendChild(metaSection);
      }

      if (content.ingredients && content.ingredients.length > 0) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Ingredients</h3>`;
        const list = document.createElement("ul");
        content.ingredients.forEach((ing) => {
          const li = document.createElement("li");
          li.innerHTML = `${renderMarkdown(ing.quantity)} ${renderMarkdown(ing.unit)} ${renderMarkdown(ing.item)}`;
          list.appendChild(li);
        });
        section.appendChild(list);
        container.appendChild(section);
      }

      if (content.instructions && content.instructions.length > 0) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Instructions</h3>`;
        const list = document.createElement("ol");
        content.instructions.forEach((step) => {
          const li = document.createElement("li");
          li.innerHTML = renderMarkdown(step);
          list.appendChild(li);
        });
        section.appendChild(list);
        container.appendChild(section);
      }

      if (content.notes) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Notes</h3>${renderMarkdown(content.notes)}`;
        container.appendChild(section);
      }
    }

    renderProductContent(container, content) {
      if (content.productName) {
        const title = document.createElement("h2");
        title.innerHTML = renderMarkdown(content.productName);
        title.className = "babelview-sidebar__product-title";
        container.appendChild(title);
      }

      if (content.brand) {
        const brand = document.createElement("div");
        brand.className = "babelview-sidebar__product-brand";
        brand.innerHTML = renderMarkdown(content.brand);
        container.appendChild(brand);
      }

      if (content.category) {
        const category = document.createElement("div");
        category.className = "babelview-sidebar__product-category";
        category.innerHTML = `<strong>Category:</strong> ${renderMarkdown(content.category)}`;
        container.appendChild(category);
      }

      if (content.price) {
        const price = document.createElement("div");
        price.className = "babelview-sidebar__product-price";
        price.innerHTML = `<strong>Price:</strong> ${renderMarkdown(content.price)}`;
        container.appendChild(price);
      }

      if (content.description) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Description</h3>${renderMarkdown(content.description)}`;
        container.appendChild(section);
      }

      if (content.features && content.features.length > 0) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Features</h3>`;
        const list = document.createElement("ul");
        content.features.forEach((feature) => {
          const li = document.createElement("li");
          li.innerHTML = renderMarkdown(feature);
          list.appendChild(li);
        });
        section.appendChild(list);
        container.appendChild(section);
      }

      if (content.specifications && content.specifications.length > 0) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Specifications</h3>`;
        const list = document.createElement("ul");
        content.specifications.forEach((spec) => {
          const li = document.createElement("li");
          li.innerHTML = `<strong>${renderMarkdown(spec.label)}:</strong> ${renderMarkdown(spec.value)}`;
          list.appendChild(li);
        });
        section.appendChild(list);
        container.appendChild(section);
      }

      if (content.packaging) {
        const section = document.createElement("div");
        section.className = "babelview-sidebar__content-section";
        section.innerHTML = `<h3>Packaging</h3>${renderMarkdown(content.packaging)}`;
        container.appendChild(section);
      }

      if (content.size) {
        const size = document.createElement("div");
        size.className = "babelview-sidebar__product-size";
        size.innerHTML = `<strong>Size/Variant:</strong> ${renderMarkdown(content.size)}`;
        container.appendChild(size);
      }
    }

    renderSummary(summary) {
      if (!summary) {
        this.summaryEl.innerHTML = "";
        this.summaryEl.classList.remove("visible");
        return;
      }
      this.summaryEl.innerHTML = renderMarkdown(summary);
      this.summaryEl.classList.add("visible");
    }

    renderSegments(job) {
      this.segmentsEl.innerHTML = "";
      if (!job.segments || !job.segments.length) {
        const empty = document.createElement("p");
        empty.className = "babelview-sidebar__segments-empty";
        empty.textContent = "No text detected in this image.";
        this.segmentsEl.appendChild(empty);
        return;
      }

      const activeVariant = job.translationMode === TranslationMode.LITERAL ? "literal" : "localized";

      const fragment = document.createDocumentFragment();
      job.segments.forEach((segment, index) => {
        const block = document.createElement("div");
        block.className = "babelview-sidebar__segment";
        block.dataset.segmentId = segment.id || `segment-${index}`;

        const original = document.createElement("div");
        original.className = "babelview-sidebar__segment-original";
        original.textContent = segment.originalText || "(empty)";

        // Only show the active translation variant
        const translation = document.createElement("div");
        translation.className = "babelview-sidebar__segment-translation active";
        translation.dataset.variant = activeVariant;

        const translationText = activeVariant === "literal"
          ? segment.translations?.literal || ""
          : segment.translations?.localized || segment.translations?.literal || "";

        const variantLabel = activeVariant === "literal" ? "Literal Translation" : "Localized Translation";
        translation.innerHTML = `<span>${variantLabel}</span><div>${renderMarkdown(translationText)}</div>`;

        block.appendChild(original);
        block.appendChild(translation);
        fragment.appendChild(block);
      });
      this.segmentsEl.appendChild(fragment);
    }

    setMode(jobId, mode) {
      const job = this.jobs.get(jobId);
      if (!job) {
        return;
      }
      job.translationMode = mode;
      this.jobs.set(jobId, job);
      if (this.activeJobId === jobId) {
        this.modeButtons.forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.mode === (mode === TranslationMode.LITERAL ? "literal" : "localized"));
        });
        // Re-render segments to show only the active variant
        this.renderSegments(job);
      }
    }

    readControls(jobId) {
      const job = this.jobs.get(jobId);
      const targetLanguage = this.languageSelect.value || job?.targetLanguage;
      const activeMode = this.modeButtons.find((btn) => btn.classList.contains("active"))?.dataset.mode;
      const enableSummary = this.summaryToggle.checked;
      const enableProofread = this.proofToggle.checked;

      if (job) {
        job.targetLanguage = targetLanguage;
        job.translationMode = activeMode === "literal" ? TranslationMode.LITERAL : TranslationMode.BOTH;
        job.enableSummary = enableSummary;
        job.enableProofread = enableProofread;
        this.jobs.set(jobId, job);
      }

      return {
        targetLanguage,
        translationMode: activeMode === "literal" ? TranslationMode.LITERAL : TranslationMode.BOTH,
        enableSummary,
        enableProofread
      };
    }

    getCurrentSettings() {
      // Get current sidebar settings without requiring a job
      const activeMode = this.modeButtons.find((btn) => btn.classList.contains("active"))?.dataset.mode;
      const activeProcessingMode = this.processingModeButtons.find((btn) => btn.classList.contains("active"))?.dataset.processingMode || "translate";
      return {
        processingMode: activeProcessingMode,
        contentType: this.contentTypeSelect?.value || "table",
        smartType: this.smartTypeSelect?.value || "prices",
        targetLanguage: this.languageSelect.value,
        translationMode: activeMode === "literal" ? TranslationMode.LITERAL : TranslationMode.BOTH,
        enableSummary: this.summaryToggle.checked,
        enableProofread: this.proofToggle.checked
      };
    }

    setProcessingMode(mode) {
      // Update button states
      this.processingModeButtons.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.processingMode === mode);
      });

      // Show/hide translation-specific controls
      this.translationOnlyControls.forEach((control) => {
        control.style.display = mode === "translate" ? "" : "none";
      });

      // Show/hide content type selector (only for insights mode)
      if (this.contentTypeControl) {
        this.contentTypeControl.style.display = mode === "insights" ? "" : "none";
      }

      // Show/hide smart type selector (only for smart mode)
      if (this.smartTypeControl) {
        this.smartTypeControl.style.display = mode === "smart" ? "" : "none";
      }
    }
  }

  function escapeHtml(text) {
    if (text == null) {
      return "";
    }
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderMarkdown(text) {
    if (!text) return "";

    let html = escapeHtml(text);

    // Markdown tables (convert to HTML tables)
    html = html.replace(/^(\|.+\|)\n\|[-:\s|]+\|\n((?:\|.+\|\n?)+)/gm, (match, header, rows) => {
      const headers = header.split('|').filter(h => h.trim()).map(h => `<th>${h.trim()}</th>`).join('');
      const rowsHtml = rows.trim().split('\n').map(row => {
        const cells = row.split('|').filter(c => c.trim()).map(c => `<td>${c.trim()}</td>`).join('');
        return `<tr>${cells}</tr>`;
      }).join('');
      return `<table class="babelview-sidebar__table"><thead><tr>${headers}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
    });

    // Headers
    html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
    html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
    html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');

    // Bold
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');

    // Italic
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
    html = html.replace(/_(.+?)_/g, '<em>$1</em>');

    // Code
    html = html.replace(/`(.+?)`/g, '<code>$1</code>');

    // Lists
    html = html.replace(/^\* (.+)$/gim, '<li>$1</li>');
    html = html.replace(/^- (.+)$/gim, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');

    // Line breaks
    html = html.replace(/\n\n/g, '</p><p>');
    html = html.replace(/\n/g, '<br>');

    // Wrap in paragraph if not already wrapped
    if (!html.startsWith('<')) {
      html = '<p>' + html + '</p>';
    }

    return html;
  }
})();

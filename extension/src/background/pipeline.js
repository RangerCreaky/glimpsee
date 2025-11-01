import { MessageType, TranslationMode } from "../lib/messages.js";
import { getPreferences } from "../lib/storage.js";
import { extractTextRegions } from "../lib/ai/prompt.js";
import { translateTextSpans } from "../lib/ai/translator.js";
import { buildRewrites } from "../lib/ai/rewriter.js";
import { proofreadBatch } from "../lib/ai/proofreader.js";
import { summarizeFromRegions } from "../lib/ai/summarizer.js";
import { readTranslationFromCache, writeTranslationToCache } from "../lib/cache.js";

const JOB_TIMEOUT_MS = 150_000;

export function createTranslationPipeline() {
  const jobs = new Map();

  async function handleTranslationRequest(request, sender) {
    const tabId = sender?.tab?.id;
    if (typeof tabId !== "number") {
      throw new Error("Missing tab context for translation request.");
    }

    const jobId = request.jobId ?? crypto.randomUUID();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort("translation-timeout"), JOB_TIMEOUT_MS);

    jobs.set(jobId, { controller, tabId, startedAt: Date.now() });

    try {
      const prefs = await getPreferences();
      const targetLanguage = request.targetLanguage || prefs.targetLanguage;
      const translationMode =
        request.translationMode || (prefs.preferLiteral ? TranslationMode.LITERAL : TranslationMode.BOTH);

      const { blob: imageBlob, buffer: imageBuffer } = await getImageData(request.image);
      const imageHash = await computeImageHash(imageBuffer);

      const cached = await readTranslationFromCache(imageHash, targetLanguage, translationMode);
      if (cached) {
        const cachedMessage = {
          type: MessageType.TRANSLATION_RESULT,
          payload: {
            jobId,
            targetLanguage,
            imageMeta: request.image?.meta,
            ...cached
          }
        };
        await chrome.tabs.sendMessage(tabId, cachedMessage).catch((err) => {
          console.warn("Unable to deliver cached translation result", err);
        });
        return { jobId, ...cached };
      }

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

      let extraction = await extractTextRegions(imageBlob, {
        signal: controller.signal,
        hints: request.hints
      });
      extraction = cleanLLMResponse(extraction);
      console.log("[Glimpse] Text extraction result", extraction);
      const extraction_result = JSON.parse(extraction);
      console.log("[Glimpse] Text extraction result", extraction_result);

      const translations = await translateTextSpans(extraction_result, {
        signal: controller.signal,
        targetLanguage,
        sourceLanguage: request.sourceLanguage,
        mode: translationMode
      });
      console.log("[Glimpse] Translation result", translations);

      const rewritten = await buildRewrites(translations, {
        signal: controller.signal,
        mode: translationMode
      });
      console.log("[Glimpse] Rewriter result", rewritten);

      const proofed = request.enableProofread ?? prefs.autoProofread
        ? await proofreadBatch(rewritten, { signal: controller.signal })
        : rewritten;
      console.log("[Glimpse] Proofreader result", proofed);

      const shouldSummarize = request.enableSummary ?? prefs.autoSummarize;
      const summary = shouldSummarize
          ? await summarizeFromRegions(proofed, {
              signal: controller.signal,
              targetLanguage
            })
          : null;
      if (summary) {
        console.log("[Glimpse] Summarizer summary", summary);
      }

      const segments = [{
        id: "segment-1",
        originalText: proofed.originalText || "",
        translations: {
          literal: proofed.translatedText || "",
          localized: proofed.localizedText || proofed.translatedText || ""
        }
      }];

      const cachePayload = {
        segments,
        summary,
        sourceLanguage: proofed.sourceLanguage,
        metadata: {
          ocrResponse: proofed.originalResponse
        }
      };
      writeTranslationToCache(imageHash, targetLanguage, translationMode, cachePayload).catch((error) => {
        console.warn("Failed to cache translation", error);
      });

      const message = {
        type: MessageType.TRANSLATION_RESULT,
        payload: {
          jobId,
          targetLanguage,
          imageMeta: request.image?.meta,
          ...cachePayload
        }
      };

      await chrome.tabs.sendMessage(tabId, message).catch((err) => {
        console.warn("Unable to deliver translation result to tab", err);
      });
      return { jobId, ...cachePayload };
    } catch (error) {
      if (error?.name === "AbortError" && error?.message === "translation-timeout") {
        error = new Error(
          "Translation timed out. The required on-device models may still be downloading—try again once the download completes."
        );
      }
      const serialized = serializeError(error);
      if (sender?.tab?.id != null) {
        await chrome.tabs
          .sendMessage(sender.tab.id, {
            type: MessageType.TRANSLATION_ERROR,
            payload: { jobId, error: serialized }
          })
          .catch((err) => console.warn("Failed to notify content script about translation error", err));
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      jobs.delete(jobId);
    }
  }

  function cancel(jobId, reason = "user-cancelled") {
    const job = jobs.get(jobId);
    if (!job) {
      return false;
    }
    job.controller.abort(reason);
    jobs.delete(jobId);
    return true;
  }

  return {
    handleTranslationRequest,
    cancel
  };
}

async function getImageData(imageRef) {
  if (!imageRef) {
    throw new Error("Missing image payload.");
  }

  const buffer = await getImageBuffer(imageRef);
  const blob = new Blob([buffer], { type: imageRef.type || "image/png" });
  return { blob, buffer };
}

async function getImageBuffer(imageRef) {
  if (imageRef.bytes instanceof ArrayBuffer) {
    return imageRef.bytes;
  }

  if (ArrayBuffer.isView(imageRef.bytes)) {
    return imageRef.bytes.buffer;
  }

  if (typeof imageRef.dataUrl === "string") {
    const response = await fetch(imageRef.dataUrl);
    return response.arrayBuffer();
  }

  if (typeof imageRef.url === "string") {
    const response = await fetch(imageRef.url, { mode: "cors" });
    return response.arrayBuffer();
  }

  throw new Error("Unsupported image reference.");
}

async function computeImageHash(buffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function serializeError(error) {
  if (!error) {
    return { message: "Unknown error" };
  }
  if (typeof error === "string") {
    return { message: error };
  }
  return {
    name: error.name || "Error",
    message: error.message || "Unexpected error",
    stack: error.stack
  };
}

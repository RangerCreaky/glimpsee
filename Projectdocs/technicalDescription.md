# Glimpse – Technical Description

## 1. Overview
Glimpse is a Chrome Manifest V3 extension that performs on-device multimodal text extraction, translation, rewriting, and re-rendering of text embedded inside images on web pages. It showcases Chrome’s built-in AI stack—Prompt, Translator, Rewriter, and Proofreader APIs—to deliver a privacy-preserving, offline-capable translation experience. The architecture follows a progressive hybrid model: Gemini Nano handles the common path locally, while an optional cloud layer augments difficult cases (stylized fonts, handwriting) and adds caching, analytics, and sync.

## 2. Objectives
- Extract text regions from arbitrary web images using the Prompt API (multimodal).
- Translate each span into the user’s target language with automatic source detection.
- Preserve tone and readability with optional rewriting or proofreading passes.
- Re-typeset translations back into the image at matching coordinates using the Canvas API.
- Operate offline by default, with an opt-in hybrid mode for higher-fidelity processing or cache sharing.

## 3. Architecture

### 3.1 High-Level Layout
```
User
 └── Chrome Tab
      ├── Content Script ──────► Offscreen Canvas (rendering)
      │            │
      │            └──► Background Service Worker (logic + AI calls)
      │                           │
      │                           ├──► Built-in AI APIs (Gemini Nano)
      │                           │     ├─ Prompt (image → text)
      │                           │     ├─ Translator
      │                           │     ├─ Rewriter / Proofreader
      │                           │
      │                           └──► Hybrid Layer (optional)
      │                                 ├─ Firebase AI Logic / Gemini API
      │                                 └── Firestore cache & analytics
      │
      └── Overlay UI (toggle, settings)
```

### 3.2 Core Modules
| Component | Purpose |
| --- | --- |
| Background service worker | Central orchestrator for AI calls, caching, and hybrid fallback logic. |
| Content script | Injects UI controls, captures image bitmaps, paints overlays, and handles DOM updates. |
| Offscreen document | Performs canvas operations off-thread to avoid blocking page UI. |
| Options page | Manages user preferences (language, typography presets, hybrid toggle, cache controls). |
| Storage layer | Uses `chrome.storage.local` for local cache; Firestore for hybrid cache and analytics. |

## 4. Data Flow

### 4.1 Local Flow
1. **User interaction**: Hover button or context menu triggers “Translate Image Text.”
2. **Image capture**: Content script retrieves the image as an `ImageBitmap` or Blob URL.
3. **Text extraction**: Prompt API receives the image with instructions to return `{ text, region: { x, y, w, h } }` spans.
4. **Translation**: Translator API converts each span into the target language (source auto-detect enabled).
5. **Rewriting & proofreading**: Optional Rewriter API generates “Literal” vs. “Localized” variants; Proofreader API polishes grammar.
6. **Canvas rendering**: Offscreen `<canvas>` draws the original image, fits translated text via binary-search sizing, and aligns based on region geometry.
7. **Display overlay**: Content script swaps in the composited overlay with toggles for original vs. translated view.
8. **Caching**: Store results locally under `(imageHash, targetLanguage)` for future requests.

### 4.2 Hybrid Flow (Optional)
1. Detect low confidence in local extraction or lack of Gemini Nano support.
2. Downscale and hash the image client-side, then send it securely to Firebase AI Logic or Gemini Developer API.
3. Receive refined spans and translations from the cloud service.
4. Persist the result in Firestore for cross-device reuse (subject to consent).
5. Update the overlay with enhanced output without disrupting the user experience.

## 5. AI API Utilization
| API | Role | Input / Output | Typical Payload | Notes |
| --- | --- | --- | --- | --- |
| Prompt API (multimodal) | OCR-like extraction | Image bitmap + instruction → JSON spans | `< 1 MB` image | Constrain response size and validate JSON. |
| Translator API | Text translation | Text spans + target language → translated spans | Up to 2 KB/span | Auto-detect source, preserve punctuation. |
| Rewriter API | Tone & idiom adaptation | Translated span + style hint → alternative phrasing | Few hundred chars | Powers “Localized” mode. |
| Proofreader API | Grammar cleanup | Translated span → polished span | Few hundred chars | Optional; low latency. |
| Summarizer API | Chart/infographic summary | Translated captions → summary | Variable | Triggered for data-dense visuals. |
| Firebase AI Logic / Gemini API | Hybrid fallback | Hashed/downscaled image → refined spans | Variable | Handles complex fonts, caching, analytics. |

## 6. Canvas Overlay Engine

### 6.1 Region Handling
- Start with Prompt API coordinates; fall back to edge detection when boxes are missing.
- Normalize and pad each region (±6–10 px) to prevent clipping.

### 6.2 Font Fitting Algorithm
- Seed font size proportional to region height.
- Measure width via `ctx.measureText()` and binary-search until the text fits within width minus padding.
- Apply word wrapping; fall back to character wrapping for CJK scripts.

### 6.3 Rendering Steps
- Optionally fill the region with an average background color sample.
- Draw translated text with anti-aliased fill plus subtle stroke or shadow for contrast.
- Respect text direction by setting `direction="rtl"` for RTL scripts.

## 7. Hybrid Cloud Architecture
| Function | Implementation |
| --- | --- |
| Enhanced OCR/Layout | Gemini Pro model served through Firebase AI Logic endpoints. |
| Cache & Sync | Firestore documents `{ imageHash, language, translationData }`. |
| Analytics (opt-in) | Aggregated counters for language usage and latency. |
| Security | Signed URL uploads, TLS, data retention ≤ 7 days, anonymized hashes. |

Hybrid mode is progressive enhancement—on-device execution remains the default path for privacy and offline reliability.

## 8. Performance Targets
| Metric | Target | Method |
| --- | --- | --- |
| First inference latency | < 1.5 s for a 1080p image | Model warm-up and cached assets |
| Translation latency per span | < 150 ms | Parallel batching |
| Overlay frame rate | ≥ 30 fps on mid-tier laptops | Offscreen rendering |
| Cache hit rate | > 60 % | Image hash reuse |
| Memory footprint | < 250 MB per active tab | Streaming decode and disposal |

## 9. Security and Privacy Model
- All processing is local by default; no network transmission during offline mode.
- Hybrid mode requires explicit opt-in, transmitting only downscaled images and minimal metadata over HTTPS.
- Requests authenticated with Firebase tokens; retention and deletion policies exposed in the options page.
- Extension adheres to Chrome’s privacy manifest and least-privileged permissions.

## 10. Testing & Validation

### 10.1 Unit Tests
- JSON schema validation for Prompt API responses.
- Font fitting, wrapping, and region normalization utilities.
- RTL layout correctness and directionality toggles.

### 10.2 Integration Tests
- End-to-end pipeline: image → extraction → translation → overlay.
- Error handling for unavailable APIs and hybrid fallback activation.

### 10.3 Visual Regression
- Reference overlays for common scenarios: comics, memes, charts, product labels, signage.

### 10.4 Multilingual QA
- Cover language pairs EN–JP, EN–ES, EN–AR, EN–ZH, EN–FR.
- Validate mixed scripts, complex fonts, and direction switches.

## 11. Accessibility & UX
- ARIA-labelled controls and keyboard shortcuts for translate, toggle, and export.
- High-contrast mode with adjustable font size and line spacing.
- Keyboard-driven workflow for accessibility; all UI strings localized via Chrome i18n.

## 12. Limitations
- Prompt API region detection can struggle with overlapping or highly stylized text.
- Re-typesetting may not perfectly match handwriting or gradient typography.
- Older devices may experience higher latency during model load or rendering.
- Hybrid mode introduces dependency on Firebase quotas if widely deployed.

## 13. Metrics & Evaluation
- Functional coverage = translated regions ÷ total detected regions.
- Visual accuracy = overlays aligned within ±4 px tolerance.
- Readability index = average font size ratio relative to originals.
- Latency = user click to first overlay render.
- Fallback rate = percentage of translations requiring hybrid backend.

## 14. Roadmap Summary
| Phase | Scope | Key Deliverables |
| --- | --- | --- |
| Phase 1 – Local MVP | Extension shell, Prompt + Translator + Rewriter integration, canvas overlay | Offline working demo |
| Phase 2 – Hybrid Augmentation | Firebase/Gemini fallback, cache, analytics | Cloud-assisted pathway |
| Phase 3 – Optimization & UX | Accessibility polish, UI refinements, README, video, submission packaging | Final release readiness |

## 15. Technical Stack Summary
| Layer | Technology |
| --- | --- |
| Frontend / Extension | Chrome MV3, ES2022, TypeScript (optional) |
| Rendering | Canvas API, Offscreen Canvas |
| AI APIs | Chrome Prompt, Translator, Rewriter, Proofreader, Summarizer APIs |
| Storage | `chrome.storage.local`, IndexedDB (optional), Firebase Firestore (hybrid) |
| Backend (Hybrid) | Firebase AI Logic backed by Gemini Developer API |
| Testing | Jest or Mocha plus Puppeteer for extension integration |
| Build / Tooling | Vite or Webpack, ESLint, Prettier |
| Deployment | Chrome Web Store package (CRX) and public GitHub repo |

## 16. Expected Outcomes
- Demonstrates fully local multimodal inference inside Chrome.
- Delivers a practical new capability—visual translation—that previously relied on cloud services.
- Highlights privacy-by-design architecture with resilience to network loss.
- Establishes a hybrid pattern that blends built-in AI with Gemini Developer API for production-grade apps.

## 17. Summary
Glimpse fuses on-device multimodal reasoning with intelligent rendering to translate image text natively on the web. By combining multiple built-in AI APIs with a disciplined extension architecture, it maintains user privacy, operates offline, and scales to complex scenarios through an optional hybrid layer. The project serves as a blueprint for future AI-enhanced web experiences that prioritize accessibility, cross-lingual understanding, and trustworthy execution inside the browser.

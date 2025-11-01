# Glimpse — Visual Text Translator for Images on the Web

## 0. Abstract
Glimpse is a Chrome Manifest V3 extension that translates text embedded inside images—comics, memes, screenshots, infographics, product labels, and signs—directly on a webpage. It extracts text spans and approximate regions with Chrome’s built-in AI (Gemini Nano via the Prompt API), translates those spans with the Translator API, optionally refines tone and grammar through the Rewriter and Proofreader APIs, and re-typesets the translated content back into the original regions using a canvas overlay. The baseline experience runs entirely on-device for privacy, offline access, and zero server cost. A progressive hybrid mode augments the system with Firebase AI Logic or the Gemini Developer API for complex inputs (handwriting, stylized fonts) plus caching, analytics, and cross-device sync.

## 1. Problem
- A growing share of web information is locked inside images: comics, memes, UI screenshots, infographics, packaging, menus, signs, and academic figures.
- Translating this content typically requires uploading screenshots to cloud services or manual transcription—slow, error-prone, and privacy-sensitive.
- Existing in-page translators ignore embedded image text, leaving language learners, travelers, researchers, and distributed teams without an in-context solution.

## 2. Goals
- Translate text embedded in images directly on a webpage with native visual fidelity.
- Operate client-side by default using Chrome’s built-in AI for privacy, offline resilience, and cost efficiency.
- Deliver high-quality re-typesetting that fits translated text within original regions across scripts, including RTL and CJK.
- Provide an optional hybrid path for improved robustness, analytics, and cross-device cache sharing.

### Non-Goals (Initial Release)
- Pixel-perfect inpainting of original text pixels; the MVP uses overlays and region fills.
- Full document OCR for multi-page PDFs; focus remains on web images (PDFs possible via image export).

## 3. Primary Users and Use Cases
- **General audience**: Translate comics, memes, and social screenshots in-place.
- **Students and researchers**: Localize labels and legends in diagrams, charts, and academic figures.
- **Travelers and language learners**: Translate menus, posters, and signage encountered online.
- **E-commerce and reviewers**: Read packaging, ingredient labels, and product imagery.
- **Enterprise teams**: Translate dashboards and internal tool screenshots shared across locales.

## 4. System Overview

### 4.1 Client-Side (Default)
- **Prompt API (multimodal)**: Extract text spans with approximate bounding regions.
- **Translator API**: Translate each span to the user’s target language with source auto-detection.
- **Rewriter API**: Offer “Literal” and “Localized” variants that preserve tone and idioms.
- **Proofreader API**: Polish grammar and punctuation when high quality is requested.
- **Summarizer API** (optional): Generate quick takeaways for infographic-heavy content.
- **Canvas overlay engine**: Re-typeset translated text in-region with adaptive font fitting.

### 4.2 Hybrid Augmentation (Optional)
- **Firebase AI Logic / Gemini Developer API**: Provide enhanced OCR for stylized fonts or handwriting, plus heavier stylistic matching.
- **Cloud cache & analytics**: Share translation results across devices, track usage (opt-in), and surface performance alerts.
- **Consent-driven toggle**: Users opt in from the options page; local-first mode remains default.

## 5. Architecture

### 5.1 Extension Components (MV3)
| Component | Purpose |
| --- | --- |
| Background service worker | Orchestrates API calls, caching, and hybrid fallback logic. |
| Content script | Injects UI controls, captures image bitmaps, paints overlays, updates the DOM. |
| Offscreen document | Handles canvas rendering and image transforms off-thread. |
| Options page | Stores preferences such as language, typography, hybrid toggle, and cache controls. |
| Storage layer | Uses `chrome.storage.local` for offline cache; Firestore for hybrid sync. |

### 5.2 Data Flow (Client-Side)
1. **User action**: Hover control or context menu triggers “Translate Image Text.”
2. **Image capture**: Content script retrieves an `ImageBitmap` or Blob URL.
3. **Span extraction**: Prompt API returns JSON `{ text, region: { x, y, w, h } }` objects.
4. **Translation**: Translator API converts each span to the target language with source auto-detect.
5. **Optional refinement**: Proofreader API cleans grammar; Rewriter API creates literal/localized variants.
6. **Rendering**: Offscreen canvas draws overlays, fitting fonts and alignment per region.
7. **Display**: Content script swaps in the translated overlay with toggles for original vs. translated view.
8. **Caching**: Store results locally keyed by `(imageHash, targetLanguage)` for reuse.

### 5.3 Data Flow (Hybrid Fallback)
1. Detect low confidence in local extraction or lack of Gemini Nano support.
2. Downscale and hash the image client-side before transmitting over TLS.
3. Request refined spans and translations from Firebase AI Logic or Gemini Developer API.
4. Sync results via Firestore for future reuse (with user consent).
5. Update the client overlay seamlessly with cloud-enhanced output.

## 6. AI API Utilization

### 6.1 Prompt API (Multimodal)
- **Purpose**: OCR-like extraction of text spans and regions.
- **Payload**: Image bitmap plus structured extraction prompt; output constrained JSON.
- **Notes**: Validate model output size; fallback heuristics adjust imprecise region bounds.

### 6.2 Translator API
- **Purpose**: Translate extracted spans into the user’s chosen language.
- **Features**: Automatic source detection, punctuation preservation, batching for latency.

### 6.3 Rewriter API
- **Purpose**: Generate alternative phrasings that preserve meaning.
- **Modes**: `Literal` for close-to-source phrasing; `Localized` for idiomatic tone.
- **Selection**: User chooses default mode; both variants previewable.

### 6.4 Proofreader API (Optional)
- **Purpose**: Grammar and punctuation cleanup for polished output.
- **Usage**: Enabled when “Quality polish” is toggled; skipped to minimize latency otherwise.

### 6.5 Summarizer API (Optional)
- **Purpose**: Provide takeaways for charts or infographics after translation.
- **Trigger**: Alt text, caption cues, or explicit “Summarize chart” toggle.

## 7. Canvas Overlay and Typesetting Engine

### 7.1 Rendering Strategy
- Draw the original image into a canvas baseline.
- For each span, optionally paint a semi-transparent fill to mask original text.
- Select font family presets and compute fit via binary-search font sizing.
- Apply word or character wrapping (CJK fallback) and align based on region geometry.
- Respect RTL directionality and bubble alignment metadata.

### 7.2 Font and Style
- Preset stacks such as Comic, Sans, Serif, and Monospace.
- Optional bold, outline, or shadow for contrast on noisy backgrounds.
- Anti-aliasing and drop shadow options to maintain legibility.

### 7.3 Region Heuristics and Cleanup
- Expand or shrink Prompt API regions with padding when necessary.
- Use thresholding and connected components to infer bubble boundaries.
- Sample background colors to fill regions before drawing translated text.

## 8. Privacy, Security, and Consent
- Default mode keeps the entire workflow on-device; no image or text leaves the browser.
- Hybrid mode is explicit opt-in with clear disclosure on data handling.
- Transmitted assets are downscaled, hashed, and sent over TLS with minimal data.
- Caching and analytics are optional and disabled by default; no third-party sharing.

## 9. Performance and Reliability

### 9.1 Latency Targets (Desktop, Mid-Tier)
- Span extraction under 700 ms.
- Per-span translation under 150 ms.
- First overlay render under 1.5 s for images ≤ 1600 px on the longest side.

### 9.2 Caching
- Low-TTL in-memory cache plus persistent `chrome.storage` cache keyed by image hash.
- Progressive warm-up request primes models to reduce first-run latency.

### 9.3 Graceful Degradation
- Fall back to caption-style translation if typesetting fails.
- Provide discrete error messaging with retry and hybrid enable prompts when APIs are unavailable.

## 10. Accessibility and Internationalization
- Keyboard shortcuts for translate, toggle, language switch, and export actions.
- Screen reader labels and ARIA roles for all controls.
- High-contrast overlay mode with adjustable font size and line spacing.
- Full RTL support across UI and rendered text.
- Localized UI strings (English plus at least one additional language for submission).

## 11. Configuration and Controls
- Target language selector with auto-detected source.
- Default mode: Literal vs. Localized.
- Typography presets, font size range, overlay opacity, and bubble fill options.
- Offline-only toggle plus hybrid mode consent screen.
- Cache size limit management and clear-cache action.

## 12. Testing Strategy
- **Unit**: Region normalization, font fitting, line wrapping, RTL layout handling.
- **Integration**: Image → spans → translation → overlay pipeline.
- **Visual regression**: Golden images for comics, memes, charts, product labels, and signs.
- **Multilingual QA**: At least five language pairs, including RTL and CJK; stress-test mixed-script memes.
- **Performance**: Track time-to-first-overlay, memory usage, and cache hit rates.
- **Edge cases**: Skewed photos, low contrast, watermarks, dense labels, handwriting.

## 13. Evaluation Metrics
- Coverage = translated regions ÷ detected regions.
- Fit rate = percent of regions where text fits without overflow.
- Readability score = average font size ratio vs. minimum threshold.
- Latency = click-to-first-overlay plus per-span translation time.
- User-visible error rate = failures per 100 translations.

## 14. Roadmap and Timeline
| Phase | Scope | Key Deliverables |
| --- | --- | --- |
| Phase 1 – Local MVP | Extension foundation, Prompt + Translator + Rewriter integration, canvas overlay | Working offline demo |
| Phase 2 – Hybrid Augmentation | Firebase/Gemini fallback, cloud cache, analytics | Cloud-assisted path |
| Phase 3 – Polish & Submission | Accessibility, UX refinements, README, sample gallery, demo video | Release candidate |

## 15. Limitations and Risks
- Prompt API region accuracy varies with model version; overlapping text remains challenging.
- Stylized fonts or handwriting may still require hybrid fallback.
- Small regions with long text can hurt legibility despite fitting algorithms.
- Low-end devices may experience slower warm-up and rendering times.

### Mitigations
- Provide user controls to switch to caption mode when fitting fails.
- Offer optional hybrid fallback for complex inputs.
- Cache aggressively and reuse results across sessions.

## 16. Mapping to Judging Criteria
- **Functionality**: Scales across sites/languages with offline baseline and optional enhancements.
- **Purpose**: Removes friction from understanding image-bound text and unlocks new in-page translation capability.
- **Content quality**: Maintains visual fidelity with native-looking overlays and clear UI.
- **User experience**: One-click workflow, keyboard shortcuts, accessible controls.
- **Technological execution**: Demonstrates Prompt, Translator, Rewriter, Proofreader, Summarizer, plus MV3 best practices.

## 17. Repository and Submission Packaging
- Public GitHub under MIT or Apache-2.0 license.
- Suggested structure:
  ```
  /extension
    /src
      background/
      content/
      offscreen/
      ui/
      lib/
    manifest.json
  /docs
    architecture.md
    api-usage.md
    demo-script.md
    privacy-and-consent.md
  /samples
    comics/
    memes/
    charts/
    labels/
  /tests
    unit/
    integration/
    visual/
  README.md
  ```
- README covers setup, install, features, API usage, limitations, roadmap, and sample outputs.
- Demo video (≤ 3 minutes) showcasing comic translation, meme literal/localized toggle, infographic summary, offline and hybrid modes.
- Deployed artifact: packaged extension with install instructions and hosted sample gallery (plus credentials if needed).

## 18. Extended Scope (Post-Submission Opportunities)
- Batch translate all images on a page.
- Advanced typography matching and font auto-selection.
- Region inpainting in hybrid mode for fully clean bubbles.
- Mobile-friendly PWA for user-uploaded images.
- Developer SDK exposing visual translation as a JavaScript library.

## 19. One-Paragraph Project Description
Glimpse is a Chrome extension that translates text embedded inside images—comics, memes, screenshots, charts, product labels, and signs—directly on the webpage. It uses Chrome’s built-in AI to extract text and regions (Prompt API), translate spans into the reader’s language (Translator API), optionally refine tone and grammar (Rewriter and Proofreader APIs), and re-typeset translations back into their original regions via a canvas overlay so the result looks native. The baseline runs entirely on-device for privacy, offline access, and zero server cost, while an optional hybrid mode with Firebase AI Logic or the Gemini Developer API handles complex inputs, caching, and analytics. Glimpse brings in-place, privacy-preserving visual translation to the browser for a wide range of users and content types.

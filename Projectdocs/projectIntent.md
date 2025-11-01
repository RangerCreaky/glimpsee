# Glimpse Project Intent

## Vision
Visual Translator for Web Comics & Memes — a Chrome MV3 extension that reads text embedded inside images (comics, memes, screenshots, infographics, product labels, signs) entirely on-device. With a single click, it extracts the text, translates it into the reader’s chosen language, and re-typesets the translation back into its original region so every speech bubble or caption feels native—no page switching, uploads, or privacy trade-offs.

## Problem
- A huge portion of the web’s information still lives inside images (memes, charts, UI screenshots, packaging, signage).
- Translating that content today usually means cloud OCR tools, manual copy/paste, or redrawing text—slow, clunky, and privacy-risky.
- Language learners, travelers, researchers, and global communities are blocked from instantly understanding image-first content.

## Solution Overview
- Detect text spans and approximate regions inside any web image via Chrome’s Prompt API (multimodal).
- Translate each span in place using the Translator API with automatic source-language detection.
- Optionally refine tone and idioms with the Rewriter and Proofreader APIs to offer “Literal” and “Localized” variants.
- Re-typeset the translated text directly over the original regions using a canvas overlay so the experience stays on the page.

## Why It Matters
- **Scalable**: Works on any site, across languages, with no server-side dependency.
- **Private by design**: Images and text never leave the device, enabling offline and privacy-sensitive use cases.
- **Broad appeal**: Serves comic lovers, meme communities, researchers, travelers, and accessibility workflows.
- **New capability**: Brings true on-device OCR → translate → re-typeset to the browser—a workflow that previously required cloud services.

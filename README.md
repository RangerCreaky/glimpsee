# Glimpse — Lens for the Visual Web

## Overview

**Glimpse** is a Chrome extension and companion web app powered by **Chrome’s Built-in AI**.  
It helps users understand the visual web by extracting, translating, and analyzing the content inside images directly in the browser.  

From summarizing infographics and explaining memes to extracting tables or understanding mathematical and code-based images, Glimpse turns static visuals into actionable, multilingual insights — seamlessly and privately inside Chrome.

It runs natively in **Google Chrome Canary (developer version)** and utilizes Chrome’s new **Built-in AI APIs**, including:

- **Prompt API** – for multimodal extraction and structured understanding  
- **Translator API** – for multilingual translation  
- **Summarizer API** – for insight generation from charts and infographics  
- **Proofreader API** – for grammar correction  
- **Rewriter API** – for tone and phrasing improvements  

---

## Features

### **Core Capabilities**

- **Text Extraction & Understanding:** Detects, proofreads, and summarizes text from images.  
- **Chart & Infographic Insights:** Interprets visual data to produce concise insights and key takeaways.  
- **Table Recognition & Export:** Extracts tabular data from images and exports it directly to **Google Sheets**.  
- **Cultural & Contextual Explanation:** Explains memes, social posts, and posters using context-aware understanding.  
- **Recipe & Product Recognition:** Detects recipes, products, pricing, and measurements from visual content.  
- **Event & Address Extraction:** Recognizes event posters or addresses and adds them directly to **Google Calendar** or opens them in **Google Maps**.  
- **Smart Analysis:** Automatically identifies currencies, units, and mathematical expressions — converts values, solves equations, and explains STEM concepts directly within the image.  
- **For Developers:** Detects and explains code snippets, identifies programming languages, and interprets cloud architectures or flowcharts from blog posts — all within the browser in one click.

### **Google Ecosystem Integration**
- Export extracted data to **Google Sheets**  
- Add detected events to **Google Calendar**  
- Save extracted content and insights to **Google Docs**  
- Open recognized addresses directly in **Google Maps**

### **Hybrid Architecture**
- Works fully offline and privately via Chrome’s on-device Gemini Nano model.  
- Supports an optional hybrid mode with **Firebase AI Logic** for advanced use cases or mobile-to-desktop image sync.

---

## Requirements

To use Glimpse, you need:

1. **Google Chrome Canary (Developer Build)**  
   Download: [https://www.google.com/chrome/canary](https://www.google.com/chrome/canary)

2. **Enable Built-in AI Flags**  
   Navigate to `chrome://flags` in Canary and enable the following flags:
   - `#prompt-api-for-web`
   - `#translator-api-for-web`
   - `#summarizer-api-for-web`
   - `#rewriter-api-for-web`
   - `#proofreader-api-for-web`

3. (Optional) Enable **Firebase AI Logic** for hybrid analysis and cross-device workflows.

---

## Installation & Usage
MAKE SURE YOU ARE USING CHROME CANARY > V128, with the chrome's in built APIs available.

### **1. Chrome Extension**

#### Load the Extension
1. Open **Chrome Canary**.  
2. Visit `chrome://extensions/`.  
3. Enable **Developer Mode** (toggle in the top right).  
4. Click **Load unpacked** and select the `extension/` folder from this repository.  
5. The Glimpse icon will appear in your browser toolbar.

#### Use It
1. Open any webpage containing images (memes, comics, infographics, charts, etc.).  
2. Hover over or right-click an image and choose **“Analyze with Glimpse.”**  
3. The extension extracts, summarizes, or translates the image content using built-in AI models.  
4. Use the sidebar to translate, summarize, export, or connect results to Google services.

---

### **2. Web App**

The web app provides a standalone interface for testing and showcasing Glimpse’s capabilities outside the extension.

**Run it locally:**
```bash
cd webapp
npm install
npm run dev
```

Or visit
[https://fluffy-pithivier-dcefba.netlify.app](https://fluffy-pithivier-dcefba.netlify.app)

## 3. Demo Folder

The `/demo` folder contains HTML pages used in the project’s **demo video**.  
These pages showcase curated examples—**memes, charts, recipes, infographics, equations, and more**—used to demonstrate the full feature set during the hackathon.  
You can open these pages locally to reproduce the demonstrations shown in the submission video.

## Acknowledgements
Built with Chrome’s Built-in AI APIs (Prompt, Translator, Summarizer, Proofreader, and Rewriter).
Powered by the Gemini Nano model family and Designed for a world where images are the new language — making understanding truly universal.

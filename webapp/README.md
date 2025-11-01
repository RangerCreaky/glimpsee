# Glimpse Web Application

A powerful web-based image analysis tool that uses Chrome's Built-in AI APIs to extract text, insights, and smart analysis from images.

## Features

### 1. Image Input Methods
- **Drag & Drop**: Drag images directly into the upload area
- **File Upload**: Click to browse and select images
- **URL Import**: Paste image URLs to load images
- **Clipboard Paste**: Press Ctrl/Cmd+V to paste images from clipboard
- **Extension Integration**: Receive images from the Chrome extension with context

### 2. Processing Modes

#### Translate Mode
- Extract all visible text from images using OCR
- Translate extracted text to target language
- Supports 11+ languages (English, Spanish, French, German, Italian, Portuguese, Japanese, Korean, Chinese, Arabic, Hindi)

#### Insights Mode
Extract structured content based on type:

- **Chart/Infographic**: Extract visualizations, key insights, data points, trends, and conclusions
- **Table/Data**: Extract table structures with headers, rows, and notes
- **Meme**: Analyze meme templates, text content, cultural context, and humor
- **Recipe**: Extract dish names, ingredients, instructions, cooking times, and notes
- **Product**: Extract product information, features, specifications, and pricing

#### Smart Analysis Mode
Intelligent analysis with automatic conversions:

- **Prices & Measurements**:
  - Detect currencies and convert to multiple currencies (USD, EUR, GBP, JPY, INR)
  - Detect measurements and convert units (length, weight, volume, temperature)

- **Addresses & Events**:
  - Extract complete addresses with structured data
  - Detect events with dates, times, locations, and descriptions

### 3. Multi-Image Support
- Upload and analyze multiple images
- Switch between images in the gallery
- Track processing status for each image
- View results for all analyzed images

### 4. Dark Mode
- Automatic dark mode detection based on system preferences
- Manual toggle for dark/light theme
- Consistent color palette with the extension

## Getting Started

### Prerequisites

- Node.js 16+ and npm
- Chrome 128+ with AI APIs enabled
- Enable the following Chrome flags:
  - `chrome://flags/#optimization-guide-on-device-model`
  - `chrome://flags/#prompt-api-for-gemini-nano`
  - `chrome://flags/#translation-api`

### Installation

```bash
npm install
```

### Development

```bash
npm run dev
```

The webapp will be available at `http://localhost:5173/`

### Build for Production

```bash
npm run build
```

The production build will be in the `dist/` directory.

### Preview Production Build

```bash
npm run preview
```

## Integration with Extension

The Chrome extension can send images directly to the webapp:

1. Right-click on any image in a webpage
2. Select "Analyze with Glimpse"
3. In the extension sidebar, configure your settings
4. Click "Open in Web" button
5. The webapp opens in a new tab with the image already loaded

### URL Parameters

The webapp accepts these URL parameters from the extension:

- `image`: Base64-encoded image data
- `mode`: Processing mode (`translate`, `insights`, `smart`)
- `language`: Target language code (e.g., `en`, `es`, `fr`)

Example:
```
http://localhost:5173/?image=data:image/png;base64,...&mode=translate&language=en
```

## Technology Stack

- **Frontend**: React 19 + Vite
- **State Management**: Zustand
- **Styling**: Tailwind CSS v4
- **AI APIs**: Chrome Built-in AI (Prompt API, Translator API)

## File Structure

```
webapp/
├── src/
│   ├── components/
│   │   ├── Header.jsx          # App header with logo and theme toggle
│   │   ├── ImageUploader.jsx   # Image upload component (drag/drop/URL/paste)
│   │   ├── ImageGallery.jsx    # Gallery of uploaded images
│   │   └── AnalysisPanel.jsx   # Main analysis panel with results
│   ├── lib/
│   │   └── chromeAI.js         # Chrome AI API utilities
│   ├── store/
│   │   └── imageStore.js       # Zustand state management
│   ├── App.jsx                 # Main app component
│   ├── App.css                 # App-specific styles
│   ├── index.css               # Global styles and Tailwind
│   └── main.jsx                # App entry point
├── public/                     # Static assets
├── index.html                  # HTML template
├── package.json                # Dependencies
└── vite.config.js              # Vite configuration
```

## API Limitations

The Chrome Built-in AI APIs are experimental and have limitations:

1. **Availability**: Only available in Chrome 128+ with flags enabled
2. **Model Downloads**: First use requires downloading AI models
3. **Rate Limits**: May have usage quotas
4. **Accuracy**: AI responses are not always accurate
5. **Language Support**: Limited language support for some features
6. **Offline**: Works offline once models are downloaded

## Browser Compatibility

- Chrome 128+ (with AI flags enabled)
- Not compatible with other browsers (uses Chrome-specific APIs)

## Troubleshooting

### AI APIs Not Available
- Check Chrome version (must be 128+)
- Enable required flags in `chrome://flags`
- Restart Chrome after enabling flags
- Download AI models on first use

### Images Not Loading
- Check CORS policies for URL imports
- Ensure image format is supported (JPG, PNG, GIF, WebP)
- Check browser console for errors

### Processing Fails
- Check if AI model is downloaded
- Verify image quality (too small/blurry images may fail)
- Check browser console for specific errors

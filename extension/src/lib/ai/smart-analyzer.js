const PRICES_MEASUREMENTS_PROMPT = `
You are a price and measurement extraction bot. Extract ONLY prices and measurements from images.

TASK:
1. Find all prices with currency symbols or codes (USD, EUR, VND, $, €, etc.)
2. Find all measurements with units (kg, lb, m, ft, L, °C, etc.)
3. Return ONLY valid JSON

JSON Structure:
{
  "currencies": [
    {"amount": "29.99", "currency": "USD", "context": "Product price"},
    {"amount": "25000", "currency": "VND", "context": "Min price per kg"}
  ],
  "measurements": [
    {"value": "5", "unit": "kg", "type": "weight", "context": "Product weight"},
    {"value": "1.5", "unit": "L", "type": "volume", "context": "Bottle size"},
    {"value": "25", "unit": "c", "type": "temperature", "context": "Storage temp"}
  ]
}

Measurement types: "weight", "length", "volume", "temperature"
Common units: kg, g, lb, oz, m, cm, ft, in, L, ml, gal, c, f, k

RULES:
- Return ONLY JSON (no text before or after)
- NO explanations or commentary
- Exclude empty arrays (don't include "currencies": [] if none found)
- Start with { and end with }
- If nothing found, return {}

CRITICAL: Extract ALL prices and measurements visible in the image.
`;

const ADDRESSES_EVENTS_PROMPT = `
You are an address and event extraction bot. Extract ONLY addresses and events from images.

TASK:
1. Find all addresses (street addresses, locations, places)
2. Find all event information (event names, dates, times, venues)
3. Return ONLY valid JSON

JSON Structure:
{
  "addresses": [
    {
      "fullAddress": "123 Main Street, New York, NY 10001",
      "street": "123 Main Street",
      "city": "New York",
      "state": "NY",
      "zip": "10001",
      "country": "USA"
    }
  ],
  "events": [
    {
      "name": "Summer Music Festival",
      "date": "July 15, 2024",
      "time": "6:00 PM - 10:00 PM",
      "location": "Central Park",
      "description": "Annual outdoor music festival featuring local artists"
    }
  ]
}

RULES:
- Return ONLY JSON (no text before or after)
- NO explanations or commentary
- Exclude empty arrays (don't include "addresses": [] if none found)
- Start with { and end with }
- If nothing found, return {}
- For addresses: extract as much detail as possible (street, city, state, zip, country)
- For events: extract name, date, time, location, and any description/details

CRITICAL: Extract ALL addresses and events visible in the image.
`;

function getSmartAnalysisPrompt(focusMode) {
  if (focusMode === "addresses and events") {
    return ADDRESSES_EVENTS_PROMPT;
  }
  // Default to prices and measurements
  return PRICES_MEASUREMENTS_PROMPT;
}

export async function analyzeImageSmart(imageBlob, { targetLanguage = "en", focusMode, signal } = {}) {
  if (typeof LanguageModel?.availability !== "function") {
    throw new Error("Prompt API is not available in this environment.");
  }

  const expectedInputs = [{ type: "text" }, { type: "image" }];
  const availability = await LanguageModel.availability({ expectedInputs }).catch(() => "unavailable");
  if (availability === "unavailable") {
    throw new Error("Prompt API is unavailable or not yet downloaded.");
  }

  const systemPrompt = getSmartAnalysisPrompt(focusMode) + `\n\nProvide the response in ${targetLanguage.toUpperCase()}.`;

  const options = {
    signal,
    systemPrompt,
    expectedInputs
  };

  const session = await LanguageModel.create(options);
  try {
    const imageBytes = await imageBlob.arrayBuffer();
    const promptText = `Analyze this image and extract currencies, measurements, addresses, and events. Respond in ${targetLanguage.toUpperCase()}.`;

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

    console.debug("[Glimpse] Smart analysis raw response", response);
    return response;
  } finally {
    session.destroy?.();
  }
}

// Exchange rates (relative to USD)
const EXCHANGE_RATES = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 149.50,
  CNY: 7.24,
  INR: 83.12,
  VND: 24500,
  AUD: 1.52,
  CAD: 1.36,
  CHF: 0.88,
  KRW: 1329.50,
  MXN: 17.15,
  BRL: 4.97,
  RUB: 92.50,
  SGD: 1.34,
  HKD: 7.83
};

export function convertCurrency(amount, fromCurrency, toCurrency) {
  const amountNum = parseFloat(amount);
  if (isNaN(amountNum)) return null;

  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();

  if (!EXCHANGE_RATES[from] || !EXCHANGE_RATES[to]) {
    return null;
  }

  // Convert to USD first, then to target currency
  const inUSD = amountNum / EXCHANGE_RATES[from];
  const converted = inUSD * EXCHANGE_RATES[to];

  return converted.toFixed(2);
}

// Unit conversion factors (to base SI units)
const UNIT_CONVERSIONS = {
  // Length
  length: {
    m: 1,
    km: 1000,
    cm: 0.01,
    mm: 0.001,
    mi: 1609.34,
    yd: 0.9144,
    ft: 0.3048,
    in: 0.0254
  },
  // Weight
  weight: {
    kg: 1,
    g: 0.001,
    mg: 0.000001,
    lb: 0.453592,
    oz: 0.0283495,
    ton: 1000
  },
  // Volume
  volume: {
    l: 1,
    ml: 0.001,
    gal: 3.78541,
    qt: 0.946353,
    pt: 0.473176,
    cup: 0.236588,
    floz: 0.0295735
  },
  // Temperature (special case)
  temperature: {
    c: 'celsius',
    f: 'fahrenheit',
    k: 'kelvin'
  }
};

export function convertUnit(value, fromUnit, toUnit, type) {
  const valueNum = parseFloat(value);
  if (isNaN(valueNum)) return null;

  const from = fromUnit.toLowerCase();
  const to = toUnit.toLowerCase();

  // Temperature is a special case
  if (type === 'temperature') {
    return convertTemperature(valueNum, from, to);
  }

  const conversions = UNIT_CONVERSIONS[type];
  if (!conversions || !conversions[from] || !conversions[to]) {
    return null;
  }

  // Convert to base unit, then to target unit
  const inBase = valueNum * conversions[from];
  const converted = inBase / conversions[to];

  return converted.toFixed(2);
}

function convertTemperature(value, from, to) {
  let celsius;

  // Convert to Celsius first
  if (from === 'c') {
    celsius = value;
  } else if (from === 'f') {
    celsius = (value - 32) * 5/9;
  } else if (from === 'k') {
    celsius = value - 273.15;
  } else {
    return null;
  }

  // Convert from Celsius to target
  if (to === 'c') {
    return celsius.toFixed(2);
  } else if (to === 'f') {
    return ((celsius * 9/5) + 32).toFixed(2);
  } else if (to === 'k') {
    return (celsius + 273.15).toFixed(2);
  }

  return null;
}

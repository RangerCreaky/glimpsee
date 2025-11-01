const TABLE_PROMPT = `
You are a JSON data extraction tool. Extract table data from images and return ONLY valid JSON.

CRITICAL RULES:
- Return ONLY valid JSON, nothing else
- NO markdown, NO explanations, NO commentary
- NO code blocks (no \`\`\`)
- Start your response with { and end with }

Extract all tables from the image with this exact JSON structure:

{
  "contentType": "table",
  "tables": [
    {
      "title": "table name or description",
      "headers": ["column1", "column2", "column3"],
      "rows": [
        ["value1", "value2", "value3"],
        ["value4", "value5", "value6"]
      ],
      "notes": "any additional context or footnotes"
    }
  ]
}

If no table found, return:
{
  "contentType": "table",
  "error": "No table or structured data found in this image"
}

Remember: ONLY return the JSON object, nothing before or after it.
`;

const MEME_PROMPT = `
You are a JSON data extraction tool. Analyze memes and return ONLY valid JSON.

CRITICAL RULES:
- Return ONLY valid JSON, nothing else
- NO markdown, NO explanations, NO commentary
- NO code blocks (no \`\`\`)
- Start your response with { and end with }

Extract meme information with this exact JSON structure:

{
  "contentType": "meme",
  "template": "name of meme format (e.g., 'Distracted Boyfriend', 'Drake Hotline Bling')",
  "description": "detailed description of visual elements",
  "text": {
    "top": "top text if present",
    "bottom": "bottom text if present",
    "other": ["any other text overlays"]
  },
  "context": "explanation of cultural context or references",
  "meaning": "what the meme is trying to convey",
  "humor": "explanation of why it's funny or the intended message"
}

If not a meme, return:
{
  "contentType": "meme",
  "error": "This image does not appear to be a meme"
}

Remember: ONLY return the JSON object, nothing before or after it.
`;

const RECIPE_PROMPT = `
You are a JSON data extraction tool. Extract recipe information and return ONLY valid JSON.

CRITICAL RULES:
- Return ONLY valid JSON, nothing else
- NO markdown, NO explanations, NO commentary
- NO code blocks (no \`\`\`)
- Start your response with { and end with }

Extract recipe with this exact JSON structure:

{
  "contentType": "recipe",
  "dishName": "name of the dish",
  "cuisine": "type of cuisine",
  "servings": "number of servings",
  "prepTime": "preparation time",
  "cookTime": "cooking time",
  "difficulty": "easy/medium/hard",
  "ingredients": [
    {"item": "ingredient name", "quantity": "amount", "unit": "unit of measurement"},
    {"item": "another ingredient", "quantity": "amount", "unit": "unit"}
  ],
  "instructions": [
    "Step 1 description",
    "Step 2 description",
    "Step 3 description"
  ],
  "notes": "any additional tips, variations, or notes"
}

If no recipe found, return:
{
  "contentType": "recipe",
  "error": "No recipe found in this image"
}

Remember: ONLY return the JSON object, nothing before or after it.
`;

const PRODUCT_PROMPT = `
You are a JSON data extraction tool. Extract product information and return ONLY valid JSON.

CRITICAL RULES:
- Return ONLY valid JSON, nothing else
- NO markdown, NO explanations, NO commentary
- NO code blocks (no \`\`\`)
- Start your response with { and end with }

Extract product information with this exact JSON structure:

{
  "contentType": "product",
  "productName": "name of the product",
  "brand": "brand name",
  "category": "product category (e.g., electronics, food, clothing)",
  "description": "detailed description of the product",
  "features": [
    "feature 1",
    "feature 2",
    "feature 3"
  ],
  "specifications": [
    {"label": "spec name", "value": "spec value"}
  ],
  "price": "visible price if any",
  "size": "size or variant information",
  "packaging": "description of packaging or presentation"
}

If no product identifiable, return:
{
  "contentType": "product",
  "error": "Unable to identify a specific product in this image"
}

Remember: ONLY return the JSON object, nothing before or after it.
`;

const PROMPTS = {
  table: TABLE_PROMPT,
  meme: MEME_PROMPT,
  recipe: RECIPE_PROMPT,
  product: PRODUCT_PROMPT
};

export async function extractContent(imageBlob, contentType, { targetLanguage = "en", signal } = {}) {
  if (typeof LanguageModel?.availability !== "function") {
    throw new Error("Prompt API is not available in this environment.");
  }

  const prompt = PROMPTS[contentType];
  if (!prompt) {
    throw new Error(`Unknown content type: ${contentType}`);
  }

  const expectedInputs = [{ type: "text" }, { type: "image" }];
  const availability = await LanguageModel.availability({ expectedInputs }).catch(() => "unavailable");
  if (availability === "unavailable") {
    throw new Error("Prompt API is unavailable or not yet downloaded.");
  }

  const systemPrompt = prompt.trim() + `\n\nProvide the response in ${targetLanguage.toUpperCase()}.`;

  const options = {
    signal,
    systemPrompt,
    expectedInputs
  };

  const session = await LanguageModel.create(options);
  try {
    const imageBytes = await imageBlob.arrayBuffer();
    const promptText = `Analyze this image and extract ${contentType} content. Respond in ${targetLanguage.toUpperCase()}.`;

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

    console.debug(`[Glimpse] Content extraction (${contentType}) raw response`, response);
    return response;
  } finally {
    session.destroy?.();
  }
}

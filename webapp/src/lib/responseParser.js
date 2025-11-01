// Utility to parse and clean LLM responses
// Handles various response formats: plain text, JSON, markdown-wrapped JSON, etc.

/**
 * Parse LLM response - handles various formats
 * @param {string} response - Raw response from LLM
 * @returns {Object} - Parsed response with type and data
 */
export function parseLLMResponse(response) {
  if (!response || typeof response !== 'string') {
    return { type: 'empty', data: '' };
  }

  let cleaned = response.trim();

  // Step 1: Remove markdown code blocks (```json, ```javascript, etc.)
  if (cleaned.includes('```')) {
    cleaned = cleaned.replace(/```(?:json|javascript|js|python|html|css|xml|yaml|yml|sql|bash|sh|markdown|md|text|tsx|jsx)?\s*\n?/gi, '');
    cleaned = cleaned.replace(/```/g, '');
    cleaned = cleaned.trim();
  }

  // Step 2: Try to parse as JSON
  try {
    const parsed = JSON.parse(cleaned);
    return { type: 'json', data: parsed };
  } catch (e) {
    // Not JSON, treat as plain text
    return { type: 'text', data: cleaned };
  }
}

/**
 * Extract text content from various response structures
 * @param {Object} response - Parsed response object
 * @returns {string} - Extracted text content
 */
export function extractTextContent(response) {
  if (!response) return '';

  // If it's already a string
  if (typeof response === 'string') {
    return response;
  }

  // If it's not an object
  if (typeof response !== 'object') {
    return String(response);
  }

  // Strategy 1: Look for common text fields
  const textFields = [
    'text',
    'content',
    'caption',
    'extracted_text',
    'ocr_text',
    'originalText',
    'value',
    'message',
    'output'
  ];

  for (const field of textFields) {
    if (response[field] && typeof response[field] === 'string') {
      const text = response[field].trim();
      // Skip if it's a description rather than actual content
      if (text && !text.toLowerCase().startsWith('the image') && !text.toLowerCase().startsWith('the text')) {
        return text;
      }
    }
  }

  // Strategy 2: Check for arrays of text items
  if (Array.isArray(response.texts)) {
    return response.texts.map(t => t.content || t.text || '').filter(Boolean).join('\n\n');
  }

  if (Array.isArray(response.spans)) {
    return response.spans.map(s => s.originalText || s.text || '').filter(Boolean).join('\n');
  }

  // Strategy 3: Extract from visual_elements
  if (Array.isArray(response.visual_elements)) {
    const textParts = [];
    response.visual_elements.forEach(element => {
      if (element.element && typeof element.element === 'string') {
        if (element.element === 'Text Overlay' || element.element.toLowerCase().includes('text')) {
          if (element.text) textParts.push(element.text);
          else if (element.content) textParts.push(element.content);
        }
      }
    });
    if (textParts.length > 0) {
      return textParts.join('\n\n');
    }
  }

  // Strategy 4: Try to find any string value in the object
  for (const key of Object.keys(response)) {
    if (typeof response[key] === 'string' && response[key].trim().length > 10) {
      return response[key].trim();
    }
  }

  // If nothing found, return empty string
  return '';
}

/**
 * Process response for rendering - handles both JSON and text
 * @param {string} rawResponse - Raw LLM response
 * @returns {Object} - Processed response ready for rendering
 */
export function processResponse(rawResponse) {
  const parsed = parseLLMResponse(rawResponse);

  if (parsed.type === 'json') {
    // It's JSON, return as is
    return {
      isJSON: true,
      data: parsed.data,
      text: extractTextContent(parsed.data)
    };
  } else {
    // It's plain text
    return {
      isJSON: false,
      data: null,
      text: parsed.data
    };
  }
}

/**
 * Format text as markdown-safe (preserve line breaks, etc.)
 * @param {string} text - Text to format
 * @returns {string} - Formatted text
 */
export function formatAsMarkdown(text) {
  if (!text) return '';

  // Preserve line breaks
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .join('\n\n');
}

/**
 * Render structured data (tables, recipes, etc.) as readable text
 * @param {Object} data - Structured data object
 * @param {string} type - Type of content (table, recipe, product, meme)
 * @returns {string} - Formatted text representation
 */
export function structuredDataToText(data, type) {
  if (!data || typeof data !== 'object') {
    return String(data || '');
  }

  switch (type) {
    case 'table':
      return formatTableData(data);
    case 'recipe':
      return formatRecipeData(data);
    case 'product':
      return formatProductData(data);
    case 'meme':
      return formatMemeData(data);
    default:
      // Generic object formatter
      return formatGenericObject(data);
  }
}

function formatTableData(data) {
  if (!data.tables || !Array.isArray(data.tables)) {
    return JSON.stringify(data, null, 2);
  }

  return data.tables.map(table => {
    let text = '';
    if (table.title) text += `# ${table.title}\n\n`;

    if (table.headers && table.rows) {
      // Format as markdown table
      text += '| ' + table.headers.join(' | ') + ' |\n';
      text += '| ' + table.headers.map(() => '---').join(' | ') + ' |\n';
      table.rows.forEach(row => {
        text += '| ' + row.join(' | ') + ' |\n';
      });
    }

    if (table.notes) text += `\n*${table.notes}*\n`;
    return text;
  }).join('\n\n---\n\n');
}

function formatRecipeData(data) {
  let text = '';

  if (data.dishName) text += `# ${data.dishName}\n\n`;
  if (data.cuisine) text += `**Cuisine:** ${data.cuisine}\n`;
  if (data.servings) text += `**Servings:** ${data.servings}\n`;
  if (data.prepTime) text += `**Prep Time:** ${data.prepTime}\n`;
  if (data.cookTime) text += `**Cook Time:** ${data.cookTime}\n`;
  if (data.difficulty) text += `**Difficulty:** ${data.difficulty}\n\n`;

  if (data.ingredients && Array.isArray(data.ingredients)) {
    text += `## Ingredients\n\n`;
    data.ingredients.forEach(ing => {
      text += `- ${ing.quantity || ''} ${ing.unit || ''} ${ing.item || ing}\n`;
    });
    text += '\n';
  }

  if (data.instructions && Array.isArray(data.instructions)) {
    text += `## Instructions\n\n`;
    data.instructions.forEach((step, idx) => {
      text += `${idx + 1}. ${step}\n`;
    });
    text += '\n';
  }

  if (data.notes) text += `**Notes:** ${data.notes}\n`;

  return text;
}

function formatProductData(data) {
  let text = '';

  if (data.productName) text += `# ${data.productName}\n\n`;
  if (data.brand) text += `**Brand:** ${data.brand}\n`;
  if (data.category) text += `**Category:** ${data.category}\n`;
  if (data.price) text += `**Price:** ${data.price}\n\n`;

  if (data.description) text += `${data.description}\n\n`;

  if (data.features && Array.isArray(data.features)) {
    text += `## Features\n\n`;
    data.features.forEach(feature => {
      text += `- ${feature}\n`;
    });
    text += '\n';
  }

  if (data.specifications && Array.isArray(data.specifications)) {
    text += `## Specifications\n\n`;
    data.specifications.forEach(spec => {
      text += `- **${spec.label}:** ${spec.value}\n`;
    });
    text += '\n';
  }

  if (data.size) text += `**Size:** ${data.size}\n`;
  if (data.packaging) text += `**Packaging:** ${data.packaging}\n`;

  return text;
}

function formatMemeData(data) {
  let text = '';

  if (data.template) text += `**Template:** ${data.template}\n\n`;

  if (data.text) {
    text += `## Text\n\n`;
    if (data.text.top) text += `**Top:** ${data.text.top}\n`;
    if (data.text.bottom) text += `**Bottom:** ${data.text.bottom}\n`;
    if (data.text.other && Array.isArray(data.text.other)) {
      text += `**Other:** ${data.text.other.join(', ')}\n`;
    }
    text += '\n';
  }

  if (data.context) text += `**Context:** ${data.context}\n\n`;
  if (data.meaning) text += `**Meaning:** ${data.meaning}\n\n`;
  if (data.humor) text += `**Humor:** ${data.humor}\n`;

  return text;
}

function formatGenericObject(data) {
  // Format object as readable text
  let text = '';

  for (const [key, value] of Object.entries(data)) {
    if (Array.isArray(value)) {
      text += `**${key}:**\n`;
      value.forEach(item => {
        if (typeof item === 'object') {
          text += `  - ${JSON.stringify(item)}\n`;
        } else {
          text += `  - ${item}\n`;
        }
      });
      text += '\n';
    } else if (typeof value === 'object' && value !== null) {
      text += `**${key}:**\n${JSON.stringify(value, null, 2)}\n\n`;
    } else {
      text += `**${key}:** ${value}\n`;
    }
  }

  return text;
}

const INSIGHTS_PROMPT = `
Analyze the provided infographic, chart, graph, or data visualization image and extract key insights.

Your task:
1. Identify the type of visualization (bar chart, line graph, pie chart, infographic, dashboard, etc.)
2. Extract all key data points, trends, and statistics
3. Summarize the main findings and insights
4. Note any important patterns, comparisons, or conclusions

Response format (JSON only, no markdown):
{
  "visualizationType": "type of chart/infographic",
  "title": "title or main topic if visible",
  "keyInsights": [
    "insight 1",
    "insight 2",
    "insight 3"
  ],
  "dataPoints": [
    {"label": "metric name", "value": "value with unit"},
    {"label": "another metric", "value": "value"}
  ],
  "trends": "description of trends or patterns observed",
  "conclusion": "main takeaway or conclusion"
}

If the image does not contain a chart, graph, or infographic, return:
{
  "visualizationType": "none",
  "error": "This image does not appear to contain data visualization or infographic content"
}
`;

export async function extractInsights(imageBlob, { targetLanguage = "en", signal } = {}) {
  if (typeof LanguageModel?.availability !== "function") {
    throw new Error("Prompt API is not available in this environment.");
  }

  const expectedInputs = [{ type: "text" }, { type: "image" }];
  const availability = await LanguageModel.availability({ expectedInputs }).catch(() => "unavailable");
  if (availability === "unavailable") {
    throw new Error("Prompt API is unavailable or not yet downloaded.");
  }

  const systemPrompt = INSIGHTS_PROMPT.trim() + `\n\nProvide the response in ${targetLanguage.toUpperCase()}.`;

  const options = {
    signal,
    systemPrompt,
    expectedInputs
  };

  const session = await LanguageModel.create(options);
  try {
    const imageBytes = await imageBlob.arrayBuffer();
    const promptText = `Analyze this image and extract insights. Respond in ${targetLanguage.toUpperCase()}.`;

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

    console.debug("[Glimpse] Insights API raw response", response);
    return response;
  } finally {
    session.destroy?.();
  }
}

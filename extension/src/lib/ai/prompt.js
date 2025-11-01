const EXTRACTION_PROMPT = `
Extract all visible text from the provided image exactly as it appears.
- Return the text in its ORIGINAL language (do NOT translate)
- Preserve exact spelling, punctuation, and formatting
- If no text is found, return: {"text": ""}
- Return JSON only, no markdown or commentary

Response format:
{
  "text": "the exact text from the image"
}
`;

export async function extractTextRegions(imageBlob, { hints = {}, signal } = {}) {
  if (typeof LanguageModel?.availability !== "function") {
    throw new Error("Prompt API is not available in this environment.");
  }

  const expectedInputs = [{ type: "text" }, { type: "image" }];
  const availability = await LanguageModel.availability({ expectedInputs }).catch(() => "unavailable");
  if (availability === "unavailable") {
    throw new Error("Prompt API is unavailable or not yet downloaded.");
  }

  const options = {
    signal,
    monitor: hints.monitor,
    systemPrompt: EXTRACTION_PROMPT.trim(),
    expectedInputs
  };

  const session = await LanguageModel.create(options);
  try {
    const imageBytes = await imageBlob.arrayBuffer();
    const promptText = buildUserPrompt();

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

    console.debug("[Glimpse] Prompt API raw response", response);
    return response;
  } finally {
    session.destroy?.();
  }
}

function buildUserPrompt() {
  return "Extract all text from this image in its original language.";
}

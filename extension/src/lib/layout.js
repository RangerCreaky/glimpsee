const DEFAULT_TYPOGRAPHY = {
  fontFamily: "Inter, 'Noto Sans', sans-serif",
  minFontSize: 10,
  maxFontSize: 42,
  lineHeight: 1.2,
  padding: 6
};

export function computeTypesetLayout(spans, imageMeta, typography = {}) {
  const config = { ...DEFAULT_TYPOGRAPHY, ...typography };
  const ctx = getMeasureContext();
  const layouts = [];

  for (const span of spans) {
    const region = span.region;
    const baseText =
      span.translations?.localized || span.translations?.literal || span.originalText || "";
    const text = baseText.trim();
    if (!region || !text) {
      continue;
    }

    const { fontSize, lines } = fitText(ctx, text, region.width, region.height, config);
    layouts.push({
      spanId: span.id,
      region,
      fontSize,
      lines,
      lineHeight: config.lineHeight,
      text
    });
  }

  return {
    spans: layouts,
    meta: {
      naturalWidth: imageMeta?.naturalWidth,
      naturalHeight: imageMeta?.naturalHeight
    }
  };
}

function fitText(ctx, text, width, height, config) {
  let low = config.minFontSize;
  let high = config.maxFontSize;
  let best = {
    fontSize: config.minFontSize,
    lines: wrapText(ctx, text, width, config.minFontSize, config)
  };

  while (high - low > 0.5) {
    const mid = (high + low) / 2;
    const lines = wrapText(ctx, text, width, mid, config);
    const totalHeight = lines.length * mid * config.lineHeight + config.padding;
    if (totalHeight <= height) {
      best = { fontSize: mid, lines };
      low = mid;
    } else {
      high = mid;
    }
  }

  return best;
}

function wrapText(ctx, text, width, fontSize, config) {
  const maxWidth = Math.max(12, width - config.padding * 2);
  ctx.font = `${fontSize}px ${config.fontFamily}`;
  ctx.textBaseline = "top";

  const lines = [];
  const paragraphs = text.split(/\n+/);

  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push("");
      continue;
    }

    let line = words.shift();
    for (const word of words) {
      const testLine = `${line} ${word}`;
      const metrics = ctx.measureText(testLine);
      if (metrics.width <= maxWidth) {
        line = testLine;
      } else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }

  return lines;
}

let cachedContext = null;
function getMeasureContext() {
  if (cachedContext) {
    return cachedContext;
  }
  const canvas = document.createElement("canvas");
  cachedContext = canvas.getContext("2d");
  return cachedContext;
}

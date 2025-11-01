import React from 'react';

/**
 * Simple markdown renderer that handles common markdown syntax
 * Particularly focused on tables, headers, lists, and basic formatting
 */
const MarkdownRenderer = ({ content }) => {
  if (!content) return null;

  const lines = content.split('\n');
  const elements = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip empty lines
    if (!line.trim()) {
      i++;
      continue;
    }

    // Code block (```language)
    if (line.startsWith('```')) {
      const codeResult = parseCodeBlock(lines, i);
      if (codeResult.element) {
        elements.push(codeResult.element);
      }
      i = codeResult.nextIndex;
      continue;
    }

    // Check for table (markdown table has | separators)
    if (line.includes('|')) {
      const tableResult = parseTable(lines, i);
      if (tableResult.table) {
        elements.push(
          <div key={`table-${i}`} className="my-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-300 dark:divide-gray-600 border border-gray-300 dark:border-gray-600">
              {tableResult.table}
            </table>
          </div>
        );
        i = tableResult.nextIndex;
        continue;
      }
    }

    // Headers (# ## ###)
    if (line.startsWith('#')) {
      const level = line.match(/^#+/)[0].length;
      const text = line.replace(/^#+\s*/, '');
      const HeadingTag = `h${Math.min(level, 6)}`;
      const sizeClasses = {
        1: 'text-2xl font-bold mt-6 mb-4',
        2: 'text-xl font-bold mt-5 mb-3',
        3: 'text-lg font-semibold mt-4 mb-2',
        4: 'text-base font-semibold mt-3 mb-2',
        5: 'text-sm font-semibold mt-2 mb-1',
        6: 'text-sm font-semibold mt-2 mb-1'
      };
      elements.push(
        <HeadingTag key={`heading-${i}`} className={`${sizeClasses[level]} text-gray-900 dark:text-white`}>
          {text}
        </HeadingTag>
      );
      i++;
      continue;
    }

    // Unordered lists (* or -)
    if (line.match(/^\s*[\*\-]\s+/)) {
      const listItems = [];
      while (i < lines.length && lines[i].match(/^\s*[\*\-]\s+/)) {
        const text = lines[i].replace(/^\s*[\*\-]\s+/, '');
        listItems.push(
          <li key={`li-${i}`} className="text-gray-800 dark:text-gray-200">
            {renderInlineMarkdown(text)}
          </li>
        );
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="list-disc list-inside space-y-1 my-3">
          {listItems}
        </ul>
      );
      continue;
    }

    // Ordered lists (1. 2. etc.)
    if (line.match(/^\s*\d+\.\s+/)) {
      const listItems = [];
      while (i < lines.length && lines[i].match(/^\s*\d+\.\s+/)) {
        const text = lines[i].replace(/^\s*\d+\.\s+/, '');
        listItems.push(
          <li key={`li-${i}`} className="text-gray-800 dark:text-gray-200">
            {renderInlineMarkdown(text)}
          </li>
        );
        i++;
      }
      elements.push(
        <ol key={`ol-${i}`} className="list-decimal list-inside space-y-1 my-3">
          {listItems}
        </ol>
      );
      continue;
    }

    // Regular paragraph
    elements.push(
      <p key={`p-${i}`} className="text-gray-800 dark:text-gray-200 my-2">
        {renderInlineMarkdown(line)}
      </p>
    );
    i++;
  }

  return <div className="markdown-content">{elements}</div>;
};

/**
 * Parse markdown table
 */
function parseTable(lines, startIndex) {
  let i = startIndex;
  const tableLines = [];

  // Collect all table lines
  while (i < lines.length && lines[i].includes('|')) {
    tableLines.push(lines[i]);
    i++;
  }

  if (tableLines.length < 2) {
    return { table: null, nextIndex: startIndex + 1 };
  }

  // Parse header
  const headerCells = tableLines[0]
    .split('|')
    .map(cell => cell.trim())
    .filter(cell => cell.length > 0);

  // Skip separator line (|---|---|)
  let dataStartIndex = 1;
  if (tableLines[1].match(/^\s*\|?[\s\-:|]+\|?\s*$/)) {
    dataStartIndex = 2;
  }

  // Parse data rows
  const dataRows = [];
  for (let j = dataStartIndex; j < tableLines.length; j++) {
    const cells = tableLines[j]
      .split('|')
      .map(cell => cell.trim())
      .filter(cell => cell.length > 0);

    if (cells.length > 0) {
      dataRows.push(cells);
    }
  }

  const table = (
    <>
      <thead className="bg-gray-100 dark:bg-gray-700">
        <tr>
          {headerCells.map((header, idx) => (
            <th
              key={idx}
              className="px-4 py-3 text-left text-xs font-semibold text-gray-900 dark:text-white uppercase tracking-wider border-r border-gray-300 dark:border-gray-600 last:border-r-0"
            >
              {renderInlineMarkdown(header)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
        {dataRows.map((row, rowIdx) => (
          <tr key={rowIdx} className="hover:bg-gray-50 dark:hover:bg-gray-700/50">
            {row.map((cell, cellIdx) => (
              <td
                key={cellIdx}
                className="px-4 py-3 text-sm text-gray-800 dark:text-gray-200 border-r border-gray-200 dark:border-gray-700 last:border-r-0"
              >
                {renderInlineMarkdown(cell)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </>
  );

  return { table, nextIndex: i };
}

/**
 * Parse fenced code block
 */
function parseCodeBlock(lines, startIndex) {
  const firstLine = lines[startIndex] || '';
  const trimmedFirst = firstLine.trim();
  const language = trimmedFirst.replace(/^```/, '').trim() || 'plaintext';
  const safeLanguage = language.toLowerCase().replace(/[^a-z0-9+#.-]/g, '') || 'plaintext';

  const codeLines = [];
  let i = startIndex + 1;

  while (i < lines.length && !lines[i].trim().startsWith('```')) {
    codeLines.push(lines[i]);
    i++;
  }

  // Skip closing ```
  if (i < lines.length && lines[i].trim().startsWith('```')) {
    i++;
  }

  const code = codeLines.join('\n').replace(/\s*$/, '');

  const element = (
    <div
      key={`code-${startIndex}`}
      className="my-4 overflow-hidden rounded-lg border border-gray-300 dark:border-gray-700 bg-gray-900"
    >
      <div className="flex items-center justify-between px-3 py-1.5 text-xs uppercase tracking-wide text-gray-300 bg-gray-800 border-b border-gray-700">
        <span>{language || 'plaintext'}</span>
      </div>
      <pre className="p-4 text-sm text-gray-100 overflow-x-auto">
        <code className={`language-${safeLanguage}`}>{code}</code>
      </pre>
    </div>
  );

  return { element, nextIndex: i };
}

/**
 * Render inline markdown (bold, italic, code)
 */
function renderInlineMarkdown(text) {
  if (!text) return '';

  // Split by various markdown patterns
  const parts = [];
  let currentText = text;
  let key = 0;

  // Process bold (**text** or __text__)
  const boldRegex = /(\*\*|__)(.*?)\1/g;
  let lastIndex = 0;
  let match;

  while ((match = boldRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.substring(lastIndex, match.index));
    }
    parts.push(
      <strong key={`bold-${key++}`} className="font-semibold">
        {match[2]}
      </strong>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    currentText = text.substring(lastIndex);
  } else {
    currentText = '';
  }

  // If we processed bold text, return the parts
  if (parts.length > 0) {
    if (currentText) parts.push(currentText);
    return <>{parts}</>;
  }

  // Process italic (*text* or _text_)
  const italicRegex = /(\*|_)(.*?)\1/g;
  lastIndex = 0;
  const italicParts = [];

  while ((match = italicRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      italicParts.push(text.substring(lastIndex, match.index));
    }
    italicParts.push(
      <em key={`italic-${key++}`} className="italic">
        {match[2]}
      </em>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    italicParts.push(text.substring(lastIndex));
  }

  if (italicParts.length > 0) {
    return <>{italicParts}</>;
  }

  // Process inline code (`code`)
  const codeRegex = /`([^`]+)`/g;
  lastIndex = 0;
  const codeParts = [];

  while ((match = codeRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      codeParts.push(text.substring(lastIndex, match.index));
    }
    codeParts.push(
      <code
        key={`code-${key++}`}
        className="px-1.5 py-0.5 bg-gray-200 dark:bg-gray-700 rounded text-sm font-mono"
      >
        {match[1]}
      </code>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    codeParts.push(text.substring(lastIndex));
  }

  if (codeParts.length > 0) {
    return <>{codeParts}</>;
  }

  // No special formatting, return as is
  return text;
}

export default MarkdownRenderer;

// Google Sheets export utility
// Exports table data to Google Sheets using the Google Sheets API

/**
 * Parse markdown table to 2D array
 * @param {string} content - Markdown content with table
 * @returns {Array<Array<string>>} - 2D array of table data
 */
export function parseTableData(content) {
  if (!content) return null;

  const lines = content.split('\n');
  const tableData = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // Check if line is part of a table
    if (line.includes('|')) {
      // Skip separator lines (|---|---|)
      if (line.match(/^\s*\|?[\s\-:|]+\|?\s*$/)) {
        continue;
      }

      // Parse table row
      const cells = line
        .split('|')
        .map(cell => cell.trim())
        .filter(cell => cell.length > 0);

      if (cells.length > 0) {
        tableData.push(cells);
      }
    }
  }

  return tableData.length > 0 ? tableData : null;
}

/**
 * Export table data to Google Sheets
 * Opens Google Sheets with pre-filled data
 * @param {Array<Array<string>>} tableData - 2D array of table data
 * @param {string} title - Sheet title (optional)
 */
export function exportToGoogleSheets(tableData, title = 'Exported Table') {
  if (!tableData || tableData.length === 0) {
    throw new Error('No table data to export');
  }

  // Create CSV from table data
  const csv = tableData
    .map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\n');

  // Create a blob and download as CSV
  // Then user can import to Google Sheets manually
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${title.replace(/[^a-z0-9]/gi, '_')}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return { success: true, message: 'CSV downloaded. Import it to Google Sheets.' };
}

/**
 * Open Google Sheets with data using URL method
 * This creates a new Google Sheet with the data
 * @param {Array<Array<string>>} tableData - 2D array of table data
 * @param {string} title - Sheet title (optional)
 */
export function openInGoogleSheets(tableData, title = 'Exported Table') {
  if (!tableData || tableData.length === 0) {
    throw new Error('No table data to export');
  }

  // Method 1: Use Google Sheets API via URL (requires Google account)
  // Create a CSV and open in Google Sheets import
  const csv = tableData
    .map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\n');

  // Encode CSV data
  const encodedCsv = encodeURIComponent(csv);

  // Open Google Sheets with import URL
  // Note: This will prompt user to sign in if not already
  const sheetsUrl = `https://docs.google.com/spreadsheets/create`;

  // Open in new tab
  window.open(sheetsUrl, '_blank');

  // Also download CSV so user can import it
  exportToGoogleSheets(tableData, title);

  return {
    success: true,
    message: 'Opening Google Sheets. CSV file downloaded for import.'
  };
}

/**
 * Copy table data to clipboard in TSV format (Tab-Separated Values)
 * This can be directly pasted into Google Sheets
 * @param {Array<Array<string>>} tableData - 2D array of table data
 */
export async function copyTableToClipboard(tableData) {
  if (!tableData || tableData.length === 0) {
    throw new Error('No table data to copy');
  }

  // Create TSV (Tab-Separated Values) - Google Sheets understands this format
  const tsv = tableData
    .map(row => row.join('\t'))
    .join('\n');

  try {
    await navigator.clipboard.writeText(tsv);
    return {
      success: true,
      message: 'Table copied! Paste (Ctrl+V) into Google Sheets.'
    };
  } catch (error) {
    // Fallback for older browsers
    const textArea = document.createElement('textarea');
    textArea.value = tsv;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    document.body.appendChild(textArea);
    textArea.select();

    try {
      document.execCommand('copy');
      document.body.removeChild(textArea);
      return {
        success: true,
        message: 'Table copied! Paste (Ctrl+V) into Google Sheets.'
      };
    } catch (err) {
      document.body.removeChild(textArea);
      throw new Error('Failed to copy to clipboard');
    }
  }
}

/**
 * Export table data as Excel file
 * @param {Array<Array<string>>} tableData - 2D array of table data
 * @param {string} title - Sheet title (optional)
 */
export function exportToExcel(tableData, title = 'Exported Table') {
  if (!tableData || tableData.length === 0) {
    throw new Error('No table data to export');
  }

  // Create HTML table
  const htmlTable = `
    <html>
      <head>
        <meta charset="utf-8">
        <title>${title}</title>
      </head>
      <body>
        <table>
          <thead>
            <tr>
              ${tableData[0].map(cell => `<th>${cell}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${tableData.slice(1).map(row =>
              `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`
            ).join('')}
          </tbody>
        </table>
      </body>
    </html>
  `;

  // Create blob and download
  const blob = new Blob([htmlTable], { type: 'application/vnd.ms-excel' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${title.replace(/[^a-z0-9]/gi, '_')}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return {
    success: true,
    message: 'Excel file downloaded.'
  };
}

/**
 * Get export options for the user
 */
export const exportOptions = [
  {
    id: 'copy',
    label: 'Copy to Clipboard',
    description: 'Copy table data and paste into Google Sheets',
    icon: '📋',
    action: copyTableToClipboard
  },
  {
    id: 'csv',
    label: 'Download CSV',
    description: 'Download as CSV file for Google Sheets import',
    icon: '📄',
    action: exportToGoogleSheets
  },
  {
    id: 'sheets',
    label: 'Open in Google Sheets',
    description: 'Open Google Sheets and download CSV',
    icon: '📊',
    action: openInGoogleSheets
  },
  {
    id: 'excel',
    label: 'Download Excel',
    description: 'Download as Excel file',
    icon: '📗',
    action: exportToExcel
  }
];

import React, { useState, useEffect } from 'react';
import { useImageStore } from '../store/imageStore';
import {
  checkAIAvailability,
  extractTextFromImage,
  extractInsights,
  extractContent,
  analyzeImageSmart,
  translateText,
  createTranslatorInstance,
  formatAsMarkdown,
  extractMathEquations,
  explainMathEquations,
  extractCodeFromImage,
  explainCode,
  base64ToBlob,
  convertCurrency,
  convertUnit
} from '../lib/chromeAI';
import {
  extractTextContent,
  structuredDataToText
} from '../lib/responseParser';
import MarkdownRenderer from './MarkdownRenderer';
import {
  parseTableData,
  copyTableToClipboard,
  exportToGoogleSheets,
  openInGoogleSheets,
  exportToExcel
} from '../lib/sheetsExporter';
import {
  exportToGoogleCalendar,
  exportAsICS,
  openInGoogleMaps,
  copyAddress,
  copyEventDetails
} from '../lib/calendarExporter';
import { parseTextInformation } from '../lib/textParser';
import {
  Calendar,
  Download,
  Copy,
  MapPin,
  Clock,
  FileSpreadsheet,
  FileDown
} from 'lucide-react';

const extractPlainCodeFromMarkdown = (markdown) => {
  if (!markdown) return '';

  const codeRegex = /```[^\n]*\n([\s\S]*?)```/g;
  const segments = [];
  let match;

  while ((match = codeRegex.exec(markdown)) !== null) {
    const code = (match[1] || '').trim();
    if (code) {
      segments.push(code);
    }
  }

  return segments.join('\n\n');
};

const AnalysisPanel = () => {
  const { images, selectedImageId, updateImageResult, setProcessing, processingMode, setProcessingMode, targetLanguage, setTargetLanguage } = useImageStore();
  const [contentType, setContentType] = useState('chart');
  const [smartType, setSmartType] = useState('prices');
  const [aiAvailability, setAiAvailability] = useState(null);
  const [error, setError] = useState(null);
  const [exportMessage, setExportMessage] = useState(null);
  const [extractedText, setExtractedText] = useState(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [mathExplanation, setMathExplanation] = useState(null);
  const [isExplainingMath, setIsExplainingMath] = useState(false);
  const [mathActiveTab, setMathActiveTab] = useState('extracted'); // 'extracted' or 'explanation'
  const [codeExplanation, setCodeExplanation] = useState(null);
  const [isExplainingCode, setIsExplainingCode] = useState(false);
  const [codeActiveTab, setCodeActiveTab] = useState('code'); // 'code' or 'explanation'

  const selectedImage = images.find(img => img.id === selectedImageId);

  useEffect(() => {
    checkAIAvailability().then(setAiAvailability);
  }, []);

  // Clear extracted text and math explanation when image changes
  useEffect(() => {
    setExtractedText(null);
    setMathExplanation(null);
    setMathActiveTab('extracted');
    setCodeExplanation(null);
    setCodeActiveTab('code');
    setIsExplainingMath(false);
    setIsExplainingCode(false);
    setError(null);
  }, [selectedImageId]);

  const handleExport = async (content, exportType) => {
    setExportMessage(null);

    try {
      const tableData = parseTableData(content);

      if (!tableData) {
        setExportMessage({ type: 'error', text: 'No table data found to export' });
        return;
      }

      let result;
      switch (exportType) {
        case 'copy':
          result = await copyTableToClipboard(tableData);
          break;
        case 'csv':
          result = exportToGoogleSheets(tableData, 'Table Export');
          break;
        case 'sheets':
          result = openInGoogleSheets(tableData, 'Table Export');
          break;
        case 'excel':
          result = exportToExcel(tableData, 'Table Export');
          break;
        default:
          throw new Error('Unknown export type');
      }

      setExportMessage({ type: 'success', text: result.message });
      setTimeout(() => setExportMessage(null), 5000);
    } catch (err) {
      console.error('Export error:', err);
      setExportMessage({ type: 'error', text: err.message || 'Export failed' });
      setTimeout(() => setExportMessage(null), 5000);
    }
  };

  const handleCalendarExport = async (event, exportType) => {
    setExportMessage(null);

    try {
      let result;
      switch (exportType) {
        case 'google':
          result = exportToGoogleCalendar(event);
          break;
        case 'ics':
          result = exportAsICS(event);
          break;
        case 'copy':
          result = await copyEventDetails(event);
          break;
        default:
          throw new Error('Unknown calendar export type');
      }

      setExportMessage({ type: 'success', text: result.message });
      setTimeout(() => setExportMessage(null), 3000);
    } catch (err) {
      console.error('Calendar export error:', err);
      setExportMessage({ type: 'error', text: err.message || 'Calendar export failed' });
      setTimeout(() => setExportMessage(null), 5000);
    }
  };

  const handleAddressAction = async (address, actionType) => {
    setExportMessage(null);

    try {
      let result;
      const fullAddress = address.fullAddress ||
        `${address.street || ''}, ${address.city || ''}, ${address.state || ''} ${address.zip || ''}`.trim();

      switch (actionType) {
        case 'maps':
          result = openInGoogleMaps(fullAddress);
          break;
        case 'copy':
          result = await copyAddress(address);
          break;
        default:
          throw new Error('Unknown address action');
      }

      setExportMessage({ type: 'success', text: result.message });
      setTimeout(() => setExportMessage(null), 3000);
    } catch (err) {
      console.error('Address action error:', err);
      setExportMessage({ type: 'error', text: err.message || 'Address action failed' });
      setTimeout(() => setExportMessage(null), 5000);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedImage) return;

    setError(null);
    setProcessing(selectedImage.id, true);
    setExtractedText(null);
    setCodeExplanation(null);
    setCodeActiveTab('code');

    try {
      // Convert base64 to blob
      const blob = await base64ToBlob(selectedImage.data);

      let result;

      if (processingMode === 'translate') {
        // STEP 1: Extract text only (don't translate yet)
        const extracted = await extractTextFromImage(blob);
        console.log('[Glimpse] Extracted data:', extracted);

        // Get the text content from the extraction
        const textContent = extracted.text || "";

        if (!textContent) {
          result = {
            mode: 'translate',
            data: {
              text: "",
              translatedText: "",
              message: "No text detected in this image."
            }
          };
        } else {
          // Store extracted text and show translate button
          setExtractedText(textContent);
          result = {
            mode: 'translate',
            data: {
              text: textContent,
              translatedText: "",
              sourceLanguage: null,
              targetLanguage,
              awaitingTranslation: true
            }
          };
        }
      } else if (processingMode === 'insights') {
        if (contentType === 'chart') {
          // Chart/Infographic insights
          const insights = await extractInsights(blob, targetLanguage);
          result = {
            mode: 'insights',
            contentType: 'chart',
            data: insights
          };
        } else {
          // Other content types
          const content = await extractContent(blob, contentType, targetLanguage);
          result = {
            mode: 'insights',
            contentType,
            data: content
          };
        }
      } else if (processingMode === 'code') {
        // Code extraction
        const codeMarkdown = await extractCodeFromImage(blob, targetLanguage);
        const plainCode = extractPlainCodeFromMarkdown(codeMarkdown);
        const hasDetectedCode = Boolean(plainCode);

        result = {
          mode: 'code',
          data: {
            markdown: hasDetectedCode ? codeMarkdown : '',
            plainCode: hasDetectedCode ? plainCode : '',
            message: hasDetectedCode ? null : 'No code detected in this image.'
          }
        };
      } else if (processingMode === 'smart') {
        // Smart analysis
        if (smartType === 'math') {
          // Math equations extraction
          const equations = await extractMathEquations(blob, targetLanguage);
          console.log('[Glimpse] Extracted math equations:', equations);

          // Reset explanation state
          setMathExplanation(null);
          setMathActiveTab('extracted');

          result = {
            mode: 'smart',
            smartType: 'math',
            data: {
              equations
            }
          };
        } else {
          // Other smart analysis (prices, locations)
          const analysis = await analyzeImageSmart(blob, smartType, targetLanguage);

          // Perform conversions
          const conversions = {
            currencies: [],
            measurements: []
          };

          if (analysis.currencies) {
            const targetCurrencies = ['USD', 'EUR', 'GBP', 'JPY', 'INR'];
            analysis.currencies.forEach(curr => {
              const converted = {};
              targetCurrencies.forEach(targetCurr => {
                if (targetCurr !== curr.currency) {
                  const value = convertCurrency(curr.amount, curr.currency, targetCurr);
                  if (value) converted[targetCurr] = value;
                }
              });
              conversions.currencies.push({ original: curr, converted });
            });
          }

          if (analysis.measurements) {
            analysis.measurements.forEach(measurement => {
              const type = measurement.type;
              let targetUnits = [];

              if (type === 'length') targetUnits = ['m', 'km', 'ft', 'mi'];
              else if (type === 'weight') targetUnits = ['kg', 'g', 'lb', 'oz'];
              else if (type === 'volume') targetUnits = ['l', 'ml', 'gal'];
              else if (type === 'temperature') targetUnits = ['c', 'f', 'k'];

              const converted = {};
              targetUnits.forEach(targetUnit => {
                if (targetUnit !== measurement.unit) {
                  const value = convertUnit(measurement.value, measurement.unit, targetUnit, type);
                  if (value) converted[targetUnit] = value;
                }
              });
              conversions.measurements.push({ original: measurement, converted });
            });
          }

          result = {
            mode: 'smart',
            smartType,
            data: analysis,
            conversions
          };
        }
      }

      updateImageResult(selectedImage.id, result);
    } catch (err) {
      console.error('Analysis error:', err);
      setError(err.message || 'Analysis failed. Please try again.');
      setProcessing(selectedImage.id, false);
    }
  };

  const handleTranslate = async () => {
    if (!selectedImage || !extractedText) return;

    setError(null);
    setIsTranslating(true);

    let translatorSetup = null;
    let detectedSourceLanguage = null;

    try {
      // STEP 2: Create translator with extracted text (user gesture preserved)
      // The createTranslatorInstance will handle language detection internally
      try {
        translatorSetup = await createTranslatorInstance({
          text: extractedText,
          targetLanguage,
          onDownloadProgress: (progress) => {
            const percentage = typeof progress?.percentage === 'number' ? `${progress.percentage}%` : 'unknown';
            console.log(`[Glimpse] Translator download progress (${progress?.availability || 'pending'}): ${percentage}`);
          }
        });

        // Get the detected source language from the translator setup
        detectedSourceLanguage = translatorSetup?.sourceLanguage || null;
      } catch (translatorError) {
        // Check if it's a "same language" error
        if (translatorError.message && translatorError.message.includes('same')) {
          console.log('[Glimpse] Source and target languages are the same, skipping translation');
          const result = {
            mode: 'translate',
            data: {
              text: extractedText,
              translatedText: extractedText,
              sourceLanguage: null,
              targetLanguage
            }
          };
          updateImageResult(selectedImage.id, result);
          setIsTranslating(false);
          return;
        } else {
          console.error('[Glimpse] Failed to create translator:', translatorError);
          throw new Error(`Translation failed: ${translatorError.message}`);
        }
      }

      // STEP 3: Translate if translator was successfully created
      if (translatorSetup) {
        const translation = await translateText(extractedText, detectedSourceLanguage, targetLanguage, {
          existingTranslator: translatorSetup?.translator,
          availabilityOverride: translatorSetup?.availability
        });
        console.log('[Glimpse] Translation result:', translation);

        // STEP 4: Format both original and translated text as markdown
        console.log('[Glimpse] Formatting text as markdown...');
        let formattedOriginal = translation.originalText;
        let formattedTranslated = translation.translatedText;

        try {
          // Format original text
          formattedOriginal = await formatAsMarkdown(
            translation.originalText,
            translation.sourceLanguage,
            translation.sourceLanguage
          );
          console.log('[Glimpse] Original text formatted as markdown');

          // Format translated text
          formattedTranslated = await formatAsMarkdown(
            translation.translatedText,
            translation.targetLanguage,
            translation.targetLanguage
          );
          console.log('[Glimpse] Translated text formatted as markdown');
        } catch (formatError) {
          console.warn('[Glimpse] Markdown formatting failed, using plain text:', formatError);
          // If formatting fails, use the original text
        }

        const result = {
          mode: 'translate',
          data: {
            text: formattedOriginal,
            translatedText: formattedTranslated,
            sourceLanguage: translation.sourceLanguage,
            targetLanguage: translation.targetLanguage
          }
        };
        updateImageResult(selectedImage.id, result);
      }
    } catch (err) {
      console.error('Translation error:', err);
      setError(err.message || 'Translation failed. Please try again.');
    } finally {
      setIsTranslating(false);
      if (translatorSetup?.translator) {
        try {
          translatorSetup.translator.destroy?.();
        } catch (cleanupError) {
          console.warn('[Glimpse] Translator cleanup failed:', cleanupError);
        }
      }
    }
  };

  const handleExplainMath = async () => {
    if (!selectedImage?.result?.data?.equations) return;

    setError(null);
    setIsExplainingMath(true);

    try {
      const equations = selectedImage.result.data.equations;
      console.log('[Glimpse] Explaining math equations...');

      const explanation = await explainMathEquations(equations, targetLanguage);
      console.log('[Glimpse] Math explanation received');

      setMathExplanation(explanation);
      setMathActiveTab('explanation');
    } catch (err) {
      console.error('Math explanation error:', err);
      setError(err.message || 'Failed to explain equations. Please try again.');
    } finally {
      setIsExplainingMath(false);
    }
  };

  const handleExplainCode = async () => {
    const codeData = selectedImage?.result?.data;
    if (!codeData) return;

    const codeToExplain = codeData.plainCode || extractPlainCodeFromMarkdown(codeData.markdown);

    if (!codeToExplain) {
      setError('No code detected to explain. Try extracting code again.');
      return;
    }

    setError(null);
    setIsExplainingCode(true);

    try {
      const explanation = await explainCode(codeToExplain, targetLanguage);
      setCodeExplanation(explanation);
      setCodeActiveTab('explanation');
    } catch (err) {
      console.error('Code explanation error:', err);
      setError(err.message || 'Failed to explain the code. Please try again.');
    } finally {
      setIsExplainingCode(false);
    }
  };

  const renderResult = () => {
    if (!selectedImage?.result) return null;

    const { mode, data, contentType: resultContentType, conversions } = selectedImage.result;

    if (mode === 'code') {
      const hasCode = Boolean(data?.plainCode);

      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Extracted Code</h3>
            {hasCode && (
              <button
                onClick={handleExplainCode}
                disabled={isExplainingCode || showAIWarning}
                className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isExplainingCode ? (
                  <span className="flex items-center gap-2">
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Explaining...
                  </span>
                ) : (
                  'Explain Code'
                )}
              </button>
            )}
          </div>

          {data?.message && (
            <div className="p-4 bg-gray-50 dark:bg-gray-700/40 border border-gray-200 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-200">
              {data.message}
            </div>
          )}

          {hasCode && (
            <>
              {codeExplanation && (
                <div className="flex border-b border-gray-200 dark:border-gray-700">
                  <button
                    onClick={() => setCodeActiveTab('code')}
                    className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                      codeActiveTab === 'code'
                        ? 'border-primary-500 text-primary-600 dark:text-primary-300'
                        : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                    }`}
                  >
                    Code
                  </button>
                  <button
                    onClick={() => setCodeActiveTab('explanation')}
                    className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                      codeActiveTab === 'explanation'
                        ? 'border-primary-500 text-primary-600 dark:text-primary-300'
                        : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                    }`}
                  >
                    Explanation
                  </button>
                </div>
              )}

              {(codeActiveTab === 'code' || !codeExplanation) && (
                <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                  <MarkdownRenderer content={data.markdown} />
                </div>
              )}

              {codeActiveTab === 'explanation' && codeExplanation && (
                <div className="p-4 bg-primary-50 dark:bg-primary-900/20 rounded-lg border border-primary-200 dark:border-primary-800">
                  <MarkdownRenderer content={codeExplanation} />
                </div>
              )}
            </>
          )}
        </div>
      );
    }

    if (mode === 'translate') {
      // Parse event and address information from the translated text if available, otherwise original
      const textToParse = data.translatedText && data.translatedText !== data.text
        ? data.translatedText
        : data.text;
      const parsedInfo = parseTextInformation(textToParse);
      const hasEvents = parsedInfo.events && parsedInfo.events.length > 0;
      const hasDates = parsedInfo.dates && parsedInfo.dates.length > 0;
      const hasTimes = parsedInfo.times && parsedInfo.times.length > 0;
      const hasAddresses = parsedInfo.addresses && parsedInfo.addresses.length > 0;

      return (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
            Extracted Text
          </h3>
          {data.message ? (
            <p className="text-gray-500 dark:text-gray-400">{data.message}</p>
          ) : (
            <div className="space-y-4">
              {/* Original Text */}
              <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                    {data.awaitingTranslation ? 'Extracted Text' : 'Original Text'}
                  </h4>
                  {data.sourceLanguage && (
                    <span className="px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 rounded text-xs font-medium">
                      {data.sourceLanguage.toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="text-gray-900 dark:text-white prose dark:prose-invert max-w-none">
                  {data.awaitingTranslation ? (
                    <p className="whitespace-pre-wrap">{data.text}</p>
                  ) : (
                    <MarkdownRenderer content={data.text} />
                  )}
                </div>
              </div>

              {/* Awaiting Translation Message */}
              {data.awaitingTranslation && (
                <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
                  <p className="text-sm text-blue-800 dark:text-blue-200 text-center">
                    ✓ Text extracted successfully! Click the <strong>"Translate"</strong> button above to translate.
                  </p>
                </div>
              )}

              {/* Translated Text */}
              {data.translatedText && data.translatedText !== data.text && !data.awaitingTranslation && (
                <div className="p-4 bg-primary-50 dark:bg-primary-900/20 rounded-lg border border-primary-200 dark:border-primary-800">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-semibold text-primary-900 dark:text-primary-300">Translation</h4>
                    {data.targetLanguage && (
                      <span className="px-2 py-1 bg-primary-200 dark:bg-primary-800 text-primary-900 dark:text-primary-200 rounded text-xs font-medium">
                        {data.targetLanguage.toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="text-primary-900 dark:text-primary-100 prose dark:prose-invert max-w-none prose-headings:text-primary-900 dark:prose-headings:text-primary-100 prose-strong:text-primary-900 dark:prose-strong:text-primary-100">
                    <MarkdownRenderer content={data.translatedText} />
                  </div>
                </div>
              )}

              {/* Dates & Times */}
              {!data.awaitingTranslation && (hasDates || hasTimes) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {hasDates && (
                    <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                      <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2 mb-3">
                        <Calendar size={16} />
                        Detected Dates
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {parsedInfo.dates.map((date, idx) => (
                          <span
                            key={`${date.original}-${idx}`}
                            className="inline-flex items-center gap-1 px-3 py-1 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-200 rounded-full text-sm"
                          >
                            <Calendar size={14} />
                            {date.formatted || date.original}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {hasTimes && (
                    <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                      <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2 mb-3">
                        <Clock size={16} />
                        Detected Times
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {parsedInfo.times.map((time, idx) => (
                          <span
                            key={`${time.original}-${idx}`}
                            className="inline-flex items-center gap-1 px-3 py-1 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-200 rounded-full text-sm"
                          >
                            <Clock size={14} />
                            {time.formatted || time.original}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Events (only show after translation) */}
              {hasEvents && !data.awaitingTranslation && (
                <div className="space-y-3">
                  <h4 className="text-md font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                    <Calendar size={18} />
                    Detected Events
                  </h4>
                  {parsedInfo.events.map((event, idx) => (
                    <div key={idx} className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex-1">
                          <h5 className="font-bold text-lg text-gray-900 dark:text-white mb-2">{event.name}</h5>
                          <div className="space-y-1.5 text-sm">
                            {event.date && (
                              <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                                <Calendar size={14} />
                                <span className="font-medium">Date:</span>
                                <span>{event.date}</span>
                              </div>
                            )}
                            {event.time && (
                              <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                                <Clock size={14} />
                                <span className="font-medium">Time:</span>
                                <span>{event.time}</span>
                              </div>
                            )}
                            {event.location && (
                              <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                                <MapPin size={14} />
                                <span className="font-medium">Location:</span>
                                <span>{event.location}</span>
                              </div>
                            )}
                            {event.description && (
                              <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                                <p className="text-gray-600 dark:text-gray-400 italic">{event.description}</p>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                        <button
                          onClick={() => handleCalendarExport(event, 'google')}
                          className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-xs rounded-lg transition-colors flex items-center gap-1.5 font-medium"
                          title="Add to Google Calendar"
                        >
                          <Calendar size={14} />
                          <span>Add to Calendar</span>
                        </button>
                        <button
                          onClick={() => handleCalendarExport(event, 'ics')}
                          className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-xs rounded-lg transition-colors flex items-center gap-1.5 font-medium"
                          title="Download ICS file (Apple Calendar, Outlook)"
                        >
                          <Download size={14} />
                          <span>Download ICS</span>
                        </button>
                        <button
                          onClick={() => handleCalendarExport(event, 'copy')}
                          className="px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white text-xs rounded-lg transition-colors flex items-center gap-1.5 font-medium"
                          title="Copy event details"
                        >
                          <Copy size={14} />
                          <span>Copy Details</span>
                        </button>
                        {event.location && (
                          <button
                            onClick={() => openInGoogleMaps(event.location)}
                            className="px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white text-xs rounded-lg transition-colors flex items-center gap-1.5 font-medium"
                            title="Open location in Google Maps"
                          >
                            <MapPin size={14} />
                            <span>View Location</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Addresses (only show after translation) */}
              {hasAddresses && !data.awaitingTranslation && (
                <div className="space-y-3">
                  <h4 className="text-md font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                    <MapPin size={18} />
                    Detected Addresses
                  </h4>
                  {parsedInfo.addresses.map((addr, idx) => (
                    <div key={idx} className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          <p className="text-gray-900 dark:text-white font-medium">{addr.fullAddress}</p>
                        </div>
                        <div className="flex flex-col gap-2">
                          <button
                            onClick={() => handleAddressAction(addr, 'maps')}
                            className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-xs rounded-lg transition-colors whitespace-nowrap flex items-center gap-1"
                            title="Open in Google Maps"
                          >
                            <MapPin size={14} />
                            <span>Maps</span>
                          </button>
                          <button
                            onClick={() => handleAddressAction(addr, 'copy')}
                            className="px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white text-xs rounded-lg transition-colors whitespace-nowrap flex items-center gap-1"
                            title="Copy address"
                          >
                            <Copy size={14} />
                            <span>Copy</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Export Message */}
              {exportMessage && (
                <div className={`p-3 rounded-lg border ${
                  exportMessage.type === 'success'
                    ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-800 dark:text-green-200'
                    : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
                }`}>
                  <p className="text-sm">{exportMessage.text}</p>
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    if (mode === 'insights') {
      if (resultContentType === 'chart') {
        // Check if data has structured fields or if it's wrapped with a text field
        const hasStructuredData = data.visualizationType || data.title || data.keyInsights || data.dataPoints || data.trends || data.conclusion;

        if (!hasStructuredData) {
          // If no structured data, try to extract text content
          const textContent = extractTextContent(data);
          if (textContent) {
            return (
              <div className="space-y-4">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Insights</h3>
                <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                  <MarkdownRenderer content={textContent} />
                </div>
              </div>
            );
          }
        }

        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Insights</h3>

            {data.visualizationType && (
              <div className="p-4 bg-primary-50 dark:bg-primary-900/20 rounded-lg">
                <h4 className="text-sm font-semibold text-primary-900 dark:text-primary-300 mb-2">Visualization Type</h4>
                <p className="text-gray-800 dark:text-gray-200">{data.visualizationType}</p>
              </div>
            )}

            {data.title && (
              <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Title</h4>
                <p className="text-gray-900 dark:text-white">{data.title}</p>
              </div>
            )}

            {data.keyInsights && data.keyInsights.length > 0 && (
              <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Key Insights</h4>
                <ul className="list-disc list-inside space-y-1 text-gray-800 dark:text-gray-200">
                  {data.keyInsights.map((insight, idx) => (
                    <li key={idx}>{insight}</li>
                  ))}
                </ul>
              </div>
            )}

            {data.dataPoints && data.dataPoints.length > 0 && (
              <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Key Data Points</h4>
                <ul className="space-y-1 text-gray-800 dark:text-gray-200">
                  {data.dataPoints.map((dp, idx) => (
                    <li key={idx}><strong>{dp.label}:</strong> {dp.value}</li>
                  ))}
                </ul>
              </div>
            )}

            {data.trends && (
              <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Trends & Patterns</h4>
                <p className="text-gray-800 dark:text-gray-200">{data.trends}</p>
              </div>
            )}

            {data.conclusion && (
              <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Conclusion</h4>
                <p className="text-gray-800 dark:text-gray-200">{data.conclusion}</p>
              </div>
            )}
          </div>
        );
      }

      // Render other content types (table, product)
      // First try to extract text content if it's wrapped in JSON
      const textContent = extractTextContent(data);

      // If we have text content, use it; otherwise try to format the structured data
      const displayText = textContent || structuredDataToText(data, resultContentType);

      // Check if content has table data for export buttons
      const hasTableData = displayText && displayText.includes('|');

      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
              {resultContentType === 'table'
                ? 'Table Data'
                : resultContentType === 'product'
                  ? 'Product Information'
                  : 'Insights'}
            </h3>

            {hasTableData && (
              <div className="flex gap-2">
                <button
                  onClick={() => handleExport(displayText, 'copy')}
                  className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-sm rounded-lg transition-colors flex items-center gap-1.5"
                  title="Copy to clipboard and paste in Google Sheets"
                >
                  <Copy size={14} />
                  <span>Copy</span>
                </button>
                <button
                  onClick={() => handleExport(displayText, 'sheets')}
                  className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-sm rounded-lg transition-colors flex items-center gap-1.5"
                  title="Open Google Sheets and download CSV"
                >
                  <FileSpreadsheet size={14} />
                  <span>Sheets</span>
                </button>
                <button
                  onClick={() => handleExport(displayText, 'csv')}
                  className="px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white text-sm rounded-lg transition-colors flex items-center gap-1.5"
                  title="Download as CSV file"
                >
                  <FileDown size={14} />
                  <span>CSV</span>
                </button>
              </div>
            )}
          </div>

          {exportMessage && (
            <div className={`p-3 rounded-lg border ${
              exportMessage.type === 'success'
                ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-800 dark:text-green-200'
                : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
            }`}>
              <p className="text-sm">{exportMessage.text}</p>
            </div>
          )}

          <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
            <MarkdownRenderer content={displayText} />
          </div>
        </div>
      );
    }

    if (mode === 'smart') {
      // Math equations mode
      if (selectedImage.result.smartType === 'math' && data?.equations) {
        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Math Equations</h3>
              {!mathExplanation && (
                <button
                  onClick={handleExplainMath}
                  disabled={isExplainingMath}
                  className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isExplainingMath ? (
                    <span className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      Explaining...
                    </span>
                  ) : (
                    'Explain Equations'
                  )}
                </button>
              )}
            </div>

            {/* Tabs */}
            {mathExplanation && (
              <div className="flex border-b border-gray-200 dark:border-gray-700">
                <button
                  onClick={() => setMathActiveTab('extracted')}
                  className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                    mathActiveTab === 'extracted'
                      ? 'border-primary-500 text-primary-600 dark:text-primary-300'
                      : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                  }`}
                >
                  Extracted Equations
                </button>
                <button
                  onClick={() => setMathActiveTab('explanation')}
                  className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                    mathActiveTab === 'explanation'
                      ? 'border-primary-500 text-primary-600 dark:text-primary-300'
                      : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                  }`}
                >
                  Explanation
                </button>
              </div>
            )}

            {/* Tab Content */}
            {mathActiveTab === 'extracted' && (
              <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                <div className="prose dark:prose-invert max-w-none">
                  <MarkdownRenderer content={data.equations} />
                </div>
              </div>
            )}

            {mathActiveTab === 'explanation' && mathExplanation && (
              <div className="p-4 bg-primary-50 dark:bg-primary-900/20 rounded-lg border border-primary-200 dark:border-primary-800">
                <div className="prose dark:prose-invert max-w-none prose-headings:text-primary-900 dark:prose-headings:text-primary-100">
                  <MarkdownRenderer content={mathExplanation} />
                </div>
              </div>
            )}
          </div>
        );
      }

      // Check if there's any data to display
      const hasCurrencies = conversions?.currencies && conversions.currencies.length > 0;
      const hasMeasurements = conversions?.measurements && conversions.measurements.length > 0;
      const hasAddresses = data?.addresses && data.addresses.length > 0;
      const hasEvents = data?.events && data.events.length > 0;
      const hasAnyData = hasCurrencies || hasMeasurements || hasAddresses || hasEvents;

      return (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Smart Analysis</h3>

          {!hasAnyData && (
            <div className="p-6 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600 text-center">
              <p className="text-gray-500 dark:text-gray-400">
                No {selectedImage.result.smartType === 'prices' ? 'prices or measurements' : 'addresses or events'} detected in this image.
              </p>
              <p className="text-sm text-gray-400 dark:text-gray-500 mt-2">
                Try analyzing the image with a different mode or ensure the image contains relevant information.
              </p>
            </div>
          )}

          {hasCurrencies && (
            <div className="space-y-3">
              <h4 className="text-md font-semibold text-gray-700 dark:text-gray-300">Currencies & Prices</h4>
              {conversions.currencies.map((curr, idx) => (
                <div key={idx} className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border-l-4 border-primary-500">
                  <div className="font-semibold text-gray-900 dark:text-white mb-2">
                    {curr.original.amount} {curr.original.currency}
                    {curr.original.context && <span className="text-sm text-gray-600 dark:text-gray-400 ml-2">({curr.original.context})</span>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(curr.converted).map(([currency, value]) => (
                      <span key={currency} className="px-3 py-1 bg-primary-100 dark:bg-primary-900/30 text-primary-800 dark:text-primary-300 rounded-full text-sm">
                        {value} {currency}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {hasMeasurements && (
            <div className="space-y-3">
              <h4 className="text-md font-semibold text-gray-700 dark:text-gray-300">Measurements & Units</h4>
              {conversions.measurements.map((meas, idx) => (
                <div key={idx} className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border-l-4 border-primary-500">
                  <div className="font-semibold text-gray-900 dark:text-white mb-2">
                    {meas.original.value} {meas.original.unit}
                    {meas.original.context && <span className="text-sm text-gray-600 dark:text-gray-400 ml-2">({meas.original.context})</span>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(meas.converted).map(([unit, value]) => (
                      <span key={unit} className="px-3 py-1 bg-primary-100 dark:bg-primary-900/30 text-primary-800 dark:text-primary-300 rounded-full text-sm">
                        {value} {unit}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {hasAddresses && (
            <div className="space-y-3">
              <h4 className="text-md font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                <MapPin size={18} />
                Addresses
              </h4>
              {data.addresses.map((addr, idx) => (
                <div key={idx} className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1">
                      <p className="text-gray-900 dark:text-white font-medium mb-2">
                        {addr.fullAddress || `${addr.street || ''}, ${addr.city || ''}, ${addr.state || ''} ${addr.zip || ''}`.trim()}
                      </p>
                      {addr.street && (
                        <div className="text-sm text-gray-600 dark:text-gray-400 space-y-1">
                          {addr.street && <p>Street: {addr.street}</p>}
                          {addr.city && <p>City: {addr.city}</p>}
                          {addr.state && <p>State: {addr.state}</p>}
                          {addr.zip && <p>ZIP: {addr.zip}</p>}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-2">
                      <button
                        onClick={() => handleAddressAction(addr, 'maps')}
                        className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-xs rounded-lg transition-colors whitespace-nowrap flex items-center gap-1"
                        title="Open in Google Maps"
                      >
                        <MapPin size={14} />
                        <span>Maps</span>
                      </button>
                      <button
                        onClick={() => handleAddressAction(addr, 'copy')}
                        className="px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white text-xs rounded-lg transition-colors whitespace-nowrap flex items-center gap-1"
                        title="Copy address"
                      >
                        <Copy size={14} />
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {hasEvents && (
            <div className="space-y-3">
              <h4 className="text-md font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                <Calendar size={18} />
                Events
              </h4>
              {data.events.map((event, idx) => (
                <div key={idx} className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex-1">
                      <h5 className="font-bold text-lg text-gray-900 dark:text-white mb-2">{event.name || 'Untitled Event'}</h5>
                      <div className="space-y-1.5 text-sm">
                        {event.date && (
                          <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                            <Calendar size={14} />
                            <span className="font-medium">Date:</span>
                            <span>{event.date}</span>
                          </div>
                        )}
                        {event.time && (
                          <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                            <Clock size={14} />
                            <span className="font-medium">Time:</span>
                            <span>{event.time}</span>
                          </div>
                        )}
                        {event.location && (
                          <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                            <MapPin size={14} />
                            <span className="font-medium">Location:</span>
                            <span>{event.location}</span>
                          </div>
                        )}
                        {event.description && (
                          <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                            <p className="text-gray-600 dark:text-gray-400 italic">{event.description}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                    <button
                      onClick={() => handleCalendarExport(event, 'google')}
                      className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-xs rounded-lg transition-colors flex items-center gap-1.5 font-medium"
                      title="Add to Google Calendar"
                    >
                      <Calendar size={14} />
                      <span>Add to Calendar</span>
                    </button>
                    <button
                      onClick={() => handleCalendarExport(event, 'ics')}
                      className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-xs rounded-lg transition-colors flex items-center gap-1.5 font-medium"
                      title="Download ICS file (Apple Calendar, Outlook)"
                    >
                      <Download size={14} />
                      <span>Download ICS</span>
                    </button>
                    <button
                      onClick={() => handleCalendarExport(event, 'copy')}
                      className="px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white text-xs rounded-lg transition-colors flex items-center gap-1.5 font-medium"
                      title="Copy event details"
                    >
                      <Copy size={14} />
                      <span>Copy Details</span>
                    </button>
                    {event.location && (
                      <button
                        onClick={() => openInGoogleMaps(event.location)}
                        className="px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white text-xs rounded-lg transition-colors flex items-center gap-1.5 font-medium"
                        title="Open location in Google Maps"
                      >
                        <MapPin size={14} />
                        <span>View Location</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    return null;
  };

  if (!selectedImage) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-8 text-center">
        <p className="text-gray-500 dark:text-gray-400">Select an image to analyze</p>
      </div>
    );
  }

  const showAIWarning = aiAvailability && !aiAvailability.prompt;

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
      {/* Image Preview */}
      <div className="relative bg-gray-100 dark:bg-gray-900 p-4">
        <img
          src={selectedImage.data}
          alt={selectedImage.name}
          className="max-h-96 mx-auto rounded-lg"
        />
      </div>

      {/* Controls */}
      <div className="p-6 space-y-4 border-t border-gray-200 dark:border-gray-700">
        {showAIWarning && (
          <div className="p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
            <p className="text-sm text-yellow-800 dark:text-yellow-200">
              Chrome Built-in AI APIs are not available. Please ensure you're using Chrome 128+ with the necessary flags enabled.
            </p>
          </div>
        )}

        {error && (
          <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
            <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
          </div>
        )}

        {/* Processing Mode */}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Processing Mode
          </label>
          <div className="flex gap-2">
            {['translate', 'insights', 'smart', 'code'].map(mode => (
              <button
                key={mode}
                onClick={() => setProcessingMode(mode)}
                className={`flex-1 px-4 py-2 rounded-lg font-medium transition-all ${
                  processingMode === mode
                    ? 'bg-gradient-primary text-white shadow-lg'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
                }`}
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* Content Type (for insights mode) */}
        {processingMode === 'insights' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Content Type
            </label>
            <select
              value={contentType}
              onChange={(e) => setContentType(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 outline-none"
            >
              <option value="chart">Chart/Infographic</option>
              <option value="table">Table/Data</option>
              <option value="product">Product</option>
            </select>
          </div>
        )}

        {/* Smart Type (for smart mode) */}
        {processingMode === 'smart' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Analysis Type
            </label>
            <select
              value={smartType}
              onChange={(e) => setSmartType(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 outline-none"
            >
              <option value="prices">Prices & Measurements</option>
              <option value="locations">Addresses & Events</option>
              <option value="math">Math Equations</option>
            </select>
          </div>
        )}

        {/* Target Language */}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Target Language
          </label>
          <select
            value={targetLanguage}
            onChange={(e) => setTargetLanguage(e.target.value)}
            className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 outline-none"
          >
            <option value="en">English</option>
            <option value="es">Spanish</option>
            <option value="fr">French</option>
            <option value="de">German</option>
            <option value="it">Italian</option>
            <option value="pt">Portuguese</option>
            <option value="ja">Japanese</option>
            <option value="ko">Korean</option>
            <option value="zh">Chinese</option>
            <option value="ar">Arabic</option>
            <option value="hi">Hindi</option>
          </select>
        </div>

        {/* Analyze/Extract Button */}
        <button
          onClick={handleAnalyze}
          disabled={selectedImage.processing || showAIWarning || (processingMode === 'translate' && extractedText)}
          className="w-full px-6 py-3 bg-gradient-primary text-white rounded-lg font-medium hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {selectedImage.processing ? (
            <span className="flex items-center justify-center gap-2">
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              {processingMode === 'translate'
                ? 'Extracting Text...'
                : processingMode === 'code'
                  ? 'Extracting Code...'
                  : 'Processing...'}
            </span>
          ) : (
            processingMode === 'translate'
              ? 'Extract Text'
              : processingMode === 'code'
                ? 'Extract Code'
                : 'Analyze Image'
          )}
        </button>

        {/* Translate Button (shown after extraction) */}
        {processingMode === 'translate' && extractedText && (
          <button
            onClick={handleTranslate}
            disabled={isTranslating || showAIWarning}
            className="w-full px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isTranslating ? (
              <span className="flex items-center justify-center gap-2">
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                Translating...
              </span>
            ) : (
              `Translate to ${targetLanguage.toUpperCase()}`
            )}
          </button>
        )}
      </div>

      {/* Results */}
      {selectedImage.result && (
        <div className="p-6 border-t border-gray-200 dark:border-gray-700 max-h-[600px] overflow-y-auto">
          {renderResult()}
        </div>
      )}
    </div>
  );
};

export default AnalysisPanel;
